import type { TuiAgentConfigSource } from './tui-agent-config-types'

export function isolatedCodexConfig(
  detectCmd: 'codex-api-cli' | 'opencodex'
): TuiAgentConfigSource {
  return {
    detectCmd,
    promptInjectionMode: 'argv',
    argvPromptSeparator: '--',
    windowsInputRecordPasteNewline: 'alt-enter',
    draftPasteReadySignal: 'codex-composer-prompt',
    draftPasteReadyTimeoutMs: 20_000,
    submitRetryDelayMs: 1200
  }
}
