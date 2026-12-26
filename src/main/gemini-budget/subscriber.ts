import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { z } from 'zod'
import type { BudgetConnection } from '../../shared/agent-usage/gemini-budget'
import type { Delivery } from './notification'
const secret = lazyZodSchema(() => z.string().min(1).max(16384))
export const credentialSchema = lazyZodSchema(() =>
  z.discriminatedUnion('type', [
    z.object({
      type: z.literal('service_account'),
      client_email: z.string().email().endsWith('.iam.gserviceaccount.com'),
      private_key: secret.startsWith('-----BEGIN PRIVATE KEY-----')
    }),
    z.object({
      type: z.literal('impersonated_service_account'),
      service_account_impersonation_url: z
        .string()
        .regex(
          /^https:\/\/iamcredentials\.googleapis\.com\/v1\/projects\/-\/serviceAccounts\/[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com:generateAccessToken$/
        ),
      source_credentials: z.object({
        type: z.literal('authorized_user'),
        client_id: secret.endsWith('.apps.googleusercontent.com'),
        client_secret: secret,
        refresh_token: secret
      })
    })
  ])
)
export type SubscriberConfig = {
  connection: BudgetConnection
  credentials: z.infer<typeof credentialSchema>
}
export type WorkerMessage =
  | { kind: 'pulse' }
  | { kind: 'ready' }
  | { kind: 'error'; message: string }
  | { kind: 'delivery'; delivery: Delivery }
