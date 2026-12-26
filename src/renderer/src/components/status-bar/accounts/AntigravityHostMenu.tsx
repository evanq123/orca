import { translate } from '@/i18n/i18n'
import { useResetCountdownClock } from '../usage/useResetCountdownClock'
import { useState, type ReactNode } from 'react'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { appStoreActions } from '@/store/actions'
import { useAntigravityChatAuth } from '../../provider-accounts/use-antigravity-chat-auth'
import { useAntigravityHostMethods } from '../../provider-accounts/antigravity-host-methods'
import { antigravityChatBillingSource } from '../../provider-accounts/antigravity-chat-billing-words'
import { ACCOUNTS_SECTION_IDS } from '../../settings/accounts/accounts-search'
import { AccountSwitchList } from './AccountSwitchList'
import { AccountSwitchRowItem } from './AccountSwitchRowItem'
import { AccountUsageGauge } from './AccountUsageGauge'
import { ProviderDetailsMenu } from '../usage/ProviderDetailsMenu'
import { GeminiBudgetStatus, monthlyBudgetLabel } from '../usage/GeminiBudgetStatus'
import { formatTimeAgo } from '../usage/provider-usage-labels'
import { useTranslate } from '@/i18n/use-translate'
import type { BudgetView, GoogleQuota } from '../../../../../shared/agent-usage/gemini-budget'
import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'

const local = { kind: 'local' } as const
function cachedLimits(quota: GoogleQuota, now: number): ProviderRateLimits {
  return {
    provider: 'antigravity',
    session: null,
    weekly: null,
    status: 'ok',
    updatedAt: quota.checked,
    error: null,
    buckets: quota.windows
      .filter((w) => !w.reset || w.reset > now)
      .map((w) => ({
        name: w.name,
        usedPercent: w.used,
        resetsAt: w.reset,
        resetDescription: null,
        windowMinutes: 0
      }))
  }
}
export function AntigravityHostMenu({
  antigravity,
  budget,
  asSubmenu,
  triggerContent
}: {
  antigravity: ProviderRateLimits
  budget?: BudgetView
  asSubmenu?: boolean
  triggerContent?: ReactNode
}) {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const auth = useAntigravityChatAuth(local, open, () => {})
  const host = useAntigravityHostMethods(auth)
  const billed = antigravity.usageMetadata?.chatBilledMethod
  const keyActive = auth.config ? host.keyActive : billed === 'gemini-api-key'
  const report = budget && budget.status !== 'off' ? budget : undefined
  const live = !keyActive && !billed && antigravity.status === 'ok' ? antigravity : undefined
  const quota = budget?.quota
  const now = useResetCountdownClock(quota?.windows.map((w) => w.reset) ?? [], open)
  const reading = live ?? (quota ? cachedLimits(quota, now) : undefined)
  const displayReading: ProviderRateLimits =
    keyActive && !billed
      ? {
          ...antigravity,
          session: null,
          weekly: null,
          buckets: undefined,
          usageMetadata: { chatBilledMethod: 'gemini-api-key' }
        }
      : antigravity
  const label = keyActive
    ? translate('fork.AntigravityHostMenu.88774da5d4', 'Gemini API key')
    : (host.current ?? antigravityChatBillingSource(billed, t)?.name ?? 'Google account')
  const manage = () => {
    setOpen(false)
    appStoreActions.openSettingsTarget({
      pane: 'accounts',
      repoId: null,
      sectionId: ACCOUNTS_SECTION_IDS.antigravity,
      hostScope: local
    })
    appStoreActions.openSettingsPage()
  }
  const busy = auth.pending || !auth.config
  return (
    <ProviderDetailsMenu
      provider={displayReading}
      asSubmenu={asSubmenu}
      triggerContent={triggerContent}
      ariaLabel={translate(
        'fork.AntigravityHostMenu.bf0757d213',
        'Open Antigravity details and account switcher'
      )}
      variant="account"
      accountLabel={label}
      accountStatus={
        keyActive && report ? (
          <GeminiBudgetStatus view={{ ...report, quota: undefined }} embedded />
        ) : undefined
      }
      panelFooter={
        host.failure || auth.error ? (
          <p role="alert" className="text-destructive">
            {host.failure || auth.error}
          </p>
        ) : undefined
      }
      open={open}
      onOpenChange={setOpen}
    >
      {(host.signedIn || host.hasKey || keyActive) && (
        <AccountSwitchList heading="Accounts">
          {host.signedIn && (
            <AccountSwitchRowItem
              label={host.googleLabel}
              title={
                !live && quota
                  ? [
                      host.googleLabel,
                      'Cached on this host',
                      ...quota.windows.map(
                        (w) =>
                          `${w.name} · ${w.reset && w.reset <= now ? 'Reset passed' : `${Math.round(100 - w.used)}% left`}`
                      )
                    ].join('\n')
                  : host.googleLabel
              }
              active={host.googleActive}
              detail={
                !live && quota ? `Host cache · ${formatTimeAgo(quota.checked, t)}` : undefined
              }
              disabled={busy || host.googleActive}
              onSelect={(event) => {
                event.preventDefault()
                void host.select('oauth-personal')
              }}
            >
              {reading?.buckets?.length ? (
                <AccountUsageGauge limits={reading} isFetching={false} />
              ) : null}
            </AccountSwitchRowItem>
          )}
          {(host.hasKey || keyActive) && (
            <AccountSwitchRowItem
              label={translate('fork.AntigravityHostMenu.88774da5d4', 'Gemini API key')}
              active={keyActive}
              disabled={busy || keyActive}
              onSelect={(event) => {
                event.preventDefault()
                void host.select('gemini-api-key')
              }}
            >
              <span className="block text-right text-muted-foreground tabular-nums">
                {report
                  ? monthlyBudgetLabel(report)
                  : translate('fork.AntigravityHostMenu.9cda885bb3', 'Pay per use')}
              </span>
            </AccountSwitchRowItem>
          )}
        </AccountSwitchList>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={manage}>
        {translate('fork.AntigravityHostMenu.0933259b8d', 'Manage Accounts…')}
      </DropdownMenuItem>
    </ProviderDetailsMenu>
  )
}
