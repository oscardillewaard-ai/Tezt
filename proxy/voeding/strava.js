// Strava-koppeling: een afgeronde gymtraining met sets op Strava zetten (zie docs/strava-prompt.md, fase 2).
//
//   Tarapp ──/strava/start──▶ Worker ──authorize-URL──▶ Strava ──/strava/callback──▶ Worker (tokens in KV)
//   Tarapp ──/strava/upload──▶ Worker ──/uploads (data_type=json) of /activities──▶ Strava
//
// Routes (alles behalve callback en webhook alleen voor wie is ingelogd):
//   GET  /strava/config        { actief, gekoppeld, naam }
//   POST /strava/start         { url } om te koppelen (state 10 min geldig)
//   GET  /strava/callback      code inwisselen, daarna terug naar de app (#strava=ok of #strava=fout-<reden>)
//   POST /strava/upload        { sessieId, poging?, naam, beschrijving, sportType, zichtbaarheid, bestand }
//   GET  /strava/upload/<id>   status van een upload die nog bezig was
//   POST /strava/ontkoppel     deauthorize bij Strava en de tokens wissen
//   GET/POST /strava/webhook   Strava's controle (hub.challenge) en "koppeling ingetrokken"
//
// Opslag (KV):
//   strava:<sub>              versleuteld { access, refresh, expiresAt, athleteId, naam }
//   strava-atleet:<athleteId> <sub> (voor de webhook)
//   strava-state:<state>      { sub, exp }
//   strava-teller:<sub>:<dag> aantal uploads vandaag (hooguit MAX_PER_DAG)
//
// Secrets STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET en STRAVA_VERIFY_TOKEN. Ontbreekt er een, dan staat Strava uit.
import { ingelogdeGebruiker, ontsleutel, versleutel } from './account.js'

const OAUTH = 'https://www.strava.com/oauth'
const STANDAARD_API = 'https://www.strava.com/api/v3'
const STANDAARD_APP = 'https://oscardillewaard-ai.github.io/Tezt/sportagenda/'
const MAX_PER_DAG = 30
const MAX_BESTAND = 64 * 1024
const SPORTEN = ['WeightTraining', 'Workout', 'HighIntensityIntervalTraining', 'Crossfit']
const ZICHTBAAR = ['everyone', 'followers_only', 'only_me']
const CODE_RE = /^[A-Z0-9_]+$/
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/

export const stravaActief = (env) => !!(env?.STRAVA_CLIENT_ID && env?.STRAVA_CLIENT_SECRET && env?.STRAVA_VERIFY_TOKEN)
const api = (env) => (env?.STRAVA_API_BASE || STANDAARD_API).replace(/\/+$/, '')
const appUrl = (env) => env?.STRAVA_APP_URL || STANDAARD_APP
const callbackUrl = (request) => `${new URL(request.url).origin}/strava/callback`

const json = (data, status, headers) =>
  new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const terug = (env, hash) => new Response(null, { status: 302, headers: { Location: `${appUrl(env)}#strava=${hash}`, 'Cache-Control': 'no-store' } })
const slaap = (ms) => new Promise((r) => setTimeout(r, ms))

function willekeurig() {
  return [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// ---------- Tokens ----------

async function leesKoppeling(env, kv, sub) {
  try {
    return await ontsleutel(env, sub, await kv.get(`strava:${sub}`))
  } catch {
    return null
  }
}

async function bewaarKoppeling(env, kv, sub, k) {
  await kv.put(`strava:${sub}`, await versleutel(env, sub, k))
  await kv.put(`strava-atleet:${k.athleteId}`, sub)
}

async function wisKoppeling(kv, sub, k) {
  await kv.delete(`strava:${sub}`)
  if (k?.athleteId) await kv.delete(`strava-atleet:${k.athleteId}`)
}

/** Een geldig access token: nog meer dan 5 min geldig, anders verversen (en het nieuwe refresh token meteen bewaren). */
async function accessToken(env, kv, sub, { fetchFn, nu }) {
  const k = await leesKoppeling(env, kv, sub)
  if (!k) return { fout: 'niet-gekoppeld' }
  if (k.expiresAt * 1000 - nu > 5 * 60_000) return { token: k.access, k }
  let res
  try {
    res = await fetchFn(`${OAUTH}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET, grant_type: 'refresh_token', refresh_token: k.refresh }),
    })
  } catch {
    return { fout: 'strava-onbereikbaar' }
  }
  if (res.status === 400 || res.status === 401) {
    await wisKoppeling(kv, sub, k)
    return { fout: 'opnieuw-koppelen' }
  }
  if (!res.ok) return { fout: 'strava-onbereikbaar' }
  const t = await res.json()
  const nieuw = { ...k, access: t.access_token, refresh: t.refresh_token || k.refresh, expiresAt: t.expires_at }
  await bewaarKoppeling(env, kv, sub, nieuw)
  return { token: nieuw.access, k: nieuw }
}

// ---------- Upload ----------

/** Controleert de vorm van wat de app stuurt. Geeft een foutreden of null. */
export function controleerUpload(b) {
  if (!b || typeof b !== 'object') return 'ongeldig'
  if (!ID_RE.test(String(b.sessieId || ''))) return 'sessie'
  if (typeof b.naam !== 'string' || !b.naam.trim() || b.naam.length > 200) return 'naam'
  if (b.beschrijving != null && (typeof b.beschrijving !== 'string' || b.beschrijving.length > 4000)) return 'beschrijving'
  if (!SPORTEN.includes(b.sportType)) return 'sport'
  if (b.zichtbaarheid != null && !ZICHTBAAR.includes(b.zichtbaarheid)) return 'zichtbaarheid'
  if (b.poging != null && !(Number.isInteger(b.poging) && b.poging >= 0 && b.poging < 100)) return 'poging'
  const f = b.bestand
  if (!f || typeof f !== 'object') return 'bestand'
  if (JSON.stringify(f).length > MAX_BESTAND) return 'te-groot'
  if (f.version !== '1.0' || typeof f.start_time !== 'string' || !f.start_time.endsWith('Z') || Number.isNaN(Date.parse(f.start_time))) return 'start'
  if (!Number.isInteger(f.utc_offset) || !Number.isInteger(f.elapsed_time) || f.elapsed_time <= 0) return 'tijd'
  if (!Array.isArray(f.sets)) return 'sets'
  for (const s of f.sets) {
    if (!s || !CODE_RE.test(String(s.exercise_type || ''))) return 'code'
    for (const v of ['repetitions', 'weight', 'duration']) if (s[v] != null && !(typeof s[v] === 'number' && s[v] >= 0 && Number.isFinite(s[v]))) return v
  }
  return null
}

const dubbelId = (fout) => {
  const m = String(fout || '').match(/duplicate of activity (\d+)/)
  return m ? Number(m[1]) : null
}

/** Uploadstatus van Strava omzetten naar een antwoord voor de app. */
function uitStatus(u) {
  if (u.activity_id) return { status: 'klaar', activityId: u.activity_id }
  if (u.error) {
    if (/duplicate/i.test(u.error)) return { status: 'dubbel', activityId: dubbelId(u.error) }
    return { fout: 'strava-weigert', detail: String(u.error).slice(0, 200) }
  }
  return { status: 'bezig', uploadId: u.id }
}

async function upload(env, kv, wie, request, headers, { fetchFn, nu, wacht }) {
  let b
  try {
    const tekst = await request.text()
    if (tekst.length > MAX_BESTAND + 8192) return json({ fout: 'te-groot' }, 413, headers)
    b = JSON.parse(tekst)
  } catch {
    return json({ fout: 'ongeldig' }, 400, headers)
  }
  const reden = controleerUpload(b)
  if (reden) return json({ fout: 'ongeldig', reden }, 400, headers)
  const dag = new Date(nu).toISOString().slice(0, 10)
  const tellerSleutel = `strava-teller:${wie.sub}:${dag}`
  const teller = Number(await kv.get(tellerSleutel)) || 0
  if (teller >= MAX_PER_DAG) return json({ fout: 'daglimiet' }, 429, headers)
  const t = await accessToken(env, kv, wie.sub, { fetchFn, nu })
  if (t.fout) return json({ fout: t.fout }, t.fout === 'strava-onbereikbaar' ? 502 : 409, headers)
  await kv.put(tellerSleutel, String(teller + 1), { expirationTtl: 2 * 86400 })
  const auth = { Authorization: `Bearer ${t.token}` }
  let res
  try {
    if (b.bestand.sets.length) {
      const form = new FormData()
      form.append('data_type', 'json')
      form.append('sport_type', b.sportType)
      form.append('name', b.naam.trim())
      if (b.beschrijving) form.append('description', b.beschrijving)
      form.append('external_id', `tarapp-${b.sessieId}${b.poging ? `.${b.poging}` : ''}`)
      form.append('file', new Blob([JSON.stringify(b.bestand)], { type: 'application/json' }), 'tarapp.json')
      res = await fetchFn(`${api(env)}/uploads`, { method: 'POST', headers: auth, body: form })
    } else {
      // Geen enkele set met een Strava-code: een gewone activiteit met de beschrijving.
      const start = new Date(Date.parse(b.bestand.start_time) + b.bestand.utc_offset * 1000).toISOString().slice(0, 19)
      res = await fetchFn(`${api(env)}/activities`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: b.naam.trim(), sport_type: b.sportType, start_date_local: start, elapsed_time: b.bestand.elapsed_time, description: b.beschrijving || '', ...(b.zichtbaarheid ? { visibility: b.zichtbaarheid } : {}) }),
      })
      const a = await res.json().catch(() => ({}))
      if (res.ok && a.id) return json({ status: 'klaar', activityId: a.id }, 200, headers)
      if (res.status === 401) return json({ fout: 'opnieuw-koppelen' }, 409, headers)
      return json({ fout: 'strava-weigert', detail: String(a.message || res.status).slice(0, 200) }, 502, headers)
    }
  } catch {
    return json({ fout: 'strava-onbereikbaar' }, 502, headers)
  }
  const u = await res.json().catch(() => ({}))
  if (res.status === 401) return json({ fout: 'opnieuw-koppelen' }, 409, headers)
  if (!res.ok && !u.error) return json({ fout: 'strava-weigert', detail: String(u.message || res.status).slice(0, 200) }, 502, headers)
  let antwoord = uitStatus(u)
  // Verwerken duurt meestal < 2 s: tot 5× met 1 s ertussen navragen (Strava: hooguit 1× per seconde).
  for (let i = 0; i < 5 && antwoord.status === 'bezig' && u.id; i++) {
    await wacht(1000)
    try {
      const r = await fetchFn(`${api(env)}/uploads/${u.id}`, { headers: auth })
      if (r.ok) antwoord = uitStatus(await r.json())
    } catch {
      break
    }
  }
  return json(antwoord, antwoord.fout ? 502 : 200, headers)
}

async function uploadStatus(env, kv, wie, id, headers, { fetchFn, nu }) {
  const t = await accessToken(env, kv, wie.sub, { fetchFn, nu })
  if (t.fout) return json({ fout: t.fout }, 409, headers)
  try {
    const r = await fetchFn(`${api(env)}/uploads/${id}`, { headers: { Authorization: `Bearer ${t.token}` } })
    if (!r.ok) return json({ fout: 'strava-weigert' }, 502, headers)
    const a = uitStatus(await r.json())
    return json(a, a.fout ? 502 : 200, headers)
  } catch {
    return json({ fout: 'strava-onbereikbaar' }, 502, headers)
  }
}

// ---------- Koppelen ----------

async function callback(env, kv, request, url, { fetchFn, nu }) {
  const state = url.searchParams.get('state') || ''
  const s = /^[0-9a-f]{48}$/.test(state) ? await kv.get(`strava-state:${state}`, 'json') : null
  if (s) await kv.delete(`strava-state:${state}`)
  if (!s || s.exp < nu) return terug(env, 'fout-verlopen')
  if (url.searchParams.get('error')) return terug(env, 'fout-geweigerd')
  const scopes = (url.searchParams.get('scope') || '').split(',')
  if (!scopes.includes('activity:write')) return terug(env, 'fout-rechten')
  const code = url.searchParams.get('code') || ''
  if (!code) return terug(env, 'fout-geweigerd')
  let t
  try {
    const res = await fetchFn(`${OAUTH}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET, code, grant_type: 'authorization_code' }),
    })
    if (!res.ok) return terug(env, 'fout-strava')
    t = await res.json()
  } catch {
    return terug(env, 'fout-strava')
  }
  const a = t.athlete || {}
  if (!a.id || !t.access_token || !t.refresh_token) return terug(env, 'fout-strava')
  // Was er al een ander Strava-account gekoppeld aan dit Tarapp-account: dat opruimen.
  const oud = await leesKoppeling(env, kv, s.sub)
  if (oud && oud.athleteId !== a.id) await kv.delete(`strava-atleet:${oud.athleteId}`)
  const naam = [a.firstname, a.lastname].filter(Boolean).join(' ').slice(0, 60)
  await bewaarKoppeling(env, kv, s.sub, { access: t.access_token, refresh: t.refresh_token, expiresAt: t.expires_at, athleteId: a.id, naam })
  return terug(env, 'ok')
}

async function ontkoppel(env, kv, wie, headers, { fetchFn, nu }) {
  const k = await leesKoppeling(env, kv, wie.sub)
  if (k) {
    const t = await accessToken(env, kv, wie.sub, { fetchFn, nu })
    if (t.token) {
      try {
        await fetchFn(`${OAUTH}/deauthorize`, { method: 'POST', headers: { Authorization: `Bearer ${t.token}` } })
      } catch {
        // Lukt het niet bij Strava, dan wissen we toch: de gebruiker kan de app ook in Strava zelf intrekken.
      }
    }
    await wisKoppeling(kv, wie.sub, k)
  }
  return json({ ok: true }, 200, headers)
}

async function webhook(env, kv, request, url, headers) {
  if (request.method === 'GET') {
    if (url.searchParams.get('hub.mode') !== 'subscribe' || url.searchParams.get('hub.verify_token') !== env.STRAVA_VERIFY_TOKEN) return json({ fout: 'geen toegang' }, 403, headers)
    return json({ 'hub.challenge': url.searchParams.get('hub.challenge') || '' }, 200, headers)
  }
  // Altijd snel 200, ook bij rommel: Strava probeert het anders opnieuw.
  try {
    const e = JSON.parse(await request.text())
    if (e?.object_type === 'athlete' && String(e?.updates?.authorized) === 'false' && e.owner_id) {
      const sub = await kv.get(`strava-atleet:${e.owner_id}`)
      if (sub) {
        await kv.delete(`strava:${sub}`)
        await kv.delete(`strava-atleet:${e.owner_id}`)
      }
    }
  } catch {
    // negeren
  }
  return json({ ok: true }, 200, headers)
}

// ---------- Router ----------

export async function stravaRoute(path, request, env, kv, headers, { fetchFn = fetch, nu = Date.now(), wacht = slaap } = {}) {
  const url = new URL(request.url)
  const actief = stravaActief(env)
  if (path === '/strava/webhook') return actief ? webhook(env, kv, request, url, headers) : json({ fout: 'uit' }, 503, headers)
  if (path === '/strava/callback' && request.method === 'GET') return actief ? callback(env, kv, request, url, { fetchFn, nu }) : terug(env, 'fout-uit')
  const wie = await ingelogdeGebruiker(env, kv, request)
  if (!wie) return json({ fout: 'niet-ingelogd' }, 401, headers)
  if (path === '/strava/config' && request.method === 'GET') {
    const k = actief ? await leesKoppeling(env, kv, wie.sub) : null
    return json({ actief, gekoppeld: !!k, naam: k?.naam || '' }, 200, headers)
  }
  if (!actief) return json({ fout: 'uit', uit: true }, 503, headers)
  const opties = { fetchFn, nu, wacht }
  if (path === '/strava/start' && request.method === 'POST') {
    const state = willekeurig()
    await kv.put(`strava-state:${state}`, JSON.stringify({ sub: wie.sub, exp: nu + 10 * 60_000 }), { expirationTtl: 600 })
    const q = new URLSearchParams({ client_id: env.STRAVA_CLIENT_ID, redirect_uri: callbackUrl(request), response_type: 'code', approval_prompt: 'auto', scope: 'activity:write', state })
    return json({ url: `${OAUTH}/authorize?${q}` }, 200, headers)
  }
  if (path === '/strava/upload' && request.method === 'POST') return upload(env, kv, wie, request, headers, opties)
  const m = path.match(/^\/strava\/upload\/(\d{1,20})$/)
  if (m && request.method === 'GET') return uploadStatus(env, kv, wie, m[1], headers, opties)
  if (path === '/strava/ontkoppel' && request.method === 'POST') return ontkoppel(env, kv, wie, headers, opties)
  return json({ fout: 'niet gevonden' }, 404, headers)
}
