import { acpSelectByCategory, acpSelectChoices } from './acp-select-choices'
import { resolveAcpOptionWrite, type AcpOptionWrite } from './acp-option-write-resolution'
import type { AcpDialect } from '../acp-dialects/acp-dialect'
import type { SessionConfigOption, SessionModelState } from '../generated/acp-protocol.generated'

/** Resolves interaction-mode and permission-mode selectors, including Plan sharing the mode option. */
export class AcpSharedPlanMode {
  private beforePlan: string | undefined

  constructor(
    private readonly dialect: Pick<
      AcpDialect,
      'planSharesPermissionMode' | 'interactionModes' | 'permissionConfig'
    >,
    private readonly configOptions: () => readonly SessionConfigOption[]
  ) {}

  reset(): void {
    this.beforePlan = undefined
    this.note()
  }

  note(): void {
    const current = acpSelectByCategory(this.configOptions(), 'mode')?.currentValue
    if (this.dialect.planSharesPermissionMode && current !== undefined && !this.active()) {
      this.beforePlan = current
    }
  }

  active(): boolean {
    const plan = this.dialect.planSharesPermissionMode
      ? this.dialect.interactionModes?.plan
      : undefined
    return (
      plan !== undefined && acpSelectByCategory(this.configOptions(), 'mode')?.currentValue === plan
    )
  }

  leaveWrite(): AcpOptionWrite | null {
    const option = acpSelectByCategory(this.configOptions(), 'mode')
    const value = this.beforePlan ?? this.dialect.interactionModes?.default
    return option && value && acpSelectChoices(option).some((choice) => choice.value === value)
      ? { method: 'config', configId: option.id, value }
      : null
  }

  needsInteractionMode(
    models: SessionModelState | null,
    appliedInteractionMode: string | undefined,
    value: string
  ): boolean {
    const options = this.configOptions()
    if (value !== 'plan' && this.dialect.planSharesPermissionMode) {
      return this.active()
    }
    const write = resolveAcpOptionWrite(this.dialect, options, models, 'interactionMode', value)
    return write?.method === 'config'
      ? appliedInteractionMode !== value ||
          acpSelectByCategory(options, 'mode')?.currentValue !== write.value
      : value === 'plan'
  }

  reportedPermissionMode(
    values: Readonly<Partial<Record<string, string>>> | undefined,
    appliedPermissionMode: string | undefined
  ): string | null {
    if (!values) {
      return appliedPermissionMode ?? null
    }
    const category = this.dialect.permissionConfig?.category ?? 'mode'
    const current = this.active()
      ? this.beforePlan
      : acpSelectByCategory(this.configOptions(), category)?.currentValue
    return current
      ? (Object.entries(values).find(([, value]) => value === current)?.[0] ?? null)
      : null
  }

  modeConfigId(): string {
    return acpSelectByCategory(this.configOptions(), 'mode')?.id ?? 'mode'
  }

  permissionConfigId(): string {
    const category = this.dialect.permissionConfig?.category ?? 'mode'
    return (
      acpSelectByCategory(this.configOptions(), category)?.id ??
      this.dialect.permissionConfig?.defaultId ??
      'mode'
    )
  }

  hasPermissionConfigOption(): boolean {
    const options = this.configOptions()
    const category = this.dialect.permissionConfig?.category ?? 'mode'
    const defaultId = this.dialect.permissionConfig?.defaultId
    const byId = defaultId ? options.find((entry) => entry.id === defaultId) : undefined
    return acpSelectByCategory(options, category) !== null || byId?.type === 'select'
  }
}
