import { describe, expect, it } from 'vitest'
import {
  getAgentSessionOptionCatalog,
  getAgentSessionOptionLaunchCatalog
} from '../agent-session-option-catalog'
import {
  OPENCLAUDE_SESSION_OPTION_CATALOG,
  OPENCODEX_SESSION_OPTION_CATALOG,
  parseLlmWorkspaceModels,
  workspaceAcpModels,
  workspaceLaunchCatalog
} from './agent-session-option-catalog-llm-workspace'
import { modelMenuOptions } from '../view/model-menu-options'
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

  it('serializes CLI launch args for workspace clients', () => {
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
    const vibeCatalog = workspaceLaunchCatalog('mistral-vibe')
    expect(vibeCatalog.modelApply.launchArgs?.('fixture/model')).toEqual([
      '--model',
      'fixture/model'
    ])
    expect(vibeCatalog.unknownModelOptions?.[0].apply.launchArgs?.('off')).toEqual([
      '--thinking',
      'off'
    ])
  })

  it('uses clean labels for DSH wire tuples from item.name or tuple fallback while preserving wire ids', () => {
    const dshJson = JSON.stringify({
      selected: '["llm","maxq/vllm/qwen4-35b-a3b-fp8"]',
      models: [
        {
          id: '["llm","maxq/vllm/qwen4-35b-a3b-fp8"]',
          name: 'maxq/vllm/qwen4-35b-a3b-fp8',
          context_window: 262144,
          available: true,
          kind: 'generation',
          reasoning: {
            default: 'high',
            options: {
              none: { description: 'Disable thinking' },
              low: { description: 'Brief thinking' },
              high: { description: 'Standard thinking' },
              xhigh: { description: 'Extended thinking' }
            }
          }
        },
        {
          id: '["llm","gb300-1/vllm/nemochonk-flash-422b-mxfp4"]',
          context_window: 262144,
          available: true,
          kind: 'generation',
          reasoning: {
            default: 'high',
            options: {
              low: { description: 'Low' },
              high: { description: 'High' },
              max: { description: 'Max' }
            }
          }
        },
        {
          id: '["llm","b200/vllm/nemotron-3.5-super"]',
          name: '   ',
          context_window: 262144,
          available: true,
          kind: 'generation',
          reasoning: {
            default: 'thinking',
            options: {
              none: { description: 'Off' },
              medium: { description: 'Medium' },
              thinking: { description: 'Full thinking' }
            }
          }
        }
      ]
    })

    const parsed = workspaceAcpModels('dsh', dshJson)
    expect(parsed.map((model) => ({ id: model.id, label: model.label }))).toEqual([
      {
        id: '["llm","maxq/vllm/qwen4-35b-a3b-fp8"]',
        label: 'maxq/vllm/qwen4-35b-a3b-fp8'
      },
      {
        id: '["llm","gb300-1/vllm/nemochonk-flash-422b-mxfp4"]',
        label: 'gb300-1/vllm/nemochonk-flash-422b-mxfp4'
      },
      {
        id: '["llm","b200/vllm/nemotron-3.5-super"]',
        label: 'b200/vllm/nemotron-3.5-super'
      }
    ])
    expect(parsed[0].efforts.map((effort) => effort.value)).toEqual(['off', 'low', 'high', 'xhigh'])
    expect(parsed[0].defaultEffort).toBe('high')
    expect(parsed[1].efforts.map((effort) => effort.value)).toEqual(['low', 'high', 'max'])
    expect(parsed[2].efforts.map((effort) => effort.value)).toEqual(['off', 'medium', 'high'])
    expect(parsed[2].defaultEffort).toBe('high')

    const unlistedMenu = modelMenuOptions(
      { origin: 'probe', fetchedAt: 0, models: parsed },
      {
        agent: 'dsh',
        surface: 'chat',
        seed: workspaceLaunchCatalog('dsh'),
        saved: { model: '["llm","strix/retired-model"]' },
        newLaunch: true,
        seedsModel: true
      }
    )
    const modelDescriptor = unlistedMenu.descriptors.find((d) => d.id === 'model')
    const unlistedChoice =
      modelDescriptor?.kind.type === 'select'
        ? modelDescriptor.kind.choices.find(
            (choice) => choice.value === '["llm","strix/retired-model"]'
          )
        : undefined
    expect(unlistedChoice?.label).toBe('strix/retired-model')
  })

  it('tailors workspaceLaunchCatalog unknownModelOptions per agent without duplicate default', () => {
    const unknownEfforts = (agent: Parameters<typeof workspaceLaunchCatalog>[0]) => {
      const option = workspaceLaunchCatalog(agent).unknownModelOptions?.[0]
      return option?.kind.type === 'select' ? option.kind.choices.map((c) => c.value) : []
    }

    expect(unknownEfforts('dsh')).toEqual([
      'off',
      'minimal',
      'low',
      'medium',
      'high',
      'xhigh',
      'max'
    ])
    expect(unknownEfforts('qwen-code')).toEqual(['none', 'low', 'medium', 'high', 'xhigh', 'max'])
    expect(unknownEfforts('opencode')).toEqual([
      'none',
      'minimal',
      'low',
      'medium',
      'high',
      'xhigh',
      'max',
      'thinking'
    ])
    expect(unknownEfforts('opencode2')).toEqual(unknownEfforts('opencode'))
    expect(unknownEfforts('hermes')).toEqual(unknownEfforts('opencode'))
    expect(unknownEfforts('mistral-vibe')).toEqual([
      'off',
      'minimal',
      'low',
      'medium',
      'high',
      'xhigh',
      'max',
      'thinking'
    ])
  })

  it('maps wire efforts cleanly across workspace ACP agents and reasoning tiers', () => {
    const matrixJson = JSON.stringify({
      selected: 'llm/gb300-1/vllm/inkling-2-mini',
      models: [
        {
          id: 'gb300-1/vllm/inkling-2-mini',
          name: 'gb300-1/vllm/inkling-2-mini',
          available: true,
          kind: 'generation',
          reasoning: {
            default: 'high',
            options: {
              none: {},
              minimal: {},
              low: {},
              medium: {},
              high: {},
              xhigh: {}
            }
          }
        },
        {
          id: 'b200/vllm/nemotron-3.5-super',
          name: 'b200/vllm/nemotron-3.5-super',
          available: true,
          kind: 'generation',
          reasoning: {
            default: 'thinking',
            options: {
              none: {},
              medium: {},
              thinking: {}
            }
          }
        }
      ]
    })

    const qwenModels = workspaceAcpModels('qwen-code', matrixJson)
    expect(qwenModels[0].efforts.map((e) => e.value)).toEqual([
      'none',
      'minimal',
      'low',
      'medium',
      'high',
      'xhigh'
    ])
    expect(qwenModels[1].efforts.map((e) => e.value)).toEqual(['none', 'medium', 'default'])
    expect(qwenModels[1].defaultEffort).toBe('default')

    const opencodeModels = workspaceAcpModels('opencode', matrixJson)
    expect(opencodeModels[1].efforts.map((e) => e.value)).toEqual(['none', 'medium', 'thinking'])
    expect(opencodeModels[1].defaultEffort).toBe('thinking')

    const hermesModels = workspaceAcpModels('hermes', matrixJson)
    expect(hermesModels[1].efforts.map((e) => e.value)).toEqual(['none', 'medium', 'thinking'])
    expect(hermesModels[1].defaultEffort).toBe('thinking')

    const vibeModels = workspaceAcpModels('mistral-vibe', matrixJson)
    expect(vibeModels[1].efforts.map((e) => e.value)).toEqual(['off', 'medium', 'thinking'])
    expect(vibeModels[1].defaultEffort).toBe('thinking')

    const openClaudeModels = workspaceAcpModels('openclaude', matrixJson)
    expect(openClaudeModels[0].efforts.map((e) => e.value)).toEqual([
      'none',
      'minimal',
      'low',
      'medium',
      'high',
      'xhigh'
    ])
    expect(openClaudeModels[0].defaultEffort).toBe('high')
    expect(openClaudeModels[1].efforts.map((e) => e.value)).toEqual(['none', 'medium', 'thinking'])
    expect(openClaudeModels[1].defaultEffort).toBe('thinking')
  })

  it('deduplicates Vibe efforts after wire mapping', () => {
    const stdout = JSON.stringify({
      models: [
        {
          id: 'fixture/model',
          reasoning: {
            default: 'none',
            options: { none: {}, off: {}, thinking: {} }
          }
        }
      ]
    })
    const [model] = workspaceAcpModels('mistral-vibe', stdout)
    expect(model.efforts.map((effort) => effort.value)).toEqual(['off', 'thinking'])
    expect(model.defaultEffort).toBe('off')
  })
})
