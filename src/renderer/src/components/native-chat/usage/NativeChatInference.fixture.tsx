import { Folder, GitBranch, KeyRound, Server, ChevronDown } from 'lucide-react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { NativeChatInference } from './NativeChatInference'
import { NativeChatContextUsageRing } from './NativeChatContextUsageRing'

const METRICS = {
  input: 16384,
  output: 2048,
  prefill: 1234.1,
  decode: 48.3,
  estimated: true as const
}

function sample(width: number, used: number) {
  return defineFixture({
    width,
    render: () => (
      <div className="bg-background p-2">
        <div className="flex items-center justify-end gap-3">
          <NativeChatContextUsageRing
            usage={{
              usedTokens: used,
              windowTokens: 32768,
              percentage: Math.round((100 * used) / 32768),
              estimated: true,
              rows: []
            }}
          />
        </div>
        <NativeChatInference metrics={METRICS} />
      </div>
    )
  })
}

function inlineFooter(width: number, withAuth: boolean) {
  return defineFixture({
    width,
    render: () => (
      <div className="bg-background py-3">
        <div className="@container flex min-h-5.5 min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 px-3 text-2xs text-chat-foreground-faint @2xl:flex-nowrap">
          <span className="hidden min-w-0 max-w-40 shrink items-center gap-1 @lg:flex">
            <Server className="size-3 shrink-0" aria-hidden />
            <span className="whitespace-nowrap [text-box:trim-both_cap_alphabetic]">pop-os</span>
          </span>
          <span className="hidden h-5.5 min-w-0 max-w-56 shrink items-center gap-1 px-1 @sm:flex">
            <Folder className="size-3 shrink-0" aria-hidden />
            <span className="whitespace-nowrap [text-box:trim-both_cap_alphabetic]">llm</span>
          </span>
          <div className="flex min-w-[min(100%,calc(var(--spacing)*18))] flex-1 items-center @2xl:max-w-48 @2xl:flex-initial">
            <span className="flex h-5.5 min-w-0 max-w-full shrink items-center gap-1 px-1 font-mono">
              <GitBranch className="size-3 shrink-0" aria-hidden />
              <span className="min-w-0 overflow-x-clip text-ellipsis whitespace-nowrap [text-box:trim-both_cap_alphabetic]">
                agentic-development
              </span>
            </span>
          </div>
          <NativeChatInference
            metrics={METRICS}
            inline
            className="order-last basis-full @2xl:order-none @2xl:basis-auto @2xl:shrink @2xl:flex-nowrap @2xl:overflow-hidden @2xl:pl-1.5"
          />
          <span className="ml-auto flex min-w-0 shrink items-center empty:hidden">
            {withAuth ? (
              <span className="flex h-5.5 min-w-0 max-w-56 shrink items-center gap-1 px-1">
                <KeyRound className="size-3 shrink-0" aria-hidden />
                <span className="whitespace-nowrap [text-box:trim-both_cap_alphabetic]">
                  Gemini API key
                </span>
                <ChevronDown className="size-3 shrink-0" aria-hidden />
              </span>
            ) : null}
          </span>
        </div>
      </div>
    )
  })
}

export const narrow = sample(320, 8208)
export const wide = sample(660, 29300)
export const inlineDefault736 = inlineFooter(736, true)
export const inlineDefaultNoAuth736 = inlineFooter(736, false)
export const inlineWide960 = inlineFooter(960, true)
export const inlineMedium560 = inlineFooter(560, true)
export const inlineNarrow320 = inlineFooter(320, true)
