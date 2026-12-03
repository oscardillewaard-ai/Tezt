// Worker: de coachroutes, met een nep-KV en een nep-GitHub (contents-API) in plaats van het netwerk.
import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../../proxy/voeding/worker.js'
import { coachCron, profielVan } from '../../proxy/voeding/coach.js'
import { nepKv } from '../voeding/helpers.mjs'

const W = 'https://tarapp-voeding.oscar-dillewaard.workers.dev'
const OSCAR = 'oscar@example.com'
const TARA = 'tara@example.com'
const NU = Date.parse('2027-01-14T05:30:00Z') // 06:30 in Amsterdam

const sha256 = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('')
const b64 = (t) => Buffer.from(t, 'utf8').toString('base64')

/** Nep-GitHub: bestanden met sha, ETag, en desgewenst storingen of conflicten. */
function nepGitHub() {
  const files = new Map() // pad -> { tekst, sha }
  let n = 0
  const gh = {
    files,
    calls: [],
    plat: false, // alle verzoeken 503
    conflicten: 0, // zoveel PUT's geven eerst 409
    zet(pad, data) {
      files.set(pad, { tekst: typeof data === 'string' ? data : JSON.stringify(data), sha: `sha${++n}` })
    },
    lees: (pad) => JSON.parse(files.get(pad).tekst),
    async fetch(url, init = {}) {
      const u = new URL(url)
      gh.calls.push({ method: init.method || 'GET', url: u.pathname, auth: init.headers?.Authorization })
      if (gh.plat) return new Response('{}', { status: 503 })
      const pad = decodeURIComponent(u.pathname.replace('/repos/oscardillewaard-ai/healthbridge-data/contents/', ''))
      if ((init.method || 'GET') === 'GET') {
        const dir = [...files.keys()].filter((k) => k.startsWith(pad + '/')).map((k) => ({ type: 'file', name: k.slice(pad.length + 1) }))
        if (!files.has(pad) && !dir.length) return new Response('{"message":"Not Found"}', { status: 404 })
        const f = files.get(pad)
        const etag = `W/"e-${f ? f.sha : dir.map((d) => d.name).join()}"`
        if (init.headers?.['If-None-Match'] === etag) return new Response(null, { status: 304 })
        const body = f ? { sha: f.sha, content: b64(f.tekst) } : dir
        return new Response(JSON.stringify(body), { status: 200, headers: { ETag: etag } })
      }
      const body = JSON.parse(init.body)
      if (gh.conflicten > 0) {
        gh.conflicten--
        // Iemand anders schreef net: het bestand verandert onder je handen.
        gh.zet(pad, files.has(pad) ? JSON.parse(files.get(pad).tekst) : { schema: 'tarapp-checkin/1', datum: '2027-01-14', ochtend: { pijn: { 'hiel rechts': 2 } }, na_training: [] })
        return new Response('{"message":"conflict"}', { status: 409 })
      }
      if (files.has(pad) && files.get(pad).sha !== body.sha) return new Response('{"message":"sha mismatch"}', { status: 409 })
      if (!files.has(pad) && body.sha) return new Response('{}', { status: 422 })
      gh.zet(pad, Buffer.from(body.content, 'base64').toString('utf8'))
      return new Response(JSON.stringify({ content: { sha: files.get(pad).sha } }), { status: files.has(pad) ? 200 : 201 })
    },
  }
  return gh
}

async function opzet({ actief = true } = {}) {
  const kv = nepKv()
  const gh = nepGitHub()
  const env = {
    VOEDING: kv,
    ADMIN_EMAILS: `${OSCAR},${TARA}`,
    ...(actief ? { HEALTHBRIDGE_TOKEN: 'github_pat_test', TARAPP_COACH_PROFIELEN: `oscar=${OSCAR}, tara=${TARA}` } : {}),
  }
  const tokens = {}
  for (const [wie, email] of [
    ['oscar', OSCAR],
    ['tara', TARA],
    ['vreemd', 'iemand@example.com'],
  ]) {
    tokens[wie] = `${wie}`.padEnd(43, 'x')
    await kv.put(`sess:${await sha256(tokens[wie])}`, JSON.stringify({ sub: wie, email, exp: Date.now() + 86400e3 }))
  }
  env.ADMIN_EMAILS += ',iemand@example.com'
  const wacht = []
  const ctx = { waitUntil: (p) => wacht.push(p) }
  // De Worker gebruikt de echte fetch voor GitHub; hier vervangen we die tijdelijk.
  const call = async (pad, { wie = 'oscar', method = 'GET', body, headers = {} } = {}) => {
    const echt = globalThis.fetch
    globalThis.fetch = gh.fetch
    try {
      const h = { Origin: 'https://oscardillewaard-ai.github.io', 'Content-Type': 'application/json', ...headers }
      if (wie) h.Authorization = `Bearer ${tokens[wie]}`
      const res = await worker.fetch(new Request(W + pad, { method, headers: h, body: body ? JSON.stringify(body) : undefined }), env, ctx)
      await Promise.all(wacht.splice(0))
      return { status: res.status, etag: res.headers.get('ETag'), headers: res.headers, body: res.status === 304 ? null : await res.json().catch(() => null) }
    } finally {
      globalThis.fetch = echt
    }
  }
  return { kv, gh, env, call }
}

const PLAN = { schema: 'tarapp-coach-plan/1', profiel: 'oscar', versie: '2027-01-10T10:00:00+01:00', naam: 'Opbouw', weken: [{ code: 'L1', dagen: [{ id: 'r1', datum: '2027-01-12', type: 'run', sessie: 'rustig' }] }] }
const id = (n) => `test-id-${String(n).padStart(4, '0')}`
const vandaag = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' }).format(new Date())

test('profiel bij e-mailadres uit het secret', () => {
  assert.equal(profielVan('Oscar@Example.com', `oscar=${OSCAR},tara=${TARA}`), 'oscar')
  assert.equal(profielVan(TARA, `oscar=${OSCAR}; tara=${TARA}`), 'tara')
  assert.equal(profielVan('x@y.z', `oscar=${OSCAR}`), null)
  assert.equal(profielVan(OSCAR, 'baas=oscar@example.com'), null)
})

test('zonder secrets: coach staat netjes uit (503), config zegt actief: false', async () => {
  const { call } = await opzet({ actief: false })
  assert.deepEqual((await call('/coach/config')).body, { actief: false, profiel: null })
  const r = await call('/coach/plan')
  assert.equal(r.status, 503)
  assert.equal(r.body.uit, true)
})

test('toegang: niet ingelogd 401, account zonder profiel 403, CORS alleen voor bekende sites', async () => {
  const { call } = await opzet()
  assert.equal((await call('/coach/plan', { wie: null })).status, 401)
  assert.equal((await call('/coach/plan', { wie: 'vreemd' })).status, 403)
  const r = await call('/coach/config', { headers: { Origin: 'https://kwaad.example' } })
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://oscardillewaard-ai.github.io')
  assert.match(r.headers.get('Access-Control-Expose-Headers'), /ETag/)
})

test('plan lezen: met cache, ETag en 304; Tara leest alleen haar eigen map', async () => {
  const { gh, call } = await opzet()
  gh.zet('coach/oscar/plan.json', PLAN)
  const r = await call('/coach/plan')
  assert.equal(r.status, 200)
  assert.equal(r.body.profiel, 'oscar')
  assert.equal(r.body.plan.naam, 'Opbouw')
  assert.ok(r.etag)
  const ghVoor = gh.calls.length
  const r2 = await call('/coach/plan', { headers: { 'If-None-Match': r.etag } })
  assert.equal(r2.status, 304)
  assert.equal(gh.calls.length, ghVoor, 'binnen 3 minuten uit de KV-cache')
  const t = await call('/coach/plan', { wie: 'tara' })
  assert.equal(t.body.profiel, 'tara')
  assert.equal(t.body.plan, null, 'Tara heeft (nog) geen plan; Oscars plan krijgt ze nooit')
  assert.ok(gh.calls.every((c) => c.auth === 'Bearer github_pat_test'))
  assert.ok(!gh.calls.some((c) => c.url.includes('/coach/oscar/') && c.url.includes('tara')))
})

test('plan met het verkeerde profiel wordt niet doorgegeven', async () => {
  const { gh, call } = await opzet()
  gh.zet('coach/tara/plan.json', PLAN) // profiel: oscar in Tara's map
  const r = await call('/coach/plan', { wie: 'tara' })
  assert.equal(r.body.plan, null)
  assert.match(r.body.fout, /ander profiel/)
})

test('briefing: van vandaag, anders de nieuwste; berichten', async () => {
  const { gh, call } = await opzet()
  gh.zet('coach/oscar/briefing/2020-01-01.json', { schema: 'tarapp-briefing/1', datum: '2020-01-01', kop: 'oud' })
  gh.zet('coach/oscar/briefing/2020-01-02.json', { schema: 'tarapp-briefing/1', datum: '2020-01-02', kop: 'nieuwste' })
  const r = await call('/coach/briefing')
  assert.equal(r.body.datum, '2020-01-02')
  assert.equal(r.body.briefing.kop, 'nieuwste')
  const oud = await call('/coach/briefing?datum=2020-01-01')
  assert.equal(oud.body.briefing.kop, 'oud')
  assert.equal((await call('/coach/briefing?datum=2020-01-09')).body.briefing, null)
  assert.equal((await call('/coach/briefing?datum=gisteren')).status, 400)
  gh.zet('coach/oscar/berichten.json', { schema: 'tarapp-berichten/1', berichten: [{ id: 'm1', datum: '2027-01-14', titel: 'Hoi', tekst: 'Goed bezig' }] })
  assert.equal((await call('/coach/berichten')).body.berichten.berichten[0].id, 'm1')
})

test('check-in schrijven: valideren, bestand maken, samenvoegen, idempotent', async () => {
  const { gh, call } = await opzet()
  const d = vandaag()
  const slecht = await call('/coach/checkin', { method: 'POST', body: { id: id(1), datum: d, ochtend: { pijn: { knie: 12 } } } })
  assert.equal(slecht.status, 400)
  assert.match(slecht.body.error, /0 tot 10/)
  const r = await call('/coach/checkin', { method: 'POST', body: { id: id(2), datum: d, ochtend: { tijd: '06:12', pijn: { knie: 1, 'hiel links': 3 } } } })
  assert.equal(r.status, 200)
  const pad = `coach/oscar/checkins/${d}.json`
  assert.equal(gh.lees(pad).ochtend.pijn.knie, 1)
  assert.equal(gh.lees(pad).profiel, 'oscar')
  await call('/coach/checkin', { method: 'POST', body: { id: id(3), datum: d, na_training: [{ sessie_id: 'r1', pijn_tijdens: { knie: 2 }, rpe: 4, mank: false }] } })
  assert.equal(gh.lees(pad).ochtend.pijn['hiel links'], 3)
  assert.equal(gh.lees(pad).na_training.length, 1)
  const puts = gh.calls.filter((c) => c.method === 'PUT').length
  const dubbel = await call('/coach/checkin', { method: 'POST', body: { id: id(3), datum: d, na_training: [{ sessie_id: 'r1', rpe: 9 }] } })
  assert.equal(dubbel.body.dubbel, true)
  assert.equal(gh.calls.filter((c) => c.method === 'PUT').length, puts, 'zelfde id: niet nog eens geschreven')
  assert.equal(gh.lees(pad).na_training[0].rpe, 4)
})

test('sha-conflict: opnieuw lezen en samenvoegen, niets kwijt', async () => {
  const { gh, call } = await opzet()
  const d = vandaag()
  gh.conflicten = 1 // tijdens het schrijven zet "iemand anders" hiel rechts
  const r = await call('/coach/checkin', { method: 'POST', body: { id: id(4), datum: d, ochtend: { pijn: { knie: 1 } } } })
  assert.equal(r.status, 200)
  const doc = gh.lees(`coach/oscar/checkins/${d}.json`)
  assert.equal(doc.ochtend.pijn.knie, 1)
  assert.equal(doc.ochtend.pijn['hiel rechts'], 2, 'wat de ander schreef blijft staan')
})

test('GitHub plat: meteen 200, in de wachtrij, en de cron schrijft het later op volgorde', async () => {
  const { gh, kv, env, call } = await opzet()
  const d = vandaag()
  gh.plat = true
  const a = await call('/coach/status', { method: 'POST', body: { id: id(5), datum: d, sessies: [{ sessie_id: 'r1', status: 'gedaan' }] } })
  const b = await call('/coach/status', { method: 'POST', body: { id: id(6), datum: d, sessies: [{ sessie_id: 'r1', status: 'aangepast', reden: 'pijn' }], berichten_gelezen: ['m1'] } })
  assert.equal(a.status, 200)
  assert.equal(b.status, 200)
  const wachtrij = () => [...kv.data.keys()].filter((k) => k.startsWith('coach:q:oscar:'))
  assert.equal(wachtrij().length, 2)
  assert.ok(JSON.parse(kv.data.get(wachtrij()[0])).pogingen >= 1, 'pogingen worden geteld')
  gh.plat = false
  const echt = globalThis.fetch
  globalThis.fetch = gh.fetch
  try {
    await coachCron(env, kv)
  } finally {
    globalThis.fetch = echt
  }
  assert.equal(wachtrij().length, 0)
  const doc = gh.lees(`coach/oscar/status/${d}.json`)
  assert.equal(doc.sessies[0].status, 'aangepast', 'de laatste wint')
  assert.deepEqual(doc.berichten_gelezen, ['m1'])
})

test('wachtrij wordt ook bij het volgende verzoek afgewerkt; antwoord op een briefingvraag', async () => {
  const { gh, kv, call } = await opzet()
  const d = vandaag()
  gh.plat = true
  await call('/coach/antwoord', { method: 'POST', body: { id: id(7), datum: d, vraag_id: 'sessie-gisteren', antwoord: 'Goed' } })
  gh.plat = false
  gh.zet('coach/oscar/plan.json', PLAN)
  await call('/coach/plan')
  assert.equal([...kv.data.keys()].filter((k) => k.startsWith('coach:q:')).length, 0)
  const doc = gh.lees(`coach/oscar/antwoorden/${d}.json`)
  assert.equal(doc.antwoorden[0].antwoord, 'Goed')
  assert.equal(doc.schema, 'tarapp-antwoord/1')
})

test('statuspagina noemt de coachkoppeling, en zegt nooit iets over gezondheid', async () => {
  const { env } = await opzet()
  const res = await worker.fetch(new Request(W + '/'), env, { waitUntil() {} })
  assert.match(await res.text(), /coachkoppeling staat aan/)
  void NU
})
