import {
  markLiveCodexSessionsForRestart,
  resolveCodexRestartPromptAccountLabel
} from '@/lib/agent-session/accounts/codex/codex-session-restart'
import { selectCodexProviderAccount } from '@/runtime/provider-accounts/observations/runtime-provider-account-selection'
import { appStoreActions } from '@/store/actions'
import type { AccountOwner } from '@/runtime/provider-accounts/ownership/wsl-host-account-owner'
import type { CodexRateLimitAccountsState } from '../../../../../shared/agent-accounts/managed-account-types'
import type { CodexStatusRuntimeTarget } from './status-bar-runtime-targets'
import { getCodexStatusActiveId } from './status-bar-codex-accounts'

export async function switchCodexAccount({
  accountId,
  target,
  runtimeTarget,
  accountState,
  setAccounts
}: {
  accountId: string | null
  target: CodexStatusRuntimeTarget
  runtimeTarget: AccountOwner['target']
  accountState: CodexRateLimitAccountsState
  setAccounts: (next: CodexRateLimitAccountsState) => void
}): Promise<void> {
  const previousActiveAccountId = getCodexStatusActiveId(accountState, target)
  const next = await selectCodexProviderAccount(runtimeTarget, {
    accountId,
    runtime: target.runtime,
    wslDistro: target.wslDistro
  })
  appStoreActions.recordFeatureInteraction('codex-account-switching')
  setAccounts(next)
  // Why: remote selections live on the server; local GlobalSettings are untouched, so refetching is pure churn.
  if (runtimeTarget.kind === 'local') {
    await appStoreActions.fetchSettings()
  }
  const nextActiveAccountId = getCodexStatusActiveId(next, target)
  if (previousActiveAccountId !== nextActiveAccountId) {
    await markLiveCodexSessionsForRestart({
      previousAccountLabel: resolveCodexRestartPromptAccountLabel(
        accountState.accounts,
        previousActiveAccountId
      ),
      nextAccountLabel: resolveCodexRestartPromptAccountLabel(next.accounts, nextActiveAccountId),
      // Emails can coincide; IDs determine whether switching returns to the launch account.
      previousAccountId: previousActiveAccountId ?? null,
      nextAccountId: nextActiveAccountId ?? null,
      // Only this owner/runtime slot changed; other lanes keep their current launch accounts.
      owner: runtimeTarget,
      target,
      // Why: clearing a distro-less WSL row nulls every distro slot at once.
      clearsEveryWslDistro: accountId === null
    })
  }
}
