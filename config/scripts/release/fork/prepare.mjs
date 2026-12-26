import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { FORK_REPO, FORK_VERSION } from '../../../../src/shared/updater/fork-release.ts'

const { GITHUB_OUTPUT, GITHUB_SHA, GITHUB_REPOSITORY, PUBLISH } = process.env
assert.equal(GITHUB_REPOSITORY, FORK_REPO)
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim()
const api = (path, query) => gh('api', '--paginate', `repos/${FORK_REPO}${path}`, '--jq', query)
assert.equal(api('', '.visibility'), 'public')
assert.equal(api('/branches/llm-workspace-fork', '.commit.sha'), GITHUB_SHA)
const upstream = JSON.parse(readFileSync('package.json', 'utf8')).version
assert.match(upstream, /^\d+\.\d+\.\d+$/)
const now = new Date()
const prefix = `${now.getUTCFullYear()}.${now.getUTCMonth() + 1}.`
const tags = api('/tags?per_page=100', '.[].name')
const releases = api('/releases?per_page=100', '.[].tag_name')
let revision = 1
for (const tag of [tags, releases].join('\n').split('\n')) {
  const version = tag.slice(1)
  if (!tag.startsWith('v') || !FORK_VERSION.test(version)) {
    continue
  }
  const [year, month, n] = version.split('.').map(Number)
  assert.ok(Date.UTC(year, month - 1) <= now.getTime(), 'A future fork release exists')
  if (version.startsWith(prefix)) {
    revision = Math.max(revision, n + 1)
  }
}
const version = prefix + revision
assert.match(version, FORK_VERSION)
console.log(`Orca fork v${version} based on upstream v${upstream} at ${GITHUB_SHA}`)
appendFileSync(GITHUB_OUTPUT, `version=${version}\n`)
if (PUBLISH === 'true') {
  const notes = `Unofficial Orca fork based on [upstream v${upstream}](https://github.com/stablyai/orca/releases/tag/v${upstream}). Built from ${GITHUB_SHA}.

- **Linux x64** — AppImage. Subsequent fork versions can be installed with Check for Updates.
- **Windows x64** — Unsigned installer for manual installation only. Windows may block or warn about it.
- **macOS** — Choose arm64 for Apple silicon or x64 for Intel. Ad-hoc signed without notarization. macOS may block it. Quit Orca before replacing the app in Applications.

Use SHA512SUMS to check integrity before opening a download. Checksums do not establish publisher identity. Keep OS security protections enabled. Future checks default to notifications before downloading. Windows and macOS upgrades require a manual installation.`
  gh(
    'release',
    'create',
    `v${version}`,
    '--draft',
    '--target',
    GITHUB_SHA,
    '--title',
    `Orca fork v${version} (upstream v${upstream})`,
    '--notes',
    notes
  )
}
