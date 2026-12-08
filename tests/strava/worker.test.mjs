// Strava-koppeling in de Worker (fase 2 van docs/strava-prompt.md), met een nep-KV en een nep-Strava.
import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../../proxy/voeding/worker.js'
import { stravaRoute, controleerUpload } from '../../proxy/voeding/strava.js'
import { nepKv } from '../voeding/helpers.mjs'

const W = 'https://tarapp-voeding.oscar-dillewaard.workers.dev'
const NU = Date.parse('2026-12-08T19:00:00Z')
const OSCAR = 'oscar@example.com'
const sha256 = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('')
const TOKEN = 'o'.repeat(43)

const BESTAND = {
  version: '1.0',
  start_time: '2026-12-08T17:00:00.000Z',
  utc_offset: 3600,
  elapsed_time: 3600,
  creator: { name: 'Tarapp' },
  sets: [
    { exercise_type: 'BARBELL_BENCH_PRESS', repetitions: 8, weight: 60 },
    { exercise_type: 'PLANK_GENERIC', duration: 45 },
  ],
}
const UPLOAD = { sessieId: 's1', naam: 'Push', beschrijving: 'Barbell bench press 1×8 @ 60 kg\nGelogd met Tarapp', sportType: 'WeightTraining', zichtbaarheid: 'followers_only', bestand: BESTAND }

/** Nep-Strava: OAuth, uploads en activities, en wat er binnenkwam. */
function nepStrava() {
  const s = {
    calls: [],
    refreshStatus: 200,
    uploadAntwoord: { id: 77, status: 'Your activity is still being processed.', activity_id: null, error: null },
    statusAntwoorden: [{ id: 77, activity_id: 999, error: null }],
    async fetch(url, init = {}) {
      const u = new URL(url)
      const call = { method: init.method || 'GET', pad: u.pathname, auth: init.headers?.Authorization, body: init.body }
      s.calls.push(call)
      const j = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } })
      if (u.pathname === '/oauth/token') {
        const p = new URLSearchParams(init.body)
        call.form = Object.fromEntries(p)
        if (p.get('grant_type') === 'authorization_code') return j({ access_token: 'acc1', refresh_token: 'ref1', expires_at: NU / 1000 + 6 * 3600, athlete: { id: 4242, firstname: 'Oscar', lastname: 'D' } })
        if (s.refreshStatus !== 200) return j({ message: 'Bad Request' }, s.refreshStatus)
        return j({ access_token: 'acc2', refresh_token: 'ref2', expires_at: NU / 1000 + 6 * 3600 })
      }
      if (u.pathname === '/oauth/deauthorize') return j({ access_token: 'x' })
      if (u.pathname === '/api/v3/uploads' && call.method === 'POST') {
        call.form = Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : v]))
        return j(s.uploadAntwoord, 201)
      }
      if (u.pathname.startsWith('/api/v3/uploads/')) return j(s.statusAntwoorden.shift() || { id: Number(u.pathname.split('/').pop()), activity_id: null, error: null })
      if (u.pathname === '/api/v3/activities') {
        call.json = JSON.parse(init.body)
        return j({ id: 555 }, 201)
      }
      return j({ message: 'Not Found' }, 404)
    },
  }
  return s
}

async function opzet({ actief = true } = {}) {
  const kv = nepKv()
  const env = {
    VOEDING: kv,
    ADMIN_EMAILS: OSCAR,
    DATA_KEY: Buffer.alloc(32, 7).toString('base64'),
    ...(actief ? { STRAVA_CLIENT_ID: '12345', STRAVA_CLIENT_SECRET: 'geheim', STRAVA_VERIFY_TOKEN: 'verifieer' } : {}),
  }
  await kv.put(`sess:${await sha256(TOKEN)}`, JSON.stringify({ sub: 'sub-oscar', email: OSCAR, exp: Date.now() + 86400e3 }))
  const strava = nepStrava()
  const call = async (pad, { method = 'GET', body, ingelogd = true, nu = NU } = {}) => {
    const h = { Origin: 'https://oscardillewaard-ai.github.io', 'Content-Type': 'application/json' }
    if (ingelogd) h.Authorization = `Bearer ${TOKEN}`
    const req = new Request(W + pad, { method, headers: h, body: body ? JSON.stringify(body) : undefined })
    const res = await stravaRoute(new URL(req.url).pathname, req, env, kv, {}, { fetchFn: strava.fetch, nu, wacht: async () => {} })
    return { status: res.status, location: res.headers.get('Location'), body: res.status === 302 ? null : await res.json().catch(() => null) }
  }
  return { kv, env, strava, call }
}

/** Koppelen zoals de app het doet: start, en dan de callback met de state uit de URL. */
async function koppel(o, { scope = 'read,activity:write' } = {}) {
  const start = await o.call('/strava/start', { method: 'POST' })
  const state = new URL(start.body.url).searchParams.get('state')
  return o.call(`/strava/callback?state=${state}&code=abc&scope=${encodeURIComponent(scope)}`, { ingelogd: false })
}

test('zonder secrets staat Strava netjes uit; zonder login 401', async () => {
  const uit = await opzet({ actief: false })
  assert.deepEqual((await uit.call('/strava/config')).body, { actief: false, gekoppeld: false, naam: '' })
  assert.equal((await uit.call('/strava/start', { method: 'POST' })).status, 503)
  const aan = await opzet()
  assert.equal((await aan.call('/strava/config', { ingelogd: false })).status, 401)
  assert.equal((await aan.call('/strava/upload', { method: 'POST', body: UPLOAD, ingelogd: false })).status, 401)
})

test('koppelen: authorize-URL, callback slaat versleuteld op en stuurt terug naar de app', async () => {
  const o = await opzet()
  const start = await o.call('/strava/start', { method: 'POST' })
  const u = new URL(start.body.url)
  assert.equal(u.origin + u.pathname, 'https://www.strava.com/oauth/authorize')
  assert.equal(u.searchParams.get('scope'), 'activity:write')
  assert.equal(u.searchParams.get('redirect_uri'), `${W}/strava/callback`)
  const r = await o.call(`/strava/callback?state=${u.searchParams.get('state')}&code=abc&scope=read,activity:write`, { ingelogd: false })
  assert.equal(r.status, 302)
  assert.equal(r.location, 'https://oscardillewaard-ai.github.io/Tezt/sportagenda/#strava=ok')
  const opgeslagen = o.kv.data.get('strava:sub-oscar')
  assert.ok(opgeslagen && !opgeslagen.includes('acc1'), 'tokens staan versleuteld in KV')
  assert.equal(o.kv.data.get('strava-atleet:4242'), 'sub-oscar')
  assert.equal(o.strava.calls.find((c) => c.pad === '/oauth/token').form.client_secret, 'geheim')
  assert.deepEqual((await o.call('/strava/config')).body, { actief: true, gekoppeld: true, naam: 'Oscar D' })
  // De state is eenmalig.
  const nogEens = await o.call(`/strava/callback?state=${u.searchParams.get('state')}&code=abc&scope=activity:write`, { ingelogd: false })
  assert.match(nogEens.location, /#strava=fout-verlopen$/)
})

test('callback: ongeldige of verlopen state geweigerd, zonder activity:write een nette fout', async () => {
  const o = await opzet()
  assert.match((await o.call('/strava/callback?state=nep&code=abc&scope=activity:write', { ingelogd: false })).location, /fout-verlopen$/)
  const start = await o.call('/strava/start', { method: 'POST' })
  const state = new URL(start.body.url).searchParams.get('state')
  const laat = await o.call(`/strava/callback?state=${state}&code=abc&scope=activity:write`, { ingelogd: false, nu: NU + 11 * 60_000 })
  assert.match(laat.location, /fout-verlopen$/)
  assert.match((await koppel(o, { scope: 'read' })).location, /#strava=fout-rechten$/)
  assert.equal(o.kv.data.has('strava:sub-oscar'), false)
})

test('upload met sets: multipart naar /uploads met de juiste velden, daarna de status', async () => {
  const o = await opzet()
  await koppel(o)
  const r = await o.call('/strava/upload', { method: 'POST', body: UPLOAD })
  assert.deepEqual(r.body, { status: 'klaar', activityId: 999 })
  const up = o.strava.calls.find((c) => c.pad === '/api/v3/uploads')
  assert.equal(up.auth, 'Bearer acc1')
  assert.equal(up.form.data_type, 'json')
  assert.equal(up.form.sport_type, 'WeightTraining')
  assert.equal(up.form.name, 'Push')
  assert.equal(up.form.external_id, 'tarapp-s1')
  assert.deepEqual(JSON.parse(await up.form.file.text()), BESTAND)
  // Opnieuw versturen na verwijderen: nieuwe poging in external_id.
  o.strava.statusAntwoorden = [{ id: 78, activity_id: 1000 }]
  await o.call('/strava/upload', { method: 'POST', body: { ...UPLOAD, poging: 2 } })
  assert.equal(o.strava.calls.filter((c) => c.pad === '/api/v3/uploads').at(-1).form.external_id, 'tarapp-s1.2')
})

test('upload: dubbel herkend, nog bezig geeft uploadId, status later opvragen', async () => {
  const o = await opzet()
  await koppel(o)
  o.strava.uploadAntwoord = { id: 80, error: 'tarapp.json duplicate of activity 31337', activity_id: null }
  assert.deepEqual((await o.call('/strava/upload', { method: 'POST', body: UPLOAD })).body, { status: 'dubbel', activityId: 31337 })
  o.strava.uploadAntwoord = { id: 81, activity_id: null, error: null }
  o.strava.statusAntwoorden = []
  assert.deepEqual((await o.call('/strava/upload', { method: 'POST', body: UPLOAD })).body, { status: 'bezig', uploadId: 81 })
  o.strava.statusAntwoorden = [{ id: 81, activity_id: 4321 }]
  assert.deepEqual((await o.call('/strava/upload/81')).body, { status: 'klaar', activityId: 4321 })
})

test('upload zonder sets met code: een gewone activiteit met beschrijving en zichtbaarheid', async () => {
  const o = await opzet()
  await koppel(o)
  const r = await o.call('/strava/upload', { method: 'POST', body: { ...UPLOAD, bestand: { ...BESTAND, sets: [] } } })
  assert.deepEqual(r.body, { status: 'klaar', activityId: 555 })
  const a = o.strava.calls.find((c) => c.pad === '/api/v3/activities').json
  assert.equal(a.start_date_local, '2026-12-08T18:00:00')
  assert.equal(a.visibility, 'followers_only')
  assert.match(a.description, /Gelogd met Tarapp/)
})

test('token: verlopen wordt ververst en het nieuwe refresh token bewaard; mislukte refresh wist de koppeling', async () => {
  const o = await opzet()
  await koppel(o)
  const later = NU + 7 * 3600e3
  const r = await o.call('/strava/upload', { method: 'POST', body: UPLOAD, nu: later })
  assert.equal(r.body.status, 'klaar')
  const refresh = o.strava.calls.find((c) => c.form?.grant_type === 'refresh_token')
  assert.equal(refresh.form.refresh_token, 'ref1')
  assert.equal(o.strava.calls.filter((c) => c.pad === '/api/v3/uploads').at(-1).auth, 'Bearer acc2')
  // Volgende keer ververst hij met het nieuwe refresh token.
  await o.call('/strava/upload', { method: 'POST', body: UPLOAD, nu: later + 7 * 3600e3 })
  assert.equal(o.strava.calls.filter((c) => c.form?.grant_type === 'refresh_token').at(-1).form.refresh_token, 'ref2')
  o.strava.refreshStatus = 400
  const weg = await o.call('/strava/upload', { method: 'POST', body: UPLOAD, nu: later + 14 * 3600e3 })
  assert.equal(weg.body.fout, 'opnieuw-koppelen')
  assert.equal(o.kv.data.has('strava:sub-oscar'), false)
  assert.equal(o.kv.data.has('strava-atleet:4242'), false)
})

test('upload: vorm gecontroleerd en een daglimiet', async () => {
  assert.equal(controleerUpload(UPLOAD), null)
  assert.equal(controleerUpload({ ...UPLOAD, bestand: { ...BESTAND, start_time: '2026-12-08T18:00:00+01:00' } }), 'start')
  assert.equal(controleerUpload({ ...UPLOAD, bestand: { ...BESTAND, sets: [{ exercise_type: 'bankdrukken' }] } }), 'code')
  assert.equal(controleerUpload({ ...UPLOAD, bestand: { ...BESTAND, sets: [{ exercise_type: 'SQUAT_GENERIC', repetitions: '8' }] } }), 'repetitions')
  assert.equal(controleerUpload({ ...UPLOAD, sportType: 'Run' }), 'sport')
  assert.equal(controleerUpload({ ...UPLOAD, sessieId: '../x' }), 'sessie')
  const o = await opzet()
  await koppel(o)
  assert.equal((await o.call('/strava/upload', { method: 'POST', body: { ...UPLOAD, naam: '' } })).status, 400)
  o.kv.data.set('strava-teller:sub-oscar:2026-12-08', '30')
  const r = await o.call('/strava/upload', { method: 'POST', body: UPLOAD })
  assert.equal(r.status, 429)
  assert.equal(r.body.fout, 'daglimiet')
})

test('webhook: challenge met het verify token; ingetrokken koppeling wist de tokens', async () => {
  const o = await opzet()
  await koppel(o)
  const ok = await o.call('/strava/webhook?hub.mode=subscribe&hub.verify_token=verifieer&hub.challenge=15f7d1a91c1f40f8a748fd134752feb3', { ingelogd: false })
  assert.deepEqual(ok.body, { 'hub.challenge': '15f7d1a91c1f40f8a748fd134752feb3' })
  assert.equal((await o.call('/strava/webhook?hub.mode=subscribe&hub.verify_token=fout&hub.challenge=x', { ingelogd: false })).status, 403)
  const melding = { aspect_type: 'update', object_type: 'athlete', object_id: 4242, owner_id: 4242, updates: { authorized: 'false' } }
  assert.equal((await o.call('/strava/webhook', { method: 'POST', body: melding, ingelogd: false })).status, 200)
  assert.equal(o.kv.data.has('strava:sub-oscar'), false)
  assert.equal((await o.call('/strava/webhook', { method: 'POST', body: { rommel: true }, ingelogd: false })).status, 200)
})

test('ontkoppelen: deauthorize bij Strava en de KV-gegevens weg', async () => {
  const o = await opzet()
  await koppel(o)
  assert.equal((await o.call('/strava/ontkoppel', { method: 'POST' })).body.ok, true)
  assert.ok(o.strava.calls.some((c) => c.pad === '/oauth/deauthorize' && c.auth === 'Bearer acc1'))
  assert.equal(o.kv.data.has('strava:sub-oscar'), false)
  assert.equal((await o.call('/strava/config')).body.gekoppeld, false)
})

test('Worker: /strava/ wordt doorgestuurd en de statuspagina noemt Strava', async () => {
  const kv = nepKv()
  const res = await worker.fetch(new Request(`${W}/strava/config`), { VOEDING: kv }, { waitUntil() {} })
  assert.equal(res.status, 401)
  const status = await (await worker.fetch(new Request(`${W}/`), { VOEDING: kv }, { waitUntil() {} })).text()
  assert.match(status, /Strava staat uit/)
})
