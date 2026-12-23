import { readFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { resolveAbsoluteDirOverride } from '../../../../shared/file-access/absolute-dir-override'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { writeFileAtomically } from '../../../filesystem/atomic-file-publication'
import { isDirectory } from '../claude-profile-homes'

const MAX_OBSERVED_CONFIG_DIRS = 32

/** OpenClaude uses its own isolated config home and must never leak into official Claude discovery. */
export function isOpenClaudeConfigDir(dir: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!dir || !isAbsolute(dir)) {
    return false
  }
  const normalized = resolve(dir)
  const leaf = basename(normalized).toLowerCase()
  if (leaf === 'openclaude' || leaf === '.openclaude') {
    return true
  }
  const openClaudeHome = env.LLM_OPENCLAUDE_HOME?.trim()
  if (openClaudeHome && isAbsolute(openClaudeHome) && resolve(openClaudeHome) === normalized) {
    return true
  }
  const workspace = env.LLM_WORKSPACE?.trim()
  if (
    workspace &&
    isAbsolute(workspace) &&
    resolve(join(workspace, '.runtime', 'clients', 'openclaude')) === normalized
  ) {
    return true
  }
  return false
}

/** Claude config folders Orca saw in use but the login shell does not name, e.g. a wrapper's CLAUDE_CONFIG_DIR. */
export class ClaudeObservedConfigDirs {
  private observed: string[] | undefined
  // WSL/remote paths name no folder here; skip re-statting them on every hook.
  private readonly missing = new Set<string>()

  constructor(
    private readonly filePath: string,
    private readonly getSettings: () => Pick<GlobalSettings, 'agentDefaultEnv'>
  ) {}

  /** Orca's Claude launch-environment setting first, then folders seen in hook transcript paths. */
  list(): string[] {
    this.observed ??= this.load()
    const fromSettings = resolveAbsoluteDirOverride(
      this.getSettings().agentDefaultEnv?.claude?.CLAUDE_CONFIG_DIR,
      ''
    )
    const dirs =
      fromSettings && !isOpenClaudeConfigDir(fromSettings)
        ? [fromSettings, ...this.observed]
        : this.observed
    return dirs.filter((dir) => !isOpenClaudeConfigDir(dir))
  }

  /** Claude writes `<config>/projects/<encoded-cwd>/<id>.jsonl`; other shapes are ignored. */
  observeTranscriptPath(transcriptPath: string): void {
    if (!isAbsolute(transcriptPath)) {
      return
    }
    const projectsDir = dirname(dirname(resolve(transcriptPath)))
    const configDir = dirname(projectsDir)
    if (isOpenClaudeConfigDir(configDir)) {
      return
    }
    this.observed ??= this.load()
    if (
      basename(projectsDir) !== 'projects' ||
      this.observed.includes(configDir) ||
      this.missing.has(configDir)
    ) {
      return
    }
    if (!isDirectory(projectsDir)) {
      // A hooked config folder exists locally even before Claude creates `projects`.
      if (!isDirectory(configDir)) {
        this.missing.add(configDir)
      }
      return
    }
    this.observed = [configDir, ...this.observed].slice(0, MAX_OBSERVED_CONFIG_DIRS)
    try {
      writeFileAtomically(this.filePath, JSON.stringify(this.observed), { mode: 0o600 })
    } catch (error) {
      console.warn('[claude-profile] Could not save observed Claude config folders:', error)
    }
  }

  private load(): string[] {
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.filePath, 'utf8'))
      if (!Array.isArray(parsed)) {
        return []
      }
      const valid = parsed.filter(
        (dir): dir is string => typeof dir === 'string' && isAbsolute(dir)
      )
      const filtered = valid.filter((dir) => !isOpenClaudeConfigDir(dir))
      if (filtered.length !== valid.length) {
        try {
          writeFileAtomically(this.filePath, JSON.stringify(filtered), { mode: 0o600 })
        } catch {
          // Non-fatal cleanup write.
        }
      }
      return filtered
    } catch {
      return []
    }
  }
}
