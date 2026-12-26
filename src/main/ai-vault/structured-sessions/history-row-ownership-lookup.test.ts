import { describe, expect, it } from 'vitest'
import { buildAgentStartupPlan } from '../../../shared/agent-launch/startup/tui-agent-startup'
import { parseResumeInvocations } from './resume-invocations'

const targets = (command: string) =>
  parseResumeInvocations(command).map(({ provider, target }) => ({ provider, target }))

describe('parseResumeInvocations at the `--` terminator', () => {
  it.each([
    ['codex', 'resume'],
    ['claude', '--continue'],
    ['grok', '-c'],
    ['devin', '--resume']
  ] as const)('reads an Orca-launched %s prompt %s as the prompt', (agent, prompt) => {
    for (const shell of ['posix', 'powershell', 'cmd'] as const) {
      const plan = buildAgentStartupPlan({
        agent,
        prompt,
        cmdOverrides: {},
        platform: shell === 'posix' ? 'linux' : 'win32',
        shell
      })
      if (!plan) {
        throw new Error(`no startup plan for ${agent} on ${shell}`)
      }
      expect(targets(plan.launchCommand)).toEqual([])
    }
  })

  it('keeps a targeted resume when the prompt after `--` names a target-less flag', () => {
    expect(targets('claude --resume sess-1 -- -c')).toEqual([
      { provider: 'claude', target: 'sess-1' }
    ])
  })

  it('reads a `--` that a required-value option consumes as that value', () => {
    expect(targets('claude --append-system-prompt -- --resume sess-1')).toEqual([
      { provider: 'claude', target: 'sess-1' }
    ])
  })
})

describe('parseResumeInvocations for qwen-code', () => {
  const uuid = '0b6f3c1e-2d4a-4f8b-9c7e-1a2b3c4d5e6f'

  it.each([
    [`qwen --resume ${uuid}`, [{ provider: 'qwen-code', target: uuid }]],
    [`qwen -r ${uuid}`, [{ provider: 'qwen-code', target: uuid }]],
    [`qwen --resume=${uuid}`, [{ provider: 'qwen-code', target: uuid }]],
    ['qwen --continue', [{ provider: 'qwen-code', target: null }]],
    ['qwen -c', [{ provider: 'qwen-code', target: null }]],
    ['qwen --resume "release notes"', [{ provider: 'qwen-code', target: null }]],
    [`qwen -r ${uuid} --fork-session`, []],
    ['qwen --acp', []]
  ])('reads `%s`', (command, expected) => {
    expect(targets(command)).toEqual(expected)
  })
})

describe('parseResumeInvocations for mistral-vibe', () => {
  const uuid = '0b6f3c1e-2d4a-4f8b-9c7e-1a2b3c4d5e6f'

  it.each([
    [`vibe --resume ${uuid}`, [{ provider: 'mistral-vibe', target: uuid }]],
    [`vibe --trust --resume=${uuid}`, [{ provider: 'mistral-vibe', target: uuid }]],
    ['vibe --resume', [{ provider: 'mistral-vibe', target: null }]],
    ['vibe --continue', [{ provider: 'mistral-vibe', target: null }]],
    ['vibe -c', [{ provider: 'mistral-vibe', target: null }]],
    [`vibe --session-id ${uuid}`, []],
    ['vibe --acp', []]
  ])('reads `%s`', (command, expected) => {
    expect(targets(command)).toEqual(expected)
  })

  it('distinguishes the resume picker and continue scope', () => {
    expect(parseResumeInvocations('vibe --resume')[0]).toEqual(
      expect.objectContaining({ opensPicker: true })
    )
    expect(parseResumeInvocations('vibe --continue')[0]).toEqual(
      expect.objectContaining({ scope: 'cwd' })
    )
    expect(parseResumeInvocations('vibe --workdir /tmp --continue')[0]).not.toHaveProperty('scope')
  })
})

describe('parseResumeInvocations for hermes', () => {
  const uuid = '0b6f3c1e-2d4a-4f8b-9c7e-1a2b3c4d5e6f'
  const otherUuid = '11111111-2222-4333-8444-555555555555'
  const localId = `local-${'a1b2c3d4'.repeat(8)}`

  it.each([
    [`hermes -r${uuid}`, [{ provider: 'hermes', target: uuid }]],
    [
      'hermes -r 20251213_101500_a1b2c3',
      [{ provider: 'hermes', target: '20251213_101500_a1b2c3' }]
    ],
    [`hermes -r ${localId}`, [{ provider: 'hermes', target: localId }]],
    [
      'hermes -r cron_job-1_20251213_101500',
      [{ provider: 'hermes', target: 'cron_job-1_20251213_101500' }]
    ],
    ['hermes --continue="Fix login bug"', [{ provider: 'hermes', target: null }]],
    ['hermes --co', [{ provider: 'hermes', target: null }]],
    ['hermes -wc', [{ provider: 'hermes', target: null }]],
    ['hermes chat -r "Fix login bug"', [{ provider: 'hermes', target: null }]],
    ['hermes -- chat -r "Fix login bug"', [{ provider: 'hermes', target: null }]],
    ['hermes --res="Fix login bug"', [{ provider: 'hermes', target: null }]],
    ['hermes -wr"Fix\nlogin bug"', [{ provider: 'hermes', target: null }]],
    ['hermes.exe --resume latest', [{ provider: 'hermes', target: null }]],
    ['hermes -r local-0123456789abcdef', [{ provider: 'hermes', target: null }]],
    ['hermes -r cron_release', [{ provider: 'hermes', target: null }]],
    [`hermes -r ${otherUuid} -p work notes`, [{ provider: 'hermes', target: null }]],
    [`hermes -r ${otherUuid} -r ${uuid}`, [{ provider: 'hermes', target: uuid }]],
    [`hermes -r ${otherUuid} --resum "Fix login bug"`, [{ provider: 'hermes', target: null }]]
  ])('reads `%s`', (command, expected) => {
    expect(targets(command)).toEqual(expected)
  })
})

describe('parseResumeInvocations for Claude and CodeBuddy --fork-session and --session-id', () => {
  it('treats --fork-session without --session-id as a new conversation', () => {
    expect(targets('claude --resume sess-1 --fork-session')).toEqual([])
    expect(targets('claude --continue --fork-session')).toEqual([])
    expect(targets('claude --fork-session --resume sess-1')).toEqual([])
  })

  it('targets --session-id instead of the resumed source when forking', () => {
    expect(targets('claude --resume sess-1 --fork-session --session-id sess-2')).toEqual([
      { provider: 'claude', target: 'sess-2' }
    ])
    expect(targets('claude --resume sess-1 --fork-session --session-id=sess-2')).toEqual([
      { provider: 'claude', target: 'sess-2' }
    ])
    expect(targets('claude --continue --fork-session --session-id sess-2')).toEqual([
      { provider: 'claude', target: 'sess-2' }
    ])
    expect(targets('codebuddy --resume sess-1 --fork-session --session-id sess-2')).toEqual([
      { provider: 'codebuddy', target: 'sess-2' }
    ])
  })

  it('treats a CodeBuddy fork without a --resume ID as a new conversation', () => {
    expect(targets('codebuddy --continue --fork-session --session-id=sess-2')).toEqual([])
    expect(targets('codebuddy --session-id sess-2 --fork-session')).toEqual([])
  })

  it('targets standalone --session-id invocations', () => {
    expect(targets('claude --session-id sess-2')).toEqual([
      { provider: 'claude', target: 'sess-2' }
    ])
    expect(targets('codebuddy --session-id sess-2')).toEqual([
      { provider: 'codebuddy', target: 'sess-2' }
    ])
    expect(targets('codebuddy -r sess-1 --session-id sess-2')).toEqual([
      { provider: 'codebuddy', target: 'sess-2' }
    ])
  })
})

describe('parseResumeInvocations through package runners', () => {
  it.each([
    ['npm exec -- claude --resume sess-1', 'claude', 'sess-1'],
    ['npm x -- claude --resume sess-1', 'claude', 'sess-1'],
    ['pnpm exec claude --resume sess-1', 'claude', 'sess-1'],
    ['yarn exec copilot --resume sess-1', 'copilot', 'sess-1'],
    ['yarn dlx kimi --session sess-1', 'kimi', 'sess-1'],
    ['bun x copilot --resume sess-1', 'copilot', 'sess-1'],
    ['pnpx claude --resume sess-1', 'claude', 'sess-1'],
    ['npx --package @anthropic-ai/claude-code claude --resume sess-1', 'claude', 'sess-1'],
    ['npm exec --package @anthropic-ai/claude-code -- claude --resume sess-1', 'claude', 'sess-1'],
    ['npx -p @anthropic-ai/claude-code claude --resume sess-1', 'claude', 'sess-1'],
    ['bunx --package @anthropic-ai/claude-code claude --resume sess-1', 'claude', 'sess-1'],
    ['yarn dlx -p @moonshot-ai/kimi-cli kimi --session sess-1', 'kimi', 'sess-1'],
    ['pnx claude --resume sess-1', 'claude', 'sess-1']
  ] as const)('matches %s to provider %s', (command, provider, target) => {
    expect(targets(command)).toEqual([{ provider, target }])
  })
})

describe('parseResumeInvocations through process wrappers', () => {
  it.each([
    ['timeout 30 claude --resume sess-1', 'claude', 'sess-1'],
    ['timeout -s KILL 30 claude --resume sess-1', 'claude', 'sess-1'],
    ['timeout --kill-after=5 30 claude --resume sess-1', 'claude', 'sess-1'],
    ['timeout 30 npm exec -- claude --resume sess-1', 'claude', 'sess-1'],
    ['nice -n 10 claude --resume sess-1', 'claude', 'sess-1'],
    ['nice claude --resume sess-1', 'claude', 'sess-1'],
    ['setsid -f claude --resume sess-1', 'claude', 'sess-1'],
    ['setsid claude --resume sess-1', 'claude', 'sess-1'],
    ['time -f %e claude --resume sess-1', 'claude', 'sess-1'],
    ['exec -a agent claude --resume sess-1', 'claude', 'sess-1']
  ] as const)('matches %s to provider %s', (command, provider, target) => {
    expect(targets(command)).toEqual([{ provider, target }])
  })

  it('does not skip past the wrapped program', () => {
    expect(targets('timeout 30 echo claude --resume sess-1')).toEqual([])
    expect(targets('nice -n 10 echo claude --resume sess-1')).toEqual([])
  })
})

describe('parseResumeInvocations through shell grouping, negation, and sudo flags', () => {
  it.each([
    ['(claude --resume sess-1)', 'claude', 'sess-1'],
    ['(cd /repo && claude --resume sess-1)', 'claude', 'sess-1'],
    ['(cd /repo) && claude --resume sess-1', 'claude', 'sess-1'],
    ['echo $(claude --resume sess-1)', 'claude', 'sess-1'],
    ['echo $(cd /repo && claude --resume sess-1)', 'claude', 'sess-1'],
    ['echo $(claude --resume sess-1', 'claude', 'sess-1'],
    ['echo \\\\$(claude --resume sess-1)', 'claude', 'sess-1'],
    ['claude --append-system-prompt \\(test\\) --resume sess-1', 'claude', 'sess-1'],
    ['claude --append-system-prompt $(pwd) --resume sess-1', 'claude', 'sess-1'],
    ['claude --append-system-prompt (Get-Content p.md) --resume sess-1', 'claude', 'sess-1'],
    ['claude -p :) --resume sess-1', 'claude', 'sess-1'],
    ['claude -p :( --resume sess-1', 'claude', 'sess-1'],
    ['claude -p #123 --resume sess-1', 'claude', 'sess-1'],
    ['echo ok # (note)\n(claude --resume sess-1)', 'claude', 'sess-1'],
    ['FOO=$(pwd) claude --resume sess-1', 'claude', 'sess-1'],
    ['{ claude --resume sess-1; }', 'claude', 'sess-1'],
    ['! claude --resume sess-1', 'claude', 'sess-1'],
    ['time ! claude --resume sess-1', 'claude', 'sess-1'],
    ['time -p ! claude --resume sess-1', 'claude', 'sess-1'],
    ['time { claude --resume sess-1; }', 'claude', 'sess-1'],
    ['sudo -D /repo claude --resume sess-1', 'claude', 'sess-1'],
    ['sudo --chdir /repo -h host -T 30 -R /srv -C 3 claude --resume sess-1', 'claude', 'sess-1'],
    ['sudo -p "pw: " -r role -t type -U dev claude --resume sess-1', 'claude', 'sess-1'],
    ['sudo -E claude --resume sess-1', 'claude', 'sess-1'],
    ['sudo --preserve-env claude --resume sess-1', 'claude', 'sess-1'],
    ['claude --resume "sess-(1)"', 'claude', 'sess-(1)'],
    ["claude --resume 'sess-(1)'", 'claude', 'sess-(1)']
  ] as const)('matches %s to provider %s', (command, provider, target) => {
    expect(targets(command)).toEqual([{ provider, target }])
  })

  it('keeps quoted parentheses inside arguments and does not skip past wrapped programs', () => {
    expect(targets('echo "use (claude --resume sess-1)"')).toEqual([])
    expect(targets('echo $(pwd) claude --resume sess-1')).toEqual([])
    expect(targets('echo $(printf %s $(pwd)) claude --resume sess-1')).toEqual([])
    expect(targets('echo $((1 + (2 * 3))) claude --resume sess-1')).toEqual([])
    expect(targets('echo \\$\\(claude --resume sess-1\\)')).toEqual([])
    expect(targets('(echo claude --resume sess-1)')).toEqual([])
    expect(targets('{ echo claude --resume sess-1; }')).toEqual([])
    expect(targets('! echo claude --resume sess-1')).toEqual([])
    expect(targets('sudo -D /repo echo claude --resume sess-1')).toEqual([])
    expect(targets('sudo ! claude --resume sess-1')).toEqual([])
    expect(targets('"!" claude --resume sess-1')).toEqual([])
    expect(targets('echo ok # (claude --resume sess-1)')).toEqual([])
    expect(targets('echo ok # $(claude --resume sess-1)')).toEqual([])
  })

  it('keeps the command index of an outer command that contains a nested one', () => {
    expect(parseResumeInvocations('claude --append-system-prompt $(cat p.md) --continue')).toEqual([
      expect.objectContaining({ commandIndex: 0 })
    ])
  })
})
