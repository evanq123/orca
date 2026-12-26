import { ACP_CHAT_COMMAND_IGNORING_TERMINAL } from '../../../../../../shared/agent-launch/catalog/acp-chat-command-display'
import { useTranslate } from '@/i18n/use-translate'
import { AgentCommandOverrideInput } from '../../../agent/launch-settings/AgentCommandOverrideInput'
import type { AgentCatalogRowProps } from './AgentCatalogRow'

type Props = Pick<
  AgentCatalogRowProps,
  | 'agentId'
  | 'label'
  | 'defaultCmd'
  | 'cmdOverride'
  | 'onSaveOverride'
  | 'chatExecutable'
  | 'onSaveChatExecutable'
  | 'isDetected'
> & { chatCommand?: string }
export function AgentCommandFields({
  agentId,
  label,
  defaultCmd,
  cmdOverride,
  onSaveOverride,
  chatExecutable,
  onSaveChatExecutable,
  chatCommand,
  isDetected
}: Props): React.JSX.Element {
  const t = useTranslate()
  const chatCommandNote = chatCommand
    ? t(
        'settings.agents.chatCommandTerminalOnly',
        'Command only affects {{agent}} in the CLI. Chats start {{agent}} with {{command}}.',
        { agent: label, command: chatCommand }
      )
    : undefined
  return (
    <div className="space-y-2">
      <AgentCommandOverrideInput
        key={cmdOverride ?? defaultCmd}
        defaultCmd={defaultCmd}
        cmdOverride={cmdOverride}
        onSaveOverride={onSaveOverride}
        undoField={`${agentId}:command`}
        disabled={isDetected && chatCommand !== undefined && !onSaveChatExecutable}
        note={onSaveChatExecutable ? undefined : chatCommandNote}
      />
      {onSaveChatExecutable && (
        <AgentCommandOverrideInput
          key={`${agentId}:chat:${chatExecutable ?? ''}`}
          label={t('settings.agents.chatExecutable', 'Chat executable')}
          defaultCmd=""
          placeholder={
            agentId === 'dsh'
              ? ACP_CHAT_COMMAND_IGNORING_TERMINAL.dsh.command
              : cmdOverride || defaultCmd
          }
          cmdOverride={chatExecutable}
          onSaveOverride={onSaveChatExecutable}
          undoField={`${agentId}:chat-executable`}
          note={t(
            'settings.agents.chatExecutableHint',
            'For Chat and model discovery only. Enter a program name or full path without arguments.'
          )}
        />
      )}
    </div>
  )
}
