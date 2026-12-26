import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import { realpath, writeFile, rename } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { z } from 'zod'
import type { ForkManifest } from './fork-manifest'

const linuxUpdate = lazyZodSchema(() =>
  z.object({
    version: z.string(),
    vendor: z.object({ daemonProtocolVersion: z.number() }),
    files: z.tuple([z.object({ url: z.string(), size: z.number(), sha512: z.string() })]),
    path: z.string(),
    sha512: z.string()
  })
)

// Both preflight and electron-updater read the YAML. Bind the actual download to the first manifest.
export function matchesLinuxAsset(info: unknown, manifest: ForkManifest): boolean {
  const { data } = linuxUpdate.safeParse(info)
  if (!data) {
    return false
  }
  const [file] = data.files
  const { asset } = manifest
  return (
    data.version === manifest.version &&
    data.vendor.daemonProtocolVersion === manifest.daemonProtocolVersion &&
    data.path === asset.name &&
    data.sha512 === asset.sha512 &&
    file.url === asset.name &&
    file.size === asset.size &&
    file.sha512 === asset.sha512
  )
}

export async function rememberManagedUpdate(manifest: ForkManifest): Promise<boolean> {
  const image = process.env.ORCA_MANAGED_APPIMAGE
  if (!image) {
    return true
  }
  try {
    if (!process.env.APPIMAGE || (await realpath(process.env.APPIMAGE)) !== image) {
      return false
    }
    const path = join(dirname(image), `pending-${manifest.version}.json`)
    const tmp = `${path}.${process.pid}.tmp`
    await writeFile(tmp, JSON.stringify(manifest), { mode: 0o600, flag: 'wx' })
    await rename(tmp, path)
    return true
  } catch {
    return false
  }
}
