import { v1 } from '@google-cloud/pubsub'
import type { SubscriberConfig, WorkerMessage } from './subscriber'
const port = process.parentPort
const post = (message: WorkerMessage) => port.postMessage(message)
let stopping = false
let client: v1.SubscriberClient | undefined
let confirm: ((ack: boolean) => void) | undefined
function close() {
  stopping = true
  confirm?.(false)
  void client?.close().catch(() => {})
}
async function listen({ connection, credentials }: SubscriberConfig) {
  const subscription = connection.subscription
  const api = new v1.SubscriberClient({
    projectId: subscription.split('/')[1],
    credentials,
    apiEndpoint: 'pubsub.googleapis.com'
  })
  client = api
  const permission = 'pubsub.subscriptions.consume'
  // The generated IAM signature requires the protobuf class even for plain request objects.
  const request = { resource: subscription, permissions: [permission] }
  const [access] = await api.testIamPermissions(
    request as Parameters<typeof api.testIamPermissions>[0],
    { timeout: 12000 }
  )
  if (!access.permissions?.includes(permission)) {
    post({
      kind: 'error',
      message: 'Cannot consume this subscription. Check its path and the Pub/Sub Subscriber role.'
    })
    close()
    return
  }
  if (stopping) {
    return
  }
  post({ kind: 'ready' })
  while (!stopping) {
    const [response] = await api.pull({ subscription, maxMessages: 8 }, { timeout: 85000 })
    const received = Date.now()
    const ackIds: string[] = []
    for (const item of response.receivedMessages ?? []) {
      if (stopping) {
        return
      }
      const m = item.message
      const t = m?.publishTime
      if (!item.ackId) {
        continue
      }
      if (!m?.messageId || !t?.seconds || !m.data || m.data.length > 32768) {
        ackIds.push(item.ackId)
        continue
      }
      let body = ''
      try {
        body = new TextDecoder('utf-8', { fatal: true }).decode(
          typeof m.data === 'string' ? Buffer.from(m.data, 'base64') : m.data
        )
      } catch {
        ackIds.push(item.ackId)
        continue
      }
      const published = `${new Date(Number(t.seconds) * 1000).toISOString().slice(0, 19)}.${String(
        t.nanos ?? 0
      ).padStart(9, '0')}Z`
      const ack = await new Promise<boolean>((resolve) => {
        confirm = resolve
        post({
          kind: 'delivery',
          delivery: { id: m.messageId!, published, received, body, attributes: m.attributes ?? {} }
        })
      })
      confirm = undefined
      if (!ack || stopping) {
        return
      }
      ackIds.push(item.ackId)
    }
    if (ackIds.length) {
      await api.acknowledge({ subscription, ackIds }, { timeout: 12000 })
    } else {
      post({ kind: 'pulse' })
      await new Promise((resolve) => setTimeout(resolve, 1500))
    }
  }
}
port.on('message', ({ data }) => {
  if (data === 'stop') {
    close()
    return
  }
  if (data === 'ack') {
    confirm?.(true)
    return
  }
  if (!client && !stopping) {
    void listen(data).catch((error: unknown) => {
      const code = (error as { code?: number })?.code
      if (!stopping) {
        post({
          kind: 'error',
          message:
            code === 7 || code === 16
              ? 'Subscriber authorization failed. Check the credential and subscription role.'
              : code === 5
                ? 'Subscription not found. Check the full subscription path.'
                : 'Pub/Sub connection interrupted. Retrying automatically.'
        })
      }
      close()
    })
  }
})
