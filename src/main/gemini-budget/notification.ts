import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { z } from 'zod'
import type { BudgetConnection, BudgetReport } from '../../shared/agent-usage/gemini-budget'

export const connectionSchema = lazyZodSchema(() =>
  z.object({
    project: z
      .string()
      .trim()
      .regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/),
    subscription: z
      .string()
      .trim()
      .regex(
        /^projects\/[a-z][a-z0-9-]{4,28}[a-z0-9]\/subscriptions\/[a-zA-Z][a-zA-Z0-9._~-]{2,254}$/
      ),
    billingAccount: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{6}(-[A-Z0-9]{6}){2}$/),
    budgetId: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_-]{1,128}$/),
    trackActivity: z.boolean()
  })
)
const iso = lazyZodSchema(() =>
  z
    .string()
    .datetime()
    .refine((v) => Number.isFinite(Date.parse(v)))
)
const payloadSchema = lazyZodSchema(() =>
  z.object({
    costAmount: z.number().finite(),
    budgetAmount: z.number().finite().positive(),
    budgetAmountType: z.literal('SPECIFIED_AMOUNT'),
    currencyCode: z.literal('USD'),
    costIntervalStart: iso
  })
)
export const ledgerSchema = lazyZodSchema(() =>
  z.object({
    version: z.literal(1),
    report: z
      .object({
        cost: z.number().finite(),
        target: z.number().positive(),
        currency: z.literal('USD'),
        interval: iso,
        published: iso,
        received: z.number().int().positive()
      })
      .optional(),
    ids: z.array(z.string().max(200)).max(128),
    lastReceipt: z.number().int().positive().optional(),
    repeat: z.boolean().optional(),
    activity: z
      .array(
        z.object({
          id: z.string().max(100),
          at: z.number().int().positive(),
          estimateUsd: z.number().finite().nonnegative().optional()
        })
      )
      .max(10000)
  })
)
export type Ledger = z.infer<typeof ledgerSchema>
export const emptyLedger = (): Ledger => ({ version: 1, ids: [], activity: [] })
export type Delivery = {
  id: string
  published: string
  received: number
  attributes: Record<string, string>
  body: string
}
const calendar = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
  timeZone: 'America/Los_Angeles'
})
function parts(ms: number) {
  const fields = Object.fromEntries(calendar.formatToParts(ms).map((x) => [x.type, x.value]))
  return { month: `${fields.year}-${fields.month}`, day: fields.day, hour: fields.hour }
}
export function thisMonth(report: BudgetReport, now: number) {
  return parts(Date.parse(report.interval)).month === parts(now).month
}
const precision = (s: string) => s.slice(0, 19) + s.slice(19, -1).replace('.', '').padEnd(9, '0')
export function applyDelivery(old: Ledger, config: BudgetConnection, d: Delivery): Ledger | null {
  const { billingAccountId, budgetId, schemaVersion } = d.attributes
  if (
    billingAccountId !== config.billingAccount ||
    budgetId !== config.budgetId ||
    schemaVersion !== '1.0' ||
    !d.id ||
    d.id.length > 200 ||
    !iso.safeParse(d.published).success ||
    d.body.length > 32768
  ) {
    return null
  }
  let raw: unknown
  try {
    raw = JSON.parse(d.body)
  } catch {
    return null
  }
  const parsed = payloadSchema.safeParse(raw)
  if (!parsed.success) {
    return null
  }
  const {
    costIntervalStart: interval,
    costAmount: cost,
    budgetAmount: target,
    currencyCode: currency
  } = parsed.data
  const start = Date.parse(interval)
  const clock = parts(start)
  const pub = Date.parse(d.published)
  if (
    clock.day !== '01' ||
    clock.hour !== '00' ||
    start % 3600000 !== 0 ||
    start > pub ||
    start > d.received ||
    pub > d.received + 300000
  ) {
    return null
  }
  const previous = old.report
  const repeat =
    old.ids.includes(d.id) ||
    Boolean(
      previous &&
      (start < Date.parse(previous.interval) ||
        (start === Date.parse(previous.interval) &&
          precision(d.published) <= precision(previous.published)))
    )
  const next = {
    ...old,
    lastReceipt: d.received,
    repeat,
    ids: [d.id, ...old.ids.filter((id) => id !== d.id)].slice(0, 128)
  }
  if (repeat) {
    return next
  }
  return {
    ...next,
    report: { cost, target, currency, interval, published: d.published, received: d.received },
    activity: old.activity.filter((a) => a.at > pub)
  }
}
