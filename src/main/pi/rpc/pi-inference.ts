import { InferenceTiming } from '../../native-chat/agent-session-timeline/inference-timing'
import type { ProviderTimelineEvent } from '../../native-chat/agent-session-timeline/provider-timeline-event'
import type { PiRpcMessage } from './rpc-protocol'

export class PiInference {
  private timing: InferenceTiming
  private input = 0
  private output = 0
  private uncached = 0
  private incomplete = false
  constructor(at: number) {
    this.timing = new InferenceTiming(at)
  }

  update(events: ProviderTimelineEvent[], at: number, ended?: PiRpcMessage) {
    if (events.some((e) => e.type === 'text.delta' && e.text)) {
      this.timing.output(at)
    }
    if (ended?.role !== 'assistant') {
      return
    }
    if (!ended.usage) {
      this.incomplete = true
      return
    }
    if (this.input || this.output) {
      this.timing.interrupt()
    }
    const { input, output, cacheRead, cacheWrite } = ended.usage
    this.uncached += input
    this.input += input + cacheRead + cacheWrite
    this.output += output
  }

  finish(events: ProviderTimelineEvent[]) {
    const total = this.input + this.output
    if (
      this.incomplete ||
      !total ||
      !Number.isSafeInteger(this.input) ||
      !Number.isSafeInteger(this.output)
    ) {
      return events
    }
    for (const event of events) {
      if (event.type === 'turn.end' && event.outcome === 'success') {
        event.inference = {
          input: this.input,
          output: this.output,
          ...this.timing.rates(this.uncached, this.output)
        }
      }
    }
    return events
  }
}
