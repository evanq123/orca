import type {
  ProviderRateLimits,
  UsageRateLimitFailureKind
} from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import type { AgyCredentialPresence } from '../../../antigravity/agy-credential-presence'
import type {
  AntigravityCredentialSlot,
  AntigravitySlotLocation
} from '../../../antigravity/native-credential-slot'
import type { WslResult, WslSpec } from '../../../wsl/execution/wsl-runner'
import { antigravityUsageVersionGateError } from './antigravity-usage-command'

export const ANTIGRAVITY_SIGNED_OUT_REASON =
  'Antigravity usage is not available. Sign in with `agy` to report this account’s quota.'

export const ANTIGRAVITY_CANCELLED_REASON = 'Antigravity usage refresh was cancelled.'

const LOCKED_KEYRING_REASON =
  'Antigravity usage is not available while the system keyring is locked. Unlock it, then refresh usage.'

export type AntigravityCredentialPresenceCheck = (options: {
  homePath: string
  env: NodeJS.ProcessEnv
  platform: NodeJS.Platform
  onSlot?: (slot: AntigravityCredentialSlot, keyringBypassed: boolean) => void
  signal?: AbortSignal
}) => Promise<AgyCredentialPresence>

export type WslAntigravityRunner = (spec: WslSpec) => Promise<WslResult>

export type BeforeAntigravityUsageResult =
  | boolean
  | void
  | { proceed: boolean; activeSlot?: AntigravityCredentialSlot }

export type HostAntigravitySlotLocation = AntigravitySlotLocation & {
  env: NodeJS.ProcessEnv
  platform: NodeJS.Platform
}

export function gateAntigravityUsageVersion(
  detectedVersion: string | null,
  activeSlot: AntigravityCredentialSlot,
  now: number
): { ok: true; version: string } | { ok: false; limits: ProviderRateLimits } {
  if (detectedVersion === null) {
    return {
      ok: false,
      limits: antigravityUsageUnavailable(
        antigravityUsageVersionGateError(null, activeSlot),
        'usage-unavailable',
        now
      )
    }
  }
  const versionError = antigravityUsageVersionGateError(detectedVersion, activeSlot)
  if (versionError !== null) {
    return {
      ok: false,
      limits: antigravityUsageUnavailable(versionError, 'usage-unavailable', now)
    }
  }
  return { ok: true, version: detectedVersion }
}

// Check for cancellation after the active reading was scheduled.
export async function checkAntigravityBeforeUsageGate(options: {
  beforeResult: BeforeAntigravityUsageResult
  detectedVersion: string
  hostSlotLocation: HostAntigravitySlotLocation | null
  signal?: AbortSignal
  now: () => number
}): Promise<ProviderRateLimits | null> {
  const { beforeResult, signal, now } = options
  const beforeObject = beforeResult && typeof beforeResult === 'object' ? beforeResult : null
  const proceed = beforeObject ? beforeObject.proceed : beforeResult
  if (proceed === false || signal?.aborted) {
    return antigravityUsageCancelled(now())
  }
  return null
}

export function antigravityUsageUnavailable(
  message: string,
  failureKind: UsageRateLimitFailureKind,
  now: number
): ProviderRateLimits {
  return {
    provider: 'antigravity',
    session: null,
    weekly: null,
    updatedAt: now,
    error: message,
    // Report absent CLI/signed-out account as actionable unavailable guidance, not recurring refresh error (#7809,#14227).
    status: 'unavailable',
    usageMetadata: { source: 'cli', attemptedSources: ['cli'], failureKind }
  }
}

export function antigravityUsageFailed(
  message: string,
  failureKind: UsageRateLimitFailureKind,
  now: number
): ProviderRateLimits {
  return {
    provider: 'antigravity',
    session: null,
    weekly: null,
    updatedAt: now,
    error: message,
    status: 'error',
    usageMetadata: { source: 'cli', attemptedSources: ['cli'], failureKind }
  }
}

export function antigravityUsageCancelled(now: number): ProviderRateLimits {
  return antigravityUsageUnavailable(ANTIGRAVITY_CANCELLED_REASON, 'usage-unavailable', now)
}

export function antigravityKeyringLocked(now: number): ProviderRateLimits {
  return antigravityUsageUnavailable(LOCKED_KEYRING_REASON, 'keychain-unavailable', now)
}

export function antigravityUsageTimedOut(now: number): ProviderRateLimits {
  return antigravityUsageFailed(
    'Antigravity usage is not available. The Antigravity CLI did not answer in time.',
    'usage-unavailable',
    now
  )
}

export function wslLoginEnvUnavailable(wslLabel: string, now: number): ProviderRateLimits {
  return antigravityUsageFailed(
    `Antigravity usage is not available. The login environment in ${wslLabel} could not be read. Try refreshing again.`,
    'cli-unavailable',
    now
  )
}

export function antigravityUsageSignInHold(retryAtMs: number, now: number): ProviderRateLimits {
  return {
    ...antigravityUsageUnavailable(
      'Antigravity usage is not available. Sign in with `agy`, then refresh usage.',
      'missing-credentials',
      now
    ),
    usageMetadata: {
      source: 'cli',
      attemptedSources: ['cli'],
      failureKind: 'missing-credentials',
      retryAtMs
    }
  }
}

// Compatibility only. A WSL login belongs exclusively to the CLI.
export async function checkWslAntigravityUsageCredentials(options: {
  distro: string
  wslLabel: string
  runWsl: WslAntigravityRunner
  onSlot?: (slot: AntigravityCredentialSlot) => void
  signal?: AbortSignal
  now: () => number
}): Promise<ProviderRateLimits | null> {
  return options.signal?.aborted ? antigravityUsageCancelled(options.now()) : null
}

// A preflight must never read login storage. Only agy evaluates the active credential.
export async function checkHostAntigravityUsageCredentials(
  options: Parameters<AntigravityCredentialPresenceCheck>[0] & { now: () => number }
): Promise<ProviderRateLimits | null> {
  return options.signal?.aborted ? antigravityUsageCancelled(options.now()) : null
}
