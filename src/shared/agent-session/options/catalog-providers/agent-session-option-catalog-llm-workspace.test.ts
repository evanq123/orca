import { describe, expect, it } from 'vitest'
import {
  getAgentSessionOptionCatalog,
  getAgentSessionOptionLaunchCatalog
} from '../agent-session-option-catalog'
import {
  OPENCLAUDE_SESSION_OPTION_CATALOG,
  OPENCODEX_SESSION_OPTION_CATALOG,
  parseLlmWorkspaceModels
} from './agent-session-option-catalog-llm-workspace'
import { catalogModelsFromModelDiscovery } from '../../../native-chat/input/session-options/native-chat-discovered-catalog-models'
import { agentPickerModelFromCatalogModel } from '../../../agent-launch/picker/agent-launch-picker-catalog'

describe('LLM workspace harness option catalogs', () => {
  const sampleJson = JSON.stringify({
    selected: 'maxq/deepseek-v4.1-flash-1214',
    models: [
      {
        id: 'maxq/deepseek-v4.1-flash-1214',
        name: 'DeepSeek',
        context_window: 524288,
        available: true,
        kind: 'generation',
        reasoning: {
          default: 'high',
          options: { high: { description: 'Standard thinking' } }
        }
      },
      {
        id: 'gb300-3/muse-glimmer-1.5',
        name: 'Muse Glimmer 1.5',
        context_window: 1048576,
        available: true,
        kind: 'generation',
        reasoning: {
          default: 'high',
          options: {
            low: { description: 'Low' },
            medium: { description: 'Medium' },
            high: { description: 'High' },
            xhigh: { description: 'Extra high' }
          }
        }
      },
      {
        id: 'b200/b200-ergo/Amazon-FMR/Ergo',
        name: 'Ergo',
        context_window: 524288,
        available: true,
        kind: 'generation',
        reasoning: {
          default: 'thinking',
          options: {
            none: { description: 'No thinking' },
            thinking: { description: 'Thinking' }
          }
        }
      },
      {
        id: 'strix/embed',
        available: true,
        kind: 'embedding'
      }
    ]
  })

  it('registers openclaude and opencodex catalogs with model discovery', () => {
    expect(getAgentSessionOptionCatalog('openclaude')).toBe(OPENCLAUDE_SESSION_OPTION_CATALOG)
    expect(getAgentSessionOptionCatalog('opencodex')).toBe(OPENCODEX_SESSION_OPTION_CATALOG)
    expect(getAgentSessionOptionLaunchCatalog('openclaude')?.listModels?.command).toContain(
      '--llmctl-models-json'
    )
    expect(getAgentSessionOptionLaunchCatalog('opencodex')?.listModels?.command).toContain(
      '--llmctl-models-json'
    )
  })

  it('preserves exact per-model reasoning levels and defaults in picker models', () => {
    const parsed = parseLlmWorkspaceModels(sampleJson)
    expect(parsed.map((m) => m.id)).toEqual([
      'maxq/deepseek-v4.1-flash-1214',
      'gb300-3/muse-glimmer-1.5',
      'b200/b200-ergo/Amazon-FMR/Ergo'
    ])
    expect(parsed[0].isDefault).toBe(true)

    const discovered = catalogModelsFromModelDiscovery('openclaude', {
      success: true,
      catalogOrigin: 'probe',
      models: parsed
    })
    expect(discovered).not.toBeNull()
    const pickerRows = discovered!.map(agentPickerModelFromCatalogModel)
    expect(pickerRows[0].efforts.map((e) => e.value)).toEqual(['high'])
    expect(pickerRows[0].defaultEffort).toBe('high')
    expect(pickerRows[1].efforts.map((e) => e.value)).toEqual(['low', 'medium', 'high', 'xhigh'])
    expect(pickerRows[1].defaultEffort).toBe('high')
    expect(pickerRows[2].efforts.map((e) => e.value)).toEqual(['none', 'thinking'])
    expect(pickerRows[2].defaultEffort).toBe('thinking')
  })

  it('serializes CLI launch args for openclaude and opencodex', () => {
    expect(
      OPENCLAUDE_SESSION_OPTION_CATALOG.modelApply.launchArgs?.('gb300-3/muse-glimmer-1.5')
    ).toEqual(['--model', 'gb300-3/muse-glimmer-1.5'])
    expect(
      OPENCODEX_SESSION_OPTION_CATALOG.modelApply.launchArgs?.('gb300-3/muse-glimmer-1.5')
    ).toEqual(['--model', 'gb300-3/muse-glimmer-1.5'])
    const openCodexEffort = OPENCODEX_SESSION_OPTION_CATALOG.unknownModelOptions?.[0]
    expect(openCodexEffort?.apply.launchArgs?.('xhigh')).toEqual([
      '-c',
      'model_reasoning_effort=xhigh'
    ])
  })
})
