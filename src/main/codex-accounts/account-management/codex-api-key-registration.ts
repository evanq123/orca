import { normalizeCodexRuntimeSelection } from './runtime-selection'
import { billingSpend, disconnectBilling, manageBilling } from '../billing/codex-billing'
import { replaceCodexAuth } from '../../codex/structured/launch/codex-auth-epoch'
import { checkedApiKey, writeApiKey } from '../credentials/codex-api-key'
import type {
  CodexApiKeyUpdate,
  CodexBillingRequest,
  CodexManagedAccount,
  CodexRateLimitAccountsState
} from '../../../shared/agent-accounts/managed-account-types'
import type {
  CodexAccountRegistration,
  CodexAccountRegistrationDependencies
} from './codex-account-registration'

export async function saveCodexApiKey(
  dependencies: CodexAccountRegistrationDependencies,
  add: CodexAccountRegistration['add'],
  update: CodexApiKeyUpdate,
  migrate = false
): Promise<CodexRateLimitAccountsState> {
  const key = checkedApiKey(update.key)
  if (!update.accountId) {
    return add({ runtime: 'host' }, async (home) => writeApiKey(home, key), {
      migrate
    })
  }
  const account = dependencies.selection.requireAccount(update.accountId)
  if (account.authKind !== 'api-key' || account.managedHomeRuntime !== 'host') {
    throw new Error('Choose a saved OpenAI API key.')
  }
  const home = await dependencies.managedHomePaths.assert(account.managedHomePath, account.id)
  await disconnectBilling(account.id)
  await replaceCodexAuth(home, async () => writeApiKey(home, key))
  const now = Date.now()
  dependencies.selection.saveSettings({
    codexManagedAccounts: dependencies.store.getSettings().codexManagedAccounts.map((row) =>
      row.id === account.id
        ? {
            ...row,
            updatedAt: now,
            lastAuthenticatedAt: now,
            signedOutAt: undefined
          }
        : row
    )
  })
  dependencies.runtimeHome.clearLastWrittenAuthJson(account.id)
  await dependencies.onAccountReauthenticated?.({ accountId: account.id, codexHome: home })
  refreshApiUsage(dependencies.rateLimits, account.id)
  return dependencies.selection.snapshot()
}

function refreshApiUsage(
  rateLimits: CodexAccountRegistrationDependencies['rateLimits'],
  id: string
) {
  rateLimits.evictInactiveCodexCache(id)
  void rateLimits
    .refreshForCodexAccountChange(undefined, { runtime: 'host' })
    .catch(() => console.warn('[codex-accounts] Could not refresh API usage.'))
}

export function billingActions(
  {
    selection,
    managedHomePaths,
    rateLimits,
    store
  }: Pick<
    CodexAccountRegistrationDependencies,
    'selection' | 'managedHomePaths' | 'rateLimits' | 'store'
  >,
  serialize: <T>(action: () => Promise<T>) => Promise<T>
) {
  return (request: CodexBillingRequest) =>
    serialize(async () => {
      const account = selection.requireAccount(request.accountId)
      if (account.authKind !== 'api-key' || account.managedHomeRuntime !== 'host') {
        throw new Error('Choose a saved OpenAI API key.')
      }
      const home =
        request.action === 'disconnect'
          ? ''
          : await managedHomePaths.assert(account.managedHomePath, account.id)
      const result = await manageBilling(request, home)
      if (request.action !== 'status' || result.storage !== 'off') {
        const selected = normalizeCodexRuntimeSelection(store.getSettings()).host === account.id
        rateLimits.publishCodexBilling(account.id, selected, billingSpend(result))
      }
      return result
    })
}

// Legacy clients use the email field as the default row label. A key has no email.
export function apiKeyIdentity(accounts: CodexManagedAccount[]) {
  const labels = new Set(accounts.map((a) => a.email))
  let label = 'OpenAI API key'
  for (let i = 2; labels.has(label); i++) {
    label = `OpenAI API key ${i}`
  }
  return { email: label, providerAccountId: null, workspaceAccountId: null, workspaceLabel: null }
}

export function persistImportedKey(
  dependencies: CodexAccountRegistrationDependencies,
  account: CodexManagedAccount
) {
  const settings = dependencies.store.getSettings()
  // Consume the old launcher flag in the same write so removing the account stays permanent.
  const agentCmdOverrides = { ...settings.agentCmdOverrides }
  delete agentCmdOverrides['codex-api-cli']
  dependencies.selection.saveSettings({
    codexManagedAccounts: [...settings.codexManagedAccounts, account],
    agentCmdOverrides
  })
}
