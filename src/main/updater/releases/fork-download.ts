import { app, dialog, session, shell } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { FORK_RELEASES } from '../../../shared/updater/fork-release'
import type { ForkManifest } from './fork-manifest'

async function verify(path: string, asset: ForkManifest['asset']): Promise<void> {
  const hash = createHash('sha512')
  let size = 0
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk)
    size += chunk.length
  }
  if (size !== asset.size || hash.digest('base64') !== asset.sha512) {
    throw new Error('The fork installer failed verification.')
  }
}

export async function downloadForkInstaller(
  release: ForkManifest,
  progress: (percent: number) => void,
  allowed: () => boolean
): Promise<void> {
  const { asset, version } = release
  const url = `${FORK_RELEASES}/download/v${version}/${asset.name}`
  const dir = await mkdtemp(join(app.getPath('downloads'), `Orca-${version}-`))
  const path = join(dir, asset.name)
  // Use Chromium's download manager so OS quarantine and origin metadata are preserved.
  const downloads = session.fromPartition(`orca-fork-${randomUUID()}`)
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        downloads.removeListener('will-download', start)
        reject(new Error('Installer download timed out'))
      }, 30_000)
      function start(event: Electron.Event, item: Electron.DownloadItem): void {
        clearTimeout(timer)
        if (
          item.getURLChain()[0] !== url ||
          item.getURLChain().some((link) => !link.startsWith('https://'))
        ) {
          event.preventDefault()
          reject(new Error('Unexpected download origin'))
          return
        }
        item.setSavePath(path)
        const deadline = setTimeout(() => item.cancel(), 30 * 60_000)
        item.on('updated', (_, state) => {
          if (state === 'interrupted' || item.getReceivedBytes() > asset.size) {
            item.cancel()
          } else {
            progress(Math.floor((100 * item.getReceivedBytes()) / asset.size))
          }
        })
        item.once('done', (_, state) => {
          clearTimeout(deadline)
          if (state === 'completed') {
            resolve()
          } else {
            reject(new Error('Installer download did not complete'))
          }
        })
      }
      downloads.once('will-download', start)
      downloads.downloadURL(url)
    })
    await verify(path, asset)
    if (!allowed()) {
      throw new Error('Update blocked by policy')
    }
    const mac = process.platform === 'darwin'
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      message: `Orca fork ${version} downloaded and checksum verified`,
      detail: mac
        ? 'Unofficial, ad-hoc signed build without Apple notarization. macOS may block it. Quit Orca before replacing the app in Applications.'
        : 'Unofficial, unsigned installer. Windows may show a security warning. Save your work and close Orca before installing.',
      buttons: ['Show in folder', mac ? 'Open disk image' : 'Open installer', 'Later'],
      defaultId: 0,
      cancelId: 2
    })
    if (response === 0) {
      shell.showItemInFolder(path)
    }
    if (response === 1 && allowed()) {
      await verify(path, asset)
      const error = await shell.openPath(path)
      if (error) {
        throw new Error(error)
      }
    }
  } catch (error) {
    await rm(path, { force: true })
    throw error
  }
}
