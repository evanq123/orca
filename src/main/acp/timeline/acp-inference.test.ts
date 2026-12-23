import { expect, it } from 'vitest'
import { AcpTimelineTranslator } from './acp-timeline-translator'
import { endedProviderTimelineTurn } from '../../native-chat/agent-session-timeline/provider-timeline-settlement'
import { agentJournalTurnBody } from '../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import { AgentJournalItemBodySchema } from '../../../shared/agent-session/journal/agent-session-journal-schemas'
import { acpPromptTurnId } from './acp-prompt-turns'

it('keeps a workspace turn tally independent from the last model context across journal replay', () => {
  const sessionId = 'workspace-test'
  const lane = new AcpTimelineTranslator({ sessionId, agent: 'opencodex' })
  const update = (at: number, update: unknown) =>
    lane.notification('session/update', { sessionId, update }, at)
  lane.openPrompt('one', 1000)
  const text = { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'x' } }
  update(1500, text)
  update(2500, text)
  const context = update(2501, { sessionUpdate: 'usage_update', used: 8208, size: 31129 })
  expect(context).toContainEqual(
    expect.objectContaining({
      type: 'context.usage',
      usage: expect.objectContaining({ window: { tokens: 31129, capturedAt: 2501 } })
    })
  )
  const events = lane.promptResult(
    'one',
    {
      stopReason: 'end_turn',
      usage: {
        totalTokens: 16416,
        inputTokens: 14336,
        cachedReadTokens: 2048,
        outputTokens: 32,
        thoughtTokens: 12
      }
    },
    2600
  )
  const end = events.find((e) => e.type === 'turn.end')
  if (end?.type !== 'turn.end') {
    throw new Error('turn did not settle')
  }
  const ended = endedProviderTimelineTurn({ turnId: acpPromptTurnId('one'), state: 'running' }, end)
  const parsed = AgentJournalItemBodySchema.parse(
    JSON.parse(JSON.stringify(agentJournalTurnBody(ended)))
  )
  expect(parsed).toMatchObject({
    inference: { input: 16384, output: 32, prefill: 28672, decode: 31, estimated: true }
  })
  lane.openPrompt('two', 3000)
  update(3500, text)
  update(3600, { sessionUpdate: 'tool_call', toolCallId: 'read', title: 'Read file' })
  update(4800, text)
  const next = lane.promptResult(
    'two',
    { stopReason: 'end_turn', usage: { totalTokens: 510, inputTokens: 500, outputTokens: 10 } },
    4900
  )
  expect(next.find((e) => e.type === 'turn.end')?.inference).toEqual({ input: 500, output: 10 })
})
