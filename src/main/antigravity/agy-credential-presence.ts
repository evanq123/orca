import { join } from 'node:path'
import type { AntigravityCredentialSlot } from './native-credential-slot'
import { prepareHostAntigravityRunner } from '../rate-limits/providers/antigravity/antigravity-usage-host-program'
import { scrubAgyOrcaHomeEnvironment } from './antigravity-agy-orca-home-environment'
import { hasReachedAppVersion } from '../../shared/app-lifecycle/identity/app-version'
export type AgyCredentialPresence = 'present' | 'absent' | 'locked' | 'keyring-tool-missing'

export type AgyCredentialPresenceOptions = {
  env?: NodeJS.ProcessEnv
  /** True for chat readiness probes; false for background usage polling so a stale marker never spawns agy without a stored login. */
  trustKeyringFallbackMarker?: boolean
  /** Require a confirmed stored credential; report `keyring-tool-missing` when Linux `secret-tool` is missing and no token file exists. */
  requireConfirmedCredentials?: boolean
  /** Reports the active credential slot (and whether file storage bypassed the keyring) once readable. */
  onSlot?: (slot: AntigravityCredentialSlot, keyringBypassed: boolean) => void
  onGoogleEmail?: (email: string) => void
  signal?: AbortSignal
}
export const KEYRING_MARKER = join('cache', 'antigravity-keyring-unavailable')
export async function keepAgySessionKeyringFallback(
  _input: unknown,
  _slot: string
): Promise<boolean> {
  return false
}
export async function agyCredentialPresence(
  _homePath: string,
  options: AgyCredentialPresenceOptions = {}
): Promise<AgyCredentialPresence> {
  if (options.signal?.aborted) {
    return 'locked'
  }
  try {
    const env = { ...(options.env ?? process.env) }
    scrubAgyOrcaHomeEnvironment(env as Record<string, string>, {})
    const runner = await prepareHostAntigravityRunner('agy', {
      resolveEnvironment: async () => env,
      signal: options.signal
    })
    const version = await runner?.verifyVersion()
    if (!runner || !version?.version || !hasReachedAppVersion(version.version, '1.6.2')) {
      return 'locked'
    }
    const result = await runner.run(['login', '--status'], 5000)
    if (result.timedOut || result.signal || result.proxyError) {
      return 'locked'
    }
    if (result.code === 0) {
      const email = /^Signed in as ([\w.+-]+@[\w.-]+\.[A-Za-z]{2,}) \(Google OAuth\)\.?\s*$/m.exec(
        `${result.stdout}\n${result.stderr}`
      )?.[1]
      if (email && email.length <= 254) {
        options.onGoogleEmail?.(email)
      }
      return 'present'
    }
    return /not signed in|not logged in|no saved credentials/i.test(result.stderr + result.stdout)
      ? 'absent'
      : 'locked'
  } catch {
    return 'locked'
  }
}
