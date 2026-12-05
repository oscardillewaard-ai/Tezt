// Pushmeldingen (proxy/voeding/push.js): versleuteling (RFC 8291) heen en terug, VAPID-handtekening,
// routes en de cron (wat wanneer gestuurd wordt), met een nep-KV en een nep-pushdienst.
import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../../proxy/voeding/worker.js'
import { aanDeBeurt, b64url, maakBericht, pushCron, uitB64url, vapidKop, vapidSleutel, versleutel } from '../../proxy/voeding/push.js'
import { nepKv } from '../voeding/helpers.mjs'

const W = 'https://tarapp-voeding.oscar-dillewaard.workers.dev'
const OSCAR = 'oscar@example.com'
const TARA = 'tara@example.com'
const enc = new TextEncoder()
const sha256 = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('')
const ams = (lokaal) => {
  // "2027-01-14T06:00" in Amsterdam (wintertijd, UTC+1) → ms
  return Date.parse(`${lokaal}:00+01:00`)
}

/** Een "telefoon": ECDH-sleutel + auth, zoals de browser die maakt. Kan berichten ontsleutelen. */
async function telefoon(endpoint = 'https://fcm.googleapis.com/fcm/send/abc123') {
  const paar = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', paar.publicKey))
  const auth = crypto.getRandomValues(new Uint8Array(16))
  const hmac = async (k, d) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), d))
  const cat = (...a) => Uint8Array.from(a.flatMap((x) => [...x]))
  return {
    subscription: { endpoint, keys: { p256dh: b64url(pub), auth: b64url(auth) } },
    /** RFC 8291 aan de kant van de ontvanger. */
    async ontsleutel(body) {
      const zout = body.slice(0, 16)
      const rs = new DataView(body.buffer, body.byteOffset).getUint32(16)
      assert.equal(rs, 4096)
      const n = body[20]
      const asPub = body.slice(21, 21 + n)
      const ct = body.slice(21 + n)
      const asSleutel = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
      const gedeeld = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asSleutel }, paar.privateKey, 256))
      const ikm = await hmac(await hmac(auth, gedeeld), cat(enc.encode('WebPush: info\0'), pub, asPub, [1]))
      const prk = await hmac(zout, ikm)
      const cek = (await hmac(prk, cat(enc.encode('Content-Encoding: aes128gcm\0'), [1]))).slice(0, 16)
      const nonce = (await hmac(prk, cat(enc.encode('Content-Encoding: nonce\0'), [1]))).slice(0, 12)
      const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), ct))
      assert.equal(pt.at(-1), 2, 'laatste record eindigt op 0x02')
      return JSON.parse(new TextDecoder().decode(pt.slice(0, -1)))
    },
  }
}

/** Nep-pushdienst: onthoudt wat er binnenkomt; status per endpoint instelbaar. */
function nepDienst() {
  const d = {
    berichten: [],
    status: {},
    async fetch(url, init) {
      d.berichten.push({ url, headers: init.headers, body: new Uint8Array(init.body) })
      return new Response(null, { status: d.status[url] ?? 201 })
    },
  }
  return d
}

async function opzet() {
  const kv = nepKv()
  const env = { VOEDING: kv, ADMIN_EMAILS: `${OSCAR},${TARA}` }
  const tokens = {}
  for (const [wie, email] of [
    ['oscar', OSCAR],
    ['tara', TARA],
  ]) {
    tokens[wie] = wie.padEnd(43, 'x')
    await kv.put(`sess:${await sha256(tokens[wie])}`, JSON.stringify({ sub: wie, email, exp: Date.now() + 86400e3 }))
  }
  const call = async (pad, { wie = 'oscar', method = 'POST', body } = {}) => {
    const h = { Origin: 'https://oscardillewaard-ai.github.io', 'Content-Type': 'application/json' }
    if (wie) h.Authorization = `Bearer ${tokens[wie]}`
    const res = await worker.fetch(new Request(W + pad, { method, headers: h, body: body ? JSON.stringify(body) : undefined }), env, { waitUntil() {} })
    return { status: res.status, body: await res.json().catch(() => null) }
  }
  return { kv, env, call }
}

const OCHTEND = { checkin: { aan: true, tijd: '06:00' }, werkdag: { aan: true, tijd: '16:15', dagen: 'werkdagen' } }

test('versleutelen: de telefoon kan het bericht weer lezen (RFC 8291 heen en terug)', async () => {
  const t = await telefoon()
  const bericht = { titel: '☀️ Ochtend-check-in', tekst: 'Knie en hielen', doel: 'coach' }
  const body = await versleutel(t.subscription, JSON.stringify(bericht))
  assert.deepEqual(await t.ontsleutel(body), bericht)
})

test('VAPID: één sleutel per Worker, geldige ES256-handtekening en de juiste aud', async () => {
  const kv = nepKv()
  const a = await vapidSleutel(kv)
  const b = await vapidSleutel(kv)
  assert.equal(a.pub, b.pub, 'blijft dezelfde sleutel')
  assert.equal(uitB64url(a.pub).length, 65)
  const kop = await vapidKop(kv, 'https://fcm.googleapis.com/fcm/send/abc', Date.parse('2027-01-14T05:00:00Z'))
  const m = kop.match(/^vapid t=([^,]+), k=(.+)$/)
  assert.ok(m)
  assert.equal(m[2], a.pub)
  const [h, c, s] = m[1].split('.')
  const claims = JSON.parse(Buffer.from(c, 'base64url').toString())
  assert.equal(claims.aud, 'https://fcm.googleapis.com')
  assert.ok(claims.exp > Date.parse('2027-01-14T05:00:00Z') / 1000)
  const pub = await crypto.subtle.importKey('raw', uitB64url(a.pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, uitB64url(s), enc.encode(`${h}.${c}`)))
})

test('aan de beurt: vanaf de tijd tot 2 uur later', () => {
  assert.equal(aanDeBeurt('06:00', '05:45'), false)
  assert.equal(aanDeBeurt('06:00', '06:00'), true)
  assert.equal(aanDeBeurt('06:00', '07:45'), true)
  assert.equal(aanDeBeurt('06:00', '08:00'), false)
  assert.equal(maakBericht(['checkin']).titel, '☀️ Ochtend-check-in')
  assert.equal(maakBericht(['checkin', 'werkdag']).doel, 'coach')
})

test('routes: niet ingelogd 401, alleen echte pushdiensten, sleutel ophalen', async () => {
  const { call } = await opzet()
  assert.equal((await call('/push/sleutel', { wie: null, method: 'GET' })).status, 401)
  const r = await call('/push/sleutel', { method: 'GET' })
  assert.equal(r.status, 200)
  assert.equal(uitB64url(r.body.publicKey).length, 65)
  const t = await telefoon('https://evil.example.com/steal')
  assert.equal((await call('/push/abonneer', { body: { subscription: t.subscription, meldingen: OCHTEND } })).status, 400)
  const t2 = await telefoon('http://fcm.googleapis.com/fcm/send/x')
  assert.equal((await call('/push/abonneer', { body: { subscription: t2.subscription, meldingen: OCHTEND } })).status, 400)
})

test('cron: 06:00 één melding voor de check-in, niet nog eens; werkdag om 16:15 alleen op werkdagen', async () => {
  const { kv, call } = await opzet()
  const t = await telefoon()
  assert.equal((await call('/push/abonneer', { body: { subscription: t.subscription, meldingen: OCHTEND } })).status, 200)
  const d = nepDienst()
  const ronde = (lokaal) => pushCron({}, kv, { fetchFn: d.fetch, nu: ams(lokaal) })

  await ronde('2027-01-14T05:45') // donderdag
  assert.equal(d.berichten.length, 0, 'nog te vroeg')
  await ronde('2027-01-14T06:00')
  assert.equal(d.berichten.length, 1)
  const b = d.berichten[0]
  assert.equal(b.url, t.subscription.endpoint)
  assert.equal(b.headers['Content-Encoding'], 'aes128gcm')
  assert.match(b.headers.Authorization, /^vapid t=.+, k=/)
  const inhoud = await t.ontsleutel(b.body)
  assert.equal(inhoud.titel, '☀️ Ochtend-check-in')
  assert.equal(inhoud.doel, 'coach')
  await ronde('2027-01-14T06:15')
  assert.equal(d.berichten.length, 1, 'niet nog een keer')

  await ronde('2027-01-14T16:15')
  assert.equal(d.berichten.length, 2)
  assert.equal((await t.ontsleutel(d.berichten[1].body)).titel, '🚛 Hoe was je werkdag?')

  const voor = d.berichten.length
  await ronde('2027-01-16T06:00') // zaterdag: ochtend wel
  await ronde('2027-01-16T16:15') // zaterdag: werkdag niet
  assert.equal(d.berichten.length, voor + 1)
  assert.equal((await t.ontsleutel(d.berichten.at(-1).body)).titel, '☀️ Ochtend-check-in')
})

test('al gedaan: check-in en werkdag via de coach; geldt voor het account', async () => {
  const { kv, call, env } = await opzet()
  const t = await telefoon()
  await call('/push/abonneer', { body: { subscription: t.subscription, meldingen: OCHTEND } })
  const d = nepDienst()
  // Check-in al ingevuld: dan geen melding.
  assert.equal((await call('/push/klaar', { body: { soort: 'checkin', datum: '2027-01-14' } })).status, 200)
  await pushCron(env, kv, { fetchFn: d.fetch, nu: ams('2027-01-14T06:00') })
  assert.equal(d.berichten.length, 0, 'check-in al ingevuld: geen melding')
  await pushCron(env, kv, { fetchFn: d.fetch, nu: ams('2027-01-14T16:15') })
  assert.equal((await t.ontsleutel(d.berichten[0].body)).titel, '🚛 Hoe was je werkdag?')
  // Werkdag al doorgegeven via de coach (zonder coach-secrets: markeren gebeurt in coach.js; hier direct).
  const { markeerKlaar } = await import('../../proxy/voeding/push.js')
  await markeerKlaar(kv, OSCAR, '2027-01-15', 'werkdag')
  await pushCron(env, kv, { fetchFn: d.fetch, nu: ams('2027-01-15T16:15') })
  assert.equal(d.berichten.length, 1, 'werkdag al ingevuld: geen melding')
  // Tara's klaar telt niet voor Oscar.
  await call('/push/klaar', { wie: 'tara', body: { soort: 'checkin', datum: '2027-01-15' } })
  await pushCron(env, kv, { fetchFn: d.fetch, nu: ams('2027-01-15T06:00') })
  assert.equal((await t.ontsleutel(d.berichten.at(-1).body)).titel, '☀️ Ochtend-check-in')
})

test('geen gewicht-herinnering meer: ook niet voor een oud abonnement met gewicht aan', async () => {
  const { kv, call, env } = await opzet()
  const t = await telefoon()
  // Zo stuurde een oude app het (vóór v54): gewicht aan om 06:00, check-in uit.
  await call('/push/abonneer', { body: { subscription: t.subscription, meldingen: { checkin: { aan: false, tijd: '06:00' }, gewicht: { aan: true, tijd: '06:00' } } } })
  const sub = await kv.get(`push:sub:${(await kv.get('push:index', 'json'))[0]}`, 'json')
  assert.equal(sub.meldingen.gewicht, undefined, 'gewicht wordt niet meer bewaard')
  // En een abonnement dat al in KV stond mét gewicht: de cron slaat het over.
  await kv.put(`push:sub:${(await kv.get('push:index', 'json'))[0]}`, JSON.stringify({ ...sub, meldingen: { ...sub.meldingen, gewicht: { aan: true, tijd: '06:00' } } }))
  const d = nepDienst()
  for (const tijd of ['06:00', '06:15', '07:00', '07:45']) await pushCron(env, kv, { fetchFn: d.fetch, nu: ams(`2027-01-14T${tijd}`) })
  assert.equal(d.berichten.length, 0)
  assert.equal((await call('/push/klaar', { body: { soort: 'gewicht', datum: '2027-01-14' } })).status, 400)
})

test('abonnement weg bij de pushdienst (410): Worker ruimt het op; opzeggen kan alleen door de eigenaar', async () => {
  const { kv, call } = await opzet()
  const t = await telefoon('https://fcm.googleapis.com/fcm/send/weg')
  await call('/push/abonneer', { body: { subscription: t.subscription, meldingen: OCHTEND } })
  const d = nepDienst()
  d.status[t.subscription.endpoint] = 410
  await pushCron({}, kv, { fetchFn: d.fetch, nu: ams('2027-01-14T06:00') })
  assert.deepEqual(await kv.get('push:index', 'json'), [])

  const t2 = await telefoon('https://fcm.googleapis.com/fcm/send/blijft')
  await call('/push/abonneer', { body: { subscription: t2.subscription, meldingen: OCHTEND } })
  await call('/push/opzeggen', { wie: 'tara', body: { endpoint: t2.subscription.endpoint } })
  assert.equal((await kv.get('push:index', 'json')).length, 1, 'Tara kan Oscars apparaat niet afmelden')
  await call('/push/opzeggen', { body: { endpoint: t2.subscription.endpoint } })
  assert.deepEqual(await kv.get('push:index', 'json'), [])
})

test('uit = niets; geen e-mailadressen in de sleutels van KV', async () => {
  const { kv, call } = await opzet()
  const t = await telefoon()
  await call('/push/abonneer', { body: { subscription: t.subscription, meldingen: { checkin: { aan: false, tijd: '06:00' }, werkdag: { aan: true, tijd: '07:00', dagen: 'alle' } } } })
  const d = nepDienst()
  await pushCron({}, kv, { fetchFn: d.fetch, nu: ams('2027-01-14T06:00') })
  assert.equal(d.berichten.length, 0)
  await pushCron({}, kv, { fetchFn: d.fetch, nu: ams('2027-01-14T07:00') })
  assert.equal(d.berichten.length, 1)
  assert.ok(![...kv.data.keys()].some((k) => k.includes('@')))
})
