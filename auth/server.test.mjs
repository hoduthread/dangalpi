import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createAuth } from './server.mjs'

async function fixture(t) {
  const docs = new Map(),
    calls = []
  let clock = Date.now(),
    error
  const origin = 'https://app.example'
  const app = createAuth({
    origin,
    clientId: 'test-client',
    secret: 'test-secret',
    key: randomBytes(32),
    now: () => clock,
    store: {
      get: async (k) => docs.get(k),
      put: async (k, v) => docs.set(k, v),
      remove: async (k) => docs.delete(k),
      rotate: async (k, token) => (docs.get(k).token = token),
    },
    request: async (url, { body }) => {
      calls.push({ url, body })
      if (error) return Response.json({ error }, { status: 400 })
      if (url.endsWith('/revoke')) return new Response()
      return Response.json({
        refresh_token: body.has('code') ? 'server-only' : 'rotated',
        access_token: 'short',
        expires_in: 3600,
        scope: 'https://www.googleapis.com/auth/drive.file',
      })
    },
  })
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  t.after(() => app.close())
  const headers = { origin, 'X-Requested-With': 'XmlHttpRequest', 'Content-Type': 'application/json' }
  const post = async (path, extra = {}) =>
    fetch('http://127.0.0.1:' + app.address().port + path, {
      method: 'POST',
      headers: { ...headers, ...extra },
      body: JSON.stringify({ code: 'one-time' }),
    })
  const login = async () => {
    const r = await post('/login')
    const cookie = r.headers.get('set-cookie')
    assert.match(cookie, /HttpOnly/)
    assert.match(cookie, /Secure/)
    assert.match(cookie, /Partitioned/)
    assert.equal(r.headers.get('Cache-Control'), 'no-store')
    assert.equal(r.headers.get('Access-Control-Allow-Origin'), origin)
    const result = await r.json()
    assert.deepEqual(Object.keys(result).sort(), ['access_token', 'expires_in', 'session'])
    assert.ok(!JSON.stringify([...docs]).includes('server-only'))
    return { cookie: cookie.split(';')[0] }
  }
  return {
    post,
    login,
    calls,
    docs,
    expire: () => (clock += 31 * 86400000),
    fail: (value) => (error = value),
  }
}
test('only application POSTs can exchange a code, cookies are required to resume', async (t) => {
  const { post, calls } = await fixture(t)
  assert.equal((await post('/login', { origin: 'https://other.example' })).status, 403)
  assert.equal((await post('/login', { 'X-Requested-With': '' })).status, 403)
  assert.equal((await post('/refresh')).status, 401)
  assert.equal(calls.length, 0)
})
test('credentials stay encrypted server-side, rotate and are revoked on disconnect', async (t) => {
  const { login, post, calls, docs } = await fixture(t)
  const headers = await login()
  assert.equal(calls[0].body.get('redirect_uri'), 'https://app.example')
  assert.equal((await post('/refresh', headers)).status, 200)
  assert.equal(calls[1].body.get('refresh_token'), 'server-only')
  assert.equal((await post('/logout', headers)).status, 204)
  assert.equal(calls[2].body.get('token'), 'rotated')
  assert.equal(docs.size, 0)
  assert.equal((await post('/refresh', headers)).status, 401)
})
test('expired and revoked sessions are removed, transient errors are retried', async (t) => {
  const { login, post, expire, fail, docs } = await fixture(t)
  const headers = await login()
  fail('temporarily_unavailable')
  assert.equal((await post('/refresh', headers)).status, 503)
  assert.equal(docs.size, 1)
  fail('invalid_grant')
  assert.equal((await post('/refresh', headers)).status, 401)
  assert.equal(docs.size, 0)
  fail(undefined)
  const h = await login()
  expire()
  assert.equal((await post('/refresh', h)).status, 401)
  assert.equal(docs.size, 0)
})
test('forget stops renewal locally without revoking access on other devices', async (t) => {
  const { login, post, calls, docs } = await fixture(t)
  const one = await login(),
    two = await login()
  assert.equal((await post('/forget', one)).status, 204)
  assert.equal(docs.size, 1)
  assert.equal(calls.length, 2)
  assert.equal((await post('/refresh', two)).status, 200)
})
