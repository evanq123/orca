import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyDelivery, connectionSchema, emptyLedger, type Delivery } from './notification'
import { readLedger, updateLedger } from './store'
import { forgetQuota, readQuota, rememberQuota } from './quota'
import { presentBudget } from './view'
import { credentialSchema } from './subscriber'
import { invalidateActivitySource, observeApiChat, setActivityObserver } from './local-activity'

let root = ''
vi.mock('../orca-profiles/profile-storage-paths', () => ({ getProfileUserDataPath: () => root }))
afterEach(async () => {
  if (root) {
    await rm(root, { recursive: true, force: true })
  }
  root = ''
  setActivityObserver()
})
const c = connectionSchema.parse({
  project: 'test-project',
  subscription: 'projects/test-project/subscriptions/notifications',
  billingAccount: 'AAAAAA-BBBBBB-CCCCCC',
  budgetId: 'demo',
  trackActivity: true
})
const settings = { connection: c, enabled: true }
const now = Date.parse('2026-07-14T10:00:00Z')
const payload = {
  costIntervalStart: '2026-07-01T07:00:00Z',
  costAmount: 3.42,
  budgetAmount: 15,
  currencyCode: 'USD',
  budgetAmountType: 'SPECIFIED_AMOUNT'
}
const d: Delivery = {
  id: 'one',
  received: now,
  published: '2026-07-14T09:00:00.000000001Z',
  attributes: { schemaVersion: '1.0', billingAccountId: c.billingAccount, budgetId: c.budgetId },
  body: JSON.stringify(payload)
}
const first = applyDelivery(emptyLedger(), c, d)!
describe('Gemini project budget', () => {
  it('keeps original publication and receipt when a delayed repeat arrives', () => {
    expect(first.report?.cost).toBe(3.42)
    for (const delivery of [
      { ...d, received: now + 1000 },
      { ...d, id: 'two', published: '2026-07-14T08:00:00Z', received: now + 1000 }
    ]) {
      const next = applyDelivery(first, c, delivery)!
      expect(next.report).toEqual(first.report)
      expect(next.repeat).toBe(true)
      expect(next.lastReceipt).toBe(now + 1000)
    }
  })
  it.each([0, -0.25, 2.31])(
    'allows a corrected total of %s with higher nanoseconds',
    (costAmount) => {
      const next = applyDelivery(first, c, {
        ...d,
        id: 'next',
        published: '2026-07-14T09:00:00.000000002Z',
        body: JSON.stringify({ ...payload, costAmount })
      })
      expect(next?.report?.cost).toBe(costAmount)
    }
  )
  it.each([
    { costIntervalStart: '2026-07-01T08:00:00Z' },
    { costIntervalStart: 'invalid' },
    { budgetAmount: 0 },
    { currencyCode: 'EUR' },
    { budgetAmountType: 'LAST_MONTH_COST' },
    { costAmount: '2.40' }
  ])('rejects malformed or unsupported reports %o', (change) => {
    expect(
      applyDelivery(first, c, { ...d, body: JSON.stringify({ ...payload, ...change }) })
    ).toBeNull()
  })
  it('refuses other projects’ budgets, unrelated messages and bad timestamps', () => {
    for (const patch of [
      { published: 'invalid' },
      { body: '{' },
      { attributes: { ...d.attributes, budgetId: 'other' } },
      { attributes: { ...d.attributes, billingAccountId: 'other' } },
      { attributes: { ...d.attributes, schemaVersion: '2.0' } }
    ]) {
      expect(applyDelivery(first, c, { ...d, ...patch })).toBeNull()
    }
  })
  it('expires at Pacific midnight and rejects prior periods even if republished', () => {
    expect(
      presentBudget(settings, first, true, undefined, Date.parse('2026-08-01T06:59:59Z')).status
    ).toBe('stale')
    expect(
      presentBudget(settings, first, true, undefined, Date.parse('2026-08-01T07:00:00Z')).report
    ).toBeUndefined()
    const newer = {
      ...d,
      id: 'winter',
      published: '2026-12-01T09:00:00Z',
      received: Date.parse('2026-12-01T11:00:00Z'),
      body: JSON.stringify({ ...payload, costIntervalStart: '2026-12-01T08:00:00Z' })
    }
    const winter = applyDelivery(first, c, newer)!
    expect(winter.report?.interval).toBe('2026-12-01T08:00:00Z')
    expect(
      applyDelivery(winter, c, {
        ...newer,
        id: 'late',
        body: d.body,
        published: '2026-12-01T10:00:00Z'
      })?.report
    ).toEqual(winter.report)
  })
  it('distinguishes connected, waiting, stale, offline and disabled', () => {
    expect(presentBudget(settings, emptyLedger(), true, undefined, now).status).toBe('waiting')
    expect(presentBudget(settings, first, true, undefined, now).status).toBe('ready')
    expect(presentBudget(settings, first, false, 'failed', now).status).toBe('stale')
    expect(presentBudget(settings, emptyLedger(), false, 'failed', now).status).toBe('error')
    expect(
      presentBudget({ ...settings, enabled: false }, first, false, undefined, now).report
    ).toBeUndefined()
  })
  it('retains activity between publication and receipt without adding to the bill', () => {
    const ledger = applyDelivery(
      {
        ...emptyLedger(),
        activity: [
          { id: 'earlier', at: now - 7200000 },
          { id: 'intervening', at: now - 300000 }
        ]
      },
      c,
      d
    )!
    expect(presentBudget(settings, ledger, true, undefined, now)).toMatchObject({
      turns: 1,
      report: { cost: 3.42 }
    })
    const observe = vi.fn()
    setActivityObserver(observe)
    const turn = observeApiChat('fixture')
    turn('one', now)
    invalidateActivitySource()
    turn('two', now)
    expect(observe).toHaveBeenCalledTimes(1)
  })
  it('prices only live steps after the report and supersedes fallback usage with turn totals', () => {
    const costs: number[] = []
    setActivityObserver((_id, _at, usd) => {
      if (usd !== undefined) {
        costs.push(usd)
      }
    })
    const record = observeApiChat('one', () => 'gemini-4-carbon-low')
    const snapshot = { sessionUpdate: 'usage_update' as const, used: 10001, size: 100000 }
    const stream = {
      sessionUpdate: 'agent_message_chunk' as const,
      content: { type: 'text' as const, text: 'abcd' }
    }
    for (const id of ['step', 'reply']) {
      record.update(id, snapshot)
      record.update(id, stream)
      record.update(id, snapshot)
      record.update(id, snapshot)
      record(
        id,
        now,
        id === 'reply'
          ? { totalTokens: 1100, inputTokens: 1000, outputTokens: 80, thoughtTokens: 20 }
          : undefined
      )
    }
    expect(costs).toEqual([0.04002, 0.006])
    const activity = [
      { id: 'early', at: now - 7200000, estimateUsd: 2 },
      { id: 'a', at: now - 1, estimateUsd: costs[0] },
      { id: 'b', at: now }
    ]
    const current = applyDelivery({ ...emptyLedger(), activity }, c, d)!
    const repeated = applyDelivery(current, c, { ...d, received: now + 1 })!
    expect(presentBudget(settings, repeated, true, undefined, now)).toMatchObject({
      estimatedUsd: 0.04002,
      turns: 2,
      pricedTurns: 1,
      report: { cost: 3.42 }
    })
    const settled = applyDelivery(repeated, c, {
      ...d,
      id: 'new',
      published: new Date(now).toISOString()
    })!
    expect(presentBudget(settings, settled, true, undefined, now).estimatedUsd).toBeUndefined()
  })
  it('atomically serializes writers, restores scoped data and refuses a damaged cache', async () => {
    root = await mkdtemp(join(tmpdir(), 'orca-budget-'))
    const path = join(root, 'cache.json')
    expect(await readLedger(path)).toEqual(emptyLedger())
    await Promise.all(
      [d, { ...d, id: 'two', published: '2026-07-14T09:01:00Z' }].map((item) =>
        updateLedger(path, (old) => applyDelivery(old, c, item))
      )
    )
    expect((await readLedger(path)).report?.published).toBe('2026-07-14T09:01:00Z')
    expect(await readdir(root)).toEqual(['cache.json'])
    if (process.platform !== 'win32') {
      expect((await stat(path)).mode & 0o077).toBe(0)
    }
    await writeFile(path, '{')
    await expect(updateLedger(path, () => first)).rejects.toThrow('Unreadable')
    expect(await readFile(path, 'utf8')).toBe('{')
  })
  it('disallows arbitrary token endpoints and executable credential sources', () => {
    const credentials = {
      type: 'impersonated_service_account',
      service_account_impersonation_url:
        'https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/reader@test-project.iam.gserviceaccount.com:generateAccessToken',
      source_credentials: {
        type: 'authorized_user',
        client_id: 'fixture.apps.googleusercontent.com',
        client_secret: 'example',
        refresh_token: 'example'
      }
    }
    expect(credentialSchema.parse({ ...credentials, token_uri: 'https://example.com' })).toEqual(
      credentials
    )
    expect(
      credentialSchema.safeParse({
        ...credentials,
        service_account_impersonation_url: 'https://example.com'
      }).success
    ).toBe(false)
    expect(credentialSchema.safeParse({ type: 'external_account' }).success).toBe(false)
  })
  it('keeps only a successful host quota, skips cancelled reads and forgets locally', async () => {
    root = await mkdtemp(join(tmpdir(), 'orca-quota-'))
    const host = { runtime: 'host' as const, wslDistro: null }
    const sample = {
      provider: 'antigravity' as const,
      status: 'ok' as const,
      session: null,
      weekly: null,
      updatedAt: now,
      error: null,
      private: 'fixture',
      buckets: [
        {
          name: 'Weekly',
          usedPercent: 20,
          resetsAt: null,
          resetDescription: null,
          windowMinutes: 10080,
          private: 'fixture'
        }
      ]
    }
    await rememberQuota(host, sample)
    await rememberQuota(host, { ...sample, updatedAt: now + 500 }, AbortSignal.abort())
    await rememberQuota(host, { ...sample, status: 'error', updatedAt: now + 1000 })
    expect(await readQuota(host)).toEqual({
      checked: now,
      windows: [{ name: 'Weekly', used: 20, reset: null }]
    })
    expect(await readQuota({ runtime: 'wsl', wslDistro: 'Ubuntu' })).toBeUndefined()
    const dir = join(root, 'gemini-budget')
    expect(await readFile(join(dir, (await readdir(dir))[0]), 'utf8')).not.toContain('fixture')
    await forgetQuota(host)
    expect(await readQuota(host)).toBeUndefined()
  })
})
