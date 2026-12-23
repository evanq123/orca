// Legacy slot paths and conversation migrations only. Live chats use agy session storage.
import * as fs from 'node:fs/promises'
import { basename, isAbsolute, join, relative, resolve } from 'node:path'
import { ANTIGRAVITY_ACP_HOME } from '../../shared/agent-session/lifecycle/provider-handles/antigravity-session-origin'
import { nativeChatScratchFolderName } from '../native-chat/conversation-files/native-chat-scratch-folder'
import { antigravitySessionSlotsRoot } from './agy-stranded-login'
import { isSafeAntigravityConversationId } from './antigravity-brain-paths'
import { linkAntigravityFolder } from './antigravity-chat-user-skills'
import { linkAntigravitySlotPluginBin } from './antigravity-plugin-bin'
import {
  removeStagedMigrationFiles,
  stageAntigravitySessionMigration
} from './antigravity-session-migration'
import {
  findAntigravitySlotForConversation,
  hasCommittedAntigravityConversationDb,
  isAntigravityConversationOwnedOrUnknown,
  withAntigravitySlotTurn,
  withAntigravitySlotTurns
} from './antigravity-session-slot-lookup'

const hasCode = (e: unknown, ...c: readonly string[]) =>
  typeof e === 'object' && e !== null && 'code' in e && c.includes(String(e.code))
const statSafe = <T>(p: Promise<T>): Promise<T | null> =>
  p.catch((e: unknown) => (hasCode(e, 'ENOENT', 'ENOTDIR') ? null : Promise.reject(e)))

export { antigravitySessionSlotsRoot, withAntigravitySlotTurn }

export const antigravitySessionSlotDir = (dataDirectory: string, sessionId: string) =>
  join(antigravitySessionSlotsRoot(dataDirectory), nativeChatScratchFolderName(sessionId))

/** Resolves `--app-data-dir` for `agy` (joined beneath `--gemini-dir` even when absolute). */
export function resolveAntigravitySessionSlot(dataDir: string, sessionId: string, gemini: string) {
  const [desired, resolvedGemini] = [
    resolve(antigravitySessionSlotDir(dataDir, sessionId)),
    resolve(gemini)
  ]
  const rel = relative(resolvedGemini, desired)
  if (!isAbsolute(rel)) {
    return { appDataArg: rel || '.', slotDir: desired }
  }
  const hash = basename(desired)
  return { appDataArg: join('sessions', hash), slotDir: join(resolvedGemini, 'sessions', hash) }
}

export const antigravityCanonicalAppDataDir = (geminiDir: string, isOrcaOwnedHome: boolean) =>
  join(geminiDir, isOrcaOwnedHome ? ANTIGRAVITY_ACP_HOME : 'antigravity-cli')

/** Removes uncommitted staged copies left by an earlier replaced or aborted migration. */
async function sweepStaleAntigravityMigrations(
  srcDir: string,
  slotDir: string,
  keepConvId?: string,
  assertCurrent?: () => void
): Promise<void> {
  if (resolve(srcDir) === resolve(slotDir)) {
    return
  }
  const entries = await fs
    .readdir(join(slotDir, 'conversations'), { withFileTypes: true })
    .catch(() => [])
  for (const e of entries) {
    if (!e.isFile() || !e.name.endsWith('.db.migrating')) {
      continue
    }
    assertCurrent?.()
    const id = e.name.slice(0, -'.db.migrating'.length)
    if (!isSafeAntigravityConversationId(id) || id === keepConvId) {
      continue
    }
    if (!(await statSafe(fs.lstat(join(srcDir, 'conversations', `${id}.db`))))?.isFile()) {
      continue
    }
    assertCurrent?.()
    await removeStagedMigrationFiles(slotDir, id, [id])
  }
}

export async function prepareAntigravitySessionStore(input: {
  dataDirectory: string
  sessionId: string
  geminiDir: string
  canonicalAppDataDir: string
  isOrcaOwnedHome: boolean
  userHome: string
  /** The environment agy launches with, which picks its credential store. */
  env?: NodeJS.ProcessEnv
  isGoogleLogin: boolean
  clearOverrideAuthState: boolean
  resumeNativeId?: string
  sourceSlotDir?: string
  moveSource?: boolean
  assertCurrent?: () => void
  platform?: NodeJS.Platform
  isConversationOwnedByOtherChat?: (convId: string) => boolean
}): Promise<{
  slotDir: string
  commitMigration?: () => Promise<void>
  discardMigration?: () => Promise<void>
}> {
  const plat = input.platform ?? process.platform
  const { slotDir } = resolveAntigravitySessionSlot(
    input.dataDirectory,
    input.sessionId,
    input.geminiDir
  )
  const isOwnedElsewhere =
    input.isConversationOwnedByOtherChat ??
    ((id: string) =>
      isAntigravityConversationOwnedOrUnknown(id, input.dataDirectory, input.sessionId))
  const canAdoptFromSlot = async (id: string) =>
    !(await isOwnedElsewhere(id)) &&
    !(await hasCommittedAntigravityConversationDb(slotDir, id)) &&
    !(await hasCommittedAntigravityConversationDb(input.canonicalAppDataDir, id))
  const preSlotSource =
    input.resumeNativeId && !input.sourceSlotDir && (await canAdoptFromSlot(input.resumeNativeId))
      ? await findAntigravitySlotForConversation(input.dataDirectory, input.resumeNativeId, {
          userHome: input.userHome,
          platform: plat,
          excludeSlotDir: slotDir,
          assertCurrent: input.assertCurrent
        })
      : null
  const run = async () => {
    input.assertCurrent?.()
    await fs.mkdir(join(slotDir, 'conversations'), { recursive: true, mode: 0o700 })
    if (plat !== 'win32') {
      await fs.chmod(slotDir, 0o700)
    }
    const canon = input.canonicalAppDataDir
    const canonExists = (await statSafe(fs.stat(canon)))?.isDirectory() === true
    if (input.isOrcaOwnedHome) {
      await fs.mkdir(join(canon, 'plugin_data'), { recursive: true, mode: 0o700 })
    }
    for (const d of ['plugin_data', 'skills'] as const) {
      await linkAntigravityFolder(join(slotDir, d), join(canon, d), plat).catch((e: unknown) => {
        console.warn(`[antigravity] ${d} not linked into the session slot:`, slotDir, e)
      })
    }
    await linkAntigravitySlotPluginBin({
      slotDir,
      dataDirectory: input.dataDirectory,
      canonicalAppDataDir: canon,
      useCanonical: canonExists || input.isOrcaOwnedHome,
      platform: plat
    }).catch((e: unknown) => {
      console.warn('[antigravity] plugin_bin not linked into the session slot:', slotDir, e)
    })
    // agy rewrites its per-session MCP tool cache here; through an untraversable link it falls back
    // to strict schema validation, so unlink links older builds made.
    const mcpCache = join(slotDir, 'mcp')
    await statSafe(fs.lstat(mcpCache))
      .then((st) => (st?.isSymbolicLink() ? fs.unlink(mcpCache) : undefined))
      .catch((e: unknown) => {
        console.warn('[antigravity] shared mcp not unlinked from the session slot:', slotDir, e)
      })
    const usePreSlot = Boolean(
      preSlotSource &&
      input.resumeNativeId &&
      (await canAdoptFromSlot(input.resumeNativeId)) &&
      (await hasCommittedAntigravityConversationDb(preSlotSource, input.resumeNativeId))
    )
    const [srcDir, move] = [
      input.sourceSlotDir ?? (usePreSlot ? preSlotSource! : canon),
      input.moveSource ?? !input.sourceSlotDir
    ]
    if (move) {
      await sweepStaleAntigravityMigrations(
        srcDir,
        slotDir,
        input.resumeNativeId,
        input.assertCurrent
      )
    }
    const migration = input.resumeNativeId
      ? await stageAntigravitySessionMigration(
          srcDir,
          slotDir,
          input.resumeNativeId,
          move,
          plat,
          input.assertCurrent
        )
      : undefined
    return migration
      ? { slotDir, commitMigration: migration.commit, discardMigration: migration.discard }
      : { slotDir }
  }
  return withAntigravitySlotTurns(preSlotSource ? [preSlotSource, slotDir] : [slotDir], run)
}
