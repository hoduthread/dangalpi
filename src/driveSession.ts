import { openDB } from 'idb'

// A browser preference survives reopening. Only the tab holds encrypted session
// data. Neither the access token nor the account email goes into the library.
export const authOrigin = import.meta.env.VITE_AUTH_ORIGIN?.trim() || ''
const key =
  'dangalpi:drive-session:' +
  new URL('./', location.href).pathname +
  ':' +
  import.meta.env.VITE_GOOGLE_CLIENT_ID +
  ':' +
  authOrigin
type Session = { token: string; expires: number; folder?: string }
let generation = 0

export function wantsResume() {
  try {
    return localStorage.getItem(key) === 'on'
  } catch {
    return false
  }
}
export function hasSession() {
  try {
    return wantsResume() && !!sessionStorage.getItem(key)
  } catch {
    return false
  }
}
export function clearSession() {
  generation++
  try {
    sessionStorage.removeItem(key)
  } catch {
    /* storage unavailable */
  }
}
export function rememberResume(on: boolean) {
  if (!on) clearSession()
  try {
    if (on) localStorage.setItem(key, 'on')
    else localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}

async function sessionKey() {
  const db = await openDB('dangalpi-session-keys', 1, {
    upgrade(db) {
      db.createObjectStore('keys')
    },
  })
  try {
    const existing: CryptoKey | undefined = await db.get('keys', key)
    if (existing) return existing
    const generated = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ])
    // Another tab may have created the key while we waited.
    const tx = db.transaction('keys', 'readwrite')
    const current: CryptoKey | undefined = await tx.store.get(key)
    if (!current) await tx.store.put(generated, key)
    await tx.done
    return current ?? generated
  } finally {
    db.close()
  }
}

export async function storeSession(data: Session) {
  const attempt = ++generation
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await sessionKey(),
    new TextEncoder().encode(JSON.stringify(data)),
  )
  if (attempt === generation && wantsResume() && data.expires > Date.now()) {
    sessionStorage.setItem(key, JSON.stringify({ iv: [...iv], data: [...new Uint8Array(encrypted)] }))
  }
}
export async function loadSession(): Promise<Session | undefined> {
  const attempt = generation
  if (!hasSession()) return
  try {
    const record = JSON.parse(sessionStorage.getItem(key)!)
    const bytes = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(record.iv) },
      await sessionKey(),
      new Uint8Array(record.data),
    )
    const data: Session = JSON.parse(new TextDecoder().decode(bytes))
    if (attempt === generation && wantsResume() && data.token && data.expires > Date.now()) return data
  } catch {
    /* unreadable or expired session requires a new user gesture */
  }
  if (attempt === generation) clearSession()
}
