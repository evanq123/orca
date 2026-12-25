import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { ANTIGRAVITY_CLOUD_PROJECT_MISSING } from '../../shared/agent-accounts/antigravity/antigravity-launch-messages'
import { AcpListingRefused } from '../acp/discovery/acp-listing-account'
import { acpLaunchSpecForAccount } from '../acp/launch/acp-launch-command'
import { ANTIGRAVITY_LAUNCH_SPEC } from './antigravity-acp-launch-spec'
import { antigravityHostAccountHome } from './antigravity-host-acp'

vi.mock('./antigravity-chat-api-key-store', () => ({
  hasAntigravityChatApiKey: async () => false,
  readAntigravityChatApiKey: async () => null
}))

const folders: string[] = []
afterEach(() => {
  folders.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true }))
})

function folder(): string {
  const path = mkdtempSync(join(tmpdir(), 'agy-host-override-'))
  folders.push(path)
  return path
}

function hostPrepare() {
  const home = folder()
  const spec = acpLaunchSpecForAccount(ANTIGRAVITY_LAUNCH_SPEC, antigravityHostAccountHome(home))
  return { spec, env: { HOME: home, PATH: '/usr/bin' } }
}

it('lets an existing host-home chat prepare a Gemini API key override', async () => {
  const { spec, env } = hostPrepare()
  await expect(
    spec.account.prepare?.({ ...env, GEMINI_API_KEY: 'saved-key' }, { method: 'gemini-api-key' })
  ).resolves.toBeUndefined()
})

it('refuses a host-home API-key override with no key as not signed in', async () => {
  const { spec, env } = hostPrepare()
  await expect(spec.account.prepare?.(env, { method: 'gemini-api-key' })).rejects.toMatchObject({
    reason: 'notSignedIn'
  })
})

it('refuses a host-home API-key listing with no key without starting a session', async () => {
  const { spec, env } = hostPrepare()
  await expect(
    spec.account.prepare?.(env, { method: 'gemini-api-key' }, undefined, 'listing')
  ).rejects.toBeInstanceOf(AcpListingRefused)
})

it('asks for a Google Cloud project when a host-home Agent Platform override has none', async () => {
  const { spec, env } = hostPrepare()
  await expect(
    spec.account.prepare?.(
      { ...env, CLOUDSDK_CONFIG: join(env.HOME, 'no-gcloud') },
      { method: 'agent-platform' }
    )
  ).rejects.toThrow(ANTIGRAVITY_CLOUD_PROJECT_MISSING)
})

it('still refuses Enterprise sign-in on the host spec', async () => {
  const { spec, env } = hostPrepare()
  await expect(
    spec.account.prepare?.(env, {
      method: 'oauth-business',
      gcpProject: 'proj',
      gcpLocation: 'global'
    })
  ).rejects.toThrow('Enterprise sign-in requires a verifiable project on the host')
})
