import { mkdtempSync, readFileSync, rmSync, statSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setMainHttpClient, type MainHttpClient } from '../../network/http-client'
import {
  setSecretStore,
  _resetSecretStoreForTests
} from '../../../shared/secure-storage/secret-store'
import { manageBilling, codexKeySpend, disconnectBilling } from './codex-billing'

let root: string
vi.mock('../../orca-profiles/profile-storage-paths', () => ({ getProfileUserDataPath: () => root }))
const key = 'sk-proj-synthetic-fixture-1234'
const accountId = 'fixture'
const connect = {
  action: 'connect',
  adminKey: 'sk-admin-synthetic-admin-only',
  projectId: 'proj_sample',
  remember: false,
  accountId
} as const
const refresh = { action: 'refresh', accountId } as const
const item = {
  id: 'key_1',
  redacted_value: 'sk-proj-...1234',
  spend_limit: {
    threshold_amount: 14567,
    currency: 'USD',
    interval: 'month',
    enforcement: { status: 'inactive' }
  }
}
const row = (value: number, id = 'key_1') => ({
  api_key_id: id,
  amount: { value, currency: 'usd' }
})
function days(results: ReturnType<typeof row>[] = [], now = new Date()) {
  const first = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) / 1000
  return Array.from({ length: now.getUTCDate() }, (_, i) => ({
    start_time: first + i * 86400,
    end_time: first + (i + 1) * 86400,
    results: i === now.getUTCDate() - 1 ? results : []
  }))
}
const send = vi.fn<MainHttpClient['fetch']>()
const page = (data: unknown[], next?: string) =>
  Response.json({ data, has_more: !!next, next_page: next, last_id: next })
const queue = (...responses: Response[]) => {
  for (const response of responses) {
    send.mockResolvedValueOnce(response)
  }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'orca-billing-test-'))
  writeFileSync(
    join(root, 'auth.json'),
    JSON.stringify({ auth_mode: 'apikey', OPENAI_API_KEY: key }),
    { mode: 0o600 }
  )
  send.mockReset()
  setMainHttpClient({ fetch: send, proxySession: () => null })
})

afterEach(async () => {
  vi.useRealTimers()
  setMainHttpClient(null)
  _resetSecretStoreForTests()
  await disconnectBilling(accountId)
  rmSync(root, { recursive: true, force: true })
})

it('uses the matched key across all pages, sends only the admin credential and normalizes cents', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-23T12:41:15Z'))
  const buckets = days([row(13.5)])
  buckets[0].results = [row(18.25)]
  const disconnected = await codexKeySpend(accountId, root)
  expect(disconnected).toMatchObject({ openAiBilling: { state: 'disconnected' }, costUsd: null })
  expect(send).not.toHaveBeenCalled()
  queue(
    page([{ id: 'different', redacted_value: 'sk-proj-...5678' }], 'another'),
    page([item]),
    page(buckets.slice(0, -1), 'second page'),
    page(buckets.slice(-1))
  )
  const status = await manageBilling(connect, root)
  expect(status).toMatchObject({
    storage: 'session',
    reading: { capUsd: 145.67, costUsd: 31.75, blocking: false }
  })
  expect(JSON.stringify(status)).not.toContain('sk-')
  const reading = await codexKeySpend(accountId, root)
  expect(reading).toMatchObject({
    costUsd: 31.75,
    openAiBilling: { state: 'ready', capUsd: 145.67 }
  })
  expect((await codexKeySpend('unrelated', root)).costUsd).toBeNull()
  expect(send).toHaveBeenCalledTimes(4)
  for (const [url, init] of send.mock.calls) {
    expect(new URL(url).origin).toBe('https://api.openai.com')
    expect(init).toMatchObject({
      method: 'GET',
      redirect: 'error',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${connect.adminKey}` }
    })
    expect(JSON.stringify([url, init])).not.toContain(key)
  }
  expect(send.mock.calls[1][0]).toContain('after=another')
  const params = new URL(send.mock.calls[3][0]).searchParams
  expect(params.get('page')).toBe('second page')
  expect(params.get('api_key_ids')).toBe(item.id)
  expect(params.get('group_by')).toBe('api_key_id')
  expect(Number(params.get('end_time'))).toBe(Date.UTC(2026, 11, 24) / 1000)
  const now = new Date(status.reading!.updatedAt)
  expect(Number(params.get('start_time'))).toBe(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) / 1000
  )
  expect(existsSync(join(root, 'codex-billing'))).toBe(false)
  await disconnectBilling(accountId)
  expect((await codexKeySpend(accountId, root)).costUsd).toBeNull()
})

it('fails closed on ambiguous, malformed, unrelated or incomplete results and discards provider errors', async () => {
  queue(
    page([item], 'more'),
    page([{ ...item, id: 'other' }]),
    page([item]),
    page(days([row(1), row(2, 'wrong')])),
    page([item]),
    page(days([{ api_key_id: item.id, amount: { value: 1, currency: 'eur' } }])),
    page([item]),
    page(days([row(1)]), 'next'),
    new Response(connect.adminKey, { status: 500 }),
    new Response(connect.adminKey, { status: 403 })
  )
  for (const issue of ['match', 'request', 'request', 'request', 'credentials']) {
    expect(await manageBilling(connect, root)).toEqual({ storage: 'off', issue })
  }
  expect(await manageBilling({ ...connect, adminKey: key }, root)).toEqual({
    storage: 'off',
    issue: 'credentials'
  })
  expect(await manageBilling({ ...connect, projectId: 'proj_a/../../escape' }, root)).toEqual({
    storage: 'off',
    issue: 'project'
  })
  expect(send).toHaveBeenCalledTimes(10)
})

it('rolls over on UTC month changes, deduplicates polls and never substitutes an estimate after failures', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-31T23:59:59Z'))
  queue(
    page([{ ...item, spend_limit: { ...item.spend_limit, enforcement: { status: 'enforcing' } } }]),
    page(days([row(150)])),
    page([{ ...item, spend_limit: null }]),
    page(days([], new Date('2027-01-01T00:00:01Z'))),
    new Response('', { status: 503 })
  )
  expect((await manageBilling(connect, root)).reading?.blocking).toBe(true)
  vi.setSystemTime(new Date('2027-01-01T00:00:01Z'))
  const readings = await Promise.all([
    codexKeySpend(accountId, root),
    codexKeySpend(accountId, root)
  ])
  for (const reading of readings) {
    expect(reading).toMatchObject({ costUsd: 0, openAiBilling: { state: 'ready', capUsd: null } })
  }
  expect(send).toHaveBeenCalledTimes(4)
  await manageBilling(refresh, root)
  expect(await codexKeySpend(accountId, root)).toMatchObject({
    costUsd: null,
    openAiBilling: { state: 'unavailable' }
  })
  expect(send).toHaveBeenCalledTimes(5)
})

it('refuses weak sealing, keeps the credential outside the home auth file and checks the original key on refresh', async () => {
  queue(page([item]), page(days()), page([item]), page(days()), page([item]), page(days()))
  let sealed = ''
  let weak = true
  setSecretStore({
    isEncryptionAvailable: () => true,
    describeProtectionGap: () => (weak ? 'weak' : null),
    encryptString(value) {
      sealed = value
      return Buffer.from('opaque test blob')
    },
    decryptString: () => sealed
  })
  const file = join(root, 'codex-billing', 'account-fixture.enc')
  const save = { ...connect, remember: true }
  expect(await manageBilling(save, root)).toEqual({ storage: 'off', issue: 'storage' })
  expect(existsSync(file)).toBe(false)
  weak = false
  expect((await manageBilling(save, root)).storage).toBe('protected')
  expect(Buffer.from(readFileSync(file, 'utf8'), 'base64').toString()).toBe('opaque test blob')
  if (process.platform !== 'win32') {
    expect(statSync(file).mode & 0o777).toBe(0o600)
  }
  const auth = join(root, 'auth.json')
  expect(readFileSync(auth, 'utf8')).not.toContain(connect.adminKey)
  expect((await manageBilling(refresh, root)).reading?.costUsd).toBe(0)
  writeFileSync(
    auth,
    JSON.stringify({ auth_mode: 'apikey', OPENAI_API_KEY: 'sk-proj-different-1234' })
  )
  expect(await manageBilling(refresh, root)).toEqual({ storage: 'protected', issue: 'match' })
  expect(send).toHaveBeenCalledTimes(6)
  await disconnectBilling(accountId)
  expect(existsSync(file)).toBe(false)
})

it('rejects a missing current UTC day or duplicated day instead of reporting a false total', async () => {
  const buckets = days([row(63.11)])
  queue(
    page([item]),
    page(buckets.slice(0, -1)),
    page([item]),
    page([...buckets, ...buckets.slice(-1)])
  )
  for (let i = 0; i < 2; i++) {
    expect(await manageBilling(connect, root)).toEqual({ storage: 'off', issue: 'request' })
  }
})
