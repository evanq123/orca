import { join } from 'node:path'
import type { AcpLaunchSpec } from './acp-launch-contract'
import { directoryAccountBinding } from './acp-account-binding'
import { deliverVibeInstructions } from './acp-instructions'
import {
  resumeInvocationFromOptions,
  type StructuredAgentResumeInvocation
} from '../../native-chat/conversation-adoption/structured-agent-cli-conversations'
import {
  LLM_WORKSPACE_MODEL_LIST_ARGS,
  type LlmWorkspaceAgent,
  workspaceAcpModels
} from '../../../shared/agent-session/options/catalog-providers/agent-session-option-catalog-llm-workspace'

export function workspaceChatSpec(agent: LlmWorkspaceAgent): AcpLaunchSpec {
  const claude = agent === 'openclaude'
  const variable = claude ? 'LLM_OPENCLAUDE_HOME' : 'LLM_OPENCODEX_HOME'
  return {
    agent,
    command: agent,
    args: ({ model }) => ['--llmctl-acp', ...(model ? ['--model', model] : [])],
    launchesWithModel: true,
    env: {},
    dialect: {
      needsModelList: true,
      compactCommand: '/compact',
      // The Claude adapter exposes Plan as a value of its permission mode option and an
      // Ultracode toggle; declaring them offers /plan and the Ultracode effort tier.
      ...(claude
        ? {
            interactionModes: { default: 'default', plan: 'plan' },
            planSharesPermissionMode: true as const,
            ultracodeConfigId: 'ultracode'
          }
        : {})
    },
    loginCommand: [],
    account: directoryAccountBinding(variable, (home, env) =>
      env.LLM_WORKSPACE
        ? join(env.LLM_WORKSPACE, '.runtime', 'clients', agent)
        : join(home, `.${agent}`)
    ),
    installDirectories: ({ homePath }) => [join(homePath, '.local', 'bin')],
    modelConfigFiles: ({ env }) =>
      env[variable]
        ? [
            join(env[variable], 'models.json'),
            join(env[variable], claude ? 'settings.json' : 'config.toml'),
            join(env[variable], '..', '..', 'catalog.json')
          ]
        : [],
    modelDiscovery: {
      kind: 'command',
      args: LLM_WORKSPACE_MODEL_LIST_ARGS,
      parse: (stdout) => workspaceAcpModels(agent, stdout),
      listingNamesConfiguredModel: true
    },
    permissionModeConfig: {
      values: claude
        ? {
            ask: 'default',
            'accept-edits': 'acceptEdits',
            auto: 'auto',
            'full-access': 'bypassPermissions'
          }
        : { ask: 'agent', 'full-access': 'agent-full-access' }
    },
    instructions: {
      eachStart: true,
      withoutText: true,
      launch: async ({ text, env }) => {
        if (!claude) {
          return { env: { LLM_OPENCODEX_INSTRUCTIONS: text } }
        }
        const sessionMeta = {
          systemPrompt: { append: text },
          ...(env.LLM_WORKSPACE
            ? {
                claudeCode: {
                  options: {
                    plugins: [
                      {
                        type: 'local',
                        path: join(env.LLM_WORKSPACE, 'clients', 'openclaude', 'router')
                      }
                    ]
                  }
                }
              }
            : {})
        }
        return { sessionMeta, resumeSessionMeta: sessionMeta }
      }
    },
    compaction: true,
    transcriptImport: null,
    sessionHistory: {
      rowAgents: [],
      resumeAgents: [agent],
      rowSessionId: (link) => link.handle.nativeId,
      parseResumeArgs: (args) =>
        claude
          ? args[0] === '--resume' || args[0] === '-r'
            ? { target: args[1] ?? null }
            : null
          : args[0] === 'resume'
            ? { target: args[1] ?? null }
            : null
    }
  }
}

function parseVibeResumeArgs(args: readonly string[]): StructuredAgentResumeInvocation | null {
  const resume = resumeInvocationFromOptions(args, { targetless: [], markers: ['--resume'] })
  if (resume) {
    return resume.target ? resume : { ...resume, opensPicker: true }
  }
  if (!args.some((arg) => arg === '--continue' || arg === '-c')) {
    return null
  }
  const scoped = !args.some(
    (arg) =>
      arg === '--workdir' ||
      arg.startsWith('--workdir=') ||
      arg === '--worktree' ||
      arg.startsWith('--worktree=')
  )
  return { target: null, ...(scoped ? { scope: 'cwd' as const } : {}) }
}

export function vibeWorkspaceChatSpec(): AcpLaunchSpec {
  const variable = 'LLM_VIBE_HOME'
  return {
    agent: 'mistral-vibe',
    command: 'vibe',
    args: () => ['--llmctl-acp'],
    commandSettingArgs: () => [],
    userLaunchArgs: () => [],
    env: {},
    dialect: {
      needsModelList: true,
      compactCommand: '/compact',
      clientCapabilities: { elicitation: { form: {} } },
      keepStricterAdoptedMode: true
    },
    loginCommand: [],
    account: directoryAccountBinding(variable, (home, env) =>
      env.LLM_WORKSPACE
        ? join(env.LLM_WORKSPACE, '.runtime', 'clients', 'vibe')
        : join(home, '.vibe')
    ),
    installDirectories: ({ homePath }) => [join(homePath, '.local', 'bin')],
    modelConfigFiles: ({ env }) =>
      env[variable]
        ? [join(env[variable], 'config.toml'), join(env[variable], '..', '..', 'catalog.json')]
        : [],
    modelDiscovery: {
      kind: 'command',
      args: LLM_WORKSPACE_MODEL_LIST_ARGS,
      parse: (stdout) => workspaceAcpModels('mistral-vibe', stdout),
      listingNamesConfiguredModel: true
    },
    permissionModeConfig: {
      values: {
        ask: 'ask',
        'accept-edits': 'accept-edits',
        auto: 'smart-approve',
        'full-access': 'auto-approve'
      },
      reopenReportsEnforcedMode: true
    },
    instructions: deliverVibeInstructions,
    instructionsInWorkspace: true,
    compaction: true,
    compactionInstructions: true,
    transcriptImport: null,
    sessionHistory: {
      rowAgents: [],
      resumeAgents: ['mistral-vibe'],
      rowSessionId: (link) => link.handle.nativeId,
      parseResumeArgs: parseVibeResumeArgs
    }
  }
}
