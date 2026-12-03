// Coachkoppeling voor Tarapp: doorgeefluik tussen Tarapp en de privérepo healthbridge-data.
// Onderdeel van de Worker (worker.js stuurt /coach/* hierheen, en de cron-trigger naar coachCron).
//
//   Coach (Claude) ──git push──▶ healthbridge-data/coach/<profiel>/plan.json, berichten.json, briefing/<datum>.json
//   Tarapp ──POST /coach/checkin, /status, /antwoord──▶ deze Worker ──PUT (GitHub contents-API)──▶ healthbridge-data
//   Tarapp ◀──GET /coach/plan, /berichten, /briefing── deze Worker ◀──GET (GitHub contents-API, KV-cache)──
//
// Beveiliging:
// - Alleen met een geldige account-sessie (inloggen met Google, zie account.js).
// - Welk profiel (en dus welke map) bij welk account hoort, staat in het Worker-secret TARAPP_COACH_PROFIELEN
//   ("oscar=<gmail>,tara=<gmail>"). De app kan dat niet kiezen: Tara's account komt nooit bij Oscars bestanden.
// - Het GitHub-token (HEALTHBRIDGE_TOKEN, fine-grained, alleen Contents van healthbridge-data) staat alleen in
//   de Worker. Het gaat nooit naar de app en staat niet in deze (openbare) repo.
// - Geen gezondheidsgegevens in logs of commitberichten.
//
// Schrijven gaat via een wachtrij in KV: de app krijgt meteen 200, de Worker schrijft daarna (en probeert het
// opnieuw bij het volgende verzoek en via de cron-trigger als GitHub even niet wil).

import { ingelogdeGebruiker } from './account.js'
import { markeerKlaar } from './push.js'
import {
  PROFIELEN,
  DATUM_RE,
  amsDatum,
  valideerCheckin,
  valideerStatus,
  valideerAntwoord,
  voegCheckinSamen,
  voegStatusSamen,
  voegAntwoordSamen,
} from '../../public/sportagenda/coach/kern.js'

const CACHE_MS = 3 * 60_000 // lezen: hooguit 3 minuten oud
const MAX_BODY = 64 * 1024
const ID_TTL = 45 * 86400 // idempotentie: een id wordt 45 dagen onthouden
const MAX_POGINGEN_PER_RONDE = 25

const SOORTEN = {
  checkin: { map: 'checkins', valideer: valideerCheckin, voegSamen: voegCheckinSamen, naam: 'check-in' },
  status: { map: 'status', valideer: valideerStatus, voegSamen: voegStatusSamen, naam: 'status' },
  antwoord: { map: 'antwoorden', valideer: valideerAntwoord, voegSamen: voegAntwoordSamen, naam: 'antwoord' },
}

const json = (data, status, headers, extra = {}) =>
  new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra } })

export const coachActief = (env) => !!(env?.HEALTHBRIDGE_TOKEN && env?.TARAPP_COACH_PROFIELEN)

/** "oscar=a@gmail.com, tara=b@gmail.com" → profiel bij dit e-mailadres (of null). */
export function profielVan(email, lijst) {
  const e = String(email || '').trim().toLowerCase()
  if (!e) return null
  for (const paar of String(lijst || '').split(/[\s,;]+/)) {
    const [p, adres] = paar.split('=').map((x) => x?.trim().toLowerCase())
    if (PROFIELEN.includes(p) && adres && adres === e) return p
  }
  return null
}

// ---------- GitHub (contents-API) ----------

const enc = new TextEncoder()
const dec = new TextDecoder()
function naarBase64(tekst) {
  const b = enc.encode(tekst)
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}
const uitBase64 = (b64) => dec.decode(Uint8Array.from(atob(String(b64 || '').replace(/\s/g, '')), (c) => c.charCodeAt(0)))

function gh(env, fetchFn) {
  const repo = env.HB_REPO || 'oscardillewaard-ai/healthbridge-data'
  const branch = env.HB_BRANCH || 'main'
  const url = (pad) => `https://api.github.com/repos/${repo}/contents/${pad.split('/').map(encodeURIComponent).join('/')}`
  const kop = (extra = {}) => ({
    Authorization: `Bearer ${env.HEALTHBRIDGE_TOKEN}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'tarapp-coach-worker',
    ...extra,
  })
  return {
    /** { status, etag, sha, tekst } of { status: 304 } of { status: 404 } of { lijst } bij een map. */
    async lees(pad, etag) {
      const res = await fetchFn(`${url(pad)}?ref=${encodeURIComponent(branch)}`, { headers: kop(etag ? { 'If-None-Match': etag } : {}) })
      if (res.status === 304) return { status: 304 }
      if (res.status === 404) return { status: 404, etag: res.headers.get('ETag') }
      if (!res.ok) throw new Error(`GitHub ${res.status}`)
      const data = await res.json()
      if (Array.isArray(data)) return { status: 200, etag: res.headers.get('ETag'), lijst: data.filter((x) => x?.type === 'file').map((x) => x.name) }
      return { status: 200, etag: res.headers.get('ETag'), sha: data.sha, tekst: uitBase64(data.content) }
    },
    /** Schrijven; geeft 'ok' of 'conflict' (iemand anders schreef net), gooit bij andere fouten. */
    async schrijf(pad, tekst, sha, bericht) {
      const res = await fetchFn(url(pad), {
        method: 'PUT',
        headers: kop({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ message: bericht, content: naarBase64(tekst), branch, ...(sha ? { sha } : {}) }),
      })
      if (res.ok) return 'ok'
      if (res.status === 409 || res.status === 422) return 'conflict'
      throw new Error(`GitHub ${res.status}`)
    },
  }
}

/** Een JSON-bestand lezen, samenvoegen en terugschrijven met sha; bij een conflict opnieuw lezen. */
export async function schrijfMetSamenvoegen(env, pad, maak, bericht, { fetchFn = fetch } = {}) {
  const g = gh(env, fetchFn)
  for (let poging = 0; poging < 4; poging++) {
    const oud = await g.lees(pad)
    let bestaand = null
    if (oud.status === 200 && oud.tekst) {
      try {
        bestaand = JSON.parse(oud.tekst)
      } catch {
        bestaand = null // kapot bestand: opnieuw opbouwen in plaats van vastlopen
      }
    }
    const nieuw = maak(bestaand)
    if (await g.schrijf(pad, JSON.stringify(nieuw, null, 2) + '\n', oud.status === 200 ? oud.sha : undefined, bericht) === 'ok') return nieuw
  }
  throw new Error('GitHub blijft een conflict geven')
}

// ---------- Lezen met cache ----------

/** Bestand (of map) lezen via KV-cache (max. 3 minuten) en de ETag van GitHub. */
async function leesGecached(env, kv, pad, { fetchFn, nu }) {
  const sleutel = `coach:cache:${pad}`
  const c = await kv.get(sleutel, 'json')
  if (c && c.tot > nu) return c
  let r
  try {
    r = await gh(env, fetchFn).lees(pad, c?.etag)
  } catch (err) {
    if (c) return c // GitHub even weg: dan de laatste bekende versie
    throw err
  }
  const nieuw =
    r.status === 304 ? { ...c, tot: nu + CACHE_MS } : r.status === 404 ? { etag: r.etag || null, sha: null, tekst: null, lijst: null, tot: nu + CACHE_MS } : { etag: r.etag || null, sha: r.sha || null, tekst: r.tekst ?? null, lijst: r.lijst || null, tot: nu + CACHE_MS }
  await kv.put(sleutel, JSON.stringify(nieuw), { expirationTtl: 86400 })
  return nieuw
}

/** Antwoord met ETag; 304 als de app deze versie al heeft. */
function metEtag(request, headers, etagBron, data) {
  const etag = `"${etagBron || 'leeg'}"`
  if ((request.headers.get('If-None-Match') || '') === etag) return new Response(null, { status: 304, headers: { ...headers, ETag: etag, 'Cache-Control': 'no-store' } })
  return json(data, 200, headers, { ETag: etag })
}

function parse(tekst) {
  if (tekst === null || tekst === undefined) return { waarde: null }
  try {
    return { waarde: JSON.parse(tekst) }
  } catch {
    return { waarde: null, fout: 'bestand is geen geldige JSON' }
  }
}

// ---------- Wachtrij ----------
// coach:q:<profiel>:<ms, 13 cijfers>-<id>  { soort, waarde, pogingen }
// coach:id:<profiel>:<id>                 '1' (al ontvangen; voor idempotentie)

const qPrefix = (profiel) => `coach:q:${profiel}:`

async function wachtrijSleutels(kv, prefix) {
  const uit = []
  let cursor
  do {
    const r = await kv.list({ prefix, cursor })
    for (const k of r.keys || []) if (k.name.startsWith(prefix)) uit.push(k.name)
    cursor = r.list_complete === false ? r.cursor : undefined
  } while (cursor)
  return uit.sort()
}

/** De wachtrij van één profiel afwerken, op volgorde. Stopt bij de eerste fout (de rest komt later). */
export async function verwerkWachtrij(env, kv, profiel, { fetchFn = fetch, nu = Date.now() } = {}) {
  if (!coachActief(env)) return { geschreven: 0, over: 0 }
  const sleutels = await wachtrijSleutels(kv, qPrefix(profiel))
  let geschreven = 0
  for (const [i, k] of sleutels.entries()) {
    if (i >= MAX_POGINGEN_PER_RONDE) break
    const item = await kv.get(k, 'json')
    if (!item) continue // al door een ander verzoek gedaan
    const soort = SOORTEN[item.soort]
    if (!soort) {
      await kv.delete(k)
      continue
    }
    const pad = `coach/${profiel}/${soort.map}/${item.waarde.datum}.json`
    try {
      await schrijfMetSamenvoegen(env, pad, (bestaand) => soort.voegSamen(bestaand, item.waarde, { profiel, nu }), `coach: ${soort.naam} ${item.waarde.datum} (${profiel})`, { fetchFn })
      await kv.delete(k)
      geschreven++
    } catch {
      await kv.put(k, JSON.stringify({ ...item, pogingen: (item.pogingen || 0) + 1, laatsteFout: nu }))
      console.log(`coach: schrijven naar GitHub lukte niet (${soort.naam}); blijft in de wachtrij`)
      break
    }
  }
  const over = (await wachtrijSleutels(kv, qPrefix(profiel))).length
  return { geschreven, over }
}

/** Cron-trigger: alle wachtrijen afwerken. */
export async function coachCron(env, kv, opts = {}) {
  if (!coachActief(env) || !kv) return
  const profielen = new Set((await wachtrijSleutels(kv, 'coach:q:')).map((k) => k.split(':')[2]))
  for (const p of profielen) if (PROFIELEN.includes(p)) await verwerkWachtrij(env, kv, p, opts)
}

// ---------- Routes ----------

export async function coachRoute(path, request, env, kv, headers, ctx, { fetchFn = fetch, nu = Date.now() } = {}) {
  const actief = coachActief(env)
  const wie = await ingelogdeGebruiker(env, kv, request)
  const profiel = wie ? profielVan(wie.email, env.TARAPP_COACH_PROFIELEN) : null

  if (path === '/coach/config' && request.method === 'GET') return json({ actief, profiel }, 200, headers)
  if (!actief) return json({ error: 'De coachkoppeling staat nog niet aan op de server', uit: true }, 503, headers)
  if (!wie) return json({ error: 'Niet ingelogd (of sessie verlopen)' }, 401, headers)
  if (!profiel) return json({ error: 'Bij dit account hoort geen coachprofiel', geenProfiel: true }, 403, headers)

  // Bij elk verzoek even kijken of er nog iets in de wachtrij staat (na het antwoord).
  const naAfloop = (p) => (ctx?.waitUntil ? ctx.waitUntil(p.catch(() => {})) : p.catch(() => {}))
  const opties = { fetchFn, nu }
  const map = `coach/${profiel}`

  if (request.method === 'GET' && (path === '/coach/plan' || path === '/coach/berichten')) {
    naAfloop(verwerkWachtrij(env, kv, profiel, opties))
    const naam = path === '/coach/plan' ? 'plan' : 'berichten'
    let c
    try {
      c = await leesGecached(env, kv, `${map}/${naam}.json`, opties)
    } catch {
      return json({ error: 'healthbridge-data is nu niet bereikbaar' }, 502, headers)
    }
    const { waarde, fout } = parse(c.tekst)
    // Een plan voor een ander profiel nooit doorgeven.
    if (waarde && waarde.profiel && waarde.profiel !== profiel) return metEtag(request, headers, c.sha, { profiel, [naam]: null, fout: `${naam}.json is voor een ander profiel` })
    return metEtag(request, headers, c.sha, { profiel, [naam]: waarde, ...(fout ? { fout } : {}) })
  }

  if (request.method === 'GET' && path === '/coach/briefing') {
    const url = new URL(request.url)
    const gevraagd = url.searchParams.get('datum')
    if (gevraagd && !DATUM_RE.test(gevraagd)) return json({ error: 'ongeldige datum' }, 400, headers)
    let datum = gevraagd || amsDatum(nu)
    try {
      let c = await leesGecached(env, kv, `${map}/briefing/${datum}.json`, opties)
      if (!c.tekst && !gevraagd) {
        // Nog geen briefing voor vandaag: de nieuwste die er is.
        const m = await leesGecached(env, kv, `${map}/briefing`, opties)
        const laatste = (m.lijst || [])
          .map((n) => n.replace(/\.json$/, ''))
          .filter((n) => DATUM_RE.test(n) && n <= datum)
          .sort()
          .pop()
        if (laatste) {
          datum = laatste
          c = await leesGecached(env, kv, `${map}/briefing/${datum}.json`, opties)
        }
      }
      const { waarde, fout } = parse(c.tekst)
      return metEtag(request, headers, c.sha ? `${datum}:${c.sha}` : null, { profiel, datum: waarde ? datum : null, briefing: waarde, ...(fout ? { fout } : {}) })
    } catch {
      return json({ error: 'healthbridge-data is nu niet bereikbaar' }, 502, headers)
    }
  }

  const m = path.match(/^\/coach\/(checkin|status|antwoord)$/)
  if (m && request.method === 'POST') {
    const soort = SOORTEN[m[1]]
    const tekst = await request.text()
    if (tekst.length > MAX_BODY) return json({ error: 'te groot' }, 413, headers)
    let body
    try {
      body = JSON.parse(tekst)
    } catch {
      return json({ error: 'ongeldige JSON' }, 400, headers)
    }
    const v = soort.valideer(body, { vandaag: amsDatum(nu) })
    if (!v.ok) return json({ error: v.fout }, 400, headers)
    const idSleutel = `coach:id:${profiel}:${v.waarde.id}`
    if (await kv.get(idSleutel)) return json({ ok: true, id: v.waarde.id, dubbel: true }, 200, headers)
    await kv.put(`${qPrefix(profiel)}${String(nu).padStart(13, '0')}-${v.waarde.id}`, JSON.stringify({ soort: m[1], waarde: v.waarde, pogingen: 0 }))
    await kv.put(idSleutel, '1', { expirationTtl: ID_TTL })
    // Pushmeldingen: check-in of werkdag ingevuld = geen herinnering meer vandaag (op al je apparaten).
    if (m[1] === 'checkin' && v.waarde.ochtend?.tijd) await markeerKlaar(kv, wie.email, v.waarde.datum, 'checkin')
    if (m[1] === 'checkin' && v.waarde.ochtend?.werkdag) await markeerKlaar(kv, wie.email, v.waarde.datum, 'werkdag')
    naAfloop(verwerkWachtrij(env, kv, profiel, opties))
    return json({ ok: true, id: v.waarde.id }, 200, headers)
  }

  return json({ error: 'not found' }, 404, headers)
}
