import { join } from 'node:path'
import type { AcpLaunchSpec } from './acp-launch-contract'
import { directoryAccountBinding } from './acp-account-binding'
import {
  LLM_WORKSPACE_MODEL_LIST_ARGS,
  workspaceAcpModels
} from '../../../shared/agent-session/options/catalog-providers/agent-session-option-catalog-llm-workspace'

// Keep API billing, account binding and native IDs independent from the ChatGPT app-server.
export const CODEX_API_LAUNCH_SPEC: AcpLaunchSpec = {
  agent: 'codex-api-cli',
  command: 'codex-api-cli',
  args: () => ['acp'],
  env: {},
  dialect: { needsModelList: true, compactCommand: '/compact' },
  loginCommand: ['llmctl', 'codex-api', 'login'],
  account: directoryAccountBinding('LLM_CODEX_API_HOME', (home) => join(home, '.codex-api')),
  installDirectories: ({ homePath }) => [join(homePath, '.local', 'bin')],
  modelConfigFiles: ({ homePath }) =>
    ['config.toml', 'models_cache.json'].map((file) => join(homePath, '.codex-api', file)),
  modelDiscovery: {
    kind: 'command',
    args: LLM_WORKSPACE_MODEL_LIST_ARGS,
    parse: (stdout) => workspaceAcpModels('codex-api-cli', stdout),
    listingNamesConfiguredModel: false
  },
  permissionModeConfig: { values: { ask: 'agent', 'full-access': 'agent-full-access' } },
  instructions: {
    eachStart: true,
    launch: async ({ text }) => ({ env: { LLM_CODEX_API_INSTRUCTIONS: text } })
  },
  compaction: true,
  transcriptImport: null,
  sessionHistory: {
    rowAgents: [],
    resumeAgents: ['codex-api-cli'],
    rowSessionId: (link) => link.handle.nativeId,
    parseResumeArgs: (args) => (args[0] === 'resume' ? { target: args[1] ?? null } : null)
  }
}
