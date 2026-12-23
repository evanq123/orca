import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { open, lstat } from 'node:fs/promises'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'
import { writeFileDurable, durableWriteTempPath } from '../filesystem/durable-file-write'
import { withFileTransactionLock } from '../filesystem/file-transaction-lock'
import type { Ledger } from './notification'
import { ledgerSchema, emptyLedger } from './notification'
export const directory = () => join(getProfileUserDataPath(), 'gemini-budget')
export const digest = (s: string) => createHash('sha256').update(s).digest('hex')
export async function readBytes(file: string, max = 1048576) {
  const stat = await lstat(file)
  if (!stat.isFile() || stat.size > max) {
    throw new Error('Invalid file')
  }
  const handle = await open(file, 'r')
  try {
    const buf = Buffer.alloc(max + 1)
    let n = 0
    while (n <= max) {
      const read = await handle.read(buf, n, max + 1 - n, null)
      if (!read.bytesRead) {
        break
      }
      n += read.bytesRead
    }
    if (n > max) {
      throw new Error('Invalid file size')
    }
    return buf.subarray(0, n)
  } finally {
    await handle.close()
  }
}
export function save(file: string, value: unknown) {
  return writeFileDurable(durableWriteTempPath(file), file, JSON.stringify(value), 0o600)
}
export async function readLedger(path: string): Promise<Ledger> {
  try {
    return ledgerSchema.parse(JSON.parse((await readBytes(path, 2 * 1048576)).toString()))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') {
      return emptyLedger()
    }
    throw new Error('Unreadable budget cache')
  }
}
export function updateLedger(path: string, apply: (old: Ledger) => Ledger | null) {
  return withFileTransactionLock(path, async () => {
    const old = await readLedger(path)
    const next = apply(old)
    if (next) {
      await save(path, next)
    }
    return next
  })
}

export function saveActivity(path: string, key: string, at: number, estimateUsd?: number) {
  const id = digest(key)
  return updateLedger(path, (old) => {
    if (
      old.activity.some((a) => a.id === id) ||
      (old.report && at <= Date.parse(old.report.published))
    ) {
      return null
    }
    return {
      ...old,
      activity: [
        ...old.activity.filter((a) => at - a.at < 32 * 86400000),
        { id, at, estimateUsd }
      ].slice(-10000)
    }
  })
}
