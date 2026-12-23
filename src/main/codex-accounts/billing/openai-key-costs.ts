import { z } from 'zod'
import { readFetchResponseJsonWithinLimit } from '../../../shared/network/fetch-response-body'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import type { CodexBillingStatus } from '../../../shared/agent-accounts/managed-account-types'
import { getMainHttpClient } from '../../network/http-client'

type Issue = NonNullable<CodexBillingStatus['issue']>
export class BillingError extends Error {
  constructor(readonly issue: Issue) {
    super(issue)
  }
}

export type BillingAccess = { projectId: string; adminKey: string }

export function checkedAccess(input: BillingAccess): BillingAccess {
  if (typeof input.projectId !== 'string' || !/^proj_[a-zA-Z0-9_-]{1,160}$/.test(input.projectId)) {
    throw new BillingError('project')
  }
  if (
    typeof input.adminKey !== 'string' ||
    !/^sk-admin-[a-zA-Z0-9_-]{12,1024}$/.test(input.adminKey)
  ) {
    throw new BillingError('credentials')
  }
  return { projectId: input.projectId, adminKey: input.adminKey }
}

const keyList = lazyZodSchema(() =>
  z.object({
    data: z.array(
      z.object({
        id: z.string().min(1),
        redacted_value: z.string(),
        status: z.literal('active').optional(),
        spend_limit: z
          .object({
            threshold_amount: z.number().int().nonnegative(),
            currency: z.literal('USD'),
            interval: z.literal('month'),
            enforcement: z.object({ status: z.enum(['inactive', 'enforcing']) })
          })
          .nullish()
      })
    ),
    has_more: z.boolean(),
    last_id: z.string().nullish()
  })
)

const costs = lazyZodSchema(() =>
  z.object({
    data: z.array(
      z.object({
        start_time: z.number().int(),
        end_time: z.number().int(),
        results: z.array(
          z.object({
            api_key_id: z.string().min(1),
            amount: z.object({
              value: z.number().finite(),
              currency: z.string().regex(/^usd$/i)
            })
          })
        )
      })
    ),
    has_more: z.boolean(),
    next_page: z.string().nullish()
  })
)

// Never transmit the model key. Require both visible ends and a single match across ALL pages.
function matchesKey(key: string, redaction: string): boolean {
  const match = /^(sk-[a-zA-Z0-9_-]*)(?:\.{3,}|…|\*{3,})([a-zA-Z0-9_-]{3,})$/.exec(redaction)
  return (
    !!match &&
    key.startsWith(match[1]) &&
    key.endsWith(match[2]) &&
    key.length > match[1].length + match[2].length
  )
}

async function getPage(
  path: string,
  query: URLSearchParams,
  access: BillingAccess,
  signal: AbortSignal
): Promise<unknown> {
  const response = await getMainHttpClient().fetch(
    `https://api.openai.com/v1/organization/${path}?${query}`,
    {
      method: 'GET',
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal,
      headers: { Authorization: `Bearer ${access.adminKey}`, Accept: 'application/json' }
    }
  )
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    if (response.status === 401 || response.status === 403) {
      throw new BillingError('credentials')
    }
    throw new BillingError(
      response.status === 404 && path.startsWith('projects/') ? 'project' : 'request'
    )
  }
  return readFetchResponseJsonWithinLimit(response, 2 * 1024 * 1024)
}

async function identifyKey(key: string, access: BillingAccess, signal: AbortSignal) {
  const query = new URLSearchParams({ limit: '100', status: 'active' })
  let match: z.infer<typeof keyList>['data'][number] | undefined
  for (let page = 0; page < 50; page++) {
    const data = keyList.parse(
      await getPage(`projects/${access.projectId}/api_keys`, query, access, signal)
    )
    for (const item of data.data) {
      if (matchesKey(key, item.redacted_value)) {
        if (match) {
          throw new BillingError('match')
        }
        match = item
      }
    }
    if (!data.has_more) {
      if (!match) {
        throw new BillingError('match')
      }
      return match
    }
    if (!data.last_id || query.get('after') === data.last_id) {
      break
    }
    query.set('after', data.last_id)
  }
  throw new BillingError('request')
}

export type MonthlyCosts = {
  updatedAt: number
  costUsd: number
  capUsd: number | null
  blocking: boolean
}

export async function fetchMonthlyCosts(
  access: BillingAccess,
  key: string,
  signal: AbortSignal,
  now = new Date()
): Promise<MonthlyCosts> {
  const item = await identifyKey(key, checkedAccess(access), signal)
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) / 1000
  // A partial end day is rounded down by Costs, dropping today's charges.
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) / 1000
  const query = new URLSearchParams({
    start_time: String(start),
    end_time: String(end),
    bucket_width: '1d',
    limit: '31',
    group_by: 'api_key_id',
    api_key_ids: item.id
  })
  const days = new Set<number>()
  let costUsd = 0
  for (let page = 0; page < 32; page++) {
    const data = costs.parse(await getPage('costs', query, access, signal))
    for (const bucket of data.data) {
      if (
        bucket.start_time < start ||
        bucket.end_time > end ||
        bucket.start_time % 86400 !== 0 ||
        bucket.end_time - bucket.start_time !== 86400 ||
        days.has(bucket.start_time)
      ) {
        throw new BillingError('request')
      }
      days.add(bucket.start_time)
      for (const row of bucket.results) {
        // A missing or ignored group/filter cannot be reported as a key's total.
        if (row.api_key_id !== item.id) {
          throw new BillingError('request')
        }
        costUsd += row.amount.value
      }
    }
    if (!data.has_more) {
      if (!Number.isFinite(costUsd) || days.size !== now.getUTCDate()) {
        throw new BillingError('request')
      }
      // The limit is specified in cents. The Costs endpoint reports dollars.
      return {
        updatedAt: now.getTime(),
        costUsd,
        capUsd: item.spend_limit ? item.spend_limit.threshold_amount / 100 : null,
        blocking: item.spend_limit?.enforcement.status === 'enforcing'
      }
    }
    if (!data.next_page || query.get('page') === data.next_page) {
      break
    }
    query.set('page', data.next_page)
  }
  throw new BillingError('request')
}
