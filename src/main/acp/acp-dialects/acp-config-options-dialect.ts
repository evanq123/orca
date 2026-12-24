import type { AgentSessionInteractionMode } from '../../../shared/agent-session/options/permissions/agent-session-interaction-mode'

/** Config-option mappings a dialect exposes on top of standard ACP model and effort selectors. */
export type AcpConfigOptionsDialect = {
  /** This agent's fast parameter, mapped to Orca's fast mode toggle. */
  fastConfigId?: string
  /** This agent's ultracode toggle; its presence adds the Ultracode effort tier. */
  ultracodeConfigId?: string
  /** This agent's on/off thinking parameter, written only for a CLI model id that names it. */
  thinkingConfigId?: string
  /** This agent's mode values, mapped to Orca's Build/Plan interaction mode. */
  interactionModes?: Readonly<Record<AgentSessionInteractionMode, string>>
  /** Plan is a value of the permission mode option: Build restores the permission mode Plan
   *  replaced, and Plan keeps reporting that permission mode without auto-approving requests. */
  planSharesPermissionMode?: true
  /** Translate ACP `plan`, `plan_update` and `plan_removed` into structured task lists. */
  structuredPlanTasks?: true
}
