import type {
  ProviderApiSpend,
  ProviderRateLimits
} from '../../../../shared/agent-usage/rate-limits/rate-limit-types'

export function codexApiKeyReading(apiSpend: ProviderApiSpend): ProviderRateLimits {
  return {
    provider: 'codex',
    session: null,
    weekly: null,
    status: 'unavailable',
    updatedAt: Date.now(),
    error: null,
    usageMetadata: { apiKeyBilling: true, failureKind: 'usage-unavailable' },
    apiSpend
  }
}
