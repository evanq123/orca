import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ClaudeObservedConfigDirs, isOpenClaudeConfigDir } from './claude-observed-config-dirs'

describe('ClaudeObservedConfigDirs OpenClaude isolation', () => {
  const temps: string[] = []
  const makeTemp = () => {
    const dir = mkdtempSync(join(tmpdir(), 'orca-observed-claude-'))
    temps.push(dir)
    return dir
  }

  afterEach(() => {
    vi.unstubAllEnvs()
    for (const dir of temps.splice(0)) {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('recognizes OpenClaude config directories by name, LLM_OPENCLAUDE_HOME, and LLM_WORKSPACE', () => {
    expect(isOpenClaudeConfigDir('/home/user/.openclaude', {})).toBe(true)
    expect(isOpenClaudeConfigDir('/workspace/llm/.runtime/clients/openclaude', {})).toBe(true)
    expect(
      isOpenClaudeConfigDir('/custom/oc-home', { LLM_OPENCLAUDE_HOME: '/custom/oc-home' })
    ).toBe(true)
    expect(
      isOpenClaudeConfigDir('/workspace/llm/.runtime/clients/openclaude', {
        LLM_WORKSPACE: '/workspace/llm'
      })
    ).toBe(true)
    expect(isOpenClaudeConfigDir('/home/user/.claude', {})).toBe(false)
    expect(isOpenClaudeConfigDir('/home/user/.claude-work', {})).toBe(false)
  })

  it('ignores OpenClaude transcripts and scrubs stale OpenClaude entries on load', () => {
    const root = makeTemp()
    const observedFile = join(root, 'claude-observed-config-dirs.json')
    const openClaudeProjects = join(root, 'openclaude', 'projects', '-tmp')
    const claudeWorkProjects = join(root, '.claude-work', 'projects', '-tmp')
    mkdirSync(openClaudeProjects, { recursive: true })
    mkdirSync(claudeWorkProjects, { recursive: true })

    writeFileSync(
      observedFile,
      JSON.stringify([
        join(root, 'openclaude'),
        join(root, '.openclaude'),
        join(root, '.claude-work')
      ])
    )

    const store = new ClaudeObservedConfigDirs(observedFile, () => ({}))
    expect(store.list()).toEqual([join(root, '.claude-work')])
    expect(JSON.parse(readFileSync(observedFile, 'utf8'))).toEqual([join(root, '.claude-work')])

    store.observeTranscriptPath(join(openClaudeProjects, 'session.jsonl'))
    expect(store.list()).toEqual([join(root, '.claude-work')])
  })
})
