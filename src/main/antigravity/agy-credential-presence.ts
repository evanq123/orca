import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { isKeyringFallbackActiveAt } from './native-credential-backend'
import { antigravityUsesFileStoreAsync } from './native-file-credentials'
import {
  macosCredentialTargetForSlot,
  readAntigravityMacOSCredentialPresenceDetail
} from './native-macos-credentials'
import {
  antigravityTokenFileForSlot,
  antigravityUnifiedSessionFlagPath,
  resolveActiveAntigravitySlot,
  type AntigravityCredentialSlot
} from './native-credential-slot'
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

type KeyringLockProbe = { locked: boolean; modifiedAtMs: number | null }
const keyringLockedInFlight = new Map<AntigravityCredentialSlot, Promise<KeyringLockProbe>>()

function probeMacOSKeychainLockForSlot(slot: AntigravityCredentialSlot): Promise<KeyringLockProbe> {
  const existing = keyringLockedInFlight.get(slot)
  if (existing) {
    return existing
  }
  const probe: Promise<KeyringLockProbe> = readAntigravityMacOSCredentialPresenceDetail(
    macosCredentialTargetForSlot(slot)
  )
    .then(({ presence, modifiedAtMs }) => ({
      locked: presence === 'locked' || presence === 'timeout',
      modifiedAtMs
    }))
    .catch((): KeyringLockProbe => ({ locked: false, modifiedAtMs: null }))
    .finally(() => {
      if (keyringLockedInFlight.get(slot) === probe) {
        keyringLockedInFlight.delete(slot)
      }
    })
  keyringLockedInFlight.set(slot, probe)
  return probe
}

/** A chat's agy records its timeout in its own app-data folder. Keep that deadline on macOS only
 *  while the copied file login can cover the locked keychain and the keychain item did not change. */
export async function keepAgySessionKeyringFallback(
  input: {
    userHome: string
    canonicalAppDataDir: string
    platform?: NodeJS.Platform
    isGoogleLogin: boolean
    env?: NodeJS.ProcessEnv
  },
  slotDir: string
): Promise<boolean> {
  const { userHome, canonicalAppDataDir, platform = process.platform, env = process.env } = input
  if (platform !== 'darwin' || !input.isGoogleLogin) {
    return false
  }
  const marker = await lstat(join(slotDir, KEYRING_MARKER)).catch(() => null)
  if (!marker?.isFile()) {
    return false
  }
  const now = Date.now()
  if (
    !isKeyringFallbackActiveAt(marker.mtimeMs, now) ||
    (await antigravityUsesFileStoreAsync(env, platform))
  ) {
    return false
  }
  const canonical = await lstat(join(canonicalAppDataDir, KEYRING_MARKER)).catch(() => null)
  if (
    canonical?.isFile() &&
    isKeyringFallbackActiveAt(canonical.mtimeMs, now) &&
    Math.round(canonical.mtimeMs) >= Math.round(marker.mtimeMs)
  ) {
    return false
  }
  const slot = await resolveActiveAntigravitySlot({
    userHome,
    keyringBypassed: false,
    env,
    platform
  })
  if (slot === 'unreadable') {
    return false
  }
  const flag = await lstat(
    antigravityUnifiedSessionFlagPath({ userHome, keyringBypassed: false })
  ).catch(() => null)
  if (slot === 'unified' ? !flag?.isFile() || flag.mtimeMs > marker.mtimeMs : flag !== null) {
    return false
  }
  const name = antigravityTokenFileForSlot(slot)
  const [source, copy] = await Promise.all([
    lstat(join(userHome, '.gemini', 'antigravity-cli', name)).catch(() => null),
    lstat(join(slotDir, name)).catch(() => null)
  ])
  if (!copy?.isFile() || !source?.isFile() || source.mtimeMs > marker.mtimeMs) {
    return false
  }
  const probe = await probeMacOSKeychainLockForSlot(slot)
  return probe.locked && probe.modifiedAtMs !== null && probe.modifiedAtMs + 1000 <= marker.mtimeMs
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
