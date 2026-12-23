import type { BudgetView, BudgetConnection } from '../../shared/agent-usage/gemini-budget'
import { thisMonth, type Ledger } from './notification'
export function presentBudget(
  settings: { connection: BudgetConnection; enabled: boolean } | undefined,
  ledger: Ledger,
  connected: boolean,
  error: string | undefined,
  now: number
): BudgetView {
  if (!settings?.enabled) {
    return { status: error ? 'error' : 'off', connection: settings?.connection, error }
  }
  const report = ledger.report && thisMonth(ledger.report, now) ? ledger.report : undefined
  const cutoff = report && Date.parse(report.published)
  const recent =
    cutoff !== undefined && settings.connection.trackActivity
      ? ledger.activity.filter((a) => a.at > cutoff)
      : undefined
  const priced = recent?.filter((a) => a.estimateUsd !== undefined)
  const stale = report && (!connected || error || now - Date.parse(report.published) > 86400000)
  return {
    status: report
      ? stale
        ? 'stale'
        : 'ready'
      : error
        ? 'error'
        : connected
          ? 'waiting'
          : 'connecting',
    connection: settings.connection,
    report,
    error,
    lastReceipt: ledger.lastReceipt,
    repeat: ledger.repeat,
    turns: recent?.length,
    pricedTurns: priced?.length,
    estimatedUsd: priced?.length
      ? priced.reduce((sum, a) => sum + (a.estimateUsd ?? 0), 0)
      : undefined
  }
}
