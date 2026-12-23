import type {
  AntigravityAccountUsage,
  ProviderRateLimits,
  RateLimitRuntimeTarget
} from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import {
  readAntigravityUsageSnapshot,
  recordAntigravityUsageReading,
  seedAntigravityCachedUsage,
  type AntigravityUsageLoginToken,
  type AntigravityUsageRecordResult,
  type AntigravityUsageSnapshot
} from '../../../antigravity/native-account-usage-reading'
import {
  readInactiveAntigravityAccounts,
  recordInactiveAntigravityUsageReadings,
  type InactiveAntigravityCandidatesSnapshot,
  type InactiveAntigravityUsageRecordInput
} from '../../../antigravity/native-account-inactive-usage'
import type { AntigravityAccountService } from '../../../antigravity/native-account-service'

export type AntigravityRecorderSnapshot = AntigravityUsageSnapshot & {
  readDirect?: (usageTarget?: RateLimitRuntimeTarget) => Promise<{
    login: AntigravityUsageLoginToken | null
    recorder: AntigravityAccountUsageRecorder
  } | null>
}

export type AntigravityAccountUsageRecorder = {
  readSnapshot(
    target: RateLimitRuntimeTarget,
    signal?: AbortSignal
  ): Promise<AntigravityRecorderSnapshot>
  finish(
    target: RateLimitRuntimeTarget,
    before: AntigravityUsageLoginToken,
    limits: ProviderRateLimits,
    signal?: AbortSignal
  ): Promise<AntigravityUsageRecordResult | null>
  seedCachedUsage(
    target: RateLimitRuntimeTarget,
    accountId: string,
    limits: ProviderRateLimits
  ): Promise<AntigravityAccountUsage[]>
  readInactiveCandidates?(
    target: RateLimitRuntimeTarget,
    signal?: AbortSignal
  ): Promise<InactiveAntigravityCandidatesSnapshot>
  recordInactiveReadings?(
    target: RateLimitRuntimeTarget,
    inputs: readonly InactiveAntigravityUsageRecordInput[]
  ): Promise<AntigravityAccountUsage[] | null>
}

export function createAntigravityAccountUsageRecorderForService(
  service: AntigravityAccountService
): AntigravityAccountUsageRecorder {
  return {
    readSnapshot: async (target, signal) =>
      (await service.runPromptFreeUsageOp(
        (deps, persistVerified) =>
          readAntigravityUsageSnapshot(deps, target, persistVerified, signal),
        'parallel',
        signal
      )) ?? { accounts: [], login: null },
    finish: async (target, before, limits, signal) =>
      // Never block usage completion behind an unanswered Keychain prompt; null preserves existing accounts.
      (await service.runPromptFreeUsageOp(
        (deps) => recordAntigravityUsageReading(deps, target, before, limits, signal),
        'skip',
        signal
      )) ?? null,
    seedCachedUsage: async (target, accountId, limits) =>
      (await service.runPromptFreeUsageOp(
        (deps) => seedAntigravityCachedUsage(deps, target, accountId, limits),
        'skip'
      )) ?? [],
    readInactiveCandidates: async (target, signal) =>
      (await service.runPromptFreeUsageOp(
        (deps) => readInactiveAntigravityAccounts(deps, target, signal),
        'parallel',
        signal
      )) ?? { activeAccountId: null, selectedAccountId: null, hasActiveLogin: false, accounts: [] },
    recordInactiveReadings: async (target, inputs) =>
      (await service.runPromptFreeUsageOp(
        (deps) => recordInactiveAntigravityUsageReadings(deps, target, inputs),
        'skip'
      )) ?? null
  }
}

export function createAntigravityAccountUsageRecorder(): AntigravityAccountUsageRecorder {
  return {
    readSnapshot: async () => ({ accounts: [], login: null }),
    finish: async () => null,
    seedCachedUsage: async () => []
  }
}
