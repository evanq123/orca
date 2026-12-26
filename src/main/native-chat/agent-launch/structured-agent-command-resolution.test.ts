import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type * as FsPromises from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'

const fsStatTargets: string[] = vi.hoisted(() => [])

vi.mock('node:fs/promises', async () => {
  const actual = await vi.importActual<typeof FsPromises>('node:fs/promises')
  return {
    ...actual,
    stat: async (...args: Parameters<typeof actual.stat>) => {
      fsStatTargets.push(String(args[0]))
      return actual.stat(...args)
    }
  }
})

import { setAgentFullAccessPolicy } from '../../../shared/agent-launch/permissions/agent-full-access-policy'
import {
  resolveStructuredAgentCommand,
  resolveStructuredAgentCommandAsync
} from './structured-agent-command-resolution'

const tempDirs: string[] = []

function createTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'orca-structured-cmd-'))
  tempDirs.push(dir)
  return dir
}

function writeExecutable(dir: string, name: string): string {
  const filename = process.platform === 'win32' ? `${name}.cmd` : name
  const filePath = join(dir, filename)
  writeFileSync(filePath, process.platform === 'win32' ? '@echo off\r\n' : '#!/bin/sh\n')
  if (process.platform !== 'win32') {
    chmodSync(filePath, 0o755)
  }
  return filePath
}

afterEach(() => {
  fsStatTargets.length = 0
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

describe('resolveStructuredAgentCommandAsync', () => {
  it('drops a full access flag from the Command setting while a team blocks it', async () => {
    const binDir = createTempDir()
    writeExecutable(binDir, 'claude')
    const settings = {
      agentCmdOverrides: { claude: 'claude --dangerously-skip-permissions --model opus' }
    }
    const options = { pathEnv: binDir }
    const prefixes = async () => [
      resolveStructuredAgentCommand('claude', settings, options).prefixArgs,
      (await resolveStructuredAgentCommandAsync('claude', settings, options)).prefixArgs
    ]
    const typed = ['--dangerously-skip-permissions', '--model', 'opus']
    expect(await prefixes()).toEqual([typed, typed])
    setAgentFullAccessPolicy(() => true)
    onTestFinished(() => setAgentFullAccessPolicy(() => false))
    expect(await prefixes()).toEqual([
      ['--model', 'opus'],
      ['--model', 'opus']
    ])
  })
})

it.each(['qwen-code', 'dsh'] as const)(
  'keeps %s chat on its literal executable even with a terminal CLI on PATH',
  async (agent) => {
    const { resolveAcpLaunchCommand, resolveAcpLaunchCommandAsync } =
      await import('../../acp/launch/acp-launch-command')
    const { acpLaunchSpecFor } = await import('../../acp/launch/acp-launch-registry')
    const spec = acpLaunchSpecFor(agent)!
    const dir = createTempDir()
    const stock = writeExecutable(dir, agent === 'dsh' ? 'dsh' : 'qwen')
    const terminal = writeExecutable(dir, 'terminal')
    const chat = writeExecutable(dir, 'chat harness')
    const env = { PATH: dir, HOME: dir }
    const commandSettings = {
      agentCmdOverrides: { [agent]: terminal },
      agentChatCmdOverrides: { [agent]: chat }
    }
    const options = { dataDirectory: null, commandSettings }
    expect((await resolveAcpLaunchCommandAsync(spec, env, options)).command).toBe(chat)
    expect(resolveAcpLaunchCommand(spec, env, options)).toMatchObject({
      command: chat,
      prefixArgs: []
    })
    rmSync(chat)
    expect(() => resolveAcpLaunchCommand(spec, env, options)).toThrow()
    await expect(resolveAcpLaunchCommandAsync(spec, env, options)).rejects.toThrow()
    commandSettings.agentChatCmdOverrides = {}
    expect(resolveAcpLaunchCommand(spec, env, options).command).toBe(
      agent === 'dsh' ? stock : terminal
    )
  }
)
