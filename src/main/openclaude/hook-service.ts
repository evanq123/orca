import { homedir } from 'node:os'
import { join } from 'node:path'
import { ClaudeHookService } from '../claude/hook-service'
import { OPENCLAUDE_HOOK_SETTINGS } from '../claude/hooks/hook-settings'
import { resolveHomeDirOverride } from '../filesystem/home-path-expansion'

const RESOLVED_OPENCLAUDE_HOOK_SETTINGS = {
  ...OPENCLAUDE_HOOK_SETTINGS,
  // OpenClaude keeps settings.json, hooks included, in OPENCLAUDE_HOME or OPENCLAUDE_CONFIG_DIR when set.
  defaultConfigDir: () =>
    resolveHomeDirOverride(
      process.env.OPENCLAUDE_HOME || process.env.OPENCLAUDE_CONFIG_DIR,
      homedir()
    ) ?? join(homedir(), '.openclaude')
}

export const openClaudeHookService = new ClaudeHookService({
  agent: 'openclaude',
  displayName: 'OpenClaude',
  settings: RESOLVED_OPENCLAUDE_HOOK_SETTINGS
})
