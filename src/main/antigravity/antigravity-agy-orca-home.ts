// Chats on any method but a Google account run agy in a home Orca owns (`--gemini-dir`), whose
// settings.json picks the method, so the person's own ~/.gemini login and settings stay untouched.

import { basename, join } from 'node:path'
import type { AntigravityChatAuthConfig } from '../../shared/agent-accounts/antigravity/antigravity-chat-auth-config'
import { resolveAntigravityChatAuthConfig } from '../../shared/agent-accounts/antigravity/antigravity-chat-auth-config'
import {
  ANTIGRAVITY_API_KEY_MISSING,
  ANTIGRAVITY_API_KEY_UNREADABLE,
  ANTIGRAVITY_CLOUD_PROJECT_MISSING
} from '../../shared/agent-accounts/antigravity/antigravity-launch-messages'
import {
  isLegacyAgentSessionAccountHome,
  type AgentSessionAccountHome
} from '../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { ANTIGRAVITY_ACP_HOME } from '../../shared/agent-session/lifecycle/provider-handles/antigravity-session-origin'
import { hostFolderAccountBinding, type AcpAccountBinding } from '../acp/launch/acp-account-binding'
import { AcpListingRefused } from '../acp/discovery/acp-listing-refused'
import { AgentSessionAcquisitionRefusal } from '../native-chat/agent-session-wire/providers/structured-agent-session-adapter-errors'
import {
  providerDiagnostic,
  withProviderDiagnostic
} from '../../shared/agent-session/failures/agent-session-failure'
import { errorMessage } from '../../shared/errors/error-message'
import { hasAntigravityChatApiKey } from './antigravity-chat-api-key-store'
import { envHasGeminiApiKey } from './antigravity-chat-credential'
import { ANTIGRAVITY_CHAT_HOME_FOLDER } from './antigravity-chat-home'
import { AntigravitySignInSentence, writeAntigravityChatSettings } from './antigravity-chat-account'
import { resolveAgentPlatformProject } from './antigravity-agent-platform-project'
import {
  AGY_HOME_SKILL_FOLDERS,
  antigravityUserHome,
  copyAntigravityUserRules,
  linkAntigravityUserSkills
} from './antigravity-chat-user-skills'
import { copyAntigravityUserHooks } from './antigravity-chat-user-hooks'

/** Under Orca's data folder: new chats on any method but a Google account run here. */
export const ANTIGRAVITY_AGY_CHAT_HOME_FOLDER = 'antigravity-api-v2'
const VARIABLE = 'GEMINI_HOME'
const ORCA_HOME_FOLDERS = [
  'antigravity-agy-chat',
  ANTIGRAVITY_AGY_CHAT_HOME_FOLDER,
  ANTIGRAVITY_CHAT_HOME_FOLDER
]

export function antigravityAgyOrcaAccountHome(stateDirectory: string): AgentSessionAccountHome {
  return { variable: VARIABLE, path: join(stateDirectory, ANTIGRAVITY_AGY_CHAT_HOME_FOLDER) }
}

/** The Orca home `home` is: this one, or the one Orca's retired server kept its chats in, which
 *  agy reads in place. */
export function antigravityOrcaHomeFolder(home: AgentSessionAccountHome): string | null {
  if (!isLegacyAgentSessionAccountHome(home) || home.variable !== VARIABLE) {
    return null
  }
  const name = home.path.split(/[\\/]+/).findLast(Boolean)
  return name && ORCA_HOME_FOLDERS.includes(name) ? name : null
}

export function isAntigravityAgyOrcaAccountHome(home: AgentSessionAccountHome): boolean {
  return antigravityOrcaHomeFolder(home) !== null
}

/** Points agy at the home instead of ~/.gemini; it reads settings.json from the app data folder. */
export function agyOrcaHomeArgs(home: AgentSessionAccountHome): string[] {
  return isLegacyAgentSessionAccountHome(home)
    ? ['--gemini-dir', home.path, '--app-data-dir', ANTIGRAVITY_ACP_HOME]
    : []
}

// Sign in opens Settings, where the method and key are.
function refusal(text: string, purpose: 'chat' | 'listing'): Error {
  if (purpose === 'listing') {
    return new AcpListingRefused(text)
  }
  const refused = new AgentSessionAcquisitionRefusal(text, 'notSignedIn', 'managed')
  const detail = providerDiagnostic(text, 'person')
  return detail ? withProviderDiagnostic(refused, detail) : refused
}

async function missingKey(): Promise<string> {
  return (await hasAntigravityChatApiKey())
    ? ANTIGRAVITY_API_KEY_UNREADABLE
    : ANTIGRAVITY_API_KEY_MISSING
}

/** Validates credentials for a saved API-key or Agent Platform override on agy's own home. */
export async function prepareAntigravityOverrideAuth(
  env: Readonly<Record<string, string>>,
  auth: AntigravityChatAuthConfig,
  purpose: 'chat' | 'listing' = 'chat'
): Promise<void> {
  if (auth.method === 'gemini-api-key' && !envHasGeminiApiKey(env)) {
    throw refusal(await missingKey(), purpose)
  }
  if (auth.method === 'agent-platform') {
    const { project } = await resolveAgentPlatformProject(auth, env)
    if (!project) {
      throw purpose === 'listing'
        ? new AcpListingRefused(ANTIGRAVITY_CLOUD_PROJECT_MISSING)
        : new AntigravitySignInSentence(ANTIGRAVITY_CLOUD_PROJECT_MISSING)
    }
  }
}

/** Wraps credential-boundary errors as `AcpListingRefused` during model/command discovery so a
 *  listing never proceeds on stale settings, gateway config, or OAuth tokens. */
function failListingBoundary(purpose: 'chat' | 'listing', error: unknown): never {
  if (purpose === 'listing' && !(error instanceof AcpListingRefused)) {
    const message = errorMessage(error)
    throw new AcpListingRefused(
      `Antigravity account files could not be prepared for listing: ${message}`,
      { cause: error }
    )
  }
  throw error
}

/** An Orca home's binding: before every start or listing, settings.json for the saved method and
 *  that method's credential. A key chat without a key is refused: agy would fall back to its own
 *  saved login. A Google method uses agy's login; gcloud's ADC is agy's to find. */
function orcaHomeAccount(folderName: string, role: 'chat' | 'naming' = 'chat'): AcpAccountBinding {
  const folder = hostFolderAccountBinding(VARIABLE, folderName, [ANTIGRAVITY_ACP_HOME])
  return {
    ...folder,
    prepare: async (env, config, assertCurrent, purpose = 'chat') => {
      const auth = resolveAntigravityChatAuthConfig(config)
      const home = env[VARIABLE]
      if (!home) {
        throw new Error(`${VARIABLE} is not set`)
      }
      // Only the final launch env counts: a saved key that didn't decrypt into it leaves agy keyless.
      if (auth.method === 'gemini-api-key' && !envHasGeminiApiKey(env)) {
        throw refusal(await missingKey(), purpose)
      }

      const user = antigravityUserHome(env)
      if (
        folderName !== ANTIGRAVITY_AGY_CHAT_HOME_FOLDER ||
        auth.method === 'oauth-personal' ||
        auth.method === 'oauth-business'
      ) {
        throw refusal(
          'This older isolated session cannot be opened safely. The transcript is preserved. Start a new chat.',
          purpose
        )
      }
      await folder.prepare?.(env)
      await prepareAntigravityOverrideAuth(env, auth, purpose)
      if (role === 'chat') {
        await linkAntigravityUserSkills(home, user, process.platform, AGY_HOME_SKILL_FOLDERS)
        // agy reads the user's rules from its home, as from ~/.gemini.
        await copyAntigravityUserRules(home, user)
        if (purpose !== 'listing') {
          await copyAntigravityUserHooks(home, user, assertCurrent)
        }
      }
      try {
        await writeAntigravityChatSettings(home, auth, env, assertCurrent)
      } catch (error) {
        assertCurrent?.()
        failListingBoundary(purpose, error)
      }
      return undefined
    }
  }
}

export const antigravityAgyOrcaAccount = orcaHomeAccount(ANTIGRAVITY_AGY_CHAT_HOME_FOLDER)

/** Chats Orca's retired server started; agy resumes them in place. */
export const antigravityLegacyOrcaAccount = orcaHomeAccount(ANTIGRAVITY_CHAT_HOME_FOLDER)

export function antigravityAgyNamingAccount(
  home: string,
  _chatAppDataDir: string
): AcpAccountBinding {
  const account = orcaHomeAccount(basename(home), 'naming')
  return {
    ...account,
    resolve: async () => ({ variable: VARIABLE, path: home })
  }
}
