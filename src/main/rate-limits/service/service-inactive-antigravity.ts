import type {
  AntigravityAccountUsage,
  InactiveAntigravityReadStatus,
  RateLimitRuntimeTarget
} from '../../../shared/agent-usage/rate-limits/rate-limit-types'
import type { NetworkProxySettings } from '../../../shared/network/network-proxy'
import type { AntigravityAccountUsageRecorder } from '../providers/antigravity/antigravity-account-usage'
import type { fetchInactiveAntigravityAccountUsage } from '../providers/antigravity/antigravity-inactive-account-usage'
import { isWithinReadFloor, prepareInactiveRunner } from './service-inactive-antigravity-runner'

export { isWithinReadFloor, prepareInactiveRunner }

export const INACTIVE_ANTIGRAVITY_PROBE_STAGGER_MS = 1_500
export type InactiveAntigravityProbeOutcome = {
  outcome: Awaited<ReturnType<typeof fetchInactiveAntigravityAccountUsage>> | null
  finishedAt: number
}

export type InactiveAntigravityQueueHost = {
  state: {
    inFlight: Promise<void> | null
    forceQueued: boolean
    signInHolds: Map<string, string>
    lastReadAt: Map<string, number>
    readStatus: Map<string, InactiveAntigravityReadStatus>
    inFlightProbes: Map<string, Promise<InactiveAntigravityProbeOutcome>>
  }
  target: () => RateLimitRuntimeTarget
  recorder: () => AntigravityAccountUsageRecorder | null
  beginCycle: () => { controller: AbortController; signal: AbortSignal }
  finishCycle: (controller: AbortController) => void
  isEnabled: () => boolean
  isStopped: () => boolean
  isActiveLaneFetching: () => boolean
  waitForActiveLaneIdle: () => Promise<void>
  antigravityGeneration: () => number
  networkProxySettings: () => NetworkProxySettings | undefined
  publishAccounts: (accounts: AntigravityAccountUsage[], targetKey: string) => void
  publishReadStatus: () => void
}

// No credential lookup, subprocess, temporary home or quota-driven account switch.
export const canRunPass = (
  _host: InactiveAntigravityQueueHost,
  _recorder: AntigravityAccountUsageRecorder | null
): _recorder is AntigravityAccountUsageRecorder => false
export async function probeInactiveAccount(
  _host: InactiveAntigravityQueueHost,
  _account: { id: string; credentials: string },
  _runner: NonNullable<Awaited<ReturnType<typeof prepareInactiveRunner>>>,
  _signal: AbortSignal
): Promise<InactiveAntigravityProbeOutcome> {
  return { outcome: null, finishedAt: Date.now() }
}
export async function startInactiveAntigravityFetch(
  _host: InactiveAntigravityQueueHost,
  _force: boolean
): Promise<void> {}
