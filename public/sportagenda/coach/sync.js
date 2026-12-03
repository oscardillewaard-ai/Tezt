// Coachkoppeling: praten met de Worker (proxy/voeding/coach.js). Gebruikt de account-sessie van Tarapp;
// er staat nergens een GitHub-token in de app. Lukt het niet (offline, Worker of GitHub weg), dan blijft
// alles lokaal staan en probeert de wachtrij het later opnieuw. De rest van Tarapp merkt daar niets van.

import { LS, lees, schrijf, verwerkWachtrij, zetInWachtrij } from './opslag.js'

export const WORKER_URL = 'https://tarapp-voeding.oscar-dillewaard.workers.dev'
const PADEN = { checkin: '/coach/checkin', status: '/coach/status', antwoord: '/coach/antwoord' }

let fetchFn = (...a) => fetch(...a)
/** Alleen voor de tests. */
export const _zetFetch = (f) => (fetchFn = f)

function sessie() {
  try {
    const s = JSON.parse(localStorage.getItem('tarapp.account'))
    return s?.sessie && s.exp > Date.now() ? s.sessie : null
  } catch {
    return null
  }
}

export class CoachFout extends Error {
  constructor(bericht, status, extra = {}) {
    super(bericht)
    this.status = status
    Object.assign(this, extra)
  }
}

/** Uitleg in gewone taal bij een fout. */
export function foutTekst(err) {
  if (err?.uit) return 'De coachkoppeling staat nog niet aan op de server. Oscar moet nog een stap doen (zie docs/coach-stappen-voor-oscar.md).'
  if (err?.geenProfiel) return 'Bij dit account hoort (nog) geen coachprofiel.'
  if (err?.status === 401) return 'Log opnieuw in (Meer → Account).'
  if (!err?.status) return 'Geen verbinding. Tarapp probeert het later opnieuw.'
  return err.message || `Fout ${err.status}`
}

/** GET met ETag. Geeft { status: 304 } of { status: 200, etag, data }. */
export async function haal(pad, etag) {
  const token = sessie()
  if (!token) throw new CoachFout('Niet ingelogd', 401)
  const headers = { Authorization: `Bearer ${token}` }
  if (etag) headers['If-None-Match'] = etag
  const res = await fetchFn(WORKER_URL + pad, { headers })
  if (res.status === 304) return { status: 304 }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new CoachFout(data.error || `Fout ${res.status}`, res.status, { uit: !!data.uit, geenProfiel: !!data.geenProfiel })
  return { status: 200, etag: res.headers.get('ETag'), data }
}

/** Eén item uit de wachtrij versturen. */
async function stuur(soort, body) {
  const token = sessie()
  if (!token || !PADEN[soort]) return 'opnieuw'
  let res
  try {
    res = await fetchFn(WORKER_URL + PADEN[soort], { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  } catch {
    return 'opnieuw' // offline
  }
  if (res.ok) return 'ok'
  if (res.status === 400 || res.status === 413) return 'weg'
  return 'opnieuw' // 401, 403, 503 (nog niet ingesteld), 5xx: later nog eens
}

/** Iets naar de coach sturen (via de wachtrij) en meteen proberen. */
export function verstuur(soort, body) {
  zetInWachtrij(soort, body)
  return verwerkWachtrij(stuur)
}

export const leegWachtrij = () => verwerkWachtrij(stuur)

/** Plan, berichten en de briefing van vandaag ophalen. Geeft wat er nieuw binnenkwam. */
export async function haalAlles({ vandaag }) {
  const uit = { plan: null, berichten: null, briefing: null, fout: null }
  const plan = lees(LS.plan, {}) || {}
  const ber = lees(LS.berichten, {}) || {}
  const taken = [
    haal('/coach/plan', plan.etag).then((r) => {
      if (r.status === 200) uit.plan = { etag: r.etag, plan: r.data.plan, fout: r.data.fout || null }
    }),
    haal('/coach/berichten', ber.etag).then((r) => {
      if (r.status === 200) {
        const lijst = Array.isArray(r.data.berichten?.berichten) ? r.data.berichten.berichten : Array.isArray(r.data.berichten) ? r.data.berichten : []
        uit.berichten = lijst.filter((b) => b && typeof b === 'object' && b.id).slice(0, 100)
        schrijf(LS.berichten, { etag: r.etag, berichten: uit.berichten })
      }
    }),
    haal(`/coach/briefing?datum=${vandaag}`, lees(LS.briefingEtag)).then((r) => {
      if (r.status === 200) {
        schrijf(LS.briefingEtag, r.etag)
        if (r.data.briefing && r.data.datum) uit.briefing = { datum: r.data.datum, briefing: r.data.briefing }
      }
    }),
  ]
  const res = await Promise.allSettled(taken)
  const fout = res.find((x) => x.status === 'rejected')?.reason
  uit.fout = fout ? foutTekst(fout) : null
  schrijf(LS.laatst, { tijd: Date.now(), fout: uit.fout })
  await leegWachtrij().catch(() => {})
  return uit
}

/** Een oudere briefing ophalen (archief). */
export async function haalBriefing(datum) {
  const r = await haal(`/coach/briefing?datum=${datum}`)
  return r.status === 200 && r.data.briefing ? r.data.briefing : null
}
