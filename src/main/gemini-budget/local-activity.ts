import type { SessionUpdate, Usage } from '../acp/generated/acp-protocol.generated'
import { GeminiTurnMeter } from './estimate'

type Observer = (id: string, at: number, estimateUsd?: number) => void
let observer: Observer | undefined
let revision = 0
export function setActivityObserver(next?: Observer) {
  observer = next
  revision++
}
export function observeApiChat(
  sessionId: string,
  model: () => string | undefined = () => undefined
) {
  const start = revision
  let meter: GeminiTurnMeter | undefined
  function record(id: string, at: number, usage?: Usage | null) {
    if (start !== revision || !observer) {
      return
    }
    const turn = meter?.id === id ? meter : new GeminiTurnMeter(id)
    meter = undefined
    observer(JSON.stringify([sessionId, id]), at, turn.estimate(model() ?? '', usage))
  }
  record.update = (id: string, update: SessionUpdate) => {
    if (start !== revision || !observer) {
      return
    }
    if (meter?.id !== id) {
      meter = new GeminiTurnMeter(id)
    }
    meter.observe(update, update.sessionUpdate === 'usage_update' ? (model() ?? '') : '')
  }
  return record
}
export function invalidateActivitySource() {
  revision++
  observer = undefined
  onInvalidated?.()
}
let onInvalidated: (() => void) | undefined
export function onActivitySourceChange(listener: () => void) {
  onInvalidated = listener
}
