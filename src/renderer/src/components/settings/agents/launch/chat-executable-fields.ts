import type {
  AgentLaunchSettings,
  AgentLaunchSettingsMutation
} from '../../../../../../shared/agent-launch/choices/agent-launch-settings'
import type { TuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent'

export function chatExecutableFields(
  agent: TuiAgent,
  settings: AgentLaunchSettings,
  mutate: (mutation: AgentLaunchSettingsMutation) => Promise<void>,
  refresh?: () => unknown
) {
  if ((agent !== 'dsh' && agent !== 'qwen-code') || !settings.agentChatCmdOverrides) {
    return {}
  }
  return {
    chatExecutable: settings.agentChatCmdOverrides[agent],
    onSaveChatExecutable: async (value: string) => {
      await mutate({ type: 'chat-executable', agent, value })
      void refresh?.()
    }
  }
}
