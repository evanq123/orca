import { CODEBUDDY_SESSION_OPTION_CATALOG } from './catalog-providers/agent-session-option-catalog-codebuddy'
import { COPILOT_LAUNCH_OPTION_CATALOG } from './catalog-providers/agent-session-option-catalog-copilot'
import type { AgentType } from '../../agent-status/contracts/agent-status-types'
import { ANTIGRAVITY_SESSION_OPTION_CATALOG } from './catalog-providers/agent-session-option-catalog-antigravity'
import {
  CLAUDE_SESSION_OPTION_CATALOG,
  CODEX_SESSION_OPTION_CATALOG
} from './catalog-providers/agent-session-option-catalog-claude-codex'
import {
  CURSOR_SESSION_OPTION_CATALOG,
  GEMINI_SESSION_OPTION_CATALOG
} from './catalog-providers/agent-session-option-catalog-gemini-cursor'
import { GROK_SESSION_OPTION_CATALOG } from './catalog-providers/agent-session-option-catalog-grok'
import { MUSE_SESSION_OPTION_CATALOG } from './catalog-providers/agent-session-option-catalog-muse'
import {
  workspaceLaunchCatalog,
  OPENCLAUDE_SESSION_OPTION_CATALOG,
  OPENCODEX_SESSION_OPTION_CATALOG
} from './catalog-providers/agent-session-option-catalog-llm-workspace'
import { OMP_SESSION_OPTION_CATALOG } from './catalog-providers/agent-session-option-catalog-omp'
import { PI_LAUNCH_OPTION_CATALOG } from './catalog-providers/agent-session-option-catalog-pi'
import type {
  AgentSessionOptionCatalog,
  AgentSessionOptionCatalogMap,
  CatalogModel,
  CatalogOption
} from './catalog-providers/agent-session-option-catalog-types'
import type { SessionOptionValue } from '../../native-chat/input/native-chat-session-options'
import { optionCatalogAgent } from './option-catalog-agent'

const CATALOGS: AgentSessionOptionCatalogMap = {
  antigravity: ANTIGRAVITY_SESSION_OPTION_CATALOG,
  claude: CLAUDE_SESSION_OPTION_CATALOG,
  codebuddy: CODEBUDDY_SESSION_OPTION_CATALOG,
  codex: CODEX_SESSION_OPTION_CATALOG,
  openclaude: OPENCLAUDE_SESSION_OPTION_CATALOG,
  opencodex: OPENCODEX_SESSION_OPTION_CATALOG,
  gemini: GEMINI_SESSION_OPTION_CATALOG,
  cursor: CURSOR_SESSION_OPTION_CATALOG,
  grok: GROK_SESSION_OPTION_CATALOG,
  muse: MUSE_SESSION_OPTION_CATALOG,
  omp: OMP_SESSION_OPTION_CATALOG
}

export function getAgentSessionOptionCatalog(agent: AgentType): AgentSessionOptionCatalog | null {
  return CATALOGS[optionCatalogAgent(agent)] ?? null
}

export function findCatalogModel(
  catalog: AgentSessionOptionCatalog,
  modelId: string
): CatalogModel | undefined {
  return catalog.models.find((model) => model.id === modelId)
}

export function findCatalogOption(
  model: CatalogModel | undefined,
  optionId: string
): CatalogOption | undefined {
  return model?.options.find((option) => option.id === optionId)
}

/** Merge live rows over the static seed while retaining cataloged option mappings. */
export function mergeCatalogModels(
  seed: readonly CatalogModel[],
  discovered: readonly CatalogModel[]
): CatalogModel[] {
  const discoveredById = new Map(discovered.map((model) => [model.id, model]))
  const merged = seed.map((model) => {
    const live = discoveredById.get(model.id)
    if (!live) {
      return model
    }
    discoveredById.delete(model.id)
    return { ...model, ...live, options: model.options }
  })
  return [...merged, ...discoveredById.values()]
}

/** Discovery controls membership; retain seed option menus. Unseeded models inherit default-seed global CLI flags so their picker stays available. */
export function mergeDiscoveredAuthoritativeModels(
  seed: readonly CatalogModel[],
  discovered: readonly CatalogModel[]
): CatalogModel[] {
  const inheritedOptions = (seed.find((model) => model.isDefault) ?? seed[0])?.options ?? []
  return discovered.map((disc) => {
    const seedMatch = seed.find((model) => model.id === disc.id)
    const { isDefault: _seeded, ...merged } = seedMatch
      ? { ...seedMatch, ...disc, options: seedMatch.options }
      : { ...disc, options: inheritedOptions }
    // Use the probe's current CLI default; a release-frozen seed mislabels changed account defaults.
    return disc.isDefault ? { ...merged, isDefault: true } : merged
  })
}

export function sessionOptionValueIsValid(value: unknown): value is SessionOptionValue {
  return typeof value === 'string' || typeof value === 'boolean'
}

const LAUNCH_CATALOGS: AgentSessionOptionCatalogMap = {
  copilot: COPILOT_LAUNCH_OPTION_CATALOG,
  pi: PI_LAUNCH_OPTION_CATALOG,
  'codex-api-cli': {
    supportsWorkerLaunchPreferences: true,
    discoveredModelsAreAuthoritative: true,
    models: [],
    modelApply: CODEX_SESSION_OPTION_CATALOG.modelApply,
    unknownModelOptions: CODEX_SESSION_OPTION_CATALOG.unknownModelOptions?.filter(
      (option) => option.id === 'effort'
    )
  },
  opencode: workspaceLaunchCatalog('opencode'),
  opencode2: workspaceLaunchCatalog('opencode2'),
  'qwen-code': workspaceLaunchCatalog('qwen-code'),
  hermes: workspaceLaunchCatalog('hermes'),
  dsh: workspaceLaunchCatalog('dsh'),
  'mistral-vibe': workspaceLaunchCatalog('mistral-vibe')
}

export function getAgentSessionOptionLaunchCatalog(
  agent: AgentType
): AgentSessionOptionCatalog | null {
  return LAUNCH_CATALOGS[agent] ?? getAgentSessionOptionCatalog(agent)
}
