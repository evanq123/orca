import { delimiter, join } from 'node:path'
import type { AcpLaunchSpec } from './acp-launch-contract'
import { directoryAccountBinding } from './acp-account-binding'
import { deliverVibeInstructions } from './acp-instructions'
import {
  resumeInvocationFromOptions,
  type StructuredAgentResumeInvocation
} from '../../native-chat/conversation-adoption/structured-agent-cli-conversations'
import {
  EXTERNAL_MODEL_LIST_ARGS,
  type ExternalHarnessAgent,
  externalAcpModels
} from '../../../shared/agent-session/options/catalog-providers/agent-session-option-catalog-external'

function userBinDirectories(homePath: string): string[] {
  return process.platform === 'win32'
    ? [join(homePath, '.local', 'bin'), join(homePath, 'AppData', 'Local', 'Programs')]
    : [join(homePath, '.local', 'bin')]
}

function externalCatalogFiles(env: Readonly<Record<string, string>>): string[] {
  const catalogFile = env.ORCA_MODEL_CATALOG_FILE?.trim()
  return catalogFile ? [catalogFile] : []
}

function configuredOpenClaudePlugins(env: Readonly<Record<string, string>>): string[] {
  const raw = env.OPENCLAUDE_PLUGINS?.trim()
  return raw
    ? raw
        .split(delimiter)
        .map((entry) => entry.trim())
        .filter(Boolean)
    : []
}

export function customHarnessChatSpec(agent: ExternalHarnessAgent): AcpLaunchSpec {
  const claude = agent === 'openclaude'
  const variable = claude ? 'OPENCLAUDE_HOME' : 'OPENCODEX_HOME'
  return {
    agent,
    command: agent,
    args: ({ model }) => ['--acp', ...(model ? ['--model', model] : [])],
    launchesWithModel: true,
    env: {},
    dialect: {
      needsModelList: true,
      compactCommand: '/compact',
      // Claude ACP exposes Plan via permission mode and an Ultracode toggle.
      ...(claude
        ? {
            interactionModes: { default: 'default', plan: 'plan' },
            planSharesPermissionMode: true as const,
            ultracodeConfigId: 'ultracode'
          }
        : {})
    },
    loginCommand: [],
    account: directoryAccountBinding(variable, (home) => join(home, `.${agent}`)),
    installDirectories: ({ homePath }) => userBinDirectories(homePath),
    modelConfigFiles: ({ env, homePath }) => {
      const home = env[variable]?.trim() || join(homePath, `.${agent}`)
      return [
        join(home, 'models.json'),
        join(home, claude ? 'settings.json' : 'config.toml'),
        ...externalCatalogFiles(env)
      ]
    },
    modelDiscovery: {
      kind: 'command',
      args: EXTERNAL_MODEL_LIST_ARGS,
      parse: (stdout) => externalAcpModels(agent, stdout),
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
          return { env: { OPENCODEX_INSTRUCTIONS: text } }
        }
        const plugins = configuredOpenClaudePlugins(env)
        const sessionMeta = {
          systemPrompt: { append: text },
          ...(plugins.length > 0
            ? {
                claudeCode: {
                  options: {
                    plugins: plugins.map((path) => ({ type: 'local', path }))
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

export function vibeChatSpec(): AcpLaunchSpec {
  const variable = 'VIBE_HOME'
  return {
    agent: 'mistral-vibe',
    command: 'vibe-acp',
    ignoreAgentCommandSetting: true,
    args: () => [],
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
    account: directoryAccountBinding(variable, (home) => join(home, '.vibe')),
    installDirectories: ({ homePath }) => userBinDirectories(homePath),
    modelConfigFiles: ({ env, homePath }) => {
      const home = env[variable]?.trim() || join(homePath, '.vibe')
      return [join(home, 'config.toml'), ...externalCatalogFiles(env)]
    },
    modelDiscovery: {
      kind: 'session',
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
