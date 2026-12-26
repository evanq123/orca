import type { AcpLaunchSpec } from '../../acp/launch/acp-launch-contract'
import type { TuiAgent } from '../../../shared/agent-launch/catalog/tui-agent'
import { allowedAgentCommandPlan } from '../../../shared/agent-launch/startup/allowed-agent-command-plan'
import type { StructuredAgentCommandSettings } from './structured-agent-command-resolution'

export type CommandSettings = StructuredAgentCommandSettings & { literalExecutable?: string }

export function commandPlan(
  agent: TuiAgent,
  settings: CommandSettings | null | undefined,
  platform?: NodeJS.Platform
) {
  return settings?.literalExecutable
    ? { program: settings.literalExecutable, prefixArgs: [] }
    : allowedAgentCommandPlan(agent, settings, platform)
}

export function acpCommandSettings(
  spec: AcpLaunchSpec,
  settings?: StructuredAgentCommandSettings
): CommandSettings {
  const { agent } = spec
  if (agent === 'qwen-code' || agent === 'dsh') {
    const literalExecutable = settings?.agentChatCmdOverrides?.[agent]?.trim()
    if (literalExecutable) {
      return { agentDefaultEnv: settings?.agentDefaultEnv, literalExecutable }
    }
  }
  return spec.ignoreAgentCommandSetting ? {} : (settings ?? {})
}
