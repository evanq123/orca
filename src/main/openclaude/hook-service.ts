import { homedir } from 'node:os'
import { join } from 'node:path'
import { readHooksJsonWithRaw } from '../agent-hooks/installation/configuration/hooks-json-read'
import { writeHooksJson } from '../agent-hooks/installation/configuration/hooks-json-write'
import { ClaudeHookService } from '../claude/hook-service'
import {
  CLAUDE_HOOK_SETTINGS,
  getConfigPath,
  getManagedScriptFileName,
  OPENCLAUDE_HOOK_SETTINGS,
  removeManagedHooks
} from '../claude/hooks/hook-settings'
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

class OpenClaudeHookService extends ClaudeHookService {
  override install(options?: Parameters<ClaudeHookService['install']>[0]) {
    const configPath = getConfigPath(RESOLVED_OPENCLAUDE_HOOK_SETTINGS, options?.configDir)
    const { config } = readHooksJsonWithRaw(configPath)
    if (config) {
      const { config: cleaned, changed } = removeManagedHooks(
        config,
        getManagedScriptFileName(CLAUDE_HOOK_SETTINGS)
      )
      if (changed) {
        writeHooksJson(configPath, cleaned)
      }
    }
    return super.install(options)
  }
}

export const openClaudeHookService = new OpenClaudeHookService({
  agent: 'openclaude',
  displayName: 'OpenClaude',
  settings: RESOLVED_OPENCLAUDE_HOOK_SETTINGS
})
