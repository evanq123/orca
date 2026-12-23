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

class OpenClaudeHookService extends ClaudeHookService {
  override install(options?: Parameters<ClaudeHookService['install']>[0]) {
    const configPath = getConfigPath(OPENCLAUDE_HOOK_SETTINGS, options?.configDir)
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
  settings: OPENCLAUDE_HOOK_SETTINGS
})
