import { InferenceTiming } from '../../native-chat/agent-session-timeline/inference-timing'
import type { ProviderTimelineEvent } from '../../native-chat/agent-session-timeline/provider-timeline-event'
import type { PromptResponse, SessionUpdate } from '../generated/acp-protocol.generated'

const harnesses = new Set([
  'openclaude',
  'opencodex',
  'opencode',
  'opencode2',
  'dsh',
  'hermes',
  'qwen-code',
  'omp',
  'mistral-vibe'
])

function rate(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
}

export class AcpInference {
  private turn?: string
  private timing?: InferenceTiming

  static forAgent(agent?: string) {
    return agent && harnesses.has(agent) ? new AcpInference() : undefined
  }

  start(turn: string, at: number, adopted = false) {
    this.turn = turn
    this.timing = new InferenceTiming(at)
    if (adopted) {
      this.timing.interrupt()
    }
  }

  observe(turn: string | undefined, update: SessionUpdate | undefined, at: number) {
    if (!this.timing || turn !== this.turn) {
      return
    }
    if (update?.sessionUpdate === 'tool_call' || update?.sessionUpdate === 'tool_call_update') {
      this.timing.interrupt()
    }
    if (
      (update?.sessionUpdate === 'agent_message_chunk' ||
        update?.sessionUpdate === 'agent_thought_chunk') &&
      update.content.type === 'text' &&
      update.content.text.length > 0
    ) {
      this.timing.output(at)
    }
  }

  finish(events: ProviderTimelineEvent[], response: PromptResponse) {
    const { usage } = response
    if (!usage || !this.timing || response.stopReason !== 'end_turn') {
      return
    }
    const cached = (usage.cachedReadTokens ?? 0) + (usage.cachedWriteTokens ?? 0)
    // Workspace ACP adapters split cache reads and writes out of inputTokens.
    const output = usage.outputTokens
    const input =
      usage.inputTokens + (usage.totalTokens >= usage.inputTokens + output + cached ? cached : 0)
    if (!Number.isSafeInteger(input + output) || input + output === 0) {
      return
    }
    const timings = usage._meta?.timings ?? response._meta?.timings
    const prefill =
      timings && typeof timings === 'object' && 'prompt_per_second' in timings
        ? rate(timings.prompt_per_second)
        : undefined
    const decode =
      timings && typeof timings === 'object' && 'predicted_per_second' in timings
        ? rate(timings.predicted_per_second)
        : undefined
    const speeds =
      prefill || decode
        ? { ...(prefill ? { prefill } : {}), ...(decode ? { decode } : {}) }
        : this.timing.rates(input - cached, output)
    for (const event of events) {
      if (
        event.type === 'turn.end' &&
        event.turn === this.turn &&
        event.state === 'completed' &&
        event.outcome === 'success'
      ) {
        event.inference = { input, output, ...speeds }
      }
    }
  }
}
