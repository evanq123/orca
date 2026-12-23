import { memo, useMemo, type ComponentProps } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { NativeChatComposerProps } from '../native-chat-composer-types'
import { NativeChatComposerWorkspace } from './NativeChatComposerWorkspace'

type WorkspaceProps = ComponentProps<typeof NativeChatComposerWorkspace>

// Session updates replace the transport even when the workspace stays the same.
export function useWorkspaceProps(
  terminalTabId: string,
  transport: NativeChatComposerProps['structuredTransport'],
  isWorking: boolean,
  agent: NativeChatComposerProps['agent']
): WorkspaceProps {
  const structured = transport !== undefined
  const codex = structured && (transport.harnessSwitch?.pendingSwitch?.agent ?? agent) === 'codex'
  const { worktreeId, runtimeEnvironmentId, pendingCreationId } = transport ?? {}
  return useMemo(
    () => ({
      terminalTabId,
      codex,
      isWorking,
      structuredTransport: structured
        ? { worktreeId, runtimeEnvironmentId: runtimeEnvironmentId ?? null, pendingCreationId }
        : undefined
    }),
    [
      terminalTabId,
      codex,
      isWorking,
      structured,
      worktreeId,
      runtimeEnvironmentId,
      pendingCreationId
    ]
  )
}

export const NativeChatComposerDetails = memo(function NativeChatComposerDetails(
  props: WorkspaceProps
): React.JSX.Element | null {
  const shown = useAppStoreKey(
    'settings',
    (settings) => settings?.nativeChatComposerDetails === true
  )
  return shown ? <NativeChatComposerWorkspace {...props} /> : null
})
