import { EventEmitter } from 'node:events'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'

const connection = {
  project: 'test-project',
  subscription: 'projects/test-project/subscriptions/notifications',
  billingAccount: 'AAAAAA-BBBBBB-CCCCCC',
  budgetId: 'demo',
  trackActivity: false
}
const worker = () => Object.assign(new EventEmitter(), { kill: vi.fn(), postMessage: vi.fn() })
const fork = vi.fn(worker)
let profile = ''
vi.mock('electron', () => ({
  app: { once: vi.fn() },
  BrowserWindow: { getAllWindows: () => [] },
  utilityProcess: { fork }
}))
vi.mock('../ipc/ui', () => ({ isFullTrustUIRenderer: () => false }))
vi.mock('../worker-threads/worker-thread-entry-path', () => ({
  resolveWorkerThreadEntryPath: () => '/worker',
  currentWorkerEntryLayout: () => ({})
}))
vi.mock('../orca-profiles/profile-storage-paths', () => ({ getProfileUserDataPath: () => profile }))
vi.mock('./credentials', () => ({
  chooseCredentials: async () => ({ sealed: 'c2VhbGVk', connection }),
  protectedStore: () => ({
    decryptString: () =>
      JSON.stringify({
        type: 'service_account',
        client_email: 'reader@test-project.iam.gserviceaccount.com',
        private_key: '-----BEGIN PRIVATE KEY-----fixture'
      })
  })
}))
it('reconnects on a clean start and does not accept late deliveries after disabling', async () => {
  profile = await mkdtemp(join(tmpdir(), 'orca-gemini-service-'))
  const dir = join(profile, 'gemini-budget')
  try {
    const main = await import('./service')
    await main.initializeBudget()
    expect(fork).not.toHaveBeenCalled()
    const view = await main.manageBudget('connect', connection)
    expect(view.status).toBe('connecting')
    expect(JSON.stringify(view)).not.toContain('sealed')
    expect(await readFile(join(dir, 'subscription.json'), 'utf8')).not.toContain('PRIVATE KEY')
    const args: unknown[] = fork.mock.calls[0]
    expect((args[2] as { env: object }).env).not.toHaveProperty('GOOGLE_APPLICATION_CREDENTIALS')
    const child = fork.mock.results[0].value
    child.emit('message', { kind: 'ready' })
    expect(main.budgetView().status).toBe('waiting')
    const now = Date.now()
    const date = new Date(now)
    const month = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles' })
      .format(date)
      .slice(0, 7)
    const candidates = ['07', '08'].map((h) => `${month}-01T${h}:00:00Z`)
    const interval = candidates.find(
      (s) =>
        new Intl.DateTimeFormat('en-GB', {
          hour: '2-digit',
          hourCycle: 'h23',
          timeZone: 'America/Los_Angeles'
        }).format(new Date(s)) === '00'
    )
    const message = {
      kind: 'delivery',
      delivery: {
        id: 'one',
        published: date.toISOString(),
        received: now,
        attributes: {
          schemaVersion: '1.0',
          billingAccountId: connection.billingAccount,
          budgetId: connection.budgetId
        },
        body: JSON.stringify({
          costIntervalStart: interval,
          costAmount: 3.42,
          budgetAmount: 15,
          currencyCode: 'USD',
          budgetAmountType: 'SPECIFIED_AMOUNT'
        })
      }
    }
    child.emit('message', message)
    expect(child.postMessage).not.toHaveBeenCalledWith('ack')
    await vi.waitFor(() => expect(child.postMessage).toHaveBeenCalledWith('ack'))
    expect(main.budgetView().status).toBe('ready')
    const cache = (await readdir(dir)).find((p) => p !== 'subscription.json')!
    expect(JSON.parse(await readFile(join(dir, cache), 'utf8')).report.cost).toBe(3.42)
    await main.manageBudget('setActivity', { ...connection, trackActivity: true })
    const { observeApiChat } = await import('./local-activity')
    const record = observeApiChat('chat', () => 'gemini-4-neon-high')
    const usage = {
      totalTokens: 11000,
      inputTokens: 10000,
      outputTokens: 1000,
      cachedReadTokens: 2000
    }
    record('prompt', now + 1, usage)
    record('prompt', now + 2, usage)
    await vi.waitFor(() => expect(main.budgetView().estimatedUsd).toBeCloseTo(0.0393, 6))
    vi.resetModules()
    const restarted = await import('./service')
    await Promise.all([restarted.initializeBudget(), restarted.initializeBudget()])
    expect(fork).toHaveBeenCalledTimes(2)
    expect(restarted.budgetView()).toMatchObject({ status: 'stale', report: { cost: 3.42 } })
    expect(restarted.budgetView()).toMatchObject({ turns: 1, pricedTurns: 1, estimatedUsd: 0.0393 })
    const next = fork.mock.results[1].value
    next.emit('message', { kind: 'ready' })
    expect(restarted.budgetView().status).toBe('ready')
    await restarted.manageBudget('disable', undefined)
    next.emit('message', message)
    expect(next.postMessage).not.toHaveBeenCalledWith('ack')
    expect(next.kill).toHaveBeenCalled()
    expect(restarted.budgetView().status).toBe('off')
    await restarted.manageBudget('disconnect', undefined)
    expect(await readdir(dir)).toEqual([])
  } finally {
    await rm(profile, { recursive: true, force: true })
  }
})
