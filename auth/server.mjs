import { createServer } from 'node:http'
import { randomBytes, createCipheriv, createDecipheriv, createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'

const scope = 'https://www.googleapis.com/auth/drive.file'
const lifetime = 30 * 24 * 3600
const cookieName = '__Host-dangalpi'
const uid = () => randomBytes(32).toString('base64url')
const digest = (s) => createHash('sha256').update(s).digest('hex')
class Reconnect extends Error {}

function encrypt(key, id, token) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(id))
  const body = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
}
function decrypt(key, id, encrypted) {
  const bytes = Buffer.from(encrypted, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
  decipher.setAuthTag(bytes.subarray(12, 28))
  decipher.setAAD(Buffer.from(id))
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8')
}

export function createAuth({ store, origin, clientId, secret, key, request = fetch, now = Date.now }) {
  if (
    !clientId ||
    !secret ||
    key?.length !== 32 ||
    !origin ||
    new URL(origin).origin !== origin ||
    !origin.startsWith('https://')
  )
    throw Error('Check auth configuration')
  async function token(payload) {
    const response = await request('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({ ...payload, client_id: clientId, client_secret: secret }),
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    })
    const result = await response.json()
    if (result.error === 'invalid_grant') throw new Reconnect()
    if (!response.ok || !result.access_token || !(result.expires_in > 0))
      throw Error('Provider unavailable')
    if (result.scope && !result.scope.split(' ').includes(scope)) throw new Reconnect()
    return result
  }
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Vary', 'Origin')
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const send = (code, body = {}) => {
      res.writeHead(code)
      res.end(JSON.stringify(body))
    }
    if (req.method === 'GET' && req.url === '/health') return send(200, { ok: true })
    if (req.headers.origin !== origin) return send(403)
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'POST')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With')
      return send(204)
    }
    if (
      req.method !== 'POST' ||
      req.headers['x-requested-with'] !== 'XmlHttpRequest' ||
      req.headers['content-type'] !== 'application/json'
    )
      return send(403)
    const setCookie = (value) =>
      res.setHeader(
        'Set-Cookie',
        cookieName +
          '=' +
          value +
          '; Max-Age=' +
          (value ? lifetime : 0) +
          '; Path=/; Secure; HttpOnly; SameSite=None; Partitioned',
      )
    const cookie = req.headers.cookie
      ?.split(/;\s*/)
      .find((c) => c.startsWith(cookieName + '='))
      ?.slice(cookieName.length + 1)
    const id = cookie && /^[\w-]{43}$/.test(cookie) ? digest(cookie) : undefined
    const success = (t, session) =>
      send(200, { access_token: t.access_token, expires_in: t.expires_in, session: digest(session) })
    try {
      if (req.url === '/login') {
        let raw = ''
        for await (const chunk of req) {
          raw += chunk
          if (raw.length > 4096) return send(413)
        }
        let code
        try {
          code = JSON.parse(raw).code
        } catch {
          return send(400)
        }
        if (!code || typeof code !== 'string') return send(400)
        const grant = await token({ grant_type: 'authorization_code', code, redirect_uri: origin })
        if (!grant.refresh_token || !grant.scope?.split(' ').includes(scope)) return send(409)
        const sid = uid(),
          next = digest(sid)
        await store.put(next, {
          token: encrypt(key, next, grant.refresh_token),
          expires: new Date(now() + lifetime * 1000),
        })
        if (id) await store.remove(id)
        setCookie(sid)
        return success(grant, next)
      }
      if (req.url === '/logout' || req.url === '/forget') {
        if (id) {
          const current = await store.get(id)
          await store.remove(id)
          if (current && req.url === '/logout') {
            const refresh = decrypt(key, id, current.token)
            const revoked = await request('https://oauth2.googleapis.com/revoke', {
              method: 'POST',
              body: new URLSearchParams({ token: refresh }),
              signal: AbortSignal.timeout(8000),
              redirect: 'error',
            })
            if (!revoked.ok && revoked.status !== 400) {
              setCookie('')
              return send(502)
            }
          }
        }
        setCookie('')
        return send(204)
      }
      if (req.url !== '/refresh') return send(404)
      if (!id) throw new Reconnect()
      const current = await store.get(id)
      if (!current || current.expires.getTime() <= now()) throw new Reconnect()
      const grant = await token({
        grant_type: 'refresh_token',
        refresh_token: decrypt(key, id, current.token),
      })
      if (grant.refresh_token) await store.rotate(id, encrypt(key, id, grant.refresh_token))
      return success(grant, id)
    } catch (e) {
      if (e instanceof Reconnect) {
        if (req.url === '/refresh') {
          if (id) await store.remove(id).catch(() => {})
          setCookie('')
        }
        return send(401)
      }
      // Never log authorization codes, cookies, tokens, or upstream error bodies.
      return send(503)
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { Firestore } = await import('@google-cloud/firestore')
  const db = new Firestore()
  const doc = (id) => db.collection('dangalpiSessions').doc(id)
  const store = {
    get: async (id) => {
      const d = (await doc(id).get()).data()
      return d && { token: d.token, expires: d.expires.toDate() }
    },
    put: (id, fields) => doc(id).create(fields),
    rotate: (id, token) => doc(id).update({ token }),
    remove: (id) => doc(id).delete(),
  }
  const env = process.env
  createAuth({
    store,
    origin: env.APP_ORIGIN,
    clientId: env.GOOGLE_CLIENT_ID,
    secret: env.GOOGLE_CLIENT_SECRET?.trim(),
    key: Buffer.from(env.SESSION_KEY || '', 'base64'),
  }).listen(Number(env.PORT) || 8080, '0.0.0.0')
}
