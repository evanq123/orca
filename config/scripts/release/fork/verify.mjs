import assert from 'node:assert/strict'
import { createReadStream, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { FORK_VERSION, forkAssetName } from '../../../../src/shared/updater/fork-release.ts'

const { ORCA_LOCAL_BUILD_VERSION: version, GITHUB_SHA: commit } = process.env
assert.match(version, FORK_VERSION)
assert.match(commit, /^[0-9a-f]{40}$/)
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const upstream = json('package.json').version
const { daemonProtocolVersion } = json(
  'src/shared/remote-runtime/orcad-distribution/local-build-compatibility-contract.json'
)
const [dir, mode] = process.argv.slice(2)
const linux = forkAssetName('linux', 'x64')
// The signed Apple silicon installer is produced separately after publication.
const expected = [linux, forkAssetName('win32', 'x64'), forkAssetName('darwin', 'x64')]
const metadata = ['fork-release.json', 'SHA512SUMS']
const native = 'latest-linux.yml'
const remote = mode === 'build' || mode === 'supplement' ? null : json('draft.json')
function verifiedAssets() {
  return Object.fromEntries(
    remote.assets
      .filter((a) => !metadata.includes(a.name))
      .map(({ name, id, size, digest, state }) => [name, { id, size, digest, state }])
  )
}
if (remote) {
  assert.equal(remote.draft, true)
  assert.equal(remote.prerelease, false)
  assert.equal(remote.tag_name, `v${version}`)
  assert.equal(remote.target_commitish, commit)
  const names = [...expected, native, ...(mode === 'final' ? metadata : [])]
  assert.deepEqual(remote.assets.map((a) => a.name).sort(), names.sort())
}
async function verify(name) {
  const path = join(dir, name)
  const size = statSync(path).size
  assert.ok(size > 0 && size < 2 ** 31)
  const digest = createHash('sha256')
  const hash = createHash('sha512')
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk)
    digest.update(chunk)
  }
  if (remote) {
    const asset = remote.assets.find((a) => a.name === name)
    assert.equal(asset.state, 'uploaded')
    assert.equal(asset.size, size)
    assert.equal(asset.digest, `sha256:${digest.digest('hex')}`)
  }
  const bytes = hash.digest()
  return { name, size, sha512: bytes.toString('base64'), hex: bytes.toString('hex') }
}
if (mode === 'build') {
  const name = forkAssetName(process.platform, process.arch)
  assert.ok(name)
  const asset = await verify(name)
  if (name === linux) {
    const { parse } = await import('yaml')
    const doc = parse(readFileSync(join(dir, native), 'utf8'))
    assert.equal(doc.version, version)
    assert.equal(doc.vendor.daemonProtocolVersion, daemonProtocolVersion)
    assert.equal(doc.path, name)
    assert.equal(doc.sha512, asset.sha512)
    assert.equal(doc.files.length, 1)
    assert.equal(doc.files[0].url, name)
    assert.equal(doc.files[0].sha512, asset.sha512)
    assert.equal(doc.files[0].size, asset.size)
  }
  console.log(asset)
} else if (mode === 'supplement') {
  // Run locally after verifying the signed Mac build, before attaching the DMG.
  const manifest = json(join(dir, 'fork-release.json'))
  assert.equal(manifest.version, version)
  assert.equal(manifest.commit, commit)
  assert.equal(manifest.upstream, upstream)
  assert.equal(manifest.daemonProtocolVersion, daemonProtocolVersion)
  assert.deepEqual(manifest.files.map((file) => file.name).sort(), [...expected].sort())
  const { name, size, sha512, hex } = await verify(forkAssetName('darwin', 'arm64'))
  const checksum = readFileSync(join(dir, `${name}.sha512`), 'utf8')
  assert.equal(checksum.trimEnd(), `${hex}  ${name}`)
  manifest.files.push({ name, size, sha512 })
  const output = join(dir, 'supplement')
  mkdirSync(output)
  writeFileSync(join(output, 'fork-release.json'), `${JSON.stringify(manifest, null, 2)}\n`, {
    flag: 'wx'
  })
} else if (mode === 'final') {
  for (const file of metadata) {
    await verify(file)
  }
  assert.deepEqual(verifiedAssets(), json('verified-assets.json'))
} else {
  assert.equal(mode, 'assemble')
  const files = []
  const sums = []
  for (const file of [...expected, native]) {
    const { name, size, sha512, hex } = await verify(file)
    if (name !== native) {
      files.push({ name, size, sha512 })
    }
    sums.push(`${hex}  ${name}`)
  }
  const manifest = { version, upstream, commit, daemonProtocolVersion, files }
  writeFileSync(join(dir, metadata[0]), `${JSON.stringify(manifest, null, 2)}\n`)
  writeFileSync(join(dir, metadata[1]), `${sums.join('\n')}\n`)
  writeFileSync('verified-assets.json', JSON.stringify(verifiedAssets()))
}
