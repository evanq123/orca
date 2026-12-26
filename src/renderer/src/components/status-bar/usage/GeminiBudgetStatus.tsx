import { translate } from '@/i18n/i18n'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { getConnectionStatus } from './gemini-budget-connection'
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
    const requestState = { version: 0 }
    const refresh = () => {
      requestState.version += 1
      const request = requestState.version
      void window.api.rateLimits
        .getGeminiBudget?.()
        .then((v) => {
          if (request === requestState.version) {
            setValue(v)
          }
        })
        .catch(() => {
          if (request === requestState.version) {
            setValue({
              status: 'error',
              error: translate('fork.GeminiBudgetStatus.8f96c99ae2', 'Unable to read local usage.')
            })
          }
        })
    }
    const unsubscribe = window.api.rateLimits.onGeminiBudgetChanged?.(refresh)
    const stop = installWindowVisibilityInterval({ run: refresh, intervalMs: 60000 })
    window.addEventListener('focus', refresh)
    refresh()
    return () => {
      requestState.version += 1
      unsubscribe?.()
      stop()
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
        ? translate('fork.GeminiBudgetStatus.7ddb44d8a5', 'just now')
        : delta < 60
          ? translate('fork.GeminiBudgetStatus.b6a6dd01d8', '{{value0}} min ago', { value0: delta })
          : delta < 1440
            ? translate('fork.GeminiBudgetStatus.9ee59986a1', '{{value0}} hr ago', {
                value0: Math.floor(delta / 60)
              })
            : translate('fork.GeminiBudgetStatus.f5ab2b9a3b', '{{value0}} days ago', {
                value0: Math.floor(delta / 1440)
              })}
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
export function budgetDescription(view: BudgetView) {
  return [
    'Gemini API',
    view.report && amountWithEstimate(view.report, view.estimatedUsd),
    getConnectionStatus()[view.status].label
  ]
    .filter(Boolean)
    .join(' · ')
}

export function GeminiBudgetChip({ view, compact }: { view: BudgetView; compact: boolean }) {
  const { report, status } = view
  const { icon: StatusIcon } = getConnectionStatus()[status]
  return (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap tabular-nums">
      <ProviderIcon provider="gemini" size={12} />
      {report && !compact
        ? amountWithEstimate(report, view.estimatedUsd)
        : translate('fork.GeminiBudgetStatus.c8e5998f6a', 'API')}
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
    return translate('fork.GeminiBudgetStatus.5a7ba8b4eb', '{{value0}} this month{{value1}}', {
      value0: amountWithEstimate(view.report, view.estimatedUsd),
      value1: view.status === 'stale' ? ' · stale' : ''
    })
  }
  return view.status === 'waiting'
    ? 'Waiting for first report'
    : getConnectionStatus()[view.status].label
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
    return installWindowVisibilityInterval({ run: () => setNow(Date.now()), intervalMs: 30000 })
  }, [])
  const { report, quota, status, connection } = view
  const { label, icon: StatusIcon } = getConnectionStatus()[status]
  const estimate = view.estimatedUsd ?? 0
  const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' })
  const extra = estimate < 0.01 ? `<${money.format(0.01)}` : money.format(estimate)
  const confirmed = report ? (100 * report.cost) / report.target : 0
  const pct = report ? (100 * (report.cost + estimate)) / report.target : 0
  return (
    <div className="space-y-3 text-xs">
      {quota && (
        <div className="space-y-1.5">
          <div className="font-medium">
            {translate('fork.GeminiBudgetStatus.cfa20c10d4', 'Last Google quota on this host')}
          </div>
          <div className="text-muted-foreground">
            {translate('fork.GeminiBudgetStatus.fa154505c3', 'Cached · Checked')}{' '}
            <Age now={now} at={quota.checked} />
          </div>
          {quota.windows.map((w, i) => (
            <div key={i} className="flex items-center justify-between gap-2">
              <span className="truncate">{w.name}</span>
              <span className="shrink-0 tabular-nums">
                {w.reset && w.reset <= now
                  ? translate('fork.GeminiBudgetStatus.4e265cf8fc', 'Reset passed')
                  : translate('fork.GeminiBudgetStatus.f85d2d9a38', '{{value0}}% left', {
                      value0: Math.round(100 - w.used)
                    })}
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
                  {translate('fork.GeminiBudgetStatus.2a01618200', 'Gemini API · Monthly')}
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
              <span className="whitespace-nowrap">
                {translate('fork.GeminiBudgetStatus.17b286b7d7', '· Before credits')}
              </span>
            </p>
          )}
          {report ? (
            <>
              <div className="flex justify-between gap-2 font-medium tabular-nums">
                <span>
                  {amountWithEstimate(report, estimate)}
                  {embedded ? translate('fork.GeminiBudgetStatus.5510b12a58', 'this month') : ''}
                </span>
                <span>{pct.toFixed(1)}%</span>
              </div>
              <Meter
                confirmed={confirmed}
                percent={pct}
                label={
                  estimate > 0
                    ? translate(
                        'fork.GeminiBudgetStatus.55bddddcb4',
                        'Estimated monthly Gemini API budget used'
                      )
                    : translate(
                        'fork.GeminiBudgetStatus.0831e2b7aa',
                        'Monthly Gemini API budget used'
                      )
                }
              />
              {estimate > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                  <span>
                    {translate('fork.GeminiBudgetStatus.ce770667e5', 'Google')}{' '}
                    {money.format(report.cost)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-4 rounded-full bg-foreground"
                      style={stripes}
                    />
                    {translate('fork.GeminiBudgetStatus.1737b937ed', 'Orca estimate +')}
                    {extra}
                  </span>
                </div>
              )}
              <p className="text-muted-foreground">
                {embedded &&
                  (status === 'stale'
                    ? translate('fork.GeminiBudgetStatus.679e370743', 'Stale ·')
                    : '')}
                {embedded &&
                  translate(
                    'fork.GeminiBudgetStatus.24e94f83ba',
                    'Project budget before credits ·'
                  )}
                {translate('fork.GeminiBudgetStatus.661be9438f', 'Google published')}{' '}
                <Age now={now} at={Date.parse(report.published)} />
              </p>
            </>
          ) : status === 'waiting' ? (
            <p>
              {embedded && translate('fork.GeminiBudgetStatus.5206f2a21e', 'Connected ·')}
              {translate(
                'fork.GeminiBudgetStatus.c516115246',
                'Waiting for the first report this month…'
              )}
            </p>
          ) : embedded ? (
            <p>{label}</p>
          ) : null}
          {status !== 'off' && (
            <div className="text-muted-foreground">
              {translate('fork.GeminiBudgetStatus.9b4aa86b9b', 'Last Pub/Sub receipt')}{' '}
              {view.lastReceipt ? (
                <Age now={now} at={view.lastReceipt} />
              ) : (
                translate('fork.GeminiBudgetStatus.62a2fed3d6', 'pending')
              )}
              {view.repeat
                ? translate('fork.GeminiBudgetStatus.bbaf7e49ab', '· Repeat or older report')
                : ''}
            </div>
          )}
          {report && report.received !== view.lastReceipt && (
            <p className="text-muted-foreground">
              {translate('fork.GeminiBudgetStatus.06591970cb', 'Displayed report received')}{' '}
              <Age now={now} at={report.received} />
            </p>
          )}
          {view.turns !== undefined && (
            <p>
              {view.turns} {translate('fork.GeminiBudgetStatus.baac2fd21b', 'Orca API')}{' '}
              {view.turns === 1
                ? translate('fork.GeminiBudgetStatus.9b473845f6', 'turn')
                : translate('fork.GeminiBudgetStatus.6976a029d0', 'turns')}{' '}
              {translate('fork.GeminiBudgetStatus.faf2af039b', 'since publication')}
              {view.turns > (view.pricedTurns ?? 0) && (
                <>
                  {' '}
                  · {view.turns - (view.pricedTurns ?? 0)}{' '}
                  {translate('fork.GeminiBudgetStatus.b894c55492', 'unpriced')}
                </>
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
