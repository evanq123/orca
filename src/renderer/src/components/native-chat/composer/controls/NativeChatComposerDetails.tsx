import { NativeChatInference } from '../../usage/NativeChatInference'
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
  const inference = transport?.inference
  const structured = transport !== undefined
  const codex = structured && (transport.harnessSwitch?.pendingSwitch?.agent ?? agent) === 'codex'
  const { worktreeId, runtimeEnvironmentId, pendingCreationId } = transport ?? {}
  return useMemo(
    () => ({
      terminalTabId,
      inference,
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
      inference,
      worktreeId,
      runtimeEnvironmentId,
      pendingCreationId
    ]
  )
}

export const NativeChatComposerDetails = memo(function NativeChatComposerDetails({
  inference,
  ...props
}: WorkspaceProps): React.JSX.Element | null {
  const shown = useAppStoreKey(
    'settings',
    (settings) => settings?.nativeChatComposerDetails === true
  )
  if (shown) {
    return <NativeChatComposerWorkspace {...props} inference={inference} />
  }
  return inference ? <NativeChatInference metrics={inference} /> : null
})
