import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { CircleCheck, CirclePause, Clock3, Loader2, TriangleAlert } from 'lucide-react'
import { ProviderIcon } from './provider-usage-labels'
import { useEffect, useState, type ReactNode } from 'react'
import type { BudgetView, BudgetReport } from '../../../../../shared/agent-usage/gemini-budget'
import { cn } from '@/lib/class-names'

export function useGeminiBudget(enabled: boolean, revision?: number) {
  const [value, setValue] = useState<BudgetView>()
  useEffect(() => {
    if (!enabled || !window.api?.rateLimits?.getGeminiBudget) {
      return
    }
    let version = 0
    const refresh = () => {
      const request = ++version
      void window.api.rateLimits
        .getGeminiBudget?.()
        .then((v) => {
          if (request === version) {
            setValue(v)
          }
        })
        .catch(() => {
          if (request === version) {
            setValue({ status: 'error', error: 'Unable to read local usage.' })
          }
        })
    }
    const unsubscribe = window.api.rateLimits.onGeminiBudgetChanged?.(refresh)
    const timer = setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    refresh()
    return () => {
      version++
      unsubscribe?.()
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [enabled, revision])
  return enabled ? value : undefined
}
export function budgetAmount(r: BudgetReport) {
  const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: r.currency })
  return [money.format(r.cost), money.format(r.target)].join(' / ')
}
function Age({ at, now }: { at: number; now: number }) {
  const delta = Math.max(0, Math.floor((now - at) / 60000))
  const time = new Date(at)
  const exact = time.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'long' })
  return (
    <time dateTime={time.toISOString()} title={exact} aria-label={exact}>
      {delta < 1
        ? 'just now'
        : delta < 60
          ? `${delta} min ago`
          : delta < 1440
            ? `${Math.floor(delta / 60)} hr ago`
            : `${Math.floor(delta / 1440)} days ago`}
    </time>
  )
}
const stripes = {
  backgroundImage: 'repeating-linear-gradient(120deg, transparent 0 3px, var(--background) 3px 5px)'
}
function amountWithEstimate(report: BudgetReport, estimate = 0) {
  return estimate > 0
    ? `≈${budgetAmount({ ...report, cost: report.cost + estimate })}`
    : budgetAmount(report)
}

function Meter({
  confirmed,
  percent,
  label
}: {
  confirmed: number
  percent: number
  label: string
}) {
  const clamped = Math.max(0, Math.min(100, percent))
  const solid = Math.max(0, Math.min(clamped, confirmed))
  const color =
    percent >= 100 ? 'bg-destructive' : percent >= 80 ? 'bg-status-warning' : 'bg-status-success'
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      className="flex h-1.5 overflow-hidden rounded-full bg-foreground/10"
    >
      <div className={color} style={{ width: `${solid}%` }} />
      {clamped > solid && (
        <div className={color} style={{ ...stripes, width: `${clamped - solid}%` }} />
      )}
    </div>
  )
}
const connectionStatus = {
  ready: { label: 'Connected', icon: CircleCheck },
  connecting: { label: 'Connecting…', icon: Loader2 },
  waiting: { label: 'Connected', icon: CircleCheck },
  stale: { label: 'Stale', icon: Clock3 },
  error: { label: 'Check connection', icon: TriangleAlert },
  off: { label: 'Paused', icon: CirclePause }
}

export function budgetDescription(view: BudgetView) {
  return [
    'Gemini API',
    view.report && amountWithEstimate(view.report, view.estimatedUsd),
    connectionStatus[view.status].label
  ]
    .filter(Boolean)
    .join(' · ')
}

export function GeminiBudgetChip({ view, compact }: { view: BudgetView; compact: boolean }) {
  const { report, status } = view
  const { icon: StatusIcon } = connectionStatus[status]
  return (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap tabular-nums">
      <ProviderIcon provider="gemini" size={12} />
      {report && !compact ? amountWithEstimate(report, view.estimatedUsd) : 'API'}
      {status !== 'ready' && (
        <StatusIcon
          aria-hidden="true"
          className={cn(
            'size-3',
            status === 'connecting' && 'animate-spin',
            (status === 'stale' || status === 'error') && 'text-status-warning-text'
          )}
        />
      )}
    </span>
  )
}

export function monthlyBudgetLabel(view: BudgetView) {
  if (view.report) {
    return `${amountWithEstimate(view.report, view.estimatedUsd)} this month${view.status === 'stale' ? ' · stale' : ''}`
  }
  return view.status === 'waiting'
    ? 'Waiting for first report'
    : connectionStatus[view.status].label
}

export function GeminiBudgetStatus({
  view,
  settings = false,
  embedded = false,
  actions
}: {
  view: BudgetView
  settings?: boolean
  embedded?: boolean
  actions?: ReactNode
}) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(t)
  }, [])
  const { report, quota, status, connection } = view
  const { label, icon: StatusIcon } = connectionStatus[status]
  const estimate = view.estimatedUsd ?? 0
  const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' })
  const extra = estimate < 0.01 ? `<${money.format(0.01)}` : money.format(estimate)
  const confirmed = report ? (100 * report.cost) / report.target : 0
  const pct = report ? (100 * (report.cost + estimate)) / report.target : 0
  return (
    <div className="space-y-3 text-xs">
      {quota && (
        <div className="space-y-1.5">
          <div className="font-medium">Last Google quota on this host</div>
          <div className="text-muted-foreground">
            Cached · Checked <Age now={now} at={quota.checked} />
          </div>
          {quota.windows.map((w, i) => (
            <div key={i} className="flex items-center justify-between gap-2">
              <span className="truncate">{w.name}</span>
              <span className="shrink-0 tabular-nums">
                {w.reset && w.reset <= now ? 'Reset passed' : `${Math.round(100 - w.used)}% left`}
              </span>
            </div>
          ))}
        </div>
      )}
      {(status !== 'off' || (connection && settings)) && (
        <div className={cn('space-y-1.5', quota && 'border-t border-border pt-3')}>
          {!embedded && (
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              {!settings && (
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <ProviderIcon provider="gemini" size={14} />
                  Gemini API · Monthly
                </span>
              )}
              <span
                className={cn(
                  'inline-flex items-center gap-1',
                  !settings && 'text-2xs',
                  status === 'stale' || status === 'error'
                    ? 'text-status-warning-text'
                    : 'text-muted-foreground'
                )}
              >
                <StatusIcon
                  aria-hidden="true"
                  className={cn(
                    'size-3.5',
                    status === 'connecting' && 'animate-spin',
                    (status === 'ready' || status === 'waiting') && 'text-status-success'
                  )}
                />
                {label}
              </span>
              {actions}
            </div>
          )}
          {connection && !embedded && (
            <p className="text-muted-foreground">
              <span className="break-all">{connection.project}</span>{' '}
              <span className="whitespace-nowrap">· Before credits</span>
            </p>
          )}
          {report ? (
            <>
              <div className="flex justify-between gap-2 font-medium tabular-nums">
                <span>
                  {amountWithEstimate(report, estimate)}
                  {embedded ? ' this month' : ''}
                </span>
                <span>{pct.toFixed(1)}%</span>
              </div>
              <Meter
                confirmed={confirmed}
                percent={pct}
                label={
                  estimate > 0
                    ? 'Estimated monthly Gemini API budget used'
                    : 'Monthly Gemini API budget used'
                }
              />
              {estimate > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                  <span>Google {money.format(report.cost)}</span>
                  <span className="inline-flex items-center gap-1">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-4 rounded-full bg-foreground"
                      style={stripes}
                    />
                    Orca estimate +{extra}
                  </span>
                </div>
              )}
              <p className="text-muted-foreground">
                {embedded && (status === 'stale' ? 'Stale · ' : '')}
                {embedded && 'Project budget before credits · '}
                Google published <Age now={now} at={Date.parse(report.published)} />
              </p>
            </>
          ) : status === 'waiting' ? (
            <p>{embedded && 'Connected · '}Waiting for the first report this month…</p>
          ) : embedded ? (
            <p>{label}</p>
          ) : null}
          {status !== 'off' && (
            <div className="text-muted-foreground">
              Last Pub/Sub receipt{' '}
              {view.lastReceipt ? <Age now={now} at={view.lastReceipt} /> : 'pending'}
              {view.repeat ? ' · Repeat or older report' : ''}
            </div>
          )}
          {report && report.received !== view.lastReceipt && (
            <p className="text-muted-foreground">
              Displayed report received <Age now={now} at={report.received} />
            </p>
          )}
          {view.turns !== undefined && (
            <p>
              {view.turns} Orca API {view.turns === 1 ? 'turn' : 'turns'} since publication
              {view.turns > (view.pricedTurns ?? 0) && (
                <> · {view.turns - (view.pricedTurns ?? 0)} unpriced</>
              )}
            </p>
          )}
          {view.error && (
            <p role="status" className="text-status-warning-text">
              {view.error}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export function visibleBudget(
  snapshot: BudgetView | undefined,
  enabled: boolean,
  live: { status: string; usageMetadata?: { chatBilledMethod?: unknown } } | null
) {
  const cached =
    enabled && (live?.status !== 'ok' || live.usageMetadata?.chatBilledMethod)
      ? snapshot?.quota
      : undefined
  return snapshot && (snapshot.status !== 'off' || cached)
    ? { ...snapshot, quota: cached }
    : undefined
}

// The saved method can arrive before the usage service publishes its first reading.
export function withLocalBudget(
  reading: ProviderRateLimits | null,
  connection: BudgetView['connection'],
  runtime?: string,
  method?: string
): ProviderRateLimits | null {
  return connection &&
    runtime !== 'wsl' &&
    method === 'gemini-api-key' &&
    !reading?.usageMetadata &&
    !reading?.updatedAt &&
    (!reading || reading.status !== 'ok')
    ? {
        provider: 'antigravity',
        session: null,
        weekly: null,
        status: 'unavailable',
        updatedAt: 0,
        error: null,
        usageMetadata: { chatBilledMethod: 'gemini-api-key' }
      }
    : reading
}
