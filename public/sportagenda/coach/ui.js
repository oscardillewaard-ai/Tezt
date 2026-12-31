// Coachkoppeling: alles wat je ziet (de tab Coach: check-in, verkeerslicht, berichten, verbinding) en het ophalen/versturen.
// Pas geladen als de koppeling aanstaat (app.js: coachAan()). Uit = dit bestand wordt niet geladen en er gaat
// niets weg; wat lokaal staat (coach.*) blijft bewaard. Lukt het ophalen niet, dan blijft het laatste plan staan.

import * as K from './kern.js'
import { LS, alleCheckins, bewaarCheckin, checkinVan, lees, nuProberen, schrijf, tijdNu, wachtrij } from './opslag.js'
import { haalAlles, verstuur } from './sync.js'
import * as B from './briefing.js'
import { coachTekst } from './iconen.js'

let ctx = null
let gestart = false
let timer = null
let diffTimer = null
let bezig = null
let concept = null // check-in die je aan het invullen bent (of aanpast)

const dag = () => K.amsDatum()
const ico = (naam) => ctx.icoon?.(naam) ?? ''
const tekst = (s) => coachTekst(ctx)(s)
const actief = () => !!ctx && ctx.coachAan()
const groot = (p) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : p)
const MAG_ID = /^[\p{L}\p{N}_.:-]{1,80}$/u
const REDEN_NAMEN = { pijn: 'Pijn', moe: 'Moe', ziek: 'Ziek', werk: 'Werk', tijd: 'Geen tijd', weer: 'Weer', anders: 'Anders' }
const STIJF = [
  ['geen', 'Geen'],
  ['<5', '< 5 min'],
  ['5-30', '5–30 min'],
  ['>30', '> 30 min'],
]
const WERK = [
  ['licht', 'Licht'],
  ['middel', 'Middel'],
  ['zwaar', 'Zwaar'],
]

export const korteDatum = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' })
const tijdstip = (ms) => new Date(ms).toLocaleString('nl-NL', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function laadCss() {
  if (typeof document === 'undefined' || document.getElementById('coach-css')) return
  const l = document.createElement('link')
  l.id = 'coach-css'
  l.rel = 'stylesheet'
  l.href = new URL('./coach.css', import.meta.url).href
  document.head.append(l)
}

// ---------- Starten, ophalen, versturen ----------

/** Koppeling starten: nu ophalen, en daarna bij terugkomen in de app, weer online, en elke 15 minuten. */
export function start(c) {
  ctx = c
  laadCss()
  if (!gestart) {
    gestart = true
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && ophalen())
    addEventListener('online', () => {
      if (!actief()) return
      nuProberen()
      ophalen()
    })
    // Afvinken, verschuiven, overslaan … : de status gaat even later naar de coach.
    addEventListener('tarapp:opgeslagen', () => {
      clearTimeout(diffTimer)
      diffTimer = setTimeout(stuurStatus, 1500)
    })
  }
  clearInterval(timer)
  timer = setInterval(ophalen, 15 * 60e3)
  navigator.serviceWorker?.controller?.postMessage({ type: 'coach-precache' })
  return ophalen()
}

/** Koppeling uit: niet meer ophalen of versturen. De lokale gegevens blijven staan. */
export function stop() {
  clearInterval(timer)
  timer = null
}

export function ophalen() {
  if (!actief()) return Promise.resolve(null)
  if (bezig) return bezig
  const ronde = (async () => {
    try {
      const r = await haalAlles({ vandaag: dag() })
      if (r.plan) pasPlanToe(r.plan)
      if (r.briefing) B.bewaar(r.briefing.datum, r.briefing.briefing)
      stuurStatus()
      tekenOpnieuw()
      return r
    } catch {
      return null
    }
  })()
  bezig = ronde
  ronde.finally(() => bezig === ronde && (bezig = null))
  return ronde
}

const typeInfo = (id) => K.COACH_EXTRA_TYPES.find((t) => t.id === id) || { id, name: groot(id), emoji: '⭐' }

/**
 * Nieuw plan (antwoord van /coach/plan). Het gaat niet meteen de agenda in: het wacht op jouw akkoord
 * (bovenaan Coach bij "Wacht op jou" + melding). Na "Toepassen" wint de coach ook bij trainingen die je zelf aanpaste of
 * verschoof; afgevinkte trainingen en een rood-wissel wegens pijn blijven altijd staan.
 * Het allereerste plan en een plan dat niets aan je trainingen verandert, gaan zonder vraag door.
 */
export function pasPlanToe({ etag, plan, fout }) {
  const vorige = lees(LS.plan, {}) || {}
  if (!plan) {
    schrijf(LS.plan, { ...vorige, etag, fout: fout || null })
    return null
  }
  const waarschuwingen = []
  let n
  try {
    n = K.normaliseerPlan(plan, { waarschuw: (w) => waarschuwingen.push(w) })
  } catch (e) {
    schrijf(LS.plan, { ...vorige, etag, fout: e.message })
    return null
  }
  const st = ctx.getState()
  const blok = st.blocks.find((b) => b.bron === 'coach')
  // Deze versie staat er al (ook als een ander apparaat hem al toepaste: blokken gaan mee met de account-sync).
  if (blok && !K.isNieuwer(n.versie, blok.versie)) {
    schrijf(LS.plan, { ...vorige, etag, versie: blok.versie, naam: n.naam, fout: null })
    wachtend()
    return null
  }
  const voorbeeld = K.voegPlanSamen({ sessions: st.sessions, blocks: st.blocks, templates: st.templates }, n, { vandaag: dag(), profiel: ctx.appProfiel(), overschrijfEigen: true })
  // Eerste plan (koppeling net aan, nog geen coachblok): er is niets van jou om te vervangen, dus meteen erin.
  if (!blok) {
    schrijf(LS.wacht, null)
    return voerDoor(n, etag, waarschuwingen)
  }
  if (!voorbeeld.wijzigingen.length) {
    schrijf(LS.wacht, null)
    return voerDoor(n, etag, waarschuwingen, { stil: true })
  }
  schrijf(LS.wacht, { plan, etag, versie: n.versie, naam: n.naam, binnen: Date.now() })
  schrijf(LS.plan, { ...vorige, etag, fout: null })
  const t = K.tellingTekst(voorbeeld.telling)
  melding(t ? `Nieuw schema van je coach: ${t}` : 'Nieuw schema van je coach', 'Bekijken', openVoorstel)
  return null
}

/** Plan dat op akkoord wacht (of null). Is er inmiddels een even nieuwe versie toegepast, dan vervalt het. */
export function wachtend() {
  const w = lees(LS.wacht)
  if (!w?.plan || !ctx) return null
  const blok = ctx.getState().blocks.find((b) => b.bron === 'coach')
  if (blok && !K.isNieuwer(w.versie, blok.versie)) {
    schrijf(LS.wacht, null)
    return null
  }
  return w
}

/** Plan echt in de agenda zetten. */
function voerDoor(n, etag, waarschuwingen = [], { overschrijfEigen = false, stil = false } = {}) {
  const st = ctx.getState()
  const r = K.voegPlanSamen({ sessions: st.sessions, blocks: st.blocks, templates: st.templates }, n, { vandaag: dag(), profiel: ctx.appProfiel(), overschrijfEigen })
  for (const id of new Set(r.sessions.filter((s) => s.bron === 'coach').map((s) => s.typeId))) ctx.zorgVoorType(typeInfo(id))
  st.sessions = r.sessions
  st.blocks = r.blocks
  st.templates = r.templates
  ctx.save()
  schrijf(LS.plan, { etag, versie: n.versie, naam: n.naam, opgehaald: Date.now(), telling: r.telling, wijzigingen: r.wijzigingen, waarschuwingen, fout: null })
  for (const w of waarschuwingen) console.warn(w)
  ctx.render()
  if (!stil) {
    const t = K.tellingTekst(r.telling)
    melding(t ? `Coach heeft je schema bijgewerkt: ${t}` : 'Coach heeft je schema bijgewerkt', 'Bekijk', openWijzigingen)
  }
  return r
}

// Soort wijziging: [icoon, uitleg].
const SOORT = {
  nieuw: ['plus', 'Nieuw'],
  aangepast: ['potlood', 'Aangepast'],
  overschreven: ['potlood', 'Jouw versie wordt vervangen'],
  vervallen: ['min', 'Vervalt'],
  behouden: ['pin', 'Jouw versie blijft'],
}
const wijzigingLijst = (w, soort = SOORT) =>
  `<ul class="coach-lijst">${w
    .map((x) => {
      const [naam, uitleg] = x.soort === 'vervallen' && x.eigen ? ['min', 'Vervalt (jij had hem aangepast)'] : soort[x.soort] || ['potlood', x.soort]
      return `<li class="coach-wijziging ${ctx.esc(x.soort)}"><span class="rij-ico">${ico(naam)}</span><span class="rij-tekst"><strong>${tekst(x.titel || 'Training')}</strong><small>${ctx.esc(uitleg)}, ${ctx.esc(korteDatum(x.datum))}${x.was ? ` (was ${ctx.esc(korteDatum(x.was))})` : ''}</small></span></li>`
    })
    .join('')}</ul>`

/** Het wachtende plan bekijken en toepassen (of later). */
export function openVoorstel() {
  const w = wachtend()
  if (!w) return ctx.showToast('Er wacht geen nieuw schema.')
  let n
  try {
    n = K.normaliseerPlan(w.plan, { waarschuw: () => {} })
  } catch (e) {
    schrijf(LS.wacht, null)
    return ctx.showToast(`Het nieuwe schema kon niet gelezen worden: ${e.message}`)
  }
  const st = ctx.getState()
  const r = K.voegPlanSamen({ sessions: st.sessions, blocks: st.blocks, templates: st.templates }, n, { vandaag: dag(), profiel: ctx.appProfiel(), overschrijfEigen: true })
  ctx.openSheet(
    `
    <form method="dialog">
      <h2>${ico('schemas')}Nieuw schema van je coach</h2>
      <p class="muted">${ctx.esc(n.naam || 'coachplan')}${w.binnen ? ` · binnen ${ctx.esc(tijdstip(w.binnen))}` : ''}</p>
      ${r.wijzigingen.length ? wijzigingLijst(r.wijzigingen) : '<p class="muted">Geen wijzigingen in je trainingen.</p>'}
      <p class="muted">Met Toepassen komt dit in je agenda, ook waar je zelf iets aanpaste of verschoof. Afgevinkte trainingen en een wissel naar fietsen wegens pijn blijven staan.</p>
      <div class="actions">
        <button type="button" class="btn" id="later">Later</button>
        <button type="button" class="btn primary" id="toepassen">Toepassen</button>
      </div>
    </form>`,
    () => {},
  )
  ctx.sheet.querySelector('#later').onclick = ctx.closeSheet
  ctx.sheet.querySelector('#toepassen').onclick = () => {
    ctx.closeSheet()
    schrijf(LS.wacht, null)
    voerDoor(n, w.etag, [], { overschrijfEigen: true })
    stuurStatus()
    tekenOpnieuw()
  }
}

/** Eén regel in een lijst van Coach: icoon, titel, uitleg, pijltje. */
const rij = ({ c, icoon, titel, sub, attr = '', klasse = '' }) =>
  `<button type="button" class="coach-rij ${klasse}" data-c="${c}" ${attr}><span class="rij-ico">${ico(icoon)}</span><span class="rij-tekst"><strong>${titel}</strong>${sub ? `<small>${sub}</small>` : ''}</span><span class="rij-pijl">${pijl()}</span></button>`
const pijl = () => ctx.pijl ?? ''

function voorstelHtml() {
  const w = wachtend()
  return w ? rij({ c: 'voorstel', icoon: 'schemas', titel: 'Nieuw schema', sub: tekst(w.naam || 'Bekijk wat er verandert'), klasse: 'coach-voorstel' }) : ''
}

function vragenHtml() {
  const v = B.openVragenVan()
  if (!v) return ''
  return rij({ c: 'vragen', icoon: 'vraag', titel: v.vragen.length === 1 ? '1 vraag van je coach' : `${v.vragen.length} vragen van je coach`, sub: tekst(v.vragen[0].tekst), attr: `data-datum="${v.datum}"`, klasse: 'coach-vragen' })
}

/** Melding onderin met een eigen knop (de gewone toast kent alleen "Ongedaan maken"). */
function melding(tekst, knop, actie) {
  document.querySelectorAll('.toast').forEach((t) => t.remove())
  const t = document.createElement('div')
  t.className = 'toast coach-toast'
  t.innerHTML = `<span>${ctx.esc(tekst)}</span><button type="button">${ctx.esc(knop)}</button>`
  t.querySelector('button').onclick = () => {
    t.remove()
    actie()
  }
  ;(ctx.sheet.open ? ctx.sheet : document.body).append(t)
  setTimeout(() => t.remove(), 8000)
}

export function openWijzigingen() {
  const p = lees(LS.plan, {}) || {}
  const w = p.wijzigingen || []
  const soort = { ...SOORT, overschreven: ['potlood', 'Aangepast (jouw versie vervangen)'], vervallen: ['min', 'Vervallen'] }
  ctx.openSheet(
    `
    <form method="dialog">
      <h2>${ico('schemas')}Wat de coach veranderde</h2>
      <p class="muted">${p.naam ? `${ctx.esc(p.naam)} · ` : ''}${p.opgehaald ? `binnen ${ctx.esc(tijdstip(p.opgehaald))}` : ''}</p>
      ${
        w.length
          ? wijzigingLijst(w, soort)
          : '<p class="muted">Geen wijzigingen in je trainingen.</p>'
      }
      ${w.some((x) => x.soort === 'behouden') ? '<p class="muted">Trainingen die je zelf aanpaste of verschoof, laat de coach staan. Hij ziet jouw versie.</p>' : ''}
      <div class="actions"><button type="button" class="btn" id="cancel">Sluiten</button></div>
    </form>`,
    () => {},
  )
  ctx.sheet.querySelector('#cancel').onclick = ctx.closeSheet
}

/** Status van coachtrainingen die veranderd is sinds de vorige keer naar de coach sturen (per dag één bestand). */
export function stuurStatus() {
  if (!actief()) return
  const verstuurd = lees(LS.status, {}) || {}
  const vandaag = dag()
  const grens = K.plusDagen(vandaag, -30)
  const perDag = new Map()
  for (const s of ctx.getState().sessions) {
    const st = K.statusVanSessie(s)
    if (!st || st.datum < grens) continue
    const sleutel = JSON.stringify(st)
    if (verstuurd[st.sessie_id] === sleutel) continue
    if (!verstuurd[st.sessie_id] && st.status === 'open') continue // nog niets gebeurd: niets te melden
    const d = st.datum < vandaag ? st.datum : vandaag
    if (!perDag.has(d)) perDag.set(d, [])
    perDag.get(d).push(st)
    verstuurd[st.sessie_id] = sleutel
  }
  if (!perDag.size) return
  for (const [datum, sessies] of perDag) for (let i = 0; i < sessies.length; i += 30) verstuur('status', { datum, sessies: sessies.slice(i, i + 30) }).catch(() => {})
  schrijf(LS.status, verstuurd)
}

// ---------- Check-ins en verkeerslicht ----------

const regels = () => ctx.getState().blocks.find((b) => b.bron === 'coach')?.coachRegels?.verkeerslicht || K.STANDAARD_REGELS

/** Verkeerslicht voor [datum] opnieuw berekenen en lokaal bij de check-in zetten. */
function herbereken(datum) {
  const l = K.verkeerslicht(alleCheckins(), regels(), { vandaag: datum })
  const v = l.kleur ? { kleur: l.kleur, reden: l.reden } : null
  bewaarCheckin({ datum, verkeerslicht: v }, { profiel: ctx.appProfiel() })
  return v
}

/** Na een training (coach/pijn.js): lokaal bewaren, licht bijwerken en naar de coach. */
export function naTraining(s, deel) {
  if (!ctx) return
  const vandaag = dag()
  const datum = s.date && s.date < vandaag ? s.date : vandaag
  const item = { sessie_id: MAG_ID.test(s.coachId || '') ? s.coachId : s.id, ...deel }
  bewaarCheckin({ datum, na_training: [item] }, { profiel: ctx.appProfiel() })
  const v = herbereken(datum)
  if (actief()) verstuur('checkin', { datum, na_training: [item], verkeerslicht: v }).catch(() => {})
  tekenOpnieuw()
}

const plekken = () => ctx.painSpots(null)
const heeftHiel = () => plekken().some((p) => p.startsWith('hiel'))

/** Coachtraining met check48 van twee dagen geleden (voor "Knie 48 uur na …?"). */
function check48Sessie() {
  if (!plekken().includes('knie')) return null
  const d = K.plusDagen(dag(), -2)
  return ctx.getState().sessions.find((s) => s.date === d && s.coachInfo?.check48 && s.coachStatus?.status !== 'overgeslagen' && MAG_ID.test(s.coachId || '')) || null
}

function nieuwConcept() {
  const o = checkinVan(dag())?.ochtend || {}
  return { pijn: { ...(o.pijn || {}) }, stijfheid: o.stijfheid_hiel ?? null, werkdag: o.werkdag ?? null, rusthartslag: o.rusthartslag ?? null, notitie: o.notitie ?? null, check48: o.check48?.knie ?? null }
}

const chips = (veld, opties, waarde) =>
  `<div class="coach-chips gelijk">${opties.map(([w, naam]) => `<button type="button" class="${waarde === w ? 'on' : ''}" aria-pressed="${waarde === w}" data-c="${veld}" data-w="${ctx.esc(w)}">${ctx.esc(naam)}</button>`).join('')}</div>`
const schaal = (veld, waarde, naam) =>
  `<div class="coach-schaal" role="group" aria-label="${ctx.esc(naam)}, 0 is geen pijn, 10 is het ergst">${Array.from({ length: 11 }, (_, i) => `<button type="button" class="${i <= 2 ? 'low' : i <= 5 ? 'mid' : 'high'} ${waarde === i ? 'on' : ''}" aria-pressed="${waarde === i}" data-c="${ctx.esc(veld)}" data-w="${i}" aria-label="${i}">${i}</button>`).join('')}</div>`

function checkinHtml() {
  const c = concept
  const gisteren = checkinVan(K.plusDagen(dag(), -1))?.ochtend
  const s48 = check48Sessie()
  return `
    <section class="card coach-checkin" aria-label="Ochtend-check-in">
      <div class="coach-kop">
        <h3>${ico('zon')}Ochtend-check-in</h3>
        ${gisteren ? '<button type="button" class="linkbtn" data-c="zelfde">Zelfde als gisteren</button>' : ''}
      </div>
      ${plekken()
        .map((p) => `<div class="coach-vraag"><span>${ctx.esc(groot(p))} <small class="muted">nu</small></span>${schaal(`pijn:${p}`, c.pijn[p], groot(p))}</div>`)
        .join('')}
      ${heeftHiel() ? `<div class="coach-vraag"><span>Ochtendstijfheid hiel</span>${chips('stijfheid', STIJF, c.stijfheid)}</div>` : ''}
      ${s48 ? `<div class="coach-vraag"><span>Knie 48 uur na ${tekst(s48.title || 'de training')}?</span>${schaal('check48', c.check48, 'Knie')}</div>` : ''}
      <details class="coach-meer" ${c.rusthartslag || c.notitie ? 'open' : ''}>
        <summary>Rusthartslag en notitie <span class="muted">(mag leeg)</span></summary>
        <label>Rusthartslag <input type="number" inputmode="numeric" min="25" max="150" name="rusthartslag" value="${c.rusthartslag ?? ''}" /></label>
        <label>Notitie <input type="text" maxlength="300" name="notitie" value="${ctx.esc(c.notitie || '')}" /></label>
      </details>
      <button type="button" class="btn primary block" data-c="opslaan">Check-in bewaren</button>
    </section>`
}

function ochtendUitConcept(el) {
  const c = concept
  const hs = Number(el.querySelector('[name=rusthartslag]')?.value)
  const s48 = check48Sessie()
  return {
    tijd: tijdNu(),
    pijn: Object.fromEntries(plekken().map((p) => [p, Number.isInteger(c.pijn[p]) ? c.pijn[p] : null])), // null = niet ingevuld, nooit 0
    stijfheid_hiel: heeftHiel() ? c.stijfheid : null,
    rusthartslag: Number.isInteger(hs) && hs >= 25 && hs <= 150 ? hs : null,
    notitie: el.querySelector('[name=notitie]')?.value.trim() || null,
    check48: s48 && Number.isInteger(c.check48) ? { sessie_id: s48.coachId, knie: c.check48 } : null,
  }
}

function bewaarOchtend(ochtend) {
  const datum = dag()
  bewaarCheckin({ datum, ochtend }, { profiel: ctx.appProfiel() })
  const v = herbereken(datum)
  if (actief()) verstuur('checkin', { datum, ochtend, verkeerslicht: v }).catch(() => {})
  concept = null
}

// ---------- Bovenaan de tab Coach: wat op je wacht, vandaag, de briefing ----------

const LICHT_ICOON = { groen: 'vink', geel: 'letop', rood: 'kruis' }

function lichtHtml(c) {
  const v = c?.verkeerslicht
  const gedaan = !!c?.ochtend?.tijd
  if (!v?.kleur && !gedaan) return ''
  const aanpassen = gedaan ? '<button type="button" class="linkbtn" data-c="aanpassen">Check-in aanpassen</button>' : ''
  if (!v?.kleur) return `<div class="coach-licht" role="status"><span class="rij-ico">${ico('vink')}</span><div><strong>Check-in gedaan</strong>${aanpassen}</div></div>`
  return `
    <div class="coach-licht ${v.kleur}" role="status">
      <span class="rij-ico">${ico(LICHT_ICOON[v.kleur] || 'letop')}</span>
      <div>
        <strong>${ctx.esc(K.VERKEERSLICHT_TEKST[v.kleur])}</strong>
        ${v.reden?.length ? `<small>${v.reden.map(ctx.esc).join(' · ')}</small>` : ''}
        ${v.kleur === 'rood' && vandaagsRuns().length ? `<button type="button" class="btn block" data-c="wissel">${ico('fietsen')}Wissel vandaag naar fietsen</button>` : ''}
        ${aanpassen}
      </div>
    </div>`
}

const vandaagsRuns = () => ctx.getState().sessions.filter((s) => s.date === dag() && s.typeId === 'hardlopen' && !s.done && !s.runLog)

/** Het advies van vandaag en de trainingen die erbij horen (zelfde regels als in de agenda). */
function vandaagHtml(ci, toonLicht) {
  const alle = ctx.getState().sessions
  const nu = alle.filter((s) => s.date === dag())
  const volgende = nu.length
    ? null
    : alle
        .filter((s) => s.date > dag() && !s.done)
        .sort((a, b) => a.date.localeCompare(b.date))[0]
  return `
    <section class="coach-dag" aria-label="Vandaag">
      <h2 class="pref-head">Vandaag</h2>
      ${toonLicht ? lichtHtml(ci) : ''}
      ${nu.length ? ctx.sessieRijen(nu) : `<p class="coach-rust muted">Geen training vandaag.${volgende ? ` Volgende: ${ctx.esc(korteDatum(volgende.date))}.` : ''}</p>${volgende ? ctx.sessieRijen([volgende]) : ''}`}
    </section>`
}

const nieuweBerichten = () => {
  const gelezen = new Set(lees(LS.gelezen, []) || [])
  return (lees(LS.berichten, {})?.berichten || []).filter((b) => !gelezen.has(b.id))
}

const berichtRij = (b, klasse = '') => rij({ c: 'bericht', icoon: 'bubbel', titel: tekst(b.titel || 'Bericht van de coach'), sub: [b.datum && ctx.esc(korteDatum(b.datum)), b.tekst && tekst(String(b.tekst).slice(0, 160))].filter(Boolean).join(' · '), attr: `data-id="${ctx.esc(b.id)}"`, klasse })

/** Een bericht lezen. Openen = gelezen; daarna staat het bij Eerdere berichten. */
function openBericht(id) {
  const b = (lees(LS.berichten, {})?.berichten || []).find((x) => String(x.id) === id)
  if (!b) return
  const schema = !!wachtend()
  ctx.openSheet(
    `
    <form method="dialog" class="coach-bericht-venster">
      <h2 tabindex="-1" class="bf-titel">${tekst(b.titel || 'Bericht van de coach')}</h2>
      ${b.datum ? `<p class="muted">${ctx.esc(korteDatum(b.datum))}</p>` : ''}
      <p class="coach-tekst">${tekst(String(b.tekst || '').slice(0, 2000))}</p>
      <div class="actions">
        <button type="button" class="btn" id="cancel">Sluiten</button>
        ${schema ? '<button type="button" class="btn primary" id="schema">Bekijk schema</button>' : ''}
      </div>
    </form>`,
    () => {},
  )
  ctx.sheet.querySelector('.bf-titel').focus({ preventScroll: true })
  ctx.sheet.querySelector('#cancel').onclick = ctx.closeSheet
  if (schema) ctx.sheet.querySelector('#schema').onclick = openVoorstel
  if (nieuweBerichten().some((x) => x.id === b.id)) markeerGelezen(b.id)
}

let vandaagEl = null

/** Stip op de Coach-tab: check-in nog open (na 04:00), of een nieuw bericht of een nieuwe briefing. */
export function stip() {
  if (!actief()) return false
  const checkinOpen = ctx.checkinAan() && tijdNu() >= '04:00' && !checkinVan(dag())?.ochtend?.tijd
  return checkinOpen || werkdagOpen() || nieuweBerichten().length > 0 || !!wachtend() || B.nieuweBriefing()
}

// ---------- Werkdag (na werk, vanaf 15:00) ----------
// Hoe zwaar je werkdag was weet je pas na werk; daarom een eigen kaartje, niet in de ochtend-check-in.
// Het gaat naar hetzelfde dagbestand (ochtend.werkdag), zodat de coach het op dezelfde plek leest.

const WERKDAG_VANAF = '15:00'
function werkdagOpen() {
  if (!ctx?.checkinAan() || tijdNu() < WERKDAG_VANAF) return false
  if (lees(LS.werkdagVrij) === dag()) return false
  return !checkinVan(dag())?.ochtend?.werkdag
}
function werkdagHtml() {
  return `
    <section class="card coach-werkdag" aria-label="Werkdag">
      <div class="coach-kop"><h3>${ico('werk')}Hoe was je werkdag?</h3><button type="button" class="linkbtn" data-c="werkdag-vrij">Vrij vandaag</button></div>
      ${chips('werkdag', WERK, null)}
    </section>`
}
function bewaarWerkdag(w) {
  if (!WERK.some(([x]) => x === w)) return
  const datum = dag()
  bewaarCheckin({ datum, ochtend: { werkdag: w } }, { profiel: ctx.appProfiel() })
  if (actief()) verstuur('checkin', { datum, ochtend: { werkdag: w } }).catch(() => {})
  ctx.showToast('Werkdag doorgegeven')
  tekenOpnieuw()
}

/** Coachblok bovenaan de tab Coach (alleen met de koppeling aan). */
export function mountVandaag(el, c) {
  ctx = c
  laadCss()
  vandaagEl = el
  const ci = checkinVan(dag())
  const tonenCheckin = ctx.checkinAan() && tijdNu() >= '04:00' && (!ci?.ochtend?.tijd || concept?.bewerken)
  if (tonenCheckin && !concept) concept = nieuwConcept()
  // De volgorde is de route: eerst je check-in (die bepaalt het advies), dan de rest wat op je wacht,
  // dan je training van vandaag, en pas daarna het leesvoer.
  const rijen = [voorstelHtml(), vragenHtml(), ...nieuweBerichten().slice(0, 3).map((b) => berichtRij(b, 'coach-bericht'))].filter(Boolean)
  const wacht = (tonenCheckin ? checkinHtml() : '') + (werkdagOpen() ? werkdagHtml() : '') + (rijen.length ? `<div class="card coach-groep">${rijen.join('')}</div>` : '')
  el.innerHTML =
    (wacht ? `<section class="coach-doen" aria-label="Wacht op jou"><h2 class="pref-head">Wacht op jou</h2>${wacht}</section>` : '') +
    vandaagHtml(ci, !tonenCheckin) +
    B.kaartHtml(ctx, undefined, { licht: ci?.verkeerslicht?.kleur })
  B.koppelKaart(el, ctx)
  // Wat je typt bewaren: het blok wordt opnieuw getekend als er intussen iets van de coach binnenkomt.
  el.oninput = (e) => {
    if (concept && (e.target.name === 'rusthartslag' || e.target.name === 'notitie')) concept[e.target.name] = e.target.value
  }
  el.onclick = (e) => klikVandaag(e, el)
  ctx.naTekenen?.()
  ctx.tabStip?.()
}

function tekenOpnieuw() {
  if (vandaagEl?.isConnected) mountVandaag(vandaagEl, ctx)
  if (meerEl?.isConnected) mountMeer(meerEl, ctx)
  ctx?.tabStip?.()
}

// Voor schermlezers: welke knop van de rij gekozen is.
const drukStand = (rij) => rij.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x.classList.contains('on')))

function klikVandaag(e, el) {
  const b = e.target.closest('[data-c]')
  if (!b || !el.contains(b)) return
  const { c: wat, w } = b.dataset
  if (wat.startsWith('pijn:') || wat === 'check48') {
    const n = Number(w)
    if (wat === 'check48') concept.check48 = concept.check48 === n ? null : n
    else concept.pijn[wat.slice(5)] = concept.pijn[wat.slice(5)] === n ? null : n
    const nu = wat === 'check48' ? concept.check48 : concept.pijn[wat.slice(5)]
    b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', Number(x.dataset.w) === nu))
    drukStand(b.parentElement)
    return
  }
  if (wat === 'werkdag') return bewaarWerkdag(w)
  if (wat === 'werkdag-vrij') {
    schrijf(LS.werkdagVrij, dag())
    return tekenOpnieuw()
  }
  if (wat === 'stijfheid') {
    concept[wat] = concept[wat] === w ? null : w
    b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.w === concept[wat]))
    drukStand(b.parentElement)
    return
  }
  if (wat === 'opslaan') {
    bewaarOchtend(ochtendUitConcept(el))
    ctx.showToast('Check-in bewaard')
    return mountVandaag(el, ctx)
  }
  if (wat === 'zelfde') {
    const g = checkinVan(K.plusDagen(dag(), -1))?.ochtend || {}
    bewaarOchtend({
      tijd: tijdNu(),
      pijn: Object.fromEntries(plekken().map((p) => [p, Number.isInteger(g.pijn?.[p]) ? g.pijn[p] : null])),
      stijfheid_hiel: heeftHiel() ? (g.stijfheid_hiel ?? null) : null,
      rusthartslag: null,
      notitie: null,
      check48: null,
    })
    ctx.showToast('Check-in bewaard: zelfde als gisteren')
    return mountVandaag(el, ctx)
  }
  if (wat === 'aanpassen') {
    concept = { ...nieuwConcept(), bewerken: true }
    return mountVandaag(el, ctx)
  }
  if (wat === 'wissel') return wisselNaarFietsen()
  if (wat === 'bericht') return openBericht(b.dataset.id)
  if (wat === 'vragen') return B.openVragen(b.dataset.datum, ctx)
  if (wat === 'voorstel') return openVoorstel()
}

/** Rood: de geplande run(s) van vandaag worden fietsen, gemarkeerd als aangepast (met Ongedaan maken). */
export function wisselNaarFietsen() {
  const st = ctx.getState()
  const runs = vandaagsRuns()
  if (!runs.length) return
  const voor = runs.map((s) => JSON.parse(JSON.stringify(s)))
  ctx.zorgVoorType({ id: 'fietsen', name: 'Fietsen', emoji: '🚴' })
  for (const s of runs) {
    s.typeId = 'fietsen'
    s.title = 'Fietsen, vlak en binnen de pijngrens'
    delete s.run
    s.coachStatus = { status: 'aangepast', reden: 'pijn', reden_tekst: 'Verkeerslicht rood: gewisseld naar fietsen' }
  }
  ctx.save()
  ctx.render()
  ctx.showToast('Vandaag fietsen in plaats van hardlopen', () => {
    for (const oud of voor) {
      const i = st.sessions.findIndex((s) => s.id === oud.id)
      if (i !== -1) st.sessions[i] = oud
    }
    ctx.save()
    ctx.render()
  })
}

function markeerGelezen(id) {
  const gelezen = lees(LS.gelezen, []) || []
  if (!gelezen.includes(id)) gelezen.push(id)
  schrijf(LS.gelezen, gelezen.slice(-200))
  if (actief() && MAG_ID.test(id)) verstuur('status', { datum: dag(), berichten_gelezen: [id] }).catch(() => {})
  tekenOpnieuw()
}

// ---------- Status van een coachtraining ----------

/** "Niet gedaan of anders?" bij een coachtraining. */
export function openStatus(s, c) {
  ctx = c
  laadCss()
  const keuze = { status: s.coachStatus?.status || 'overgeslagen', reden: s.coachStatus?.reden || null }
  ctx.openSheet(
    `
    <form method="dialog" class="coach-status">
      <h2>${ico('schemas')}${tekst(s.title || 'Training')}</h2>
      <p class="muted">Laat de coach weten wat er van deze training kwam. Afvinken doe je gewoon zoals altijd.</p>
      <div class="segmented">
        <button type="button" data-s="overgeslagen" class="${keuze.status === 'overgeslagen' ? 'on' : ''}">Overgeslagen</button>
        <button type="button" data-s="aangepast" class="${keuze.status === 'aangepast' ? 'on' : ''}">Anders gedaan</button>
      </div>
      <p><strong>Waarom?</strong></p>
      <div class="coach-chips">${K.REDENEN.map((r) => `<button type="button" data-r="${r}" class="${keuze.reden === r ? 'on' : ''}">${REDEN_NAMEN[r]}</button>`).join('')}</div>
      <label class="coach-notitie">Toelichting <span class="muted">(mag leeg)</span>
        <input type="text" name="tekst" maxlength="300" value="${ctx.esc(s.coachStatus?.reden_tekst || '')}" />
      </label>
      <div class="actions">
        ${s.coachStatus ? '<button type="button" class="btn" id="wis">Wissen</button>' : ''}
        <button type="button" class="btn" id="cancel">Annuleren</button>
        <button type="button" class="btn primary" id="opslaan">Opslaan</button>
      </div>
    </form>`,
    () => {},
  )
  const sh = ctx.sheet
  sh.querySelectorAll('[data-s]').forEach((b) => {
    b.onclick = () => {
      keuze.status = b.dataset.s
      sh.querySelectorAll('[data-s]').forEach((x) => x.classList.toggle('on', x === b))
    }
  })
  sh.querySelectorAll('[data-r]').forEach((b) => {
    b.onclick = () => {
      keuze.reden = keuze.reden === b.dataset.r ? null : b.dataset.r
      sh.querySelectorAll('[data-r]').forEach((x) => x.classList.toggle('on', x.dataset.r === keuze.reden))
    }
  })
  sh.querySelector('#cancel').onclick = ctx.closeSheet
  const klaar = () => {
    ctx.save()
    ctx.closeSheet()
    ctx.render()
  }
  sh.querySelector('#wis')?.addEventListener('click', () => {
    delete s.coachStatus
    klaar()
  })
  sh.querySelector('#opslaan').onclick = () => {
    s.coachStatus = { status: keuze.status, reden: keuze.reden, reden_tekst: sh.querySelector('[name=tekst]').value.trim() || null }
    klaar()
    ctx.showToast('Doorgegeven aan de coach')
  }
}

// ---------- Onderaan de tab Coach: terugkijken en verbinding ----------

let meerEl = null
const openVouwen = new Set()
const volgVouw = (d) => d.addEventListener('toggle', () => (d.open ? openVouwen.add(d.dataset.vouw) : openVouwen.delete(d.dataset.vouw)))

export function mountMeer(el, c) {
  ctx = c
  laadCss()
  meerEl = el
  const p = lees(LS.plan, {}) || {}
  const l = lees(LS.laatst, {}) || {}
  const n = wachtrij().length
  const gelezen = new Set(lees(LS.gelezen, []) || [])
  const oud = (lees(LS.berichten, {})?.berichten || []).filter((b) => gelezen.has(b.id)).slice(0, 30)
  const probleem = !!(l.fout || p.fout)
  const status = probleem ? 'Werkt nu niet' : n ? `${n} te versturen` : l.tijd ? tijdstip(l.tijd) : 'Nog niet opgehaald'
  const open = (naam) => (openVouwen.has(naam) ? ' open' : '')
  el.innerHTML = `
    <h2 class="pref-head">Terugkijken</h2>
    <div class="card coach-groep">
      <details class="coach-fold" data-vouw="berichten"${open('berichten')}>
        <summary><span class="rij-ico">${ico('bubbel')}</span><span class="vouw-naam">Eerdere berichten</span><span class="vouw-stand">${oud.length}</span><span class="rij-pijl">${pijl()}</span></summary>
        ${oud.length ? `<div class="vouw-lijst">${oud.map((b) => berichtRij(b)).join('')}</div>` : '<p class="muted">Nog niets. Een bericht dat je gelezen hebt, vind je hier terug.</p>'}
      </details>
      ${B.archiefHtml(ctx, undefined, { open: openVouwen.has('briefings') })}
      <details class="coach-fold coach-info" data-vouw="verbinding"${probleem || openVouwen.has('verbinding') ? ' open' : ''}>
        <summary><span class="rij-ico">${ico(probleem ? 'letop' : 'link')}</span><span class="vouw-naam">Verbinding</span><span class="vouw-stand${probleem ? ' coach-fout' : ''}">${ctx.esc(status)}</span><span class="rij-pijl">${pijl()}</span></summary>
        ${l.fout ? `<p class="coach-fout">${ctx.esc(l.fout)}</p>` : ''}
        ${p.fout ? `<p class="coach-fout">Het plan kon niet gelezen worden: ${ctx.esc(p.fout)}. Het vorige plan blijft staan.</p>` : ''}
        <p>Laatst opgehaald: <strong>${l.tijd ? ctx.esc(tijdstip(l.tijd)) : 'nog niet'}</strong></p>
        <p>Plan: <strong>${p.versie ? tekst(p.naam || 'coachplan') : 'nog geen plan van de coach'}</strong>${p.versie ? ` <span class="muted">van ${ctx.esc(Number.isFinite(Date.parse(p.versie)) ? tijdstip(Date.parse(p.versie)) : String(p.versie))}</span>` : ''}</p>
        <p>Nog te versturen: <strong>${n}</strong>${n ? ' <span class="muted">(gaat vanzelf zodra het kan)</span>' : ''}</p>
        <button type="button" class="btn block" data-c="nu">Nu ophalen</button>
        ${p.wijzigingen?.length ? '<button type="button" class="btn block" data-c="wijzigingen">Laatste wijzigingen in je schema</button>' : ''}
      </details>
    </div>`
  // Open blijven staan als het blok opnieuw getekend wordt (toggle borrelt niet, dus per stuk).
  el.querySelectorAll('[data-vouw]').forEach(volgVouw)
  B.koppelArchief(el, ctx)
  el.onclick = async (e) => {
    const b = e.target.closest('[data-c]')
    if (!b) return
    if (b.dataset.c === 'bericht') return openBericht(b.dataset.id)
    if (b.dataset.c === 'wijzigingen') return openWijzigingen()
    if (b.dataset.c === 'nu') {
      b.disabled = true
      b.textContent = 'Bezig…'
      nuProberen()
      await ophalen()
      tekenOpnieuw()
      const f = (lees(LS.laatst, {}) || {}).fout
      if (!f && document.querySelector('.coach-toast')) return // de coachmelding (nieuw schema) laten staan
      ctx.showToast(f ? `Ophalen lukte niet. ${f}` : 'Opgehaald')
    }
  }
}
