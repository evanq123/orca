import { translate } from '@/i18n/i18n'
import { Loader2, RefreshCw, UserRoundCog, Wallet } from 'lucide-react'
import { appStoreActions } from '@/store/actions'
import { useTranslate } from '@/i18n/use-translate'
import { SettingsIconButton } from '../../form-controls/SettingsIconButton'

export function AntigravityHostActions({
  signIn,
  busy,
  signingIn,
  local,
  refresh
}: {
  signIn?: () => void
  busy: boolean
  signingIn: boolean
  local: boolean
  refresh: () => void
}) {
  const t = useTranslate()
  return (
    <div className="flex items-center gap-0.5">
      {local && signIn && (
        <SettingsIconButton
          icon={UserRoundCog}
          label={translate(
            'fork.AntigravityHostActions.a300ce5f48',
            'Sign in or change Google account'
          )}
          disabled={busy || signingIn}
          onClick={signIn}
        />
      )}
      {local && (
        <SettingsIconButton
          icon={Wallet}
          label={translate('fork.AntigravityHostActions.a81bc149df', 'Open Gemini API budget')}
          onClick={() =>
            appStoreActions.openSettingsTarget({
              pane: 'stats',
              repoId: null,
              hostScope: { kind: 'local' }
            })
          }
        />
      )}
      {busy ? (
        <span
          className="flex size-7 items-center justify-center"
          role="status"
          aria-label={translate('fork.AntigravityHostActions.66fa7e3046', 'Refreshing accounts')}
        >
          <Loader2 className="size-4 animate-spin" />
        </span>
      ) : (
        <SettingsIconButton
          icon={RefreshCw}
          label={t('accounts.antigravity.refresh', 'Refresh accounts')}
          onClick={refresh}
        />
      )}
    </div>
  )
}
