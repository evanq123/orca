import { useTranslate } from '@/i18n/use-translate'
import { AccountCard } from '../account-card'
import type { useAntigravityHostMethods } from '../../../provider-accounts/antigravity-host-methods'
import type { AntigravityChatAuth } from '../../../provider-accounts/use-antigravity-chat-auth'
import type { AntigravityChatSignInControls } from '../../../provider-accounts/use-antigravity-chat-sign-in'

export function AntigravityHostRows({
  host,
  chatAuth,
  signIn,
  google,
  error
}: {
  host: ReturnType<typeof useAntigravityHostMethods>
  chatAuth: AntigravityChatAuth
  signIn: AntigravityChatSignInControls
  google?: boolean
  error: string | undefined
}) {
  const t = useTranslate()

  return (
    <>
      {(host.failure || error || (!signIn.verification && signIn.alert)) && (
        <p role="alert" className="py-2 text-xs text-destructive">
          {host.failure || error || signIn.alert}
        </p>
      )}
      {!chatAuth.editing && host.signedIn && (
        <AccountCard
          title={host.googleLabel}
          accountId="oauth-personal"
          active={host.googleActive}
          iconSwitch
          detail={host.googleActive ? 'New chats and CLI' : 'Google sign-in · CLI'}
          selectDisabled={!chatAuth.config || chatAuth.pending || signIn.signingIn}
          onSelect={() => void host.select('oauth-personal')}
        />
      )}
      {!chatAuth.editing && host.hasKey && !host.keyActive && (
        <AccountCard
          title={t('fork.AntigravityHostRows.88774da5d4', 'Gemini API key')}
          accountId="gemini-api-key"
          detail={
            chatAuth.detection?.apiKey.source === 'environment'
              ? 'Environment · pay per use'
              : 'Saved · pay per use'
          }
          iconSwitch
          selectDisabled={!chatAuth.config || chatAuth.pending || signIn.signingIn}
          onSelect={() => void host.select('gemini-api-key')}
        />
      )}
      {!host.signedIn && chatAuth.detection && !chatAuth.editing && google && !signIn.signingIn && (
        <p className="py-2 text-xs text-muted-foreground">
          {t(
            'fork.AntigravityHostRows.a7342755f6',
            'No Google login detected. Use the account icon to sign in with agy.'
          )}
        </p>
      )}
    </>
  )
}
