// Pushmeldingen (Web Push) voor Tarapp: ochtend-check-in, gewicht en werkdag.
// Onderdeel van de Worker (worker.js stuurt /push/* hierheen, en de cron-trigger naar pushCron).
//
//   Tarapp ──POST /push/abonneer (abonnement + tijden)──▶ deze Worker (KV)
//   cron (elke 15 min) ──▶ is er iets aan de beurt en nog niet gedaan? ──▶ pushdienst (Google/Mozilla/Apple) ──▶ telefoon
//
// - De VAPID-sleutel maakt de Worker zelf één keer aan en bewaart hem in KV (push:vapid). Geen secret nodig.
// - Alleen met een geldige account-sessie (inloggen met Google). Abonnementen horen bij een account.
// - "Al gedaan" (push:klaar:<account>:<datum>) geldt voor het account, dus voor al je apparaten:
//   de app meldt gewicht; een check-in of werkdag ziet de Worker zelf binnenkomen (coach.js).
// - In de melding staat nooit gezondheidsinformatie, alleen een herinnering.
// - Versleuteling volgens RFC 8291 (aes128gcm) en VAPID volgens RFC 8292, met WebCrypto.

import { ingelogdeGebruiker } from './account.js'
import { amsDatum, amsTijd } from '../../public/sportagenda/coach/kern.js'

export const MELDING_SOORTEN = ['checkin', 'gewicht', 'werkdag']
const TIJD_RE = /^([01]\d|2[0-3]):(00|15|30|45)$/
const DATUM_RE = /^\d{4}-\d{2}-\d{2}$/
const VENSTER_MIN = 120 // een gemiste cron-ronde: tot 2 uur na de tijd nog sturen
const MAX_ABONNEMENTEN = 20
const MAX_BODY = 8 * 1024
const DAG = 86400
// Alleen echte pushdiensten (geen willekeurige adressen laten aanroepen door de Worker).
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/]
const CONTACT = 'https://github.com/oscardillewaard-ai/Tezt'

const enc = new TextEncoder()
const json = (data, status, headers) => new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

// ---------- base64url en bytes ----------

export function b64url(bytes) {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export function uitB64url(t) {
  const s = String(t || '').replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(s + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0))
}
const samen = (...delen) => {
  const uit = new Uint8Array(delen.reduce((n, d) => n + d.length, 0))
  let i = 0
  for (const d of delen) {
    uit.set(d, i)
    i += d.length
  }
  return uit
}
async function hmac(sleutel, data) {
  const k = await crypto.subtle.importKey('raw', sleutel, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data))
}
async function sha256Hex(t) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(t))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// ---------- VAPID ----------

/** De VAPID-sleutel van deze Worker: { jwk (privé), pub (base64url, 65 bytes) }. Eén keer gemaakt. */
export async function vapidSleutel(kv) {
  const k = await kv.get('push:vapid', 'json')
  if (k?.jwk && k?.pub) return k
  const paar = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const nieuw = {
    jwk: await crypto.subtle.exportKey('jwk', paar.privateKey),
    pub: b64url(new Uint8Array(await crypto.subtle.exportKey('raw', paar.publicKey))),
  }
  await kv.put('push:vapid', JSON.stringify(nieuw))
  // Als twee verzoeken tegelijk een sleutel maakten: allebei de opgeslagen versie gebruiken.
  return (await kv.get('push:vapid', 'json')) || nieuw
}

/** Authorization-kop voor de pushdienst: "vapid t=<JWT>, k=<publieke sleutel>". */
export async function vapidKop(kv, endpoint, nu = Date.now()) {
  const { jwk, pub } = await vapidSleutel(kv)
  const sleutel = await crypto.subtle.importKey('jwk', { ...jwk, key_ops: ['sign'] }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const kop = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64url(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(nu / 1000) + 12 * 3600, sub: CONTACT })))
  const handtekening = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, sleutel, enc.encode(`${kop}.${claims}`)))
  return `vapid t=${kop}.${claims}.${b64url(handtekening)}, k=${pub}`
}

// ---------- Versleutelen (RFC 8291, aes128gcm) ----------

/** Bericht versleutelen voor één abonnement. Geeft de body voor de pushdienst. */
export async function versleutel(abonnement, tekst, { zout = crypto.getRandomValues(new Uint8Array(16)) } = {}) {
  const uaPub = uitB64url(abonnement.keys.p256dh)
  const auth = uitB64url(abonnement.keys.auth)
  const eigen = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', eigen.publicKey))
  const uaSleutel = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const gedeeld = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaSleutel }, eigen.privateKey, 256))
  const prkSleutel = await hmac(auth, gedeeld)
  const ikm = await hmac(prkSleutel, samen(enc.encode('WebPush: info\0'), uaPub, asPub, new Uint8Array([1])))
  const prk = await hmac(zout, ikm)
  const cek = (await hmac(prk, samen(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16)
  const nonce = (await hmac(prk, samen(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12)
  const aes = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt'])
  const versleuteld = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, samen(enc.encode(tekst), new Uint8Array([2]))))
  // Kop: zout (16) · recordgrootte 4096 (4) · lengte sleutel (1) · eigen publieke sleutel (65)
  return samen(zout, new Uint8Array([0, 0, 0x10, 0]), new Uint8Array([asPub.length]), asPub, versleuteld)
}

/** Eén melding sturen. Geeft de HTTP-status van de pushdienst (201 = gelukt, 404/410 = abonnement weg). */
export async function stuurMelding(kv, abonnement, bericht, { fetchFn = fetch, nu = Date.now() } = {}) {
  const body = await versleutel(abonnement, JSON.stringify(bericht))
  const res = await fetchFn(abonnement.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidKop(kv, abonnement.endpoint, nu),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(4 * 3600),
      Urgency: 'high',
    },
    body,
  })
  return res.status
}

// ---------- Controle van wat de app stuurt ----------

export function geldigEndpoint(endpoint) {
  try {
    const u = new URL(endpoint)
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some((r) => r.test(u.hostname)) && endpoint.length <= 1000
  } catch {
    return false
  }
}

/** { endpoint, keys: { p256dh, auth } } controleren. */
function abonnementUit(s) {
  if (!s || typeof s !== 'object' || !geldigEndpoint(s.endpoint)) return null
  const p = String(s.keys?.p256dh || '')
  const a = String(s.keys?.auth || '')
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(p) || !/^[A-Za-z0-9_-]{16,32}$/.test(a)) return null
  if (uitB64url(p).length !== 65 || uitB64url(a).length !== 16) return null
  return { endpoint: s.endpoint, keys: { p256dh: p, auth: a } }
}

/** Instellingen per soort: { aan, tijd } (+ werkdag: dagen 'werkdagen' of 'alle'). Onbekend = uit. */
export function meldingenUit(m) {
  const uit = {}
  for (const s of MELDING_SOORTEN) {
    const x = m?.[s]
    uit[s] = { aan: !!x?.aan && TIJD_RE.test(x?.tijd || ''), tijd: TIJD_RE.test(x?.tijd || '') ? x.tijd : null }
    if (s === 'werkdag') uit[s].dagen = x?.dagen === 'alle' ? 'alle' : 'werkdagen'
  }
  return uit
}

// ---------- Wat er gestuurd wordt ----------

const TEKSTEN = {
  checkin: { titel: '☀️ Ochtend-check-in', tekst: 'Knie en hielen: 20 seconden, dan weet je coach hoe het gaat.', doel: 'coach' },
  gewicht: { titel: '⚖️ Even op de weegschaal', tekst: 'Vóór het ontbijt, na het plassen. Tik om je gewicht in te vullen.', doel: 'gewicht' },
  werkdag: { titel: '🚛 Hoe was je werkdag?', tekst: 'Licht, middel of zwaar: één tik.', doel: 'coach' },
}

/** Eén melding voor alles wat nu aan de beurt is (check-in en gewicht tegelijk = één melding). */
export function maakBericht(soorten) {
  if (soorten.length === 1) return { ...TEKSTEN[soorten[0]], tag: `tarapp-${soorten[0]}` }
  const ochtend = soorten.includes('checkin') && soorten.includes('gewicht')
  return {
    titel: ochtend ? '☀️ Goedemorgen!' : '🔔 Tarapp',
    tekst: ochtend ? `Ochtend-check-in en even op de weegschaal ⚖️${soorten.includes('werkdag') ? ' En je werkdag.' : ''}` : soorten.map((s) => TEKSTEN[s].titel).join(' · '),
    doel: soorten.includes('checkin') || soorten.includes('werkdag') ? 'coach' : 'gewicht',
    tag: `tarapp-${soorten.join('-')}`,
  }
}

const minuten = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
/** Is [tijd] aan de beurt om [nu] (UU:MM)? Vanaf die tijd tot 2 uur later. */
export function aanDeBeurt(tijd, nu) {
  if (!tijd) return false
  const d = minuten(nu) - minuten(tijd)
  return d >= 0 && d < VENSTER_MIN
}
const weekdag = (datum) => new Date(`${datum}T12:00:00Z`).getUTCDay() // 0 = zondag

// ---------- Opslag ----------
// push:vapid                         { jwk, pub }
// push:index                         [abonnement-id]
// push:sub:<id>                      { endpoint, keys, wie, meldingen, gemaakt }
// push:klaar:<wie>:<datum>           { checkin: true, … }   (3 dagen)
// push:sent:<id>:<datum>             { checkin: true, … }   (3 dagen)
// <wie> = sha256 van het e-mailadres (geen adressen in de sleutels); <id> = sha256 van het endpoint (32 tekens)

const wieVan = async (email) => (await sha256Hex(`push:${String(email).trim().toLowerCase()}`)).slice(0, 32)
const idVan = async (endpoint) => (await sha256Hex(endpoint)).slice(0, 32)

/** Iets als gedaan markeren voor dit account (alle apparaten), voor [datum]. */
export async function markeerKlaar(kv, email, datum, soort) {
  if (!kv || !email || !MELDING_SOORTEN.includes(soort) || !DATUM_RE.test(datum || '')) return
  const k = `push:klaar:${await wieVan(email)}:${datum}`
  const oud = (await kv.get(k, 'json')) || {}
  if (oud[soort]) return
  await kv.put(k, JSON.stringify({ ...oud, [soort]: true }), { expirationTtl: 3 * DAG })
}

async function index(kv) {
  const i = await kv.get('push:index', 'json')
  return Array.isArray(i) ? i : []
}

async function verwijder(kv, id) {
  await kv.delete(`push:sub:${id}`)
  await kv.put('push:index', JSON.stringify((await index(kv)).filter((x) => x !== id)))
}

// ---------- Routes ----------

export async function pushRoute(path, request, env, kv, headers, { fetchFn = fetch, nu = Date.now() } = {}) {
  const wie = await ingelogdeGebruiker(env, kv, request)
  if (!wie) return json({ error: 'Niet ingelogd (of sessie verlopen)' }, 401, headers)

  if (path === '/push/sleutel' && request.method === 'GET') return json({ publicKey: (await vapidSleutel(kv)).pub }, 200, headers)
  if (request.method !== 'POST') return json({ error: 'not found' }, 404, headers)

  const tekst = await request.text()
  if (tekst.length > MAX_BODY) return json({ error: 'te groot' }, 413, headers)
  let body
  try {
    body = JSON.parse(tekst || '{}')
  } catch {
    return json({ error: 'ongeldige JSON' }, 400, headers)
  }
  const w = await wieVan(wie.email)

  if (path === '/push/abonneer') {
    const ab = abonnementUit(body.subscription)
    if (!ab) return json({ error: 'ongeldig abonnement' }, 400, headers)
    const id = await idVan(ab.endpoint)
    const oud = await kv.get(`push:sub:${id}`, 'json')
    await kv.put(`push:sub:${id}`, JSON.stringify({ ...ab, wie: w, meldingen: meldingenUit(body.meldingen), gemaakt: oud?.gemaakt || nu, bijgewerkt: nu }))
    let i = (await index(kv)).filter((x) => x !== id)
    i.push(id)
    while (i.length > MAX_ABONNEMENTEN) {
      await kv.delete(`push:sub:${i[0]}`)
      i = i.slice(1)
    }
    await kv.put('push:index', JSON.stringify(i))
    return json({ ok: true }, 200, headers)
  }

  if (path === '/push/opzeggen') {
    if (!geldigEndpoint(body.endpoint)) return json({ error: 'ongeldig endpoint' }, 400, headers)
    const id = await idVan(body.endpoint)
    const sub = await kv.get(`push:sub:${id}`, 'json')
    if (sub && sub.wie === w) await verwijder(kv, id)
    return json({ ok: true }, 200, headers)
  }

  if (path === '/push/klaar') {
    if (!MELDING_SOORTEN.includes(body.soort)) return json({ error: 'onbekende soort' }, 400, headers)
    const datum = body.datum || amsDatum(nu)
    if (!DATUM_RE.test(datum)) return json({ error: 'ongeldige datum' }, 400, headers)
    await markeerKlaar(kv, wie.email, datum, body.soort)
    return json({ ok: true }, 200, headers)
  }

  if (path === '/push/test') {
    if (!geldigEndpoint(body.endpoint)) return json({ error: 'ongeldig endpoint' }, 400, headers)
    const sub = await kv.get(`push:sub:${await idVan(body.endpoint)}`, 'json')
    if (!sub || sub.wie !== w) return json({ error: 'Dit apparaat is (nog) niet aangemeld' }, 404, headers)
    const status = await stuurMelding(kv, sub, { titel: '🔔 Testmelding', tekst: 'Het werkt! Zo zien je herinneringen eruit 💛', doel: '', tag: 'tarapp-test' }, { fetchFn, nu })
    if (status === 404 || status === 410) {
      await verwijder(kv, await idVan(body.endpoint))
      return json({ error: 'Dit apparaat is afgemeld bij de pushdienst. Zet meldingen opnieuw aan.' }, 410, headers)
    }
    return status >= 200 && status < 300 ? json({ ok: true }, 200, headers) : json({ error: `De pushdienst gaf ${status}` }, 502, headers)
  }

  return json({ error: 'not found' }, 404, headers)
}

// ---------- Cron ----------

/** Cron-trigger (elke 15 minuten): stuur wat aan de beurt is, niet gedaan en nog niet gestuurd. */
export async function pushCron(env, kv, { fetchFn = fetch, nu = Date.now() } = {}) {
  if (!kv) return { gestuurd: 0 }
  const datum = amsDatum(nu)
  const tijd = amsTijd(nu)
  const wd = weekdag(datum)
  let gestuurd = 0
  for (const id of await index(kv)) {
    const sub = await kv.get(`push:sub:${id}`, 'json')
    if (!sub) {
      await verwijder(kv, id)
      continue
    }
    const m = sub.meldingen || {}
    const klaar = (await kv.get(`push:klaar:${sub.wie}:${datum}`, 'json')) || {}
    const verzonden = (await kv.get(`push:sent:${id}:${datum}`, 'json')) || {}
    const beurt = MELDING_SOORTEN.filter(
      (s) => m[s]?.aan && !klaar[s] && !verzonden[s] && aanDeBeurt(m[s].tijd, tijd) && (s !== 'werkdag' || m[s].dagen === 'alle' || (wd >= 1 && wd <= 5)),
    )
    if (!beurt.length) continue
    let status
    try {
      status = await stuurMelding(kv, sub, maakBericht(beurt), { fetchFn, nu })
    } catch {
      continue // netwerk: volgende ronde opnieuw
    }
    if (status === 404 || status === 410) await verwijder(kv, id)
    else if (status >= 200 && status < 300) {
      await kv.put(`push:sent:${id}:${datum}`, JSON.stringify({ ...verzonden, ...Object.fromEntries(beurt.map((s) => [s, true])) }), { expirationTtl: 3 * DAG })
      gestuurd++
    } else console.log(`push: pushdienst gaf ${status}; volgende ronde opnieuw`)
  }
  return { gestuurd }
}
