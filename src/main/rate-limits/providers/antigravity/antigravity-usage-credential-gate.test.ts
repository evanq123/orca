import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { readQuota } from '../../../gemini-budget/quota'
import { reconcileAgyLoginWatchAfterInAppSignIn } from '../../../antigravity/agy-login-change-watch'
import { fetchAntigravityRateLimits } from './antigravity-usage-fetcher'
import {
  checkWslAntigravityUsageCredentials,
  checkHostAntigravityUsageCredentials
} from './antigravity-usage-credential-gate'
import { hostProbe, okUsageEnvelope } from './antigravity-usage-fetcher.test-fixture'
import {
  startInactiveAntigravityFetch,
  type InactiveAntigravityQueueHost
} from '../../service/service-inactive-antigravity'
import { buildAntigravityHostProbeEnv } from './antigravity-usage-host-program'

let profile = ''
vi.mock('../../../orca-profiles/profile-storage-paths', () => ({
  getProfileUserDataPath: () => profile
}))
afterEach(async () => {
  if (profile) {
    await rm(profile, { recursive: true, force: true })
  }
  profile = ''
})
const host = { runtime: 'host' as const, wslDistro: null }
it('does not start a credentials subprocess or touch the guest filesystem on preflight', async () => {
  const runWsl = vi.fn()
  const options = { now: Date.now, distro: 'Ubuntu', wslLabel: 'Ubuntu', runWsl }
  expect(await checkWslAntigravityUsageCredentials(options)).toBeNull()
  expect(
    (await checkWslAntigravityUsageCredentials({ ...options, signal: AbortSignal.abort() }))?.status
  ).not.toBe('ok')
  expect(runWsl).not.toHaveBeenCalled()
  const onSlot = vi.fn()
  expect(
    await checkHostAntigravityUsageCredentials({
      homePath: '/unused',
      env: {},
      platform: 'linux',
      onSlot,
      now: Date.now
    })
  ).toBeNull()
  expect(onSlot).not.toHaveBeenCalled()
})
it.each([true, false])(
  'disables inactive requests before even looking up the vault, force %s',
  async (force) => {
    const unsupported = new Proxy({} as InactiveAntigravityQueueHost, {
      get() {
        throw new Error('unexpected host access')
      }
    })
    await expect(startInactiveAntigravityFetch(unsupported, force)).resolves.toBeUndefined()
  }
)
it.each(['linux', 'darwin', 'win32'] as const)(
  'keeps login storage under CLI control on %s',
  (platform) => {
    const env = buildAntigravityHostProbeEnv(
      {
        AGY_CLI_FORCE_FILE_TOKEN_STORAGE: '1',
        AGY_CLI_TOKEN_SEEDED: '1',
        AGY_UNIFIED_LOGIN: '0',
        JETSKI_OAUTH_TOKEN: 'private',
        GEMINI_API_KEY: 'private',
        GOOGLE_APPLICATION_CREDENTIALS: 'private',
        AGY_ACCOUNT: 'private',
        HOME: '/test'
      },
      platform
    )
    expect(env.HOME).toBe('/test')
    expect(env.AGY_CLI_DISABLE_AUTO_UPDATE).toBe('true')
    expect(Object.values(env)).not.toContain('private')
    expect(env.AGY_CLI_FORCE_FILE_TOKEN_STORAGE).toBeUndefined()
    expect(env.AGY_CLI_TOKEN_SEEDED).toBeUndefined()
    expect(env.AGY_UNIFIED_LOGIN).toBeUndefined()
  }
)
it('persists only successful CLI quota and discards in-flight results when sign-in changes', async () => {
  profile = await mkdtemp(join(tmpdir(), 'orca-active-'))
  const probe = vi.fn()
  const fetch = async (changing: boolean) =>
    fetchAntigravityRateLimits({
      ...hostProbe,
      cacheActiveReading: true,
      checkCredentialPresence: probe,
      resolveCommand: async () => '/usr/bin/agy',
      runCommand: async (spec) => {
        const version = spec.args?.[0] === '--version'
        if (!version && changing) {
          await reconcileAgyLoginWatchAfterInAppSignIn()
        }
        return {
          code: 0,
          stdout: version ? '1.6.2' : okUsageEnvelope(0.7),
          stderr: '',
          signal: null,
          timedOut: false
        }
      }
    })
  expect((await fetch(true)).status).not.toBe('ok')
  expect(await readQuota(host)).toBeUndefined()
  expect((await fetch(false)).status).toBe('ok')
  const cached = await readQuota(host)
  expect(cached?.checked).toBe(hostProbe.now())
  expect(cached?.windows[0].used).toBeCloseTo(30)
  expect(probe).not.toHaveBeenCalled()
})
