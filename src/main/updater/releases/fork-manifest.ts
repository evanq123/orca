import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import { z } from 'zod'
import { FORK_VERSION, forkAssetName } from '../../../shared/updater/fork-release'

const manifestSchema = lazyZodSchema(() =>
  z.object({
    version: z.string().regex(FORK_VERSION),
    upstream: z.string().regex(/^\d+\.\d+\.\d+$/),
    commit: z.string().regex(/^[a-f0-9]{40}$/),
    daemonProtocolVersion: z.number().int().positive(),
    files: z
      .array(
        z.object({
          name: z.string(),
          size: z
            .number()
            .int()
            .positive()
            .lt(2 ** 31),
          sha512: z.string().regex(/^[A-Za-z0-9+/]{86}==$/)
        })
      )
      .max(12)
  })
)

export function parseForkManifest(value: unknown, tag: string, platform: string, arch: string) {
  const manifest = manifestSchema.parse(value)
  if (tag !== `v${manifest.version}`) {
    throw new Error('Fork tag and manifest disagree')
  }
  const name = forkAssetName(platform, arch)
  const matches = manifest.files.filter((file) => file.name === name)
  if (!name || matches.length !== 1) {
    throw new Error('No unique fork installer for this system')
  }
  return { ...manifest, asset: matches[0] }
}

export type ForkManifest = ReturnType<typeof parseForkManifest>
