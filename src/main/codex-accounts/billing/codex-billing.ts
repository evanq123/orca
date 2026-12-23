import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type {
  CodexBillingStatus,
  CodexBillingRequest
} from '../../../shared/agent-accounts/managed-account-types'
import type { ProviderApiSpend } from '../../../shared/agent-usage/rate-limits/rate-limit-types'
import { getSecretStore } from '../../../shared/secure-storage/secret-store'
import { isDefinitiveAbsence } from '../../../shared/errors/definitive-filesystem-absence'
import { durableWriteTempPath, writeFileDurable } from '../../filesystem/durable-file-write'
import { getProfileUserDataPath } from '../../orca-profiles/profile-storage-paths'
import { readCodexHomeFile } from '../../codex/structured/launch/codex-configured-launch-defaults'
import { storedApiKey } from '../credentials/codex-api-key'
import {
  checkedAccess,
  BillingError,
  fetchMonthlyCosts,
  type BillingAccess
} from './openai-key-costs'

type Connection = BillingAccess & { binding: string }
type Poll = {
  controller: AbortController
  expires: number
  month: string
  result: Promise<CodexBillingStatus>
}
const sessions = new Map<string, Connection>()
const polls = new Map<string, Poll>()

function location(accountId: string): string {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(accountId)) {
    throw new BillingError('storage')
  }
  return join(getProfileUserDataPath(), 'codex-billing', `account-${accountId}.enc`)
}

function protectedStore() {
  const store = getSecretStore()
  if (
    !store.isEncryptionAvailable() ||
    store.describeProtectionGap() !== null ||
    store.mockKeychain?.() ||
    (store.describeSealing && store.describeSealing().kind !== 'os-keychain')
  ) {
    throw new BillingError('storage')
  }
  return store
}

async function save(path: string, access: Connection, remember: boolean) {
  if (remember) {
    const store = protectedStore()
    const payload = JSON.stringify(access)
    const encrypted = store.encryptStringAsync
      ? await store.encryptStringAsync(payload, 'electron-sync')
      : store.encryptString(payload)
    const sealed = encrypted.toString('base64')
    await mkdir(dirname(path), { recursive: true, mode: 0o700 })
    await writeFileDurable(durableWriteTempPath(path), path, sealed, 0o600)
    sessions.delete(path)
  } else {
    await rm(path, { force: true })
    sessions.set(path, access)
  }
}

async function storage(path: string): Promise<CodexBillingStatus['storage']> {
  if (sessions.has(path)) {
    return 'session'
  }
  try {
    await stat(path)
    return 'protected'
  } catch (error) {
    if (isDefinitiveAbsence(error)) {
      return 'off'
    }
    throw new BillingError('storage')
  }
}

async function readConnection(path: string): Promise<Connection> {
  const session = sessions.get(path)
  if (session) {
    return session
  }
  try {
    const sealed = await readFile(path, 'utf8')
    const store = protectedStore()
    const encrypted = Buffer.from(sealed, 'base64')
    const raw = JSON.parse(
      store.decryptStringAsync
        ? await store.decryptStringAsync(encrypted, 'electron-sync')
        : store.decryptString(encrypted)
    )
    return { ...checkedAccess(raw), binding: raw.binding }
  } catch {
    throw new BillingError('storage')
  }
}

function invalidate(path: string): void {
  polls.get(path)?.controller.abort()
  polls.delete(path)
}

export async function disconnectBilling(id: string) {
  const path = location(id)
  invalidate(path)
  sessions.delete(path)
  await rm(path, { force: true })
  invalidate(path)
}

async function credentials(home: string) {
  const key = storedApiKey(await readCodexHomeFile(home, 'auth.json'))
  if (!key) {
    throw new BillingError('match')
  }
  // Bind this authorization to the original model credential even after external auth edits.
  return { key, binding: createHash('sha256').update(key).digest('hex') }
}

function issue(error: unknown): CodexBillingStatus['issue'] {
  return error instanceof BillingError ? error.issue : 'request'
}

function rememberPoll(path: string, run: (signal: AbortSignal) => Promise<CodexBillingStatus>) {
  invalidate(path)
  const controller = new AbortController()
  const now = Date.now()
  const month = new Date(now).toISOString().slice(0, 7)
  const poll: Poll = {
    month,
    controller,
    expires: now + 300_000,
    result: run(AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)])).then(
      (result) => {
        if (controller.signal.aborted || month !== new Date().toISOString().slice(0, 7)) {
          return { storage: 'off' }
        }
        if (result.issue) {
          poll.expires = now + 60_000
        }
        return result
      }
    )
  }
  polls.set(path, poll)
  return poll.result
}

async function pollCosts(path: string, home: string, force = false): Promise<CodexBillingStatus> {
  const prev = polls.get(path)
  if (
    !force &&
    prev &&
    prev.expires > Date.now() &&
    prev.month === new Date().toISOString().slice(0, 7)
  ) {
    return prev.result
  }
  return rememberPoll(path, async (signal) => {
    let mode: CodexBillingStatus['storage'] = 'protected'
    try {
      mode = await storage(path)
      if (mode === 'off') {
        return { storage: 'off' }
      }
      const access = await readConnection(path)
      const { key, binding } = await credentials(home)
      if (binding !== access.binding) {
        throw new BillingError('match')
      }
      return { storage: mode, reading: await fetchMonthlyCosts(access, key, signal) }
    } catch (error) {
      return { storage: mode, issue: issue(error) }
    }
  })
}

export async function manageBilling(
  request: CodexBillingRequest,
  home: string
): Promise<CodexBillingStatus> {
  const path = location(request.accountId)
  if (request.action === 'disconnect') {
    await disconnectBilling(request.accountId)
    return { storage: 'off' }
  }
  if (request.action === 'refresh' || request.action === 'status') {
    return pollCosts(path, home, request.action === 'refresh')
  }
  if (request.action !== 'connect' || typeof request.remember !== 'boolean') {
    throw new BillingError('request')
  }
  try {
    const access = checkedAccess(request)
    const { key, binding } = await credentials(home)
    const reading = await fetchMonthlyCosts(access, key, AbortSignal.timeout(15_000))
    try {
      await save(path, { ...access, binding }, request.remember)
    } catch {
      throw new BillingError('storage')
    }
    return rememberPoll(path, async () => ({
      storage: request.remember ? 'protected' : 'session',
      reading
    }))
  } catch (error) {
    return { storage: await storage(path), issue: issue(error) }
  }
}

export async function codexKeySpend(id: string, home: string): Promise<ProviderApiSpend> {
  return billingSpend(await pollCosts(location(id), home))
}

export function billingSpend({
  storage: mode,
  reading,
  issue: failure
}: CodexBillingStatus): ProviderApiSpend {
  return {
    day: new Date().toISOString().slice(0, 10),
    tokens: 0,
    pricesKnown: true,
    partlyUnpriced: false,
    costUsd: reading?.costUsd ?? null,
    openAiBilling: reading
      ? {
          state: 'ready',
          capUsd: reading.capUsd,
          blocking: reading.blocking,
          updatedAt: reading.updatedAt
        }
      : { state: failure || mode !== 'off' ? 'unavailable' : 'disconnected' }
  }
}
