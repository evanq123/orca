import { noteAgyDirectLoginChanged } from './agy-direct-login-revision'
let revision = 0
const listeners = new Set<(revision: number) => void>()
export const agyLoginRevision = () => revision
export async function reconcileAgyLoginWatchAfterInAppSignIn(): Promise<boolean> {
  revision++
  noteAgyDirectLoginChanged()
  for (const listener of listeners) {
    listener(revision)
  }
  return true
}
export function followAgyLoginChanges(listener: (revision: number) => void, _lingerMs = 0) {
  listeners.add(listener)
  return {
    ready: Promise.resolve(),
    release: () => {
      listeners.delete(listener)
    }
  }
}
