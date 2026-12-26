import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { presentBudget } from './view'
import { chooseCredentials, protectedStore } from './credentials'
import { app, utilityProcess, BrowserWindow } from 'electron'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import type {
  BudgetView,
  BudgetAction,
  BudgetConnection
} from '../../shared/agent-usage/gemini-budget'
import { isFullTrustUIRenderer } from '../ipc/ui'
import {
  currentWorkerEntryLayout,
  resolveWorkerThreadEntryPath
} from '../worker-threads/worker-thread-entry-path'
import { onActivitySourceChange, setActivityObserver } from './local-activity'
import { applyDelivery, connectionSchema, emptyLedger } from './notification'
import { credentialSchema, type WorkerMessage, type SubscriberConfig } from './subscriber'
import { readBytes, save, readLedger, updateLedger, saveActivity, digest, directory } from './store'

const settingsSchema = lazyZodSchema(() =>
  z.object({
    enabled: z.boolean(),
    connection: connectionSchema,
    sealed: z.string().max(131072)
  })
)
type Settings = z.infer<typeof settingsSchema>
const file = () => join(directory(), 'subscription.json')
const cache = (c: BudgetConnection) =>
  join(
    directory(),
    `${digest(JSON.stringify([c.project, c.subscription, c.billingAccount, c.budgetId]))}.json`
  )
const changed = () => {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && isFullTrustUIRenderer(win.webContents)) {
      win.webContents.send('rateLimits:geminiChanged')
    }
  }
}
let settings: Settings | undefined
let ledger = emptyLedger()
let error: string | undefined
let connected = false
let child: Electron.UtilityProcess | undefined
let retry: NodeJS.Timeout | undefined
let watchdog: NodeJS.Timeout | undefined
let delay = 3000
let ending = false
let queue = Promise.resolve()
function serial(op: () => Promise<void>) {
  queue = queue.then(op).catch(() => {
    error = 'Unable to save Gemini budget settings or data.'
    changed()
  })
  return queue
}
export const budgetView = () => presentBudget(settings, ledger, connected, error, Date.now())
function stop() {
  clearTimeout(retry)
  clearTimeout(watchdog)
  const old = child
  child = undefined
  connected = false
  if (old) {
    try {
      old.postMessage('stop')
    } catch {}
    old.kill()
  }
}
function fail(message: string) {
  stop()
  error = message
  changed()
  if (!ending && settings?.enabled) {
    retry = setTimeout(start, Math.round(delay * (0.8 + Math.random() * 0.2)))
    delay = Math.min(300000, delay * 2)
  }
}
function start() {
  if (!settings?.enabled || ending) {
    return
  }
  stop()
  let credentials: SubscriberConfig['credentials']
  try {
    credentials = credentialSchema.parse(
      JSON.parse(protectedStore().decryptString(Buffer.from(settings.sealed, 'base64')))
    )
  } catch {
    fail('Unlock OS-protected storage or reconnect the subscriber.')
    return
  }
  const connection = settings.connection
  try {
    const entry = resolveWorkerThreadEntryPath(
      currentWorkerEntryLayout(__dirname),
      'gemini-subscriber-entry.js'
    )
    const worker = utilityProcess.fork(entry, [], {
      serviceName: 'Gemini budget subscriber',
      stdio: 'ignore',
      env: Object.fromEntries(
        Object.entries(process.env).filter(([k]) =>
          /^(SystemRoot|WINDIR|TEMP|TMP|TMPDIR|LANG|PATH)$/i.test(k)
        )
      )
    })
    child = worker
    const timeout = () => fail('Pub/Sub is not responding. Retrying automatically.')
    watchdog = setTimeout(timeout, 25000)
    worker.on('exit', () => {
      if (child === worker) {
        fail('Subscriber stopped. Reconnecting…')
      }
    })
    worker.on('error', () => {
      if (child === worker) {
        fail('Unable to start Pub/Sub. Retrying…')
      }
    })
    worker.on('message', (msg: WorkerMessage) => {
      if (child !== worker) {
        return
      }
      clearTimeout(watchdog)
      watchdog = setTimeout(timeout, 180000)
      if (msg.kind === 'error') {
        fail(msg.message)
        return
      }
      if (msg.kind === 'ready') {
        connected = true
        error = undefined
        delay = 3000
        changed()
        return
      }
      if (msg.kind !== 'delivery') {
        return
      }
      void serial(async () => {
        if (child !== worker) {
          return
        }
        try {
          const result = await updateLedger(cache(connection), (old) =>
            applyDelivery(old, connection, msg.delivery)
          )
          if (child !== worker) {
            return
          }
          if (result) {
            ledger = result
            error = undefined
          } else {
            error =
              'Ignored an invalid or unrelated message. Verify the budget ID, billing account and monthly USD scope.'
          }
          worker.postMessage('ack')
          changed()
        } catch {
          if (child === worker) {
            fail('Cannot save the billing report. Delivery will be retried.')
          }
        }
      })
    })
    worker.postMessage({ credentials, connection })
  } catch {
    fail('Could not start the budget subscriber.')
  }
}
function activity() {
  const c = settings?.connection
  if (!settings?.enabled || !c?.trackActivity) {
    setActivityObserver()
    return
  }
  setActivityObserver((key, at, estimateUsd) => {
    void serial(async () => {
      if (settings?.connection !== c || !settings.enabled) {
        return
      }
      const next = await saveActivity(cache(c), key, at, estimateUsd)
      if (next) {
        ledger = next
        changed()
      }
    })
  })
}
async function restore() {
  try {
    settings = settingsSchema.parse(JSON.parse((await readBytes(file(), 160000)).toString()))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
      error = 'Cannot read saved connection. Reconnect billing.'
    }
    return
  }
  if (settings.enabled) {
    try {
      ledger = await readLedger(cache(settings.connection))
    } catch {
      error = 'Budget cache damaged. Disconnect and reconnect.'
      return
    }
    activity()
    start()
  }
}
let initialized: Promise<void> | undefined
export function initializeBudget() {
  if (!initialized) {
    app.once('before-quit', () => {
      ending = true
      stop()
    })
    onActivitySourceChange(() => {
      void serial(async () => {
        if (!settings?.connection.trackActivity) {
          return
        }
        settings = { ...settings, connection: { ...settings.connection, trackActivity: false } }
        await save(file(), settings)
        changed()
      })
    })
    initialized = serial(restore)
  }
  return initialized
}
export async function manageBudget(action: BudgetAction, config: unknown): Promise<BudgetView> {
  await initializeBudget()
  let newSettings: Settings | undefined
  if (action === 'connect') {
    const picked = await chooseCredentials(config)
    if (!picked) {
      return budgetView()
    }
    if (picked.error) {
      return { ...budgetView(), error: picked.error }
    }
    if (!picked.connection || !picked.sealed) {
      return budgetView()
    }
    newSettings = { enabled: true, connection: picked.connection, sealed: picked.sealed }
  }
  await serial(async () => {
    if (action === 'setActivity') {
      const parsed = connectionSchema.safeParse(config)
      if (!settings || !parsed.success || cache(parsed.data) !== cache(settings.connection)) {
        return
      }
      const next = { ...settings, connection: parsed.data }
      await save(file(), next)
      settings = next
      activity()
      changed()
      return
    }
    if (action === 'disconnect') {
      stop()
      await rm(file(), { force: true })
      const old = settings
      settings = undefined
      ledger = emptyLedger()
      error = undefined
      activity()
      if (old) {
        await rm(cache(old.connection), { force: true })
      }
    } else {
      if (!newSettings && !settings) {
        return
      }
      const next = newSettings ?? { ...settings!, enabled: action !== 'disable' }
      await mkdir(directory(), { recursive: true, mode: 0o700 })
      await save(file(), next)
      stop()
      error = undefined
      settings = next
      ledger = emptyLedger()
      activity()
      if (next.enabled) {
        ledger = await readLedger(cache(next.connection))
        start()
      }
    }
    changed()
  })
  return budgetView()
}
