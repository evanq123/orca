import type {
  ProviderApiSpend,
  ProviderRateLimits
} from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import {
  formatApiSpend,
  type ApiSpendDisplay
} from '../../../../../shared/agent-usage/display/api-spend-format'
import { formatContextTokenCount } from '../../../../../shared/native-chat/native-chat-context-usage-summary'
import type { UsagePercentageDisplay } from '../../../../../shared/agent-usage/display/usage-percentage-display'
import { getProviderDisplayName } from '../../../../../shared/agent-usage/display/usage-provider-windows'
import type { Translate } from '@/i18n/use-translate'
import type { StatusBarUsageSection } from '../composition/status-bar-usage-sections'
import { formatUsagePercentageLabel } from './usage-percentage-label'
import { formatBalanceOnlyLabel } from './format-compact-extra-usage'

/**
 * What a compact chip stands for, named in full: "Claude Fable 96% used", "Cursor Models 64% used".
 * Why the caller passes the headline: chips already derived it, so the title must not re-derive it.
 */
export function formatUsageChipTitle(
  p: ProviderRateLimits,
  headline: StatusBarUsageSection | undefined,
  display: UsagePercentageDisplay,
  t: Translate
): string {
  const providerName = getProviderDisplayName(p.provider)
  if (!headline) {
    const balance = formatBalanceOnlyLabel(p, t)
    return balance ? `${providerName} ${balance}` : providerName
  }
  const name = headline.label
  const subject =
    !name || name.startsWith(providerName) ? name || providerName : `${providerName} ${name}`
  return `${subject} ${formatUsagePercentageLabel(headline.window.usedPercent, display, t)}`
}

/** OpenCode's spend covers every provider it bills, not only Go, so it drops "Go". */
export function getUsageRowProviderName(p: ProviderRateLimits): string {
  return p.provider === 'opencode-go' && p.apiSpend
    ? 'OpenCode'
    : getProviderDisplayName(p.provider)
}

/** The muted label after an API-key chip's amount; the narrow bar keeps only "tok" for tokens. */
export function formatApiSpendUnit(display: ApiSpendDisplay, t: Translate, narrow = false): string {
  if (display.billing) {
    return display.billing === 'ready' && !narrow ? t('accounts.codex.thisMonth', 'this month') : ''
  }
  if (narrow) {
    return display.tokens
      ? t('auto.components.status.bar.usageChipTitle.apiSpendTokens', 'tok')
      : ''
  }
  return display.tokens
    ? t('auto.components.status.bar.usageChipTitle.apiSpendTokensToday', 'tok today')
    : t('auto.components.status.bar.usageChipTitle.apiSpendToday', 'today')
}

/** One-line spend for rows and labels: "~$4.20 today", "1.2M tok today". */
export function formatApiSpendText(display: ApiSpendDisplay, t: Translate): string {
  if (display.billing === 'disconnected') {
    return t('accounts.codex.billingUnlinked', 'Billing unlinked')
  }
  if (display.billing === 'unavailable') {
    return t('accounts.codex.billingUnavailable', 'Billing unavailable')
  }
  if (display.billing === 'ready') {
    return t('accounts.codex.amountThisMonth', '{{amount}} this month', { amount: display.amount })
  }
  return display.tokens
    ? t('auto.components.status.bar.usageChipTitle.apiSpendTokensText', '{{amount}} tok today', {
        amount: display.amount
      })
    : t('auto.components.status.bar.usageChipTitle.apiSpendText', '{{amount}} today', {
        amount: display.amount
      })
}

export function openAiBillingDetails(
  billing: NonNullable<ProviderApiSpend['openAiBilling']>,
  t: Translate,
  locale: string | undefined
): string {
  if (billing.state === 'disconnected') {
    return t(
      'accounts.codex.setupBilling',
      'In AI Accounts → Codex, select the wallet icon to connect billing.'
    )
  }
  if (billing.state !== 'ready') {
    return t(
      'accounts.codex.retryBilling',
      'Could not read OpenAI costs. Select the wallet icon in AI Accounts → Codex to refresh.'
    )
  }
  const limit = billing.blocking
    ? t('accounts.codex.blocked', 'OpenAI is blocking requests at the key limit.')
    : billing.capUsd === null
      ? t('accounts.codex.noKeyCap', 'No hard limit on this key.')
      : t('accounts.codex.keyCap', 'Monthly hard limit for this key.')
  const synced = t(
    'accounts.codex.monthSync',
    'OpenAI · UTC month · Synced {{time}}. Recent costs may be delayed.',
    {
      time: new Date(billing.updatedAt).toLocaleString(locale, {
        dateStyle: 'short',
        timeStyle: 'short'
      })
    }
  )
  return `${limit} ${synced}`
}

/** Hover for an API-key chip: who bills it, today's estimate and tokens, and why it is an estimate. */
export function formatApiSpendChipTitle(
  p: ProviderRateLimits,
  spend: ProviderApiSpend,
  t: Translate,
  locale: string
): string {
  const providerName = getUsageRowProviderName(p)
  const display = formatApiSpend(spend, locale)
  const heading = t('auto.components.status.bar.usageChipTitle.apiKey', '{{provider}} · API key', {
    provider: providerName
  })
  if (spend.openAiBilling) {
    return [
      heading,
      formatApiSpendText(display, t),
      openAiBillingDetails(spend.openAiBilling, t, locale)
    ].join('\n')
  }
  if (display.idle) {
    return [
      heading,
      t('auto.components.status.bar.usageChipTitle.noUsageToday', 'Today: no usage yet')
    ].join('\n')
  }
  const tokens = t('auto.components.status.bar.usageChipTitle.tokens', '{{tokens}} tokens', {
    tokens: formatContextTokenCount(spend.tokens)
  })
  const today = (value: string): string =>
    t('auto.components.status.bar.usageChipTitle.todayHere', 'Today on this machine: {{value}}', {
      value
    })
  if (display.tokens) {
    return [
      heading,
      today(tokens),
      spend.pricesKnown
        ? t(
            'auto.components.status.bar.usageChipTitle.noListPrice',
            'Cost unknown: no list price for this model'
          )
        : t(
            'auto.components.status.bar.usageChipTitle.logsHaveNoPrices',
            'Cost unknown: {{provider}} logs have no prices',
            { provider: providerName }
          )
    ].join('\n')
  }
  return [
    heading,
    today(`${display.amount} · ${tokens}`),
    spend.partlyUnpriced
      ? t(
          'auto.components.status.bar.usageChipTitle.partlyPriced',
          'Estimated at API list prices. Some models have no price, so the real cost is higher.'
        )
      : t('auto.components.status.bar.usageChipTitle.listPrices', 'Estimated at API list prices')
  ].join('\n')
}
