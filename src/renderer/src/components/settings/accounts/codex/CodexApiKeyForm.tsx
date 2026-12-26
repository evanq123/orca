import { translate } from '@/i18n/i18n'
import { KeyRound, Loader2, Wallet } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../../ui/tooltip'
import { useId, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { CodexBillingForm } from './CodexBillingForm'
import { Button } from '../../../ui/button'
import { Input } from '../../../ui/input'
import { Label } from '../../../ui/label'
import { Popover, PopoverTrigger, PopoverContent } from '../../../ui/popover'
import { useRequiredField } from '../../../ui/field-error'
import type { AccountsPaneSectionModel } from '../accounts-pane-types'

type Props = {
  model: AccountsPaneSectionModel
  account?: AccountsPaneSectionModel['visibleCodexAccounts'][number]
}

export function CodexApiKeyForm({
  model,
  account,
  close,
  onSaved = close
}: Props & { close: () => void; onSaved?: () => void }) {
  const t = useTranslate()
  const id = useId()
  const [key, setKey] = useState('')
  const isAdmin = key.trimStart().startsWith('sk-admin-')
  const field = useRequiredField(
    key,
    isAdmin
      ? account
        ? t(
            'accounts.codex.adminKeyInReplacement',
            'Admin keys are for billing only. Choose Cancel to return to monthly billing.'
          )
        : t(
            'accounts.codex.adminKeyInProjectField',
            'Admin keys are for billing only. Select the wallet icon on your saved API account and use the OpenAI Admin key field.'
          )
      : undefined
  )
  const busy = model.codexAction !== 'idle'
  return (
    <form
      data-account-sign-in
      className="space-y-3 py-2"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          close()
        }
      }}
      onSubmit={(event) => {
        event.preventDefault()
        if (busy || isAdmin || !field.validate()) {
          return
        }
        const action = account ? (`reauth:${account.id}` as const) : 'adding'
        void model.runCodexAccountAction(action, async () => {
          const next = await window.api.codexAccounts.saveApiKey({
            accountId: account?.id,
            key: key.trim()
          })
          setKey('')
          onSaved()
          return next
        })
      }}
    >
      <div className="space-y-1">
        <Label htmlFor={id}>
          {account
            ? t('accounts.codex.replaceKey', 'New project API key')
            : t('accounts.codex.projectApiKey', 'OpenAI project API key')}
        </Label>
        <Input
          id={id}
          type="password"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          value={key}
          disabled={busy}
          {...field.props}
          placeholder={translate('fork.CodexApiKeyForm.2cad786279', 'sk-proj-…')}
          onChange={(event) => setKey(event.target.value)}
        />
        {field.hint}
      </div>
      {!isAdmin && (
        <p className="text-xs text-muted-foreground">
          {account
            ? t(
                'accounts.codex.disconnectOnReplace',
                'Replacing the key disconnects its billing access.'
              )
            : t(
                'accounts.codex.separateBilling',
                'Use the project key that runs Codex. To connect an Admin key, select the wallet icon on a saved API account.'
              )}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={close}>
          {t('accounts.codex.cancel', 'Cancel')}
        </Button>
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <KeyRound aria-hidden />
          )}
          {account
            ? t('accounts.codex.replace', 'Replace key')
            : t('accounts.codex.activate', 'Save and activate')}
        </Button>
      </div>
    </form>
  )
}

export function EditCodexApiKey({ model, account }: Required<Props>) {
  const [open, setOpen] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const t = useTranslate()
  const label = t('accounts.codex.edit', 'Key and budget')
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setReplacing(false)
      }}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              type="button"
              size="icon-toolbar"
              variant="ghost-inset"
              aria-label={`${label} · ${account.displayName || account.email}`}
              className="text-muted-foreground"
              disabled={model.codexAction !== 'idle'}
            >
              <Wallet aria-hidden />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4}>
          {label}
        </TooltipContent>
      </Tooltip>
      <PopoverContent
        align="end"
        className="scrollbar-sleek w-80 max-h-[var(--radix-popover-content-available-height)] overflow-y-auto p-4"
      >
        {replacing ? (
          <CodexApiKeyForm
            model={model}
            account={account}
            close={() => setReplacing(false)}
            onSaved={() => setOpen(false)}
          />
        ) : (
          <CodexBillingForm accountId={account.id} onReplace={() => setReplacing(true)} />
        )}
      </PopoverContent>
    </Popover>
  )
}
