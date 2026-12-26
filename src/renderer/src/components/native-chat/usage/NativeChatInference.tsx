import { translate } from '@/i18n/i18n'
import type { TurnInference } from '../../../../../shared/agent-session/journal/agent-journal-turn-lifecycle'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import { readAgentJournalTurn } from '../../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import { isAgentSessionContextClear } from '../../../../../shared/agent-session/conversation-context/agent-session-context-clear'
import { formatContextTokenCount } from '../../../../../shared/native-chat/native-chat-context-usage-summary'

export function latestInference(rows: readonly AgentJournalRenderItem[]) {
  for (let i = rows.length - 1; i >= 0; i--) {
    const body = rows[i].body
    if (isAgentSessionContextClear(body)) {
      return undefined
    }
    const turn = readAgentJournalTurn(body)
    if (turn && turn.state !== 'running') {
      return turn.inference
    }
  }
  return undefined
}

const decimalRate = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
const wholeRate = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 })
const formatRate = (value: number) => (value >= 100 ? wholeRate : decimalRate).format(value)
const INLINE_TEXT = 'whitespace-nowrap [text-box:trim-both_cap_alphabetic]'

export function NativeChatInference({
  metrics,
  inline = false,
  className
}: {
  metrics: TurnInference
  inline?: boolean
  className?: string
}) {
  const { input, output, prefill, decode, estimated } = metrics
  const prefix = estimated ? '≈' : ''
  const unit = inline ? 't/s' : 'tok/s'
  const itemClass = inline ? INLINE_TEXT : 'whitespace-nowrap'
  const inputLabel = inline ? formatContextTokenCount(input) : input.toLocaleString()
  const outputLabel = inline ? formatContextTokenCount(output) : output.toLocaleString()
  return (
    <div
      className={
        inline
          ? `flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-2xs text-chat-foreground-faint tabular-nums${className ? ` ${className}` : ''}`
          : `flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-2 pt-1 text-xs text-chat-foreground-faint tabular-nums${className ? ` ${className}` : ''}`
      }
      aria-label={translate('fork.NativeChatInference.57f0b2dd3a', 'Last turn token usage')}
    >
      {!inline && <span>{translate('fork.NativeChatInference.6e9abd8d22', 'Last turn')}</span>}
      <span
        className={itemClass}
        title={translate(
          'fork.NativeChatInference.64bd362ac0',
          'Last turn input: {{value0}} tokens (including cached)',
          { value0: input.toLocaleString() }
        )}
      >
        {translate('fork.NativeChatInference.8bc1d53cc5', 'In')} {inputLabel}
      </span>
      <span
        className={itemClass}
        title={translate(
          'fork.NativeChatInference.43b96ab5b7',
          'Last turn output: {{value0}} tokens',
          { value0: output.toLocaleString() }
        )}
      >
        {translate('fork.NativeChatInference.9a3c546043', 'Out')} {outputLabel}
      </span>
      {prefill !== undefined && (
        <span
          className={itemClass}
          title={
            estimated
              ? translate(
                  'fork.NativeChatInference.b975f9e611',
                  'Uncached input divided by time to first streamed text, including queue and network time'
                )
              : translate('fork.NativeChatInference.dca726db96', 'Reported prompt processing speed')
          }
        >
          {translate('fork.NativeChatInference.d602d6e653', 'Prefill')} {prefix}
          {formatRate(prefill)} {unit}
        </span>
      )}
      {decode !== undefined && (
        <span
          className={itemClass}
          title={
            estimated
              ? translate(
                  'fork.NativeChatInference.a5fee81c7a',
                  'Estimated from the first to last streamed text, including buffering'
                )
              : translate('fork.NativeChatInference.c39cc53756', 'Reported generation speed')
          }
        >
          {translate('fork.NativeChatInference.1ae3fcff1a', 'Decode')} {prefix}
          {formatRate(decode)} {unit}
        </span>
      )}
    </div>
  )
}
