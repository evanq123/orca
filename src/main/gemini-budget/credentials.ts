import { dialog } from 'electron'
import { getSecretStore } from '../../shared/secure-storage/secret-store'
import { readBytes } from './store'
import { credentialSchema } from './subscriber'
import { connectionSchema } from './notification'
export function protectedStore() {
  const store = getSecretStore()
  if (!store.isEncryptionAvailable() || store.describeProtectionGap() !== null) {
    throw new Error('No OS protection')
  }
  return store
}
export async function chooseCredentials(config: unknown) {
  const checked = connectionSchema.safeParse(config)
  if (!checked.success) {
    return {
      error: 'Check the project ID, full subscription path, billing account and budget ID.'
    }
  }
  const chosen = await dialog.showOpenDialog({
    title: 'Choose dedicated Pub/Sub subscriber credentials',
    properties: ['openFile'],
    filters: [{ name: 'Subscriber credential', extensions: ['json'] }]
  })
  if (chosen.canceled) {
    return undefined
  }
  try {
    const credentials = credentialSchema.parse(
      JSON.parse((await readBytes(chosen.filePaths[0], 65536)).toString())
    )
    return {
      enabled: true,
      connection: checked.data,
      sealed: protectedStore().encryptString(JSON.stringify(credentials)).toString('base64')
    }
  } catch {
    return {
      error:
        'Choose an impersonated ADC or subscriber service account JSON file. OS-protected storage must be unlocked.'
    }
  }
}
