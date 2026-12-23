import { useEffect, useId, useState } from 'react'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type {
  CodexBillingRequest,
  CodexBillingStatus
} from '../../../../../../shared/agent-accounts/managed-account-types'
import { formatBilledUsd } from '../../../../../../shared/agent-usage/display/api-spend-format'
import { openAiBillingDetails } from '../../../status-bar/usage/usage-chip-title'
import { Button } from '../../../ui/button'
import { Checkbox } from '../../../ui/checkbox'
import { Input } from '../../../ui/input'
import { Label } from '../../../ui/label'
import { useRequiredField } from '../../../ui/field-error'

export function CodexBillingForm({ accountId }: { accountId: string }) {
  const t = useTranslate()
  const locale = useIntlLocale()
  const [status, setStatus] = useState<CodexBillingStatus>()
  const [busy, setBusy] = useState(false)
  const [adminKey, setAdminKey] = useState('')
  const [projectId, setProjectId] = useState('')
  const [remember, setRemember] = useState(false)
  const keyField = useRequiredField(adminKey)
  const projectField = useRequiredField(projectId)
  const keyId = useId()
  const projectInput = useId()
  const rememberId = useId()
  useEffect(() => {
    let live = true
    void window.api.codexAccounts
      .billing({ accountId, action: 'status' })
      .then((result) => {
        if (live) {
          setStatus(result)
        }
      })
      .catch(() => {
        if (live) {
          setStatus({ storage: 'off', issue: 'request' })
        }
      })
    return () => {
      live = false
    }
  }, [accountId])

  async function request(action: CodexBillingRequest) {
    setBusy(true)
    setAdminKey('')
    try {
      setStatus(await window.api.codexAccounts.billing(action))
    } catch {
      setStatus({ storage: status?.storage ?? 'off', issue: 'request' })
    } finally {
      setBusy(false)
    }
  }
  const reading = status?.reading
  const issue = status?.issue
  const errors = {
    credentials: t(
      'accounts.codex.adminDenied',
      'Check the OpenAI Admin key and its organization permissions.'
    ),
    match: t(
      'accounts.codex.matchFailed',
      'Could not identify one active key in this project. Check the project ID and saved API key.'
    ),
    project: t('accounts.codex.projectFailed', 'Enter the project ID for this API key.'),
    storage: t(
      'accounts.codex.billingStorage',
      'Protected storage is unavailable. Unlock the OS keyring or connect for this session only.'
    ),
    request: t('accounts.codex.syncFailed', 'Could not read OpenAI billing. Please try again.')
  }
  return (
    <section className="space-y-3 border-b pb-4">
      <h3 className="text-sm font-medium">
        {t('accounts.codex.billingTitle', 'OpenAI monthly billing')}
      </h3>
      {issue ? (
        <p className="text-xs text-destructive" role="alert">
          {errors[issue]}
        </p>
      ) : null}
      {!status ? (
        <p className="text-xs text-muted-foreground">
          {t('accounts.codex.checking', 'Checking billing…')}
        </p>
      ) : status.storage !== 'off' ? (
        <>
          {reading ? (
            <>
              <p className="text-sm font-medium tabular-nums">
                {formatBilledUsd(reading.costUsd, locale)}
                {reading.capUsd === null ? '' : ` / ${formatBilledUsd(reading.capUsd, locale)}`}
              </p>
              <p className="text-xs text-muted-foreground">
                {openAiBillingDetails({ state: 'ready', ...reading }, t, locale)}
              </p>
            </>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {status.storage === 'session'
              ? t('accounts.codex.sessionOnly', 'Connected until Orca quits.')
              : t('accounts.codex.protected', 'Saved with OS protection.')}
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void request({ accountId, action: 'disconnect' })}
            >
              {t('accounts.codex.disconnect', 'Disconnect')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void request({ accountId, action: 'refresh' })}
            >
              {t('accounts.codex.refresh', 'Refresh')}
            </Button>
          </div>
        </>
      ) : (
        <form
          data-account-sign-in
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            const validProject = projectField.validate()
            if (!keyField.validate() || !validProject || busy) {
              return
            }
            void request({
              action: 'connect',
              accountId,
              projectId: projectId.trim(),
              adminKey: adminKey.trim(),
              remember
            })
          }}
        >
          <p className="text-xs text-muted-foreground">
            {t(
              'accounts.codex.adminHelp',
              'Optional. Orca reads costs and the hard limit for this key. An Admin key grants broad organization access. Only enter it on a trusted device.'
            )}
          </p>
          <div className="space-y-1.5">
            <Label htmlFor={projectInput}>
              {t('accounts.codex.projectId', 'OpenAI project ID')}
            </Label>
            <Input
              id={projectInput}
              placeholder="proj_…"
              autoComplete="off"
              spellCheck={false}
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              disabled={busy}
              {...projectField.props}
            />
            {projectField.hint}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={keyId}>{t('accounts.codex.adminKey', 'OpenAI Admin key')}</Label>
            <Input
              id={keyId}
              type="password"
              placeholder="sk-admin-…"
              autoComplete="off"
              spellCheck={false}
              value={adminKey}
              onChange={(e) => setAdminKey(e.target.value)}
              disabled={busy}
              {...keyField.props}
            />
            {keyField.hint}
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id={rememberId}
              checked={remember}
              disabled={busy}
              onCheckedChange={(value) => setRemember(value === true)}
            />
            <Label htmlFor={rememberId} className="text-xs">
              {t('accounts.codex.remember', 'Remember with OS protection')}
            </Label>
          </div>
          <div className="flex justify-end">
            <Button size="sm" type="submit" disabled={busy}>
              {busy
                ? t('accounts.codex.connecting', 'Connecting…')
                : t('accounts.codex.connect', 'Connect billing')}
            </Button>
          </div>
        </form>
      )}
    </section>
  )
}
