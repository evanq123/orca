/** Claude's Ultracode tier exists only in chat: its terminals take the raw levels. OpenClaude chat
 *  offers the same tier through its adapter. */
export function isChatOnlyEffort(agent: string, effort: string): boolean {
  return (agent === 'claude' || agent === 'openclaude') && effort === 'ultracode'
}
