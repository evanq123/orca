import type { ProviderApiSpend } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { formatApiSpend } from '../../../../../shared/agent-usage/display/api-spend-format'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { UsageBar } from './usage-meter'
import { formatApiSpendText, openAiBillingDetails } from './usage-chip-title'

export function CodexApiSpendStatus({ spend }: { spend: ProviderApiSpend }) {
  const locale = useIntlLocale()
  const t = useTranslate()
  const display = formatApiSpend(spend, locale)
  const billing = spend.openAiBilling
  const cap = billing?.state === 'ready' ? billing.capUsd : null
  return (
    <div className="space-y-1.5">
      <div className="font-medium tabular-nums">{formatApiSpendText(display, t)}</div>
      {cap !== null && cap > 0 && spend.costUsd !== null ? (
        <UsageBar
          display="used"
          tone="health"
          className="h-1.5 w-full"
          trackClassName="bg-foreground/10"
          usedPercent={Math.max(0, Math.min(100, (100 * spend.costUsd) / cap))}
        />
      ) : null}
      <p className="text-muted-foreground">
        {billing
          ? openAiBillingDetails(billing, t, locale)
          : t(
              'accounts.codex.localEstimate',
              'Estimated from local Codex sessions at API list prices.'
            )}
      </p>
    </div>
  )
}
