import { agentChoiceCliApply } from '../../../agent-launch/choices/agent-choice-cli-apply'
import type { AgentSessionModelOption } from '../model-catalog/agent-session-model-option'
import type { CommitMessageModel } from '../../../source-control/ai/generation/commit-message-agent-spec'
import type {
  AgentSessionOptionCatalog,
  CatalogModel,
  CatalogOption
} from './agent-session-option-catalog-types'

export type LlmWorkspaceAgent = 'openclaude' | 'opencodex'

export const LLM_WORKSPACE_MODEL_LIST_ARGS = ['--llmctl-models-json'] as const

const EFFORT_LABELS: Record<string, string> = {
  none: 'None',
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra high',
  max: 'Max',
  thinking: 'Thinking'
}

function formatEffortLabel(value: string): string {
  return EFFORT_LABELS[value] ?? value.charAt(0).toUpperCase() + value.slice(1)
}

function formatContextWindow(tokens: number | undefined): string {
  if (!tokens || !Number.isFinite(tokens) || tokens <= 0) {
    return ''
  }
  if (tokens >= 1024 * 1024) {
    return `${(tokens / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')}M ctx`
  }
  if (tokens >= 1024) {
    return `${Math.round(tokens / 1024)}K ctx`
  }
  return `${tokens} ctx`
}

export function isLlmWorkspaceAgent(agent: string): agent is LlmWorkspaceAgent {
  return agent === 'openclaude' || agent === 'opencodex'
}

export function createLlmWorkspaceEffortOption(
  agent: LlmWorkspaceAgent,
  effortLevelIds: readonly string[],
  defaultEffort?: string
): CatalogOption {
  const choices = effortLevelIds.map((value) => ({
    value,
    label: formatEffortLabel(value)
  }))
  const defaultValue =
    defaultEffort && choices.some((choice) => choice.value === defaultEffort)
      ? defaultEffort
      : (choices[0]?.value ?? '')
  return {
    id: 'effort',
    label: agent === 'openclaude' ? 'Effort' : 'Reasoning effort',
    category: 'thought_level',
    kind: {
      type: 'select',
      choices,
      defaultValue,
      ...(defaultValue ? { defaultIsCliDefault: true as const } : {})
    },
    apply:
      agent === 'openclaude'
        ? {
            ...agentChoiceCliApply(
              'openclaude',
              [{ kind: 'value', names: ['--effort'], lift: 'separate-and-long-equals' }],
              '--effort'
            ),
            midSession: { kind: 'command', build: (value) => `/router effort ${String(value)}` }
          }
        : {
            ...agentChoiceCliApply(
              'opencodex',
              [
                {
                  kind: 'config',
                  names: ['-c', '--config'],
                  key: 'model_reasoning_effort',
                  lift: 'codex-bare-string'
                }
              ],
              '-c'
            ),
            midSession: { kind: 'agent-picker', command: '/model' }
          }
  }
}

export function createLlmWorkspaceCatalogOptions(args: {
  agent: LlmWorkspaceAgent
  effortLevelIds: readonly string[]
  defaultEffort?: string
}): CatalogOption[] {
  if (args.effortLevelIds.length === 0) {
    return []
  }
  return [createLlmWorkspaceEffortOption(args.agent, args.effortLevelIds, args.defaultEffort)]
}

type RawWorkspaceModel = {
  id?: unknown
  name?: unknown
  context_window?: unknown
  available?: unknown
  kind?: unknown
  reasoning?: {
    default?: unknown
    options?: Record<string, { description?: unknown } | unknown>
  }
}

export function parseLlmWorkspaceModels(stdout: string): CommitMessageModel[] {
  const trimmed = stdout.trim()
  if (!trimmed) {
    return []
  }
  let parsed: { selected?: unknown; models?: unknown }
  try {
    parsed = JSON.parse(trimmed) as { selected?: unknown; models?: unknown }
  } catch {
    return []
  }
  const selected = typeof parsed.selected === 'string' ? parsed.selected : ''
  const rawModels = Array.isArray(parsed.models) ? (parsed.models as RawWorkspaceModel[]) : []
  const models: CommitMessageModel[] = []
  for (const item of rawModels) {
    if (!item || typeof item.id !== 'string' || !item.id.trim()) {
      continue
    }
    if (item.available === false || (item.kind !== undefined && item.kind !== 'generation')) {
      continue
    }
    const id = item.id.trim()
    const contextWindowTokens =
      typeof item.context_window === 'number' &&
      Number.isFinite(item.context_window) &&
      item.context_window > 0
        ? item.context_window
        : undefined
    const rawOptions =
      item.reasoning?.options && typeof item.reasoning.options === 'object'
        ? Object.keys(item.reasoning.options)
        : []
    const defaultThinkingLevel =
      typeof item.reasoning?.default === 'string' && rawOptions.includes(item.reasoning.default)
        ? item.reasoning.default
        : rawOptions[0]
    const ctxText = formatContextWindow(contextWindowTokens)
    const effortSummary = rawOptions.length > 0 ? rawOptions.join(', ') : 'default reasoning'
    const description = [ctxText, effortSummary].filter(Boolean).join(' · ')
    models.push({
      id,
      label: id,
      ...(description ? { description } : {}),
      ...(contextWindowTokens ? { contextWindowTokens } : {}),
      ...(selected && id === selected ? { isDefault: true } : {}),
      ...(rawOptions.length > 0
        ? {
            thinkingLevels: rawOptions.map((level) => ({
              id: level,
              label: formatEffortLabel(level)
            })),
            ...(defaultThinkingLevel ? { defaultThinkingLevel } : {})
          }
        : {})
    })
  }
  return models
}

function parseLlmWorkspaceCatalogModels(agent: LlmWorkspaceAgent, stdout: string): CatalogModel[] {
  return parseLlmWorkspaceModels(stdout).map((model) => ({
    id: model.id,
    label: model.label,
    ...(model.description ? { description: model.description } : {}),
    ...(model.isDefault ? { isDefault: true } : {}),
    ...(model.contextWindowTokens ? { contextWindowTokens: model.contextWindowTokens } : {}),
    ...(model.defaultThinkingLevel ? { declaredDefaultEffort: model.defaultThinkingLevel } : {}),
    options: createLlmWorkspaceCatalogOptions({
      agent,
      effortLevelIds: model.thinkingLevels?.map(({ id }) => id) ?? [],
      defaultEffort: model.defaultThinkingLevel
    })
  }))
}

const ALL_WORKSPACE_EFFORTS = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
  'thinking'
] as const

export const OPENCLAUDE_SESSION_OPTION_CATALOG: AgentSessionOptionCatalog = {
  supportsWorkerLaunchPreferences: true,
  discoveredModelsAreAuthoritative: true,
  hostListingNamesConfiguredModel: true,
  models: [],
  modelApply: {
    ...agentChoiceCliApply(
      'openclaude',
      [{ kind: 'value', names: ['--model'], lift: 'separate-and-long-equals' }],
      '--model'
    ),
    midSession: {
      kind: 'command',
      build: (value) => `/router ${String(value)}`,
      pickerCommand: '/model'
    }
  },
  unknownModelOptions: [
    createLlmWorkspaceEffortOption('openclaude', ALL_WORKSPACE_EFFORTS, 'high')
  ],
  listModels: {
    command: `openclaude ${LLM_WORKSPACE_MODEL_LIST_ARGS.join(' ')}`,
    parse: (stdout) => parseLlmWorkspaceCatalogModels('openclaude', stdout)
  }
}

export const OPENCODEX_SESSION_OPTION_CATALOG: AgentSessionOptionCatalog = {
  supportsWorkerLaunchPreferences: true,
  discoveredModelsAreAuthoritative: true,
  hostListingNamesConfiguredModel: true,
  models: [],
  modelApply: {
    ...agentChoiceCliApply(
      'opencodex',
      [
        { kind: 'value', names: ['--model', '-m'], lift: 'separate-and-long-equals' },
        { kind: 'config', names: ['-c', '--config'], key: 'model', lift: 'codex-bare-string' }
      ],
      '--model'
    ),
    midSession: { kind: 'agent-picker', command: '/model' }
  },
  unknownModelOptions: [createLlmWorkspaceEffortOption('opencodex', ALL_WORKSPACE_EFFORTS, 'high')],
  listModels: {
    command: `opencodex ${LLM_WORKSPACE_MODEL_LIST_ARGS.join(' ')}`,
    parse: (stdout) => parseLlmWorkspaceCatalogModels('opencodex', stdout)
  }
}

const workspaceAcpAgents = ['opencode', 'opencode2', 'qwen-code', 'hermes', 'dsh'] as const
type WorkspaceAcpAgent = (typeof workspaceAcpAgents)[number]

export function isWorkspaceAcpAgent(agent: string): agent is WorkspaceAcpAgent {
  return workspaceAcpAgents.some((id) => agent === id)
}

export function workspaceLaunchCatalog(agent: WorkspaceAcpAgent): AgentSessionOptionCatalog {
  const efforts = [...ALL_WORKSPACE_EFFORTS, 'default', 'off']
  return {
    supportsWorkerLaunchPreferences: true,
    discoveredModelsAreAuthoritative: true,
    models: [],
    modelApply: agentChoiceCliApply(
      agent,
      [{ kind: 'value', names: ['--model', '-m'], lift: 'separate-and-long-equals' }],
      '--model'
    ),
    unknownModelOptions: [
      {
        id: 'effort',
        label: 'Reasoning effort',
        category: 'thought_level',
        kind: {
          type: 'select',
          choices: efforts.map((value) => ({ value, label: formatEffortLabel(value) })),
          defaultValue: ''
        },
        apply: agentChoiceCliApply(
          agent,
          [{ kind: 'value', names: ['--effort'], lift: 'separate-and-long-equals' }],
          '--effort'
        )
      }
    ]
  }
}

// Keep the native ACP identifiers for model switches; display the gateway's effort labels.
export function workspaceAcpModels(
  agent: WorkspaceAcpAgent | 'codex-api-cli',
  stdout: string
): AgentSessionModelOption[] {
  const wireEffort = (id: string) => {
    if (agent === 'dsh') {
      return id === 'none' ? 'off' : id === 'thinking' ? 'high' : id
    }
    return agent === 'qwen-code' && id === 'thinking' ? 'default' : id
  }
  return parseLlmWorkspaceModels(stdout).map((model) => ({
    id: model.id,
    label: model.label,
    description: model.description,
    isDefault: !!model.isDefault,
    efforts: (model.thinkingLevels ?? []).map(({ id, label }) => ({
      value: wireEffort(id),
      label
    })),
    ...(model.defaultThinkingLevel ? { defaultEffort: wireEffort(model.defaultThinkingLevel) } : {})
  }))
}
