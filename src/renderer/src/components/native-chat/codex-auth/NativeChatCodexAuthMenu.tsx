import { ChevronDown, KeyRound, LogIn, Settings2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import type { CodexSystemDefaultIdentity } from '../../../../../shared/agent-accounts/managed-account-types'
import type { CodexStatusSwitchTarget } from '../../status-bar/accounts/status-bar-runtime-targets'

export function NativeChatCodexAuthMenu({
  textClassName,
  targets,
  system,
  switching,
  onSelect,
  onRefresh,
  onSettings
}: {
  textClassName: string
  targets: CodexStatusSwitchTarget[]
  system?: CodexSystemDefaultIdentity
  switching: boolean
  onSelect: (accountId: string | null) => void
  onRefresh: () => void
  onSettings: () => void
}) {
  const t = useTranslate()
  const chat = t('accounts.codex.chat', 'ChatGPT account')
  const api = t('accounts.codex.key', 'OpenAI API key')
  const items = targets.map((row) => {
    const kind = row.id === null ? system?.authKind : row.apiKey ? 'api-key' : 'oauth'
    const label = kind === 'api-key' ? api : kind === 'oauth' ? chat : row.label
    const detail = row.id === null ? system?.email : row.apiKey ? row.name : row.label
    if (row.apiKey && row.name.startsWith(api)) {
      return { ...row, kind, method: row.name, identity: null }
    }
    return { ...row, kind, method: label, identity: detail && detail !== label ? detail : null }
  })
  const active = items.find((item) => item.active)
  if (!active) {
    return null
  }
  const Icon = active.kind === 'api-key' ? KeyRound : LogIn
  const multiple = items.some((item) => !item.active && item.kind === active.kind)
  const shown = multiple && active.identity ? active.identity : active.method
  return (
    <DropdownMenu onOpenChange={(open) => open && onRefresh()}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          data-codex-auth-chip=""
          className="h-5.5 min-w-0 max-w-56 shrink justify-start"
          aria-label={t('accounts.codex.change', 'Codex signs in with {{method}}. Change', {
            method: shown
          })}
          title={active.identity ?? shown}
        >
          {switching ? (
            <LoadingSpinner className="size-3" />
          ) : (
            <Icon className="size-3" aria-hidden />
          )}
          <span className={textClassName}>{shown}</span>
          <ChevronDown className="size-3 shrink-0" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="w-72">
        <DropdownMenuLabel>
          {t('accounts.codex.menuTitle', 'Codex signs in with')}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup value={active.id ?? 'system'}>
          {items.map((item) => (
            <DropdownMenuRadioItem
              key={item.id ?? 'system'}
              value={item.id ?? 'system'}
              disabled={switching}
              onSelect={() => {
                if (!item.active) {
                  onSelect(item.id)
                }
              }}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate">{item.method}</span>
                {item.identity && (
                  <span
                    className="block truncate text-2xs text-muted-foreground"
                    title={item.identity}
                  >
                    {item.identity}
                  </span>
                )}
              </span>
              {(item.id || system?.hasAuth) && (
                <span className="shrink-0 rounded-sm bg-primary/10 px-1.5 py-0.5 text-2xs font-medium text-primary">
                  {item.id
                    ? t('accounts.codex.saved', 'Saved')
                    : t('accounts.codex.detected', 'Detected')}
                </span>
              )}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {!items.some((item) => item.kind === 'oauth') && (
          <DropdownMenuItem inset onSelect={onSettings}>
            {chat}…
          </DropdownMenuItem>
        )}
        {!items.some((item) => item.kind === 'api-key') && (
          <DropdownMenuItem inset onSelect={onSettings}>
            {api}…
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <p className="px-2 py-1.5 text-2xs text-muted-foreground">
          {t(
            'accounts.codex.scope',
            'Applies to Codex chats and terminals on this host. API usage is billed separately.'
          )}
        </p>
        <DropdownMenuItem onSelect={onSettings}>
          <Settings2 className="size-3.5" aria-hidden />
          {t('accounts.codex.settings', 'Sign-in settings…')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
