// Legacy session slots may hold the only copy of an old login. Never recover or strip it.

import * as fs from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  ANTIGRAVITY_PLUGIN_BIN_DIR,
  isAntigravityPluginBinBackup,
  isCanonicalPluginBinAliasedInSlot
} from './antigravity-plugin-bin'
import {
  antigravitySessionSlotDir,
  resolveAntigravitySessionSlot,
  withAntigravitySlotTurn
} from './antigravity-session-store'
import { isAgyLoginArtifactFileName } from './native-credential-slot'

const MCP_TOKENS_FILE = 'mcp_oauth_tokens.json'

const hasCode = (e: unknown, ...c: readonly string[]) =>
  typeof e === 'object' && e !== null && 'code' in e && c.includes(String(e.code))

const lstatSafe = (path: string) =>
  fs.lstat(path).catch((e: unknown) => (hasCode(e, 'ENOENT', 'ENOTDIR') ? null : Promise.reject(e)))

function antigravitySlotDirsForSession(
  dataDir: string,
  sessionId: string,
  options?: { userHome?: string; platform?: NodeJS.Platform }
): string[] {
  const primary = antigravitySessionSlotDir(dataDir, sessionId)
  const userHome = options?.userHome ?? homedir()
  if ((options?.platform ?? process.platform) === 'win32' && userHome) {
    const fb = resolveAntigravitySessionSlot(dataDir, sessionId, join(userHome, '.gemini')).slotDir
    if (resolve(fb) !== resolve(primary)) {
      return [primary, fb]
    }
  }
  return [primary]
}

/** Removes rebuildable binaries from an at-rest slot, keeping conversations and brain.
 *  Returns true only when at least one file or folder was removed. */
export function stripAntigravitySessionSlotDir(
  slotDir: string,
  userHome = homedir(),
  dataDir?: string
): Promise<boolean> {
  return withAntigravitySlotTurn(slotDir, async () => {
    const rootStat = await lstatSafe(slotDir)
    // Never follow a symlink or junction at slotDir.
    if (!rootStat || rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
      return false
    }
    const names = await fs
      .readdir(slotDir)
      .catch((e: unknown) => (hasCode(e, 'ENOENT', 'ENOTDIR') ? null : Promise.reject(e)))
    if (!names) {
      return false
    }
    if (names.some(isAgyLoginArtifactFileName) || names.includes(MCP_TOKENS_FILE)) {
      return false
    }
    const hasBin = names.includes('bin')
    const pluginBinPath = join(slotDir, ANTIGRAVITY_PLUGIN_BIN_DIR)
    const pluginBinStat = names.includes(ANTIGRAVITY_PLUGIN_BIN_DIR)
      ? await lstatSafe(pluginBinPath)
      : null
    // Strip slot-local plugin_bin copies from older builds or link fallbacks, keeping shared links
    // and any real directory that canonical plugin_bin aliases into.
    const stripPluginBin = Boolean(
      pluginBinStat &&
      !pluginBinStat.isSymbolicLink() &&
      !(await isCanonicalPluginBinAliasedInSlot(pluginBinPath, userHome, dataDir))
    )
    const pluginBinBackups: string[] = []
    for (const name of names) {
      if (!isAntigravityPluginBinBackup(name)) {
        continue
      }
      const backupPath = join(slotDir, name)
      const st = await lstatSafe(backupPath)
      if (st && !st.isSymbolicLink()) {
        pluginBinBackups.push(backupPath)
      }
    }
    if (!hasBin && !stripPluginBin && !pluginBinBackups.length) {
      return false
    }
    if (hasBin) {
      await fs.rm(join(slotDir, 'bin'), { recursive: true, force: true, maxRetries: 3 })
    }
    if (stripPluginBin) {
      await fs.rm(pluginBinPath, { recursive: true, force: true, maxRetries: 3 })
    }
    for (const backupPath of pluginBinBackups) {
      await fs.rm(backupPath, { recursive: true, force: true, maxRetries: 3 })
    }
    return true
  })
}

export async function stripAntigravitySessionSlot(
  dataDir: string,
  sessionId: string,
  options?: { userHome?: string; platform?: NodeJS.Platform }
): Promise<boolean> {
  let stripped = false
  for (const dir of antigravitySlotDirsForSession(dataDir, sessionId, options)) {
    if (await stripAntigravitySessionSlotDir(dir, options?.userHome, dataDir)) {
      stripped = true
    }
  }
  return stripped
}

/** Explicitly deletes the slot directory itself without following a symlinked root. */
export function deleteAntigravitySessionSlotDir(
  slotDir: string,
  _userHome = homedir()
): Promise<void> {
  return withAntigravitySlotTurn(slotDir, async () => {
    const rootStat = await lstatSafe(slotDir)
    if (!rootStat) {
      return
    }
    if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
      await fs.rm(slotDir, { force: true, maxRetries: 3 })
      return
    }
    await fs.rm(slotDir, { recursive: true, force: true, maxRetries: 3 })
  })
}

export async function deleteAntigravitySessionSlot(
  dataDir: string,
  sessionId: string,
  options?: { userHome?: string; platform?: NodeJS.Platform }
): Promise<void> {
  for (const dir of antigravitySlotDirsForSession(dataDir, sessionId, options)) {
    await deleteAntigravitySessionSlotDir(dir, options?.userHome).catch(() => undefined)
  }
}
