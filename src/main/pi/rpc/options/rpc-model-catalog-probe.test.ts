import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { agentSessionAccountHome } from '../../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import type { ProviderProcessLaunch } from '../../../provider-process/provider-process-launch'
import { PI_RPC_AGENT } from '../../rpc-agent-definition'
import { createPiModelCatalogProbe } from './rpc-model-catalog-probe'
import { readPiRpcModelOptions } from './rpc-model-options'

it('re-stamps the Pi catalog when models, settings, or signed-in providers change', async () => {
  const root = await mkdtemp(join(tmpdir(), 'orca-pi-catalog-stamp-'))
  try {
    const executable = join(root, process.platform === 'win32' ? 'pi.cmd' : 'pi')
    await writeFile(executable, '', { mode: 0o755 })
    const accountDir = join(root, 'agent')
    const models = join(accountDir, 'models.json')
    const settings = join(accountDir, 'settings.json')
    const auth = join(accountDir, 'auth.json')
    await mkdir(accountDir)
    await writeFile(models, '{"providers":{}}')
    await writeFile(settings, '{"defaultModel":"a"}')
    const probe = createPiModelCatalogProbe({
      resolveEnvironment: async () => ({ PATH: root }),
      resolveCommand: () => executable,
      homePath: root
    })
    const stamp = async () =>
      (await probe.resolve?.(agentSessionAccountHome(PI_RPC_AGENT, accountDir), '', 'snapshot'))
        ?.inputStamp

    const initial = await stamp()
    await writeFile(models, '{"providers":{}}')
    // Pi creates an empty auth.json on first run; the probe must not expire its own listing.
    await writeFile(auth, '{}')
    expect(await stamp()).toBe(initial)

    await writeFile(auth, '{"anthropic":{"type":"oauth","access":"1"}}')
    const signedIn = await stamp()
    expect(signedIn).not.toBe(initial)
    // Pi refreshes OAuth tokens in auth.json on its own; that churn must not relist.
    await writeFile(auth, '{"anthropic":{"type":"oauth","access":"2"}}')
    expect(await stamp()).toBe(signedIn)
    await writeFile(auth, '\uFEFF{"anthropic":{"type":"oauth","access":"3"}}')
    expect(await stamp()).toBe(signedIn)
    await writeFile(auth, '{}')
    expect(await stamp()).toBe(initial)

    await writeFile(models, '{"providers":{"local":{}}}')
    const afterModels = await stamp()
    expect(afterModels).not.toBe(initial)

    await writeFile(settings, '{"defaultModel":"b"}')
    expect(await stamp()).not.toBe(afterModels)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('re-stamps the Pi catalog when a wrapped stub runtime or package.json upgrades', async () => {
  const root = await mkdtemp(join(tmpdir(), 'orca-pi-catalog-wrapper-'))
  try {
    const pkgRoot = join(root, 'global', 'node_modules', 'pi-coding-agent')
    const bundleDir = join(pkgRoot, 'dist', 'bundle')
    const accountDir = join(root, 'agent')
    await mkdir(bundleDir, { recursive: true })
    await mkdir(accountDir, { recursive: true })
    const cliStub = join(bundleDir, 'cli.js')
    const cliRuntime = join(bundleDir, 'cli-runtime.js')
    const pkgJson = join(pkgRoot, 'package.json')
    await writeFile(
      cliStub,
      '#!/usr/bin/env node\nimport { createRequire } from "node:module";\ncreateRequire(import.meta.url)("./cli-runtime.js");\n',
      { mode: 0o755 }
    )
    await writeFile(cliRuntime, 'console.log("v1")')
    await writeFile(pkgJson, '{"version":"1.9.1"}')
    const shim = join(root, process.platform === 'win32' ? 'pi.cmd' : 'pi')
    await writeFile(
      shim,
      process.platform === 'win32'
        ? '@ECHO off\r\n"%_prog%" "%dp0%\\global\\node_modules\\pi-coding-agent\\dist\\bundle\\cli.js" %*\r\n'
        : '#!/bin/sh\nexec node "$basedir/global/node_modules/pi-coding-agent/dist/bundle/cli.js" "$@"\n',
      { mode: 0o755 }
    )
    const probe = createPiModelCatalogProbe({
      resolveEnvironment: async () => ({ PATH: root }),
      resolveCommand: () => shim,
      homePath: root
    })
    const stamp = async () =>
      (await probe.resolve?.(agentSessionAccountHome(PI_RPC_AGENT, accountDir), '', 'snapshot'))
        ?.inputStamp

    const initial = await stamp()
    await writeFile(cliRuntime, 'console.log("v2-with-new-model")')
    const afterRuntime = await stamp()
    expect(afterRuntime).not.toBe(initial)

    await writeFile(pkgJson, '{"version":"1.10.0"}')
    expect(await stamp()).not.toBe(afterRuntime)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it.each([
  { name: 'Pi 1.0.4', version: '1.0.4', command: undefined, noMcp: 1, noTools: true },
  { name: 'Pi 1.0.3', version: '1.0.3', command: undefined, noMcp: 0, noTools: false },
  { name: 'an unknown Pi version', version: null, command: undefined, noMcp: 0, noTools: false },
  {
    name: 'a Command with --tools',
    version: '1.7.0',
    command: 'pi --tools read',
    noMcp: 0,
    noTools: false
  },
  {
    name: 'a Command with --no-mcp',
    version: '1.7.0',
    command: 'pi --no-mcp',
    noMcp: 1,
    noTools: false
  }
])('lists models with $name without starting MCP servers it can skip', async (input) => {
  const root = await mkdtemp(join(tmpdir(), 'orca-pi-catalog-tools-'))
  try {
    // A Command resolves its program on PATH, so it must find this one, not a host install.
    const executable = join(root, process.platform === 'win32' ? 'pi.cmd' : 'pi')
    await writeFile(executable, '', { mode: 0o755 })
    const launches: ProviderProcessLaunch[] = []
    const probe = createPiModelCatalogProbe({
      resolveEnvironment: async () => ({ PATH: root }),
      resolveCommandSettings: () =>
        input.command ? { agentCmdOverrides: { pi: input.command } } : {},
      resolveCommand: () => executable,
      probeVersion: async () => ({ version: input.version }),
      connect: (launch) => {
        launches.push(launch)
        return {
          request: async (command) =>
            command === 'get_available_models'
              ? { models: [{ provider: 'anthropic', id: 'sonnet', name: 'Sonnet' }] }
              : { model: null },
          close: async () => undefined
        }
      },
      homePath: root
    })
    await probe(agentSessionAccountHome(PI_RPC_AGENT, join(root, 'agent')))
    const args = launches[0].args
    expect(args).toContain('--no-session')
    expect(args.filter((arg) => arg === '--no-mcp')).toHaveLength(input.noMcp)
    expect(args.includes('--no-tools')).toBe(input.noTools)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('projects Pi thinkingLevelMap entries cleanly for local models including off, minimal, xhigh, and max', async () => {
  const models = await readPiRpcModelOptions({
    request: async () => ({
      models: [
        {
          provider: 'custom-gateway',
          id: 'remote/model-a',
          name: 'remote/model-a',
          reasoning: true,
          thinkingLevelMap: {
            off: null,
            minimal: null,
            low: 'low',
            medium: null,
            high: 'high',
            xhigh: null,
            max: 'max'
          }
        },
        {
          provider: 'custom-gateway',
          id: 'remote/model-b',
          name: 'remote/model-b',
          reasoning: true,
          thinkingLevelMap: {
            off: 'none',
            minimal: 'minimal',
            low: 'low',
            medium: 'medium',
            high: 'high',
            xhigh: 'xhigh',
            max: null
          }
        },
        {
          provider: 'custom-gateway',
          id: 'local/model-c',
          name: 'local/model-c',
          reasoning: true,
          thinkingLevelMap: {
            off: 'none',
            minimal: null,
            low: null,
            medium: null,
            high: 'thinking',
            xhigh: null,
            max: null
          }
        },
        {
          provider: 'custom-gateway',
          id: 'local/plain-model',
          name: 'local/plain-model',
          reasoning: false
        }
      ]
    })
  })

  expect(
    models.map((m) => ({ id: m.id, label: m.label, efforts: m.efforts.map((e) => e.value) }))
  ).toEqual([
    {
      id: 'custom-gateway/remote/model-a',
      label: 'remote/model-a',
      efforts: ['low', 'high', 'max']
    },
    {
      id: 'custom-gateway/remote/model-b',
      label: 'remote/model-b',
      efforts: ['off', 'minimal', 'low', 'medium', 'high', 'xhigh']
    },
    {
      id: 'custom-gateway/local/model-c',
      label: 'local/model-c',
      efforts: ['off', 'high']
    },
    {
      id: 'custom-gateway/local/plain-model',
      label: 'local/plain-model',
      efforts: []
    }
  ])
})
