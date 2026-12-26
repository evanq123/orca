import { spawnProcess } from '@orca/process-host'
import { assertWslDistroAllowed } from '@orca/process-host/wsl-distro-allowlist'
import type { CodexLoginChild, CodexLoginSpawnRequest } from './codex-login-session'
import type { WindowsHostInteractiveLoginSpawn } from '../../providers/shell-launch/windows/windows-interactive-login-spawn'
import { terminateWindowsProcessTree } from '../../pty/process-retirement/windows-process-tree-kill'

export function spawnLogin({ command, args, env, stdio }: CodexLoginSpawnRequest) {
  assertWslDistroAllowed(command, args)
  // Hide the outer wrapper. The dedicated login console remains visible.
  return spawnProcess({ program: command, args, stdio, env })
}

export async function killLoginProcessTree(
  child: CodexLoginChild,
  interactiveLogin?: WindowsHostInteractiveLoginSpawn | null
): Promise<void> {
  const pid = interactiveLogin?.getTerminationPid?.() ?? child.pid
  if (
    process.platform === 'win32' &&
    typeof pid === 'number' &&
    (child.exitCode ?? child.signalCode) === null
  ) {
    const killed = await terminateWindowsProcessTree(pid, {
      site: 'codex-account-login-teardown'
    }).catch(() => false)
    if (killed) {
      return
    }
  }
  child.kill()
}
