import { expect, it } from 'vitest'
import { parseForkManifest } from './fork-manifest'

it('rejects a substituted tag, ambiguous installer and wrong CPU on a fork update', () => {
  const intel = {
    name: 'orca-macos-x64.dmg',
    size: 6452293,
    sha512:
      'oaHeWBlEC6p1vrKq37cKvB6YVqKo51aoO+5mEOOw9pU+nIF5LZnlkqnrjY+vj5GBHjb4bS7Byob1CJxPsU+jog=='
  }
  const manifest = {
    version: '2026.12.1',
    upstream: '1.4.323',
    commit: 'd0ea8932dcc60124d16507afa9c7b3b31a541d27',
    daemonProtocolVersion: 75,
    files: [intel]
  }
  expect(parseForkManifest(manifest, 'v2026.12.1', 'darwin', 'x64').asset.name).toBe(
    'orca-macos-x64.dmg'
  )
  expect(() => parseForkManifest(manifest, 'v2026.12.2', 'darwin', 'x64')).toThrow(
    'tag and manifest disagree'
  )
  expect(() => parseForkManifest(manifest, 'v2026.12.1', 'darwin', 'arm64')).toThrow(
    'No unique fork installer'
  )
  expect(() =>
    parseForkManifest(
      { ...manifest, files: [intel, { ...intel, size: 22 }] },
      'v2026.12.1',
      'darwin',
      'x64'
    )
  ).toThrow('No unique fork installer')
})
