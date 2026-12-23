import { lstatSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { writeFileAtomically } from '../../filesystem/atomic-file-publication'

export function checkedApiKey(value: unknown): string {
  const key = typeof value === 'string' ? value.trim() : ''
  if (key.startsWith('sk-admin-')) {
    throw new Error(
      'Admin keys are for billing only. Open Key and budget on your saved API account.'
    )
  }
  if (!/^sk-[a-zA-Z0-9_-]{12,1024}$/.test(key)) {
    throw new Error('Enter an OpenAI project API key beginning with sk-.')
  }
  return key
}

export function storedApiKey(contents: string): string | null {
  try {
    const auth = JSON.parse(contents)
    if (
      auth?.auth_mode !== 'apikey' ||
      auth.tokens ||
      auth.agent_identity ||
      auth.personal_access_token ||
      auth.bedrock_access_keys ||
      auth.bedrock_api_key
    ) {
      return null
    }
    return checkedApiKey(auth.OPENAI_API_KEY)
  } catch {
    return null
  }
}

export function writeApiKey(home: string, key: string): void {
  writeFileAtomically(
    join(home, 'auth.json'),
    JSON.stringify({
      auth_mode: 'apikey',
      OPENAI_API_KEY: checkedApiKey(key)
    }),
    { mode: 0o600 }
  )
}

export function legacyCodexApiKey(launcher: string | undefined): string | null {
  if (!process.env.LLM_WORKSPACE || launcher !== join(homedir(), '.local/bin/codex-api-cli')) {
    return null
  }
  const home = join(homedir(), '.codex-api')
  const file = join(home, 'auth.json')
  try {
    const info = lstatSync(file)
    if (
      !lstatSync(home).isDirectory() ||
      !info.isFile() ||
      info.size > 8192 ||
      info.uid !== process.getuid?.() ||
      (info.mode & 0o077) !== 0
    ) {
      return null
    }
    return storedApiKey(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}
