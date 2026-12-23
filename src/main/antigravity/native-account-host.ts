import { join } from 'node:path'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import type { AntigravityAccountTarget } from '../../shared/agent-accounts/antigravity/antigravity-account-types'
import { AntigravityAccountService } from './native-account-service'
import { AGY_HOST_SELECTION } from './agy-account-selection'

export function setAntigravityAccountSwitchingEnabled(_read: () => boolean): void {}

export function getAntigravityAccountVaultPath(wslDistro?: string): string {
  const root = join(getAppEnvironment().getPath('userData'), 'antigravity-accounts')
  // Each distro keeps its own saved accounts, matching its own agy login.
  return wslDistro
    ? join(root, `wsl-${encodeURIComponent(wslDistro.trim().toLowerCase())}`, 'vault')
    : join(root, 'vault')
}

// Compatibility for existing readers. Only agy owns Google logins.
async function unavailable(): Promise<never> {
  throw new Error('Change Google accounts through Antigravity sign-in.')
}
const runtimeAccount = new AntigravityAccountService(
  { read: async () => ({ accounts: [], selectedAccountId: null }), write: unavailable },
  { read: async () => null, write: unavailable }
)
AGY_HOST_SELECTION.readWith(async () => {
  AGY_HOST_SELECTION.note({ selectedAccountId: null, accounts: [] })
})
export async function getAntigravityAccountService(
  _target: AntigravityAccountTarget
): Promise<AntigravityAccountService> {
  return runtimeAccount
}
