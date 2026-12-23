import { useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { emptyCodexAccountsState } from '@/runtime/provider-accounts/observations/runtime-provider-accounts-client'
import {
  accountOwnerFor,
  wslHostDistroForTarget,
  type AccountOwner
} from '@/runtime/provider-accounts/ownership/wsl-host-account-owner'
import { useProviderAccountList } from '../../status-bar/accounts/use-provider-account-list'
import { getCodexAccountSyncKey } from '../../status-bar/accounts/provider-account-sync-key'
import { buildCodexStatusSwitchGroups } from '../../status-bar/accounts/status-bar-codex-accounts'
import {
  getCodexStatusRuntimeKey,
  type CodexStatusRuntimeTarget
} from '../../status-bar/accounts/status-bar-runtime-targets'
import { switchCodexAccount } from '../../status-bar/accounts/switch-codex-account'
import { NativeChatCodexAuthMenu } from './NativeChatCodexAuthMenu'

const EMPTY = emptyCodexAccountsState()

export function NativeChatCodexAuthChip({
  textClassName,
  environmentId
}: {
  textClassName: string
  environmentId: string | null
}) {
  const t = useTranslate()
  const [switching, setSwitching] = useState(false)
  const host: AccountOwner['target'] = environmentId
    ? { kind: 'environment', environmentId }
    : { kind: 'local' }
  const distro = useAppStoreKey('runtimeEnvironments', (environments) =>
    wslHostDistroForTarget(host, environments)
  )
  const { target: runtimeTarget } = accountOwnerFor(host, distro)
  const target: CodexStatusRuntimeTarget = { runtime: distro ? 'wsl' : 'host', wslDistro: distro }
  const syncKey = useAppStoreKey('settings', getCodexAccountSyncKey)
  const { accounts, accountsLoaded, setAccounts, loadAccounts } = useProviderAccountList(
    'codex',
    runtimeTarget,
    syncKey,
    EMPTY
  )
  if (!accountsLoaded) {
    return null
  }
  const group = buildCodexStatusSwitchGroups(accounts, target).find(
    (item) => item.key === getCodexStatusRuntimeKey(target)
  )
  if (!group) {
    return null
  }

  async function select(accountId: string | null) {
    if (switching) {
      return
    }
    setSwitching(true)
    try {
      await switchCodexAccount({
        accountId,
        target,
        runtimeTarget,
        accountState: accounts,
        setAccounts
      })
    } catch {
      toast.error(
        t(
          'accounts.codex.switchFailed',
          'Could not switch Codex accounts. Check your sign-in in AI Accounts.'
        )
      )
    } finally {
      setSwitching(false)
    }
  }

  return (
    <NativeChatCodexAuthMenu
      textClassName={textClassName}
      targets={group.targets}
      system={distro ? undefined : accounts.systemDefault}
      switching={switching}
      onSelect={select}
      onRefresh={() =>
        void loadAccounts().catch(() =>
          toast.error(t('accounts.codex.refreshFailed', 'Could not refresh Codex accounts.'))
        )
      }
      onSettings={() => {
        appStoreActions.openSettingsTarget({
          pane: 'accounts',
          repoId: null,
          sectionId: 'accounts-codex',
          hostScope: runtimeTarget,
          intent: 'native-accounts'
        })
        appStoreActions.openSettingsPage()
      }}
    />
  )
}
