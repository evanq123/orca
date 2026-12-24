import { describe, expect, it } from 'vitest'
import { terminalAgentChoices } from './agent-launch-choices'
import { toAgentLaunchPreferences, toTerminalSessionOptionValues } from './agent-launch-preferences'
import { isChatOnlyEffort } from './chat-only-effort'

describe('chat-only Ultracode effort', () => {
  it.each(['claude', 'openclaude'] as const)('never reaches a %s terminal', (agent) => {
    expect(isChatOnlyEffort(agent, 'ultracode')).toBe(true)
    expect(terminalAgentChoices(agent, { options: { effort: 'ultracode' } }).options).toEqual({})
    expect(toAgentLaunchPreferences({ effort: 'ultracode' }, agent)).toBeUndefined()
    expect(toTerminalSessionOptionValues({ effort: 'ultracode' }, agent)).toBeUndefined()
  })

  it('keeps raw levels and other agents', () => {
    expect(isChatOnlyEffort('openclaude', 'xhigh')).toBe(false)
    expect(isChatOnlyEffort('codex', 'ultracode')).toBe(false)
    expect(toAgentLaunchPreferences({ effort: 'xhigh' }, 'openclaude')).toEqual({ effort: 'xhigh' })
  })
})
