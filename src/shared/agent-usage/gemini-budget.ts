export type BudgetConnection = {
  project: string
  subscription: string
  billingAccount: string
  budgetId: string
  trackActivity: boolean
}
export type BudgetReport = {
  cost: number
  target: number
  currency: string
  interval: string
  published: string
  received: number
}
export type GoogleQuota = {
  checked: number
  windows: { name: string; used: number; reset: number | null }[]
}
export type BudgetView = {
  status: 'off' | 'connecting' | 'waiting' | 'ready' | 'stale' | 'error'
  connection?: BudgetConnection
  report?: BudgetReport
  lastReceipt?: number
  repeat?: boolean
  error?: string
  turns?: number
  estimatedUsd?: number
  pricedTurns?: number
  quota?: GoogleQuota
}
export type BudgetAction =
  | 'connect'
  | 'disable'
  | 'enable'
  | 'disconnect'
  | 'retry'
  | 'forgetQuota'
  | 'setActivity'
export type BudgetBridge = {
  getGeminiBudget?: () => Promise<BudgetView>
  manageGeminiBudget?: (action: BudgetAction, config?: BudgetConnection) => Promise<BudgetView>
  onGeminiBudgetChanged?: (listener: () => void) => () => void
}
