import { agentChoiceCliApply } from '../../../agent-launch/choices/agent-choice-cli-apply'
import type { AgentSessionModelOption } from '../model-catalog/agent-session-model-option'
import { parseDshModelTuple } from '../model-catalog/dsh-model-id'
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
  off: 'Off',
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
  return !tokens || !Number.isFinite(tokens) || tokens <= 0
    ? ''
    : tokens >= 1024 * 1024
      ? `${(tokens / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')}M ctx`
      : tokens >= 1024
        ? `${Math.round(tokens / 1024)}K ctx`
        : `${tokens} ctx`
}

export function isLlmWorkspaceAgent(agent: string): agent is LlmWorkspaceAgent {
  return agent === 'openclaude' || agent === 'opencodex'
}

export function createLlmWorkspaceEffortOption(
  agent: LlmWorkspaceAgent,
  effortLevelIds: readonly string[],
  defaultEffort?: string
): CatalogOption {
  const choices = effortLevelIds.map((value) => ({ value, label: formatEffortLabel(value) }))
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
  return args.effortLevelIds.length === 0
    ? []
    : [createLlmWorkspaceEffortOption(args.agent, args.effortLevelIds, args.defaultEffort)]
}

type RawWorkspaceModel = {
  id?: unknown
  name?: unknown
  context_window?: unknown
  available?: unknown
  kind?: unknown
  reasoning?: { default?: unknown; options?: Record<string, unknown> }
}

export function parseLlmWorkspaceModels(stdout: string): CommitMessageModel[] {
  let parsed: { selected?: unknown; models?: unknown }
  try {
    parsed = JSON.parse(stdout.trim()) as { selected?: unknown; models?: unknown }
  } catch {
    return []
  }
  const selected = typeof parsed.selected === 'string' ? parsed.selected : ''
  const rawModels = Array.isArray(parsed.models) ? (parsed.models as RawWorkspaceModel[]) : []
  return rawModels.flatMap((item): CommitMessageModel[] => {
    if (
      !item ||
      typeof item.id !== 'string' ||
      !item.id.trim() ||
      item.available === false ||
      (item.kind !== undefined && item.kind !== 'generation')
    ) {
      return []
    }
    const id = item.id.trim()
    const label =
      (typeof item.name === 'string' && item.name.trim()) || parseDshModelTuple(id)?.[1] || id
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
    const description = [
      formatContextWindow(contextWindowTokens),
      rawOptions.length > 0 ? rawOptions.join(', ') : 'default reasoning'
    ]
      .filter(Boolean)
      .join(' · ')
    return [
      {
        id,
        label,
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
      }
    ]
  })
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

const ALL_WORKSPACE_EFFORTS = Object.keys(EFFORT_LABELS).filter(
  (value) => value !== 'off' && value !== 'default'
)

function workspaceCliCatalog(
  agent: LlmWorkspaceAgent,
  modelApply: AgentSessionOptionCatalog['modelApply']
): AgentSessionOptionCatalog {
  return {
    supportsWorkerLaunchPreferences: true,
    discoveredModelsAreAuthoritative: true,
    hostListingNamesConfiguredModel: true,
    models: [],
    modelApply,
    unknownModelOptions: [createLlmWorkspaceEffortOption(agent, ALL_WORKSPACE_EFFORTS, 'high')],
    listModels: {
      command: `${agent} ${LLM_WORKSPACE_MODEL_LIST_ARGS.join(' ')}`,
      parse: (stdout) => parseLlmWorkspaceCatalogModels(agent, stdout)
    }
  }
}

export const OPENCLAUDE_SESSION_OPTION_CATALOG = workspaceCliCatalog('openclaude', {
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
})

export const OPENCODEX_SESSION_OPTION_CATALOG = workspaceCliCatalog('opencodex', {
  ...agentChoiceCliApply(
    'opencodex',
    [
      { kind: 'value', names: ['--model', '-m'], lift: 'separate-and-long-equals' },
      { kind: 'config', names: ['-c', '--config'], key: 'model', lift: 'codex-bare-string' }
    ],
    '--model'
  ),
  midSession: { kind: 'agent-picker', command: '/model' }
})

const workspaceAcpAgents = ['opencode', 'opencode2', 'qwen-code', 'hermes', 'dsh'] as const
type WorkspaceAcpAgent = (typeof workspaceAcpAgents)[number] | 'mistral-vibe'

export function isWorkspaceAcpAgent(agent: string): agent is WorkspaceAcpAgent {
  return agent === 'mistral-vibe' || workspaceAcpAgents.some((id) => agent === id)
}

const WORKSPACE_ACP_UNKNOWN_EFFORTS: Record<WorkspaceAcpAgent, readonly string[]> = {
  dsh: ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
  'qwen-code': ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
  opencode: ALL_WORKSPACE_EFFORTS,
  opencode2: ALL_WORKSPACE_EFFORTS,
  hermes: ALL_WORKSPACE_EFFORTS,
  'mistral-vibe': ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'thinking']
}

export function workspaceLaunchCatalog(agent: WorkspaceAcpAgent): AgentSessionOptionCatalog {
  const efforts = WORKSPACE_ACP_UNKNOWN_EFFORTS[agent]
  const effortFlag = agent === 'mistral-vibe' ? '--thinking' : '--effort'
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
          [{ kind: 'value', names: [effortFlag], lift: 'separate-and-long-equals' }],
          effortFlag
        )
      }
    ]
  }
}

const DSH_WIRE_EFFORTS: Record<string, string> = { none: 'off', thinking: 'high' }

// Keep the native ACP identifiers for model switches; display the gateway's effort labels.
export function workspaceAcpModels(
  agent: LlmWorkspaceAgent | WorkspaceAcpAgent | 'codex-api-cli',
  stdout: string
): AgentSessionModelOption[] {
  const wireEffort = (id: string) =>
    agent === 'dsh'
      ? (DSH_WIRE_EFFORTS[id] ?? id)
      : agent === 'mistral-vibe'
        ? id === 'none'
          ? 'off'
          : id
        : agent === 'qwen-code' && id === 'thinking'
          ? 'default'
          : id
  return parseLlmWorkspaceModels(stdout).map((model) => {
    const levels = model.thinkingLevels ?? []
    const efforts = levels
      .map(({ id, label }) => ({ value: wireEffort(id), label }))
      .filter(
        (effort, index, all) => all.findIndex((other) => other.value === effort.value) === index
      )
    return {
      id: model.id,
      label: model.label,
      ...(model.contextWindowTokens ? { contextWindowTokens: model.contextWindowTokens } : {}),
      description: model.description,
      isDefault: !!model.isDefault,
      efforts,
      ...(model.defaultThinkingLevel && levels.some(({ id }) => id === model.defaultThinkingLevel)
        ? { defaultEffort: wireEffort(model.defaultThinkingLevel) }
        : {})
    }
  })
}
