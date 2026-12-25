import { expect, it, vi } from 'vitest'
import type { InitializeResponse } from '../acp/generated/acp-protocol.generated'
import {
  readSessionModels,
  type AcpModelCatalogSessionConnection
} from '../acp/discovery/acp-listing-session-models'
import type { AcpSessionStartOptions } from '../acp/protocol/acp-session-setup'
import { ANTIGRAVITY_LAUNCH_SPEC } from './antigravity-acp-launch-spec'

const INITIALIZED: InitializeResponse = {
  protocolVersion: 1,
  agentCapabilities: { sessionCapabilities: { delete: {} } },
  authMethods: [
    { id: 'oauth-personal', name: 'Google' },
    { id: 'gemini-api-key', name: 'Gemini API key' }
  ]
}

function listingConnection() {
  const start = vi.fn(async (_options: AcpSessionStartOptions) => ({
    kind: 'new' as const,
    sessionId: 'list-1',
    response: {
      sessionId: 'list-1',
      models: {
        currentModelId: 'gemini-4-neon-high',
        availableModels: [{ modelId: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' }]
      }
    }
  }))
  const connection: AcpModelCatalogSessionConnection = {
    initialize: async () => INITIALIZED,
    start,
    setConfigOption: async () => ({ configOptions: [] }),
    deleteSession: async () => ({}),
    close: async () => undefined
  }
  return { connection, start }
}

it('authenticates personal Google discovery only when a stored login is confirmed', async () => {
  const signedIn = listingConnection()
  await readSessionModels(
    ANTIGRAVITY_LAUNCH_SPEC,
    { kind: 'session', listingNamesConfiguredModel: false },
    signedIn.connection,
    '/repo',
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      env: { HOME: '/home/me' },
      antigravityChatAuth: { method: 'oauth-personal' },
      oauthPresent: true
    }
  )
  expect(signedIn.start).toHaveBeenCalledWith(
    expect.objectContaining({
      authMethodId: 'oauth-personal',
      authenticateBeforeSession: true
    })
  )
})

it('never authenticates personal Google discovery when no stored login is confirmed', async () => {
  const signedOut = listingConnection()
  await readSessionModels(
    ANTIGRAVITY_LAUNCH_SPEC,
    { kind: 'session', listingNamesConfiguredModel: false },
    signedOut.connection,
    '/repo',
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {
      env: { HOME: '/home/me' },
      antigravityChatAuth: { method: 'oauth-personal' },
      oauthPresent: false
    }
  )
  expect(signedOut.start.mock.calls[0]?.[0]?.authMethodId).toBeUndefined()
})
