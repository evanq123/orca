import { translate } from '@/i18n/i18n'
import {
  FileKey,
  Link2Off,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plug,
  RefreshCw,
  Trash2
} from 'lucide-react'
import { SettingsIconButton } from '../settings/form-controls/SettingsIconButton'
import { useState } from 'react'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Checkbox } from '../ui/checkbox'
import { SettingsGroup } from '../settings/section-layout/SettingsGroup'
import { GeminiBudgetStatus, useGeminiBudget } from '../status-bar/usage/GeminiBudgetStatus'
import type { BudgetAction, BudgetConnection } from '../../../../shared/agent-usage/gemini-budget'

const fields = [
  ['project', 'Billed project ID', 'my-gemini-project'],
  [
    'subscription',
    'Pub/Sub pull subscription',
    'projects/my-gemini-project/subscriptions/orca-gemini-budget-sub'
  ],
  ['billingAccount', 'Billing account ID', 'XXXXXX-XXXXXX-XXXXXX'],
  ['budgetId', 'Budget ID', 'Budget resource ID, without the path']
] as const
export function GeminiBudgetSettings() {
  const view = useGeminiBudget(true)
  const [draft, setDraft] = useState<BudgetConnection>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState<'disconnect' | 'forgetQuota'>()
  if (!view || !window.api.rateLimits.manageGeminiBudget) {
    return null
  }
  const invoke = async (action: BudgetAction, config = draft) => {
    setBusy(true)
    setError('')
    try {
      const next = await window.api.rateLimits.manageGeminiBudget?.(action, config)
      if (action === 'forgetQuota') {
        setConfirm(undefined)
      } else if (next?.error) {
        setError(next.error)
      } else if (next?.connection || action === 'disconnect') {
        setDraft(undefined)
        setConfirm(undefined)
      }
    } catch {
      setError('Unable to update this budget. Check protected storage and try again.')
    }
    setBusy(false)
  }
  const paused = view.status === 'off'
  const actions =
    view.connection && !draft && !confirm ? (
      <div
        className="flex items-center gap-0.5"
        role="group"
        aria-label={translate('fork.GeminiBudgetSettings.55f0294afa', 'Gemini API budget controls')}
      >
        <SettingsIconButton
          icon={paused ? Play : Pause}
          label={
            paused
              ? translate('fork.GeminiBudgetSettings.258cfd41f3', 'Resume budget updates')
              : translate('fork.GeminiBudgetSettings.fa7bf8296c', 'Pause budget updates')
          }
          disabled={busy}
          onClick={() => void invoke(paused ? 'enable' : 'disable')}
        />
        {!paused && (
          <SettingsIconButton
            icon={RefreshCw}
            label={translate('fork.GeminiBudgetSettings.eb4a3e194b', 'Reconnect to Pub/Sub')}
            disabled={busy}
            onClick={() => void invoke('retry')}
          />
        )}
        <SettingsIconButton
          icon={Pencil}
          label={translate('fork.GeminiBudgetSettings.047f9f9515', 'Edit connection')}
          disabled={busy}
          onClick={() => setDraft(view.connection)}
        />
        <SettingsIconButton
          icon={Link2Off}
          label={translate('fork.GeminiBudgetSettings.ff71f7d358', 'Disconnect billing')}
          destructive
          disabled={busy}
          onClick={() => setConfirm('disconnect')}
        />
      </div>
    ) : undefined
  return (
    <SettingsGroup
      id="gemini-api-budget"
      title={translate('fork.GeminiBudgetSettings.501a2085c3', 'Gemini API budget')}
      description={translate(
        'fork.GeminiBudgetSettings.fed355a17f',
        'Track monthly Google Cloud spending for one project, across all API keys. Reports can lag by several hours.'
      )}
    >
      <div className="space-y-3 py-4 text-settings-detail">
        {(view.connection || !paused) && !draft && (
          <GeminiBudgetStatus view={{ ...view, quota: undefined }} settings actions={actions} />
        )}
        {!draft && view.connection && !confirm && (
          <label className="flex items-start gap-2">
            <Checkbox
              className="mt-0.5"
              disabled={busy}
              checked={view.connection.trackActivity}
              onCheckedChange={(v) => {
                if (view.connection) {
                  void invoke('setActivity', { ...view.connection, trackActivity: v === true })
                }
              }}
            />
            <span>
              {translate(
                'fork.GeminiBudgetSettings.cdf52a7a4a',
                'Estimate Orca spending between Google reports'
              )}
              <span className="block text-muted-foreground">
                {translate(
                  'fork.GeminiBudgetSettings.d0ce064053',
                  'Enable only if your Gemini API key belongs to'
                )}{' '}
                {view.connection.project}
                {translate(
                  'fork.GeminiBudgetSettings.aafb3a0ea8',
                  '. Stripes show estimated token costs from new chats. Each report replaces earlier estimates, even when billing lags.'
                )}
              </span>
            </span>
          </label>
        )}
        {!draft && !view.connection && !confirm && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setDraft({
                project: '',
                subscription: '',
                billingAccount: '',
                budgetId: '',
                trackActivity: false
              })
            }
          >
            <Plug aria-hidden="true" />
            {translate('fork.GeminiBudgetSettings.50c310603c', 'Set up Pub/Sub')}
          </Button>
        )}
        {draft && (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              void invoke('connect')
            }}
          >
            <p className="text-muted-foreground">
              {translate(
                'fork.GeminiBudgetSettings.3424ac7de3',
                'Use a dedicated pull subscription for a fixed monthly USD budget filtered to Gemini API with savings excluded. Verify the project in Google Cloud. Budget notifications do not identify the project.'
              )}
            </p>
            {fields.map(([key, label, placeholder]) => (
              <label key={key} className="grid gap-1.5">
                {label}
                <Input
                  required
                  value={draft[key]}
                  placeholder={placeholder}
                  onChange={(event) => setDraft({ ...draft, [key]: event.currentTarget.value })}
                />
              </label>
            ))}
            <label className="flex items-center gap-2">
              <Checkbox
                checked={draft.trackActivity}
                onCheckedChange={(v) => setDraft({ ...draft, trackActivity: v === true })}
              />
              {translate(
                'fork.GeminiBudgetSettings.f8daded9fc',
                'My Gemini key belongs to this project. Estimate Orca spending between Google reports for new chats.'
              )}
            </label>
            <p className="text-muted-foreground">
              {translate(
                'fork.GeminiBudgetSettings.65f99be299',
                'Choose an impersonated ADC or dedicated service account JSON file with Pub/Sub Subscriber access only. Orca saves a copy with OS protection and reconnects on startup. Leave your Gemini API key in AI Accounts.'
              )}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setDraft(undefined)
                  setError('')
                }}
              >
                {translate('fork.GeminiBudgetSettings.19766ed6cc', 'Cancel')}
              </Button>
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? (
                  <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                ) : (
                  <FileKey aria-hidden="true" />
                )}
                {busy
                  ? translate('fork.GeminiBudgetSettings.72021eb70e', 'Connecting…')
                  : translate(
                      'fork.GeminiBudgetSettings.6fa2ff248c',
                      'Choose credentials and connect'
                    )}
              </Button>
            </div>
          </form>
        )}
        {error && error !== view.error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {view.quota && !draft && (
          <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
            <div>
              <div>
                {translate(
                  'fork.GeminiBudgetSettings.cfa20c10d4',
                  'Last Google quota on this host'
                )}
              </div>
              <div className="text-muted-foreground">
                {new Date(view.quota.checked).toLocaleString()}
              </div>
            </div>
            <SettingsIconButton
              icon={Trash2}
              label={translate('fork.GeminiBudgetSettings.6e8f41bc32', 'Forget cached quota')}
              destructive
              disabled={busy || Boolean(confirm)}
              onClick={() => setConfirm('forgetQuota')}
            />
          </div>
        )}
        {confirm && (
          <div className="space-y-2 border-t border-border pt-3">
            <p>
              {confirm === 'disconnect'
                ? translate(
                    'fork.GeminiBudgetSettings.90812be0b8',
                    'Remove the saved Pub/Sub connection and cached budget from this device?'
                  )
                : translate(
                    'fork.GeminiBudgetSettings.f8423fd915',
                    'Remove the cached Google quota from this device?'
                  )}
            </p>
            <div className="flex justify-end gap-2">
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => setConfirm(undefined)}
              >
                {translate('fork.GeminiBudgetSettings.19766ed6cc', 'Cancel')}
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={busy}
                onClick={() => void invoke(confirm)}
              >
                {confirm === 'disconnect'
                  ? translate('fork.GeminiBudgetSettings.acfc5be785', 'Disconnect')
                  : translate('fork.GeminiBudgetSettings.4993400bfa', 'Forget quota')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </SettingsGroup>
  )
}
