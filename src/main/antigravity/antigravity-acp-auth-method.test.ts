import { expect, it } from 'vitest'
import { antigravityAcpAuthMethod } from './antigravity-acp-auth-method'

const advertised = ['oauth-personal', 'gemini-api-key', 'agent-platform']

it('returns oauth-personal only for personal auth with a confirmed login and advertised method', () => {
  expect(
    antigravityAcpAuthMethod({
      advertised,
      antigravityChatAuth: { method: 'oauth-personal' },
      oauthPresent: true
    })
  ).toBe('oauth-personal')
})

it('does not authenticate personal Google when the login is missing or unconfirmed', () => {
  expect(
    antigravityAcpAuthMethod({
      advertised,
      antigravityChatAuth: { method: 'oauth-personal' },
      oauthPresent: false
    })
  ).toBeUndefined()
  expect(
    antigravityAcpAuthMethod({
      advertised,
      antigravityChatAuth: { method: 'oauth-personal' }
    })
  ).toBeUndefined()
})

it('does not authenticate personal Google when oauth-personal is not advertised', () => {
  expect(
    antigravityAcpAuthMethod({
      advertised: ['gemini-api-key'],
      antigravityChatAuth: { method: 'oauth-personal' },
      oauthPresent: true
    })
  ).toBeUndefined()
})

it('leaves Enterprise auth unset and still returns API-key and Agent Platform overrides', () => {
  expect(
    antigravityAcpAuthMethod({
      advertised,
      antigravityChatAuth: { method: 'oauth-business', gcpProject: 'p', gcpLocation: 'global' },
      oauthPresent: true
    })
  ).toBeUndefined()
  expect(
    antigravityAcpAuthMethod({
      advertised,
      antigravityChatAuth: { method: 'gemini-api-key' }
    })
  ).toBe('gemini-api-key')
  expect(
    antigravityAcpAuthMethod({
      advertised,
      antigravityChatAuth: { method: 'agent-platform', gcpProject: 'p' }
    })
  ).toBe('agent-platform')
})
