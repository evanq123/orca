import { useState } from 'react'
import { appStoreActions } from '@/store/actions'
import type { AntigravityChatAuth } from './use-antigravity-chat-auth'

export function useAntigravityHostMethods(auth: AntigravityChatAuth) {
  const [failure, setFailure] = useState<string>()
  const { config, detection, gateway } = auth
  const google = detection?.googleSignIn
  const signedIn = Boolean(google?.personal || gateway)
  const googleLabel = gateway ? 'Configured gateway' : (google?.email ?? 'Google account')
  const keyActive = config?.method === 'gemini-api-key'
  const googleActive = config?.method === 'oauth-personal'
  const hasKey = Boolean(detection?.apiKey.available || keyActive)
  const other = config && !keyActive && !googleActive
  const select = async (method: 'oauth-personal' | 'gemini-api-key') => {
    if (!config || auth.pending || auth.editing || method === config.method) {
      return
    }
    setFailure(undefined)
    try {
      const saved = config.method === 'oauth-business' ? {} : config
      if (await auth.save({ ...saved, method })) {
        void appStoreActions.refreshProviderUsage('antigravity').catch(() => {})
      }
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Could not switch Antigravity accounts.')
    }
  }
  return {
    googleLabel,
    signedIn,
    keyActive,
    googleActive,
    hasKey,
    select,
    failure,
    count: Number(signedIn) + Number(hasKey) + Number(Boolean(other)),
    current: keyActive ? 'Gemini API key' : googleActive && signedIn ? googleLabel : undefined
  }
}
