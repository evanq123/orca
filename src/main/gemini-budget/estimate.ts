import type { SessionUpdate, Usage } from '../acp/generated/acp-protocol.generated'
import { parseAntigravityLevelModelId } from '../../shared/agent-session/options/catalog-providers/agent-session-option-catalog-antigravity'

// Standard text USD per million tokens, https://ai.google.dev/gemini-api/docs/pricing (2026-12-23).
function rates(model: string, input: number): [number, number, number] | undefined {
  switch (parseAntigravityLevelModelId(model)?.family ?? model) {
    case 'gemini-4-carbon':
      return [4, 20, 0.2]
    case 'gemini-4-neon':
      return [3, 15, 0.15]
    case 'gemini-helium':
    case 'gemini-4-hydrogen':
      return [1.5, 7.5, 0.075]
    case 'gemini-3.5-flash-lite':
      return [0.3, 2.5, 0.03]
    case 'gemini-3.1-flash-lite':
      return [0.25, 1.5, 0.025]
    case 'gemini-3.1-pro':
    case 'gemini-3.1-pro-preview':
      return input > 200000 ? [4, 18, 0.4] : [2, 12, 0.2]
    case 'gemini-3-flash':
    case 'gemini-3-flash-preview':
      return [0.5, 3, 0.05]
    default:
      return undefined
  }
}

function price(model: string, input: number, output: number, cached = 0) {
  const rate = rates(model, input)
  if (
    !rate ||
    ![input, output, cached].every(Number.isSafeInteger) ||
    input + output <= 0 ||
    cached > input
  ) {
    return undefined
  }
  return ((input - cached) * rate[0] + output * rate[1] + cached * rate[2]) / 1_000_000
}

export class GeminiTurnMeter {
  private chars = 0
  private steps = 0
  private subtotal = 0
  private incomplete = false

  constructor(readonly id: string) {}

  observe(update: SessionUpdate, model: string) {
    if (
      update.sessionUpdate === 'agent_message_chunk' ||
      update.sessionUpdate === 'agent_thought_chunk'
    ) {
      if (update.content.type === 'text') {
        this.chars += update.content.text.length
      }
    } else if (update.sessionUpdate === 'usage_update' && this.chars > 0) {
      // agy sends a context snapshot per step, including an initial seed before any output.
      const output = Math.ceil(this.chars / 4)
      const usd =
        update.used > 0 ? price(model, Math.max(0, update.used - output), output) : undefined
      if (usd === undefined) {
        this.incomplete = true
      } else {
        this.subtotal += usd
      }
      this.steps++
      this.chars = 0
    }
  }

  estimate(model: string, usage?: Usage | null) {
    if (usage && usage.totalTokens > 0) {
      let { inputTokens: input, outputTokens: output } = usage
      const cached = usage.cachedReadTokens ?? 0
      const thought = usage.thoughtTokens ?? 0
      // Some providers include these subtotals in input/output. Count each token once.
      const extra = usage.totalTokens - input - output
      if (extra > 0) {
        if (extra === cached + thought) {
          input += cached
          output += thought
        } else if (extra === thought) {
          output += thought
        } else if (extra === cached) {
          input += cached
        } else {
          return undefined
        }
      } else if (extra < 0) {
        return undefined
      }
      return price(model, input, output, cached)
    }
    return this.steps && !this.incomplete && !this.chars ? this.subtotal : undefined
  }
}
