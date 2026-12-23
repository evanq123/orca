import { homedir } from 'node:os'
import { join } from 'node:path'
import { readUserClaudeConfigDirAsSet } from '../../claude-accounts/profiles/claude-profile-paths'
import { resolveHomeDirOverride } from '../../filesystem/home-path-expansion'
import type { ClaudeCompatibleHookSettings } from './hook-settings'

export function hookDefaultConfigDir(settings: ClaudeCompatibleHookSettings): string {
  if (settings.defaultConfigDir) {
    return settings.defaultConfigDir()
  }
  const homeDir = homedir()
  const fallback = join(homeDir, settings.configDirName)
  if (settings.configDirName === '.openclaude') {
    const explicit = resolveHomeDirOverride(process.env.LLM_OPENCLAUDE_HOME, homeDir)
    if (explicit) {
      return explicit
    }
    const workspace = resolveHomeDirOverride(process.env.LLM_WORKSPACE, homeDir)
    return workspace ? join(workspace, '.runtime', 'clients', 'openclaude') : fallback
  }
  if (settings.configDirName !== '.claude') {
    return fallback
  }
  return resolveHomeDirOverride(readUserClaudeConfigDirAsSet(process.env), homeDir) ?? fallback
}
