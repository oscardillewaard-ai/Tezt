// Coachkoppeling: lokale opslag (localStorage, alles met het voorvoegsel "coach.") en de verzendwachtrij.
// Local-first: alles staat eerst hier; versturen gaat via de wachtrij, die het later opnieuw probeert.
// Getest in tests/coach/wachtrij.test.mjs.

import { amsTijd, voegCheckinSamen } from './kern.js'

export const LS = {
  aan: 'coach.aan', // '1' / '0'; ontbreekt = volgt het profiel
  checkin: 'coach.checkin', // idem voor de ochtend-check-in
  plan: 'coach.plan', // { etag, versie, plan, opgehaald, wijzigingen, telling }
  wacht: 'coach.wacht', // nieuw plan dat op akkoord wacht: { plan, etag, versie, naam, binnen }
  berichten: 'coach.berichten', // { etag, berichten: [...] }
  gelezen: 'coach.gelezen', // [bericht-id]
  checkins: 'coach.checkins', // { datum: dagbestand } (zelfde vorm als in healthbridge-data)
  wachtrij: 'coach.wachtrij', // [{ id, soort, body, pogingen, volgende }]
  status: 'coach.status', // { coachId: JSON van de laatst verstuurde status }
  laatst: 'coach.laatst', // { tijd, fout }
  briefings: 'coach.briefings', // { datum: briefing } (laatste 30 dagen)
  briefingEtag: 'coach.briefing.etag',
  briefingGezien: 'coach.briefing.gezien', // datum van de laatst geopende briefing
  antwoorden: 'coach.antwoorden', // { 'datum|vraag_id': { antwoord, tekst } }
  werkdagVrij: 'coach.werkdag.vrij', // datum waarop je "Vrij vandaag" tikte (geen werkdagvraag meer)
}

export function lees(k, standaard = null) {
  try {
    const v = localStorage.getItem(k)
    return v === null ? standaard : JSON.parse(v)
  } catch {
    return standaard
  }
}
export function schrijf(k, v) {
  try {
    if (v === null || v === undefined) localStorage.removeItem(k)
    else localStorage.setItem(k, JSON.stringify(v))
    return true
  } catch {
    return false // opslag vol of geblokkeerd: de rest van Tarapp gaat gewoon door
  }
}

/** Willekeurige id voor een verzending (idempotent bij de Worker). */
export function nieuwId(rng = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'
  return [...rng(18)].map((b) => abc[b & 63]).join('')
}

// ---------- Check-ins (lokaal) ----------

const BEWAAR_DAGEN = 60

export const alleCheckins = () => lees(LS.checkins, {}) || {}
export const checkinVan = (datum) => alleCheckins()[datum] || null

/** Lokaal bijwerken (zelfde samenvoegregels als de Worker). Oude dagen (> 60) worden opgeruimd. */
export function bewaarCheckin(deel, { profiel, nu = Date.now() } = {}) {
  const alle = alleCheckins()
  alle[deel.datum] = voegCheckinSamen(alle[deel.datum], deel, { profiel, nu })
  const grens = Object.keys(alle).sort().reverse()[BEWAAR_DAGEN]
  if (grens) for (const d of Object.keys(alle)) if (d <= grens) delete alle[d]
  schrijf(LS.checkins, alle)
  return alle[deel.datum]
}

export const tijdNu = (nu = Date.now()) => amsTijd(nu)

// ---------- Wachtrij ----------

export const wachtrij = () => lees(LS.wachtrij, []) || []

/** Iets klaarzetten om te versturen. Geeft het item terug (met id). */
export function zetInWachtrij(soort, body, nu = Date.now()) {
  const item = { id: body.id || nieuwId(), soort, body: { ...body }, pogingen: 0, volgende: nu }
  item.body.id = item.id
  const rij = wachtrij()
  rij.push(item)
  schrijf(LS.wachtrij, rij)
  return item
}

/** Wachttijd na een mislukte poging: 30 s, 1 min, 2 min … tot hooguit 30 minuten. */
export const wachttijd = (pogingen) => Math.min(30 * 60e3, 30e3 * 2 ** Math.max(0, pogingen - 1))

let bezig = null
/**
 * De wachtrij op volgorde versturen met [stuur](soort, body) → 'ok' | 'weg' | 'opnieuw'.
 * 'weg' = de Worker weigert het (bijv. ongeldig): niet blijven proberen. 'opnieuw' = later nog eens;
 * dan stopt deze ronde, zodat de volgorde klopt. Geeft het aantal dat nog wacht.
 */
export function verwerkWachtrij(stuur, nu = () => Date.now()) {
  if (bezig) return bezig
  // Let op: bezig pas loslaten als deze ronde klaar is (ook als hij meteen klaar is, zonder await).
  const ronde = (async () => {
    for (;;) {
      const rij = wachtrij()
      const item = rij[0]
      if (!item || item.volgende > nu()) break
      let uitkomst
      try {
        uitkomst = await stuur(item.soort, item.body)
      } catch {
        uitkomst = 'opnieuw'
      }
      const nieuw = wachtrij()
      const i = nieuw.findIndex((x) => x.id === item.id)
      if (uitkomst === 'ok' || uitkomst === 'weg') {
        if (uitkomst === 'weg') console.warn('Coach: de server weigerde een verzending; die wordt niet opnieuw geprobeerd.')
        if (i !== -1) nieuw.splice(i, 1)
        schrijf(LS.wachtrij, nieuw)
        continue
      }
      if (i !== -1) {
        nieuw[i] = { ...nieuw[i], pogingen: nieuw[i].pogingen + 1, volgende: nu() + wachttijd(nieuw[i].pogingen + 1) }
        schrijf(LS.wachtrij, nieuw)
      }
      break
    }
    return wachtrij().length
  })()
  bezig = ronde
  ronde.finally(() => bezig === ronde && (bezig = null)).catch(() => {})
  return ronde
}

/** Alles wat nog wacht nu meteen proberen (knop "Nu ophalen", weer online). */
export function nuProberen() {
  schrijf(
    LS.wachtrij,
    wachtrij().map((x) => ({ ...x, volgende: 0 })),
  )
}
