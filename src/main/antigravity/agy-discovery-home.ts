import { mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import {
  ensureOwnedTempStagingRoot,
  removeOwnedDirectory
} from '../filesystem/owned-temp-staging-root'
export async function agyDiscoveryFolder(dataDirectory: string) {
  const root = join(dataDirectory, 'agy-discovery')
  if (!(await ensureOwnedTempStagingRoot(root))) {
    throw new Error('Antigravity discovery needs a private directory')
  }
  const path = await mkdtemp(join(root, `run-${process.pid}-`))
  return {
    path,
    remove: () =>
      removeOwnedDirectory(path).catch((error: unknown) => {
        console.warn('[antigravity] discovery folder could not be removed:', error)
      })
  }
}

export async function agyDiscoveryHomeArgs(
  _folder: string,
  sourceHome?: string,
  _options?: {
    includeUserGatewayConfig?: boolean
    env?: NodeJS.ProcessEnv
    /** Whose `~/.gemini` holds a keyring host's unified flag when `sourceHome` is an Orca home. */
    userHome?: string
  }
): Promise<string[]> {
  // Discovery uses agy's own login, in a disposable working directory.
  return sourceHome && !sourceHome.endsWith('.gemini')
    ? ['--gemini-dir', sourceHome, '--app-data-dir', 'antigravity-acp']
    : []
}
