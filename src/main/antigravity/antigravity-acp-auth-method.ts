import type { AntigravityChatAuthConfig } from '../../shared/agent-accounts/antigravity/antigravity-chat-auth-config'
import {
  savedChatAuthIsPersonal,
  savedChatAuthOverridesAgyHost
} from './antigravity-chat-auth-method'

/** ACP method to authenticate before `session/new`. Google personal auth needs a confirmed login:
 *  signed-out `authenticate oauth-personal` starts an interactive flow and hangs. */
export function antigravityAcpAuthMethod(input: {
  advertised: readonly string[]
  antigravityChatAuth?: AntigravityChatAuthConfig
  oauthPresent?: boolean
}): string | undefined {
  if (savedChatAuthOverridesAgyHost(input.antigravityChatAuth)) {
    return input.antigravityChatAuth.method
  }
  if (
    savedChatAuthIsPersonal(input.antigravityChatAuth) &&
    input.oauthPresent === true &&
    input.advertised.includes('oauth-personal')
  ) {
    return 'oauth-personal'
  }
  return undefined
}
