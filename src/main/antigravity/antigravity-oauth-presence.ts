// agy ≥ 1.6.3 requires ACP authenticate before session/new. oauth-personal starts an interactive
// login when no stored credential exists, so launches only authenticate after `agy login --status`
// reports a signed-in Google account. The answer is cached briefly so model-picker probes do not
// spawn agy on every open.

import { agyCredentialPresence } from './agy-credential-presence'
import { savedChatAuthIsPersonal } from './antigravity-chat-auth-method'
import { antigravityUserHome } from './antigravity-chat-user-skills'
import type { AntigravityChatAuthConfig } from '../../shared/agent-accounts/antigravity/antigravity-chat-auth-config'

const PRESENCE_TTL_MS = 10_000

type CacheEntry = { present: boolean; until: number }

const cache = new Map<string, CacheEntry>()
const inflight = new Map<string, Promise<boolean>>()

const cacheKey = (homePath: string, env: Readonly<Record<string, string>>): string =>
  `${homePath}\0${env.PATH ?? ''}`

/** Drop cached `agy login --status` answers after a login, logout, or account switch. */
export function forgetAntigravityOauthPresence(): void {
  cache.clear()
  inflight.clear()
}

/** True only when agy reports a stored Google login. Absent, locked, and probe failures are false. */
export async function antigravityOauthCredentialPresent(
  homePath: string,
  env: Readonly<Record<string, string>>,
  now: () => number = Date.now
): Promise<boolean> {
  const key = cacheKey(homePath, env)
  const cached = cache.get(key)
  if (cached && cached.until > now()) {
    return cached.present
  }
  const pending = inflight.get(key)
  if (pending) {
    return pending
  }
  const work = agyCredentialPresence(homePath, { env })
    .then((presence) => {
      const present = presence === 'present'
      cache.set(key, { present, until: now() + PRESENCE_TTL_MS })
      return present
    })
    .finally(() => {
      inflight.delete(key)
    })
  inflight.set(key, work)
  return work
}

/** `oauthPresent` for ACP `authMethod`. Undefined when this launch is not personal Google auth. */
export async function antigravityLaunchOauthPresent(
  agent: string,
  auth: AntigravityChatAuthConfig | undefined,
  env: Readonly<Record<string, string>>
): Promise<boolean | undefined> {
  if (agent !== 'antigravity') {
    return undefined
  }
  // A missing saved method is personal Google, matching `savedChatAuthMethod`.
  if (auth !== undefined && !savedChatAuthIsPersonal(auth)) {
    return undefined
  }
  return antigravityOauthCredentialPresent(antigravityUserHome(env), env)
}
