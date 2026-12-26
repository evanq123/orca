import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { join } from 'node:path'
import { rm } from 'node:fs/promises'
import { z } from 'zod'
import type {
  ProviderRateLimits,
  RateLimitRuntimeTarget
} from '../../shared/agent-usage/rate-limits/rate-limit-types'
import { localAccountRuntimeTargetKey } from '../../shared/agent-accounts/local-account-runtime'
import { withFileTransactionLock } from '../filesystem/file-transaction-lock'
import { directory, digest, save, readBytes } from './store'
const schema = lazyZodSchema(() =>
  z.object({
    checked: z.number().int().positive(),
    windows: z
      .array(
        z.object({
          name: z.string().min(1).max(96),
          used: z.number().min(0).max(100),
          reset: z.number().int().nullable()
        })
      )
      .min(1)
      .max(32)
  })
)
const path = (target: RateLimitRuntimeTarget) =>
  join(directory(), `quota-${digest(localAccountRuntimeTargetKey(target))}.json`)
export async function readQuota(target: RateLimitRuntimeTarget) {
  try {
    const value = schema.parse(JSON.parse((await readBytes(path(target), 16384)).toString()))
    return value.checked <= Date.now() ? value : undefined
  } catch {
    return undefined
  }
}
export async function rememberQuota(
  target: RateLimitRuntimeTarget,
  r: ProviderRateLimits,
  signal?: AbortSignal
) {
  if (r.status !== 'ok' || r.provider !== 'antigravity' || !r.buckets?.length || signal?.aborted) {
    return
  }
  const record = schema.safeParse({
    checked: r.updatedAt,
    windows: r.buckets.map((b) => ({ name: b.name, used: b.usedPercent, reset: b.resetsAt }))
  })
  if (!record.success) {
    return
  }
  const file = path(target)
  await withFileTransactionLock(file, async () => {
    const previous = await readQuota(target)
    if (!signal?.aborted && (!previous || record.data.checked > previous.checked)) {
      await save(file, record.data)
    }
  })
}
export function forgetQuota(target: RateLimitRuntimeTarget) {
  const file = path(target)
  return withFileTransactionLock(file, () => rm(file, { force: true }))
}
