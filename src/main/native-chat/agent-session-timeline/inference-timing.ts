import type { TurnInference } from '../../../shared/agent-session/journal/agent-journal-turn-lifecycle'

/** Client-side rates are useful only for an uninterrupted, streamed model response. */
export class InferenceTiming {
  private first?: number
  private last?: number
  private interrupted = false

  constructor(private readonly start: number) {}

  output(at: number) {
    this.first ??= at
    this.last = at
  }

  interrupt() {
    this.interrupted = true
  }

  rates(uncached: number, output: number): Partial<TurnInference> {
    if (this.interrupted || !this.first || !this.last || this.last <= this.first || output <= 1) {
      return {}
    }
    const delay = this.first - this.start
    const stream = this.last - this.first
    // Suppress buffered bursts and clocks without enough resolution to time a phase.
    if (stream < 50) {
      return {}
    }
    return {
      ...(uncached > 0 && delay >= 50 ? { prefill: (1000 * uncached) / delay } : {}),
      decode: (1000 * (output - 1)) / stream,
      estimated: true
    }
  }
}
