import { afterEach, expect, it, vi } from 'vitest'

const presence = vi.hoisted(() => vi.fn())
vi.mock('./agy-credential-presence', () => ({ agyCredentialPresence: presence }))

const {
  antigravityLaunchOauthPresent,
  antigravityOauthCredentialPresent,
  forgetAntigravityOauthPresence
} = await import('./antigravity-oauth-presence')

afterEach(() => {
  forgetAntigravityOauthPresence()
  presence.mockReset()
})

it('treats only a confirmed Google login as present', async () => {
  presence.mockResolvedValueOnce('present')
  await expect(antigravityOauthCredentialPresent('/home/me', { PATH: '/usr/bin' })).resolves.toBe(
    true
  )
  forgetAntigravityOauthPresence()
  presence.mockResolvedValueOnce('absent')
  await expect(antigravityOauthCredentialPresent('/home/me', { PATH: '/usr/bin' })).resolves.toBe(
    false
  )
  forgetAntigravityOauthPresence()
  presence.mockResolvedValueOnce('locked')
  await expect(antigravityOauthCredentialPresent('/home/me', { PATH: '/usr/bin' })).resolves.toBe(
    false
  )
})

it('reuses a recent presence answer instead of spawning agy again', async () => {
  presence.mockResolvedValue('present')
  const now = vi.fn(() => 1_000)
  await expect(
    antigravityOauthCredentialPresent('/home/me', { PATH: '/usr/bin' }, now)
  ).resolves.toBe(true)
  await expect(
    antigravityOauthCredentialPresent('/home/me', { PATH: '/usr/bin' }, now)
  ).resolves.toBe(true)
  expect(presence).toHaveBeenCalledTimes(1)
  now.mockReturnValue(12_000)
  await expect(
    antigravityOauthCredentialPresent('/home/me', { PATH: '/usr/bin' }, now)
  ).resolves.toBe(true)
  expect(presence).toHaveBeenCalledTimes(2)
})

it('asks for presence only on personal Google launches', async () => {
  presence.mockResolvedValue('present')
  await expect(
    antigravityLaunchOauthPresent('antigravity', { method: 'oauth-personal' }, { HOME: '/home/me' })
  ).resolves.toBe(true)
  await expect(
    antigravityLaunchOauthPresent('antigravity', { method: 'gemini-api-key' }, { HOME: '/home/me' })
  ).resolves.toBeUndefined()
  await expect(
    antigravityLaunchOauthPresent(
      'antigravity',
      { method: 'oauth-business', gcpProject: 'p', gcpLocation: 'global' },
      { HOME: '/home/me' }
    )
  ).resolves.toBeUndefined()
  await expect(
    antigravityLaunchOauthPresent('grok', { method: 'oauth-personal' }, { HOME: '/home/me' })
  ).resolves.toBeUndefined()
})
