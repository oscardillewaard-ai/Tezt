// Coachbriefing: de dagelijkse briefing van de coach (coach/<profiel>/briefing/YYYY-MM-DD.json in healthbridge-data).
// Kaart bovenaan vandaag, tik → de hele briefing. Vragen beantwoord je met één tik (POST /coach/antwoord).
// renderBriefing() is puur (tekst erin, HTML eruit) en getest in tests/coach/briefing.test.mjs:
// onbekende velden en sectietypes worden genegeerd, ontbrekende velden overgeslagen, nooit een fout.

import { amsDatum, plusDagen } from './kern.js'
import { LS, lees, schrijf } from './opslag.js'
import { haalBriefing, verstuur } from './sync.js'
import { coachTekst } from './iconen.js'

const BEWAAR_DAGEN = 30
const ARCHIEF_DAGEN = 14
const MAG_ID = /^[\p{L}\p{N}_.:-]{1,80}$/u
// Wat de ochtend-check-in al vraagt, stelt de briefing niet nog eens (afspraak met de coach; dit is de vangrail).
const AL_IN_CHECKIN = /^(pijn|knie|hiel)(\b|[-_])/i

const dagNaam = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00`).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' }) : String(d))
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o)
const tekstVan = (v, max = 2000) => (v === null || v === undefined ? '' : typeof v === 'object' ? '' : String(v).slice(0, max))
const getal = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const nl = (n, d = 0) => n.toLocaleString('nl-NL', { maximumFractionDigits: d })

// ---------- Lokaal bewaren ----------

export const alleBriefings = () => {
  const b = lees(LS.briefings, {})
  return isObj(b) ? b : {}
}
const sleutel = (datum, b) => `${datum}|${tekstVan(b?.gemaakt, 40)}`

/** Briefing lokaal bewaren; ouder dan 30 dagen wordt opgeruimd. Geeft true als hij nieuw of anders is. */
export function bewaar(datum, briefing, vandaag = amsDatum()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum || '') || !isObj(briefing)) return false
  const alle = alleBriefings()
  const nieuw = JSON.stringify(alle[datum]) !== JSON.stringify(briefing)
  alle[datum] = briefing
  const grens = plusDagen(vandaag, -BEWAAR_DAGEN)
  for (const d of Object.keys(alle)) if (d < grens) delete alle[d]
  schrijf(LS.briefings, alle)
  return nieuw
}

/** De nieuwste briefing van de laatste dagen (voor de kaart), of null. */
export function nieuwste(vandaag = amsDatum()) {
  const alle = alleBriefings()
  const datum = Object.keys(alle)
    .filter((d) => d <= vandaag && d >= plusDagen(vandaag, -2))
    .sort()
    .pop()
  return datum ? { datum, briefing: alle[datum] } : null
}

const isGezien = (datum, b) => lees(LS.briefingGezien) === sleutel(datum, b)
const antwoorden = () => {
  const a = lees(LS.antwoorden, {})
  return isObj(a) ? a : {}
}

// ---------- Weergave (puur) ----------

// esc = veilige tekst (ook in attributen); t = veilige tekst met iconen in plaats van emoji (alleen als inhoud).
function sectieHtml(s, esc, t) {
  if (!isObj(s)) return ''
  const titel = tekstVan(s.titel, 120)
  const kop = titel ? `<h3>${t(titel)}</h3>` : ''
  if (s.type === 'tekst' || (!s.type && s.tekst)) return tekstVan(s.tekst) ? `<section class="bf-sectie">${kop}<p class="coach-tekst">${t(tekstVan(s.tekst))}</p></section>` : ''
  if (s.type === 'lijst') {
    const items = (Array.isArray(s.items) ? s.items : []).map((x) => (isObj(x) ? tekstVan(x.tekst ?? x.titel, 500) : tekstVan(x, 500))).filter(Boolean)
    return items.length ? `<section class="bf-sectie">${kop}<ul>${items.map((x) => `<li>${t(x)}</li>`).join('')}</ul></section>` : ''
  }
  if (s.type === 'tabel') {
    const kol = (Array.isArray(s.kolommen) ? s.kolommen : []).map((k) => tekstVan(k, 60))
    const rijen = (Array.isArray(s.rijen) ? s.rijen : []).slice(0, 60).map((r) => (Array.isArray(r) ? r : isObj(r) ? kol.map((k) => r[k]) : [r]).map((c) => tekstVan(c, 200)))
    if (!rijen.length) return ''
    const n = Math.max(kol.length, ...rijen.map((r) => r.length))
    const vul = (r) => Array.from({ length: n }, (_, i) => r[i] ?? '')
    const isGetal = (c) => /^[\s~±≈<>≤≥+\-–]*\d[\d.,\s]*(%|km|hm|kg|min|u|uur|kcal|g|bpm)?$/i.test(c)
    return `<section class="bf-sectie">${kop}<div class="bf-tabel-wrap"><table class="bf-tabel">${kol.length ? `<thead><tr>${vul(kol).map((k) => `<th>${t(k)}</th>`).join('')}</tr></thead>` : ''}<tbody>${rijen.map((r) => `<tr>${vul(r).map((c) => `<td${isGetal(c) ? ' class="getal"' : ''}>${t(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`
  }
  if (s.type === 'balken') return balkenHtml(s, kop, esc, t)
  return '' // onbekend sectietype: overslaan
}

/** Sectie "balken": kolommen-grafiek, bijv. km per week. items: [{ label, waarde, doel?, markeer? }] of [label, waarde]. */
export function balkenItems(s) {
  return (Array.isArray(s?.items) ? s.items : [])
    .map((x) => (Array.isArray(x) ? { label: x[0], waarde: x[1], doel: x[2] } : isObj(x) ? x : null))
    .filter((x) => x && getal(x.waarde) !== null && tekstVan(x.label, 30))
    .slice(0, 16)
}
function balkenHtml(s, kop, esc, t) {
  const items = balkenItems(s)
  if (!items.length) return ''
  const e = tekstVan(s.eenheid, 12)
  const max = Math.max(...items.map((x) => Math.max(x.waarde, getal(x.doel) ?? 0)), 0) || 1
  const kol = items
    .map((x) => {
      const h = Math.max(2, Math.round((x.waarde / max) * 100))
      const doel = getal(x.doel)
      return `<div class="bf-kolom${x.markeer ? ' markeer' : ''}${x.gepland ? ' gepland' : ''}">
        <span class="bf-kolom-getal">${nl(x.waarde, 1)}</span>
        <span class="bf-kolom-baan">${doel !== null ? `<span class="bf-kolom-doel" style="bottom:${Math.round((doel / max) * 100)}%" title="doel ${nl(doel, 1)}"></span>` : ''}<span class="bf-kolom-vul" style="height:${h}%"></span></span>
        <span class="bf-kolom-label">${esc(tekstVan(x.label, 30))}</span>
      </div>`
    })
    .join('')
  const voet = tekstVan(s.tekst, 400)
  return `<section class="bf-sectie">${kop}<div class="bf-kolommen" role="img" aria-label="${esc(tekstVan(s.titel, 120) || 'grafiek')}">${kol}</div>${e ? `<p class="bf-kolom-eenheid">${esc(e)}${items.some((x) => getal(x.doel) !== null) ? ' · streepje = doel' : ''}</p>` : ''}${voet ? `<p class="coach-tekst">${t(voet)}</p>` : ''}</section>`
}

// Verkeerslicht vooraan de kop (🟢/🟡/🔴): als gekleurd label tonen.
const LICHT = { '🟢': ['groen', 'Groen'], '🟡': ['geel', 'Geel'], '🔴': ['rood', 'Rood'] }
export function kopDelen(kop) {
  const m = String(kop || '').match(/^\s*(🟢|🟡|🔴)\s*/u)
  return m ? { licht: LICHT[m[1]], tekst: kop.slice(m[0].length) } : { licht: null, tekst: String(kop || '') }
}
const lichtPil = (l) => (l ? `<span class="bf-licht ${l[0]}">${l[1]}</span>` : '')

export const MACROS = [
  ['kcal', 'Energie', 'kcal'],
  ['eiwit_g', 'Eiwit', 'g'],
  ['kh_g', 'Koolhydraten', 'g'],
  ['vet_g', 'Vet', 'g'],
  ['vezels_g', 'Vezels', 'g'],
]

/** Breedte van een balk (procent van het doel, afgekapt op 130 zodat te veel nog zichtbaar is). */
export const balkProcent = (waarde, doel) => (getal(waarde) === null || !getal(doel) || doel <= 0 ? null : Math.max(0, Math.min(130, Math.round((waarde / doel) * 100))))

function balk(label, waarde, doel, eenheid) {
  const p = balkProcent(waarde, doel)
  if (p === null) return ''
  return `<div class="bf-balk"><span class="bf-balk-naam">${label}</span><span class="bf-balk-baan"><span class="bf-balk-vul ${p > 110 ? 'boven' : p < 90 ? 'onder' : 'goed'}" style="width:${(p / 1.3).toFixed(1)}%"></span><span class="bf-balk-doel" style="left:${(100 / 1.3).toFixed(1)}%"></span></span><span class="bf-balk-getal">${nl(waarde)} / ${nl(doel)} ${eenheid}</span></div>`
}

export const MICRO_STATUS = {
  ok: ['ok', 'ok'],
  laag: ['laag', 'laag'],
  onbekend: ['onbekend', 'onbekend'],
  'boven grens': ['boven', 'boven grens'],
  boven_grens: ['boven', 'boven grens'],
  hoog: ['boven', 'boven grens'],
}
/** Statuskleur en tekst van een micro; onbekende status → grijs "onbekend". */
export const microStatus = (s) => MICRO_STATUS[String(s ?? '').toLowerCase()] || MICRO_STATUS.onbekend

function microsHtml(lijst, esc) {
  const rijen = (Array.isArray(lijst) ? lijst : []).filter((m) => isObj(m) && tekstVan(m.stof, 40)).slice(0, 40)
  if (!rijen.length) return ''
  return `<table class="bf-tabel bf-micros"><thead><tr><th>Stof</th><th>Inname</th><th>Status</th><th>Bron</th></tr></thead><tbody>${rijen
    .map((m) => {
      const e = tekstVan(m.eenheid, 10)
      const min = getal(m.min)
      const max = getal(m.max)
      const waarde = getal(m.waarde) ?? getal(m.inname)
      const inname = waarde !== null ? nl(waarde, 1) : min !== null && max !== null ? `${nl(min, 1)}–${nl(max, 1)}` : min !== null ? `≥ ${nl(min, 1)}` : max !== null ? `≤ ${nl(max, 1)}` : '?'
      const ref = getal(m.referentie) !== null ? `<small class="muted">ref. ${nl(m.referentie, 1)} ${esc(e)}</small>` : ''
      const [klasse, naam] = microStatus(m.status)
      const bron = m.bron === 'gemeten' ? 'gemeten' : m.bron === 'geschat' ? 'geschat' : ''
      const zeker = tekstVan(m.zekerheid, 20)
      return `<tr><td>${esc(tekstVan(m.stof, 40))}</td><td>${esc(inname)} ${esc(e)}${ref}</td><td><span class="bf-status ${klasse}">${naam}</span></td><td>${bron ? `<span class="bf-bron ${bron}">${bron}</span>` : ''}${zeker ? `<small class="muted">${esc(zeker)}</small>` : ''}</td></tr>`
    })
    .join('')}</tbody></table>`
}

function voedingHtml(v, esc, t, ico) {
  if (!isObj(v)) return ''
  const doel = isObj(v.doel) ? v.doel : {}
  const g = isObj(v.gisteren) ? v.gisteren : {}
  const w = isObj(v.week) ? v.week : {}
  const blokken = []
  const balken = (bron) =>
    MACROS.map(([k, naam, e]) => balk(naam, getal(bron[k]), getal(doel[k]), e))
      .filter(Boolean)
      .join('')
  const bg = balken(g)
  if (bg) blokken.push(`<h4>Gisteren${g.volledig === false ? ' <span class="muted">(niet alles gelogd)</span>' : ''}</h4>${bg}`)
  const bw = balken(w)
  if (bw) blokken.push(`<h4>Weekgemiddelde${getal(w.dagen_volledig) !== null ? ` <span class="muted">(${nl(w.dagen_volledig)} dagen volledig)</span>` : ''}</h4>${bw}`)
  const mi = microsHtml(v.micros, esc)
  if (mi) blokken.push(`<h4>Micro's</h4>${mi}`)
  const tips = (Array.isArray(v.tips) ? v.tips : []).map((x) => tekstVan(x, 300)).filter(Boolean)
  if (tips.length) blokken.push(`<h4>Tips</h4><ul>${tips.map((x) => `<li>${t(x)}</li>`).join('')}</ul>`)
  return blokken.length ? `<section class="bf-sectie bf-voeding"><h3>${ico('voeding')}Voeding</h3>${blokken.join('')}</section>` : ''
}

function herstelHtml(h, esc, t, ico) {
  if (!isObj(h)) return ''
  const slaap = getal(h.slaap_min)
  const tegels = [
    getal(h.gewicht_7d) !== null && [nl(h.gewicht_7d, 1), 'kg (7 dagen)'],
    getal(h.rusthartslag) !== null && [nl(h.rusthartslag), 'rusthartslag'],
    getal(h.hrv) !== null && [nl(h.hrv), 'HRV'],
    slaap !== null && [`${Math.floor(slaap / 60)}u${String(Math.round(slaap % 60)).padStart(2, '0')}`, 'slaap'],
  ].filter(Boolean)
  const sig = (Array.isArray(h.signalen) ? h.signalen : []).map((s) => tekstVan(s, 200)).filter(Boolean)
  if (!tegels.length && !sig.length) return ''
  return `<section class="bf-sectie"><h3>${ico('maan')}Herstel</h3>${tegels.length ? `<div class="detail-stats">${tegels.map(([w, e]) => `<div><strong>${esc(w)}</strong><span>${esc(e)}</span></div>`).join('')}</div>` : ''}${sig.length ? `<ul>${sig.map((s) => `<li>${t(s)}</li>`).join('')}</ul>` : ''}</section>`
}

/** Vragen die getoond worden (geldige id, niet wat de check-in al vraagt). */
export const tonenVragen = (b) => (Array.isArray(b?.vragen) ? b.vragen : []).filter((q) => isObj(q) && MAG_ID.test(q.id || '') && tekstVan(q.tekst) && !AL_IN_CHECKIN.test(q.id)).slice(0, 10)

function vragenHtml(b, datum, esc, t, ico, gegeven, { kop = true } = {}) {
  const vragen = tonenVragen(b)
  if (!vragen.length) return ''
  return `<section class="bf-sectie bf-vragen">${kop ? `<h3>${ico('vraag')}Vragen van de coach</h3>` : ''}${vragen
    .map((q) => {
      const a = gegeven[`${datum}|${q.id}`] || {}
      const opties = (Array.isArray(q.opties) ? q.opties : []).map((o) => tekstVan(o, 60)).filter(Boolean).slice(0, 8)
      return `<div class="bf-vraag" data-vraag="${esc(q.id)}">
        <p>${t(tekstVan(q.tekst, 300))}${a.antwoord || a.tekst ? klaarHtml(ico) : ''}</p>
        ${opties.length ? `<div class="coach-chips">${opties.map((o) => `<button type="button" data-optie="${esc(o)}" class="${a.antwoord === o ? 'on' : ''}" aria-pressed="${a.antwoord === o}">${t(o)}</button>`).join('')}</div>` : ''}
        ${q.vrij || !opties.length ? `<div class="bf-vrij"><input type="text" maxlength="300" aria-label="Kort antwoord" placeholder="${opties.length ? 'Toelichting (mag leeg)' : 'Kort antwoord'}" value="${esc(a.tekst || '')}" /><button type="button" class="btn" data-stuur>Stuur</button></div>` : ''}
      </div>`
    })
    .join('')}</section>`
}

/**
 * De hele briefing als HTML. [esc] maakt tekst veilig. Gooit nooit: bij iets onverwachts een korte melding.
 * @param {object} b de briefing   @param {object} o { esc, datum, antwoorden, tekst, icoon }
 */
export function renderBriefing(b, { esc, datum = b?.datum, antwoorden: gegeven = {}, tekst: t = esc, icoon: ico = () => '' } = {}) {
  try {
    if (!isObj(b)) return '<p class="muted">Deze briefing kan niet gelezen worden.</p>'
    const kop = tekstVan(b.kop, 300)
    const modus = tekstVan(b.modus, 20)
    const delen = [
      `<p class="muted">${modus && modus !== 'dag' ? `${esc(modus.charAt(0).toUpperCase() + modus.slice(1))}briefing · ` : ''}${datum ? esc(dagNaam(datum)) : ''}${tekstVan(b.gemaakt) ? ` · ${esc(tekstVan(b.gemaakt).slice(11, 16))}` : ''}</p>`,
      kop ? (({ licht, tekst }) => `<p class="bf-kop bf-kop-groot">${lichtPil(licht)} ${t(tekst)}</p>`)(kopDelen(kop)) : '',
      ...(Array.isArray(b.secties) ? b.secties.slice(0, 30).map((s) => sectieHtml(s, esc, t)) : []),
      voedingHtml(b.voeding, esc, t, ico),
      herstelHtml(b.herstel, esc, t, ico),
      vragenHtml(b, datum, esc, t, ico, gegeven),
    ]
    return delen.filter(Boolean).join('')
  } catch {
    return '<p class="muted">Deze briefing kan niet helemaal getoond worden.</p>'
  }
}

const klaarHtml = (ico) => ` <span class="bf-klaar" role="img" aria-label="beantwoord">${ico('vink')}</span>`

/** Is er een recente briefing die nog niet geopend is? (stip op de Coach-tab) */
export function nieuweBriefing(vandaag = amsDatum()) {
  const n = nieuwste(vandaag)
  return !!n && !isGezien(n.datum, n.briefing)
}

/** Kerngetallen voor de kaart: [waarde, uitleg, klasse]. Alleen wat er is (null = niet gemeten = niet tonen). */
export function kaartTegels(b) {
  const v = isObj(b?.voeding) ? b.voeding : {}
  const g = isObj(v.gisteren) ? v.gisteren : {}
  const d = isObj(v.doel) ? v.doel : {}
  const w = isObj(v.week) ? v.week : {}
  const h = isObj(b?.herstel) ? b.herstel : {}
  const uit = []
  if (getal(g.kcal) !== null) uit.push([`${nl(g.kcal)}${getal(d.kcal) ? ` / ${nl(d.kcal)}` : ''}`, `kcal gisteren${g.volledig === false ? ' (onvolledig)' : ''}`, g.volledig === false ? 'vaag' : ''])
  if (getal(w.eiwit_g) !== null) uit.push([`${nl(w.eiwit_g)}${getal(d.eiwit_g) ? ` / ${nl(d.eiwit_g)}` : ''} g`, 'eiwit (week)', getal(d.eiwit_g) && w.eiwit_g < d.eiwit_g * 0.9 ? 'laag' : ''])
  if (getal(h.gewicht_7d) !== null) uit.push([`${nl(h.gewicht_7d, 1)} kg`, 'gewicht 7 d', ''])
  if (getal(h.rusthartslag) !== null) uit.push([nl(h.rusthartslag), 'rusthartslag', ''])
  if (getal(h.hrv) !== null) uit.push([nl(h.hrv), 'HRV', ''])
  if (getal(h.slaap_min) !== null) uit.push([`${Math.floor(h.slaap_min / 60)}u${String(Math.round(h.slaap_min % 60)).padStart(2, '0')}`, 'slaap', ''])
  return uit.slice(0, 4)
}

/**
 * Kaart op de tab Coach (leeg als er geen recente briefing is). [licht] = kleur van je eigen check-in:
 * die staat al bij Vandaag, dus het label van de coach komt er alleen bij als het iets anders zegt.
 */
export function kaartHtml(ctx, vandaag = amsDatum(), { licht: eigenLicht = null } = {}) {
  const n = nieuwste(vandaag)
  if (!n) return ''
  const t = coachTekst(ctx)
  const { datum, briefing: b } = n
  const nieuw = !isGezien(datum, b)
  const { licht, tekst } = kopDelen(tekstVan(b.kop, 300))
  const tegels = kaartTegels(b)
  const grafiek = (Array.isArray(b.secties) ? b.secties : []).find((s) => isObj(s) && s.type === 'balken' && balkenItems(s).length)
  const mini = grafiek
    ? (() => {
        const items = balkenItems(grafiek).slice(-6)
        const max = Math.max(...items.map((x) => x.waarde), 0) || 1
        const e = tekstVan(grafiek.eenheid, 12)
        return `<span class="kaart-grafiek"><span class="kaart-klein">${t(tekstVan(grafiek.titel, 40))}${e ? ` (${ctx.esc(e)})` : ''}</span><span class="kaart-staven">${items.map((x) => `<span class="kaart-kolom"><span class="kaart-getal">${nl(x.waarde, 1)}</span><span class="kaart-baan"><span class="kaart-staaf${x.gepland ? ' gepland' : ''}" style="height:${Math.max(4, Math.round((x.waarde / max) * 100))}%"></span></span><span class="kaart-klein">${ctx.esc(tekstVan(x.label, 30))}</span></span>`).join('')}</span></span>`
      })()
    : ''
  return `
    <section class="coach-lezen" aria-label="Briefing">
      <h2 class="pref-head">Briefing${datum === vandaag ? '' : ` van ${ctx.esc(dagNaam(datum))}`}</h2>
      <button type="button" class="card coach-briefing-kaart" data-briefing="${datum}">
        ${tekst || nieuw ? `<span class="bf-kop">${licht && licht[0] !== eigenLicht ? `${lichtPil(licht)} ` : ''}${t(tekst)}${nieuw ? ' <span class="coach-badge">Nieuw</span>' : ''}</span>` : ''}
        ${tegels.length ? `<span class="kaart-tegels">${tegels.map(([w, e, k]) => `<span class="kaart-tegel ${k || ''}"><strong>${ctx.esc(w)}</strong><small>${ctx.esc(e)}</small></span>`).join('')}</span>` : ''}
        ${mini}
        <span class="kaart-lees"><span>Lees de briefing</span><span class="rij-pijl">${ctx.pijl ?? ''}</span></span>
      </button>
    </section>`
}

export function koppelKaart(el, ctx) {
  el.querySelector('[data-briefing]')?.addEventListener('click', (e) => {
    e.stopPropagation()
    openBriefing(e.currentTarget.dataset.briefing, ctx)
  })
}

/** Volledige briefing in een venster; markeert hem als gezien. */
export function openBriefing(datum, ctx) {
  const b = alleBriefings()[datum]
  if (!b) return
  schrijf(LS.briefingGezien, sleutel(datum, b))
  ctx.openSheet(
    `
    <form method="dialog" class="coach-briefing">
      <h2 class="bf-titel" tabindex="-1">${ctx.icoon?.('krant') ?? ''}Coachbriefing</h2>
      ${renderBriefing(b, { esc: ctx.esc, datum, antwoorden: antwoorden(), tekst: coachTekst(ctx), icoon: ctx.icoon })}
      <div class="actions"><button type="button" class="btn" id="cancel">Sluiten</button></div>
    </form>`,
    () => {},
  )
  const sh = ctx.sheet
  // Begin bovenaan (anders springt de focus naar het eerste antwoordknopje onderaan).
  sh.querySelector('.bf-titel')?.focus({ preventScroll: true })
  sh.scrollTop = 0
  sh.querySelector('#cancel').onclick = () => {
    ctx.closeSheet()
  }
  // Hoe het venster ook dichtgaat (knop, terugknop): de tab Coach bijwerken.
  sh.addEventListener('close', () => ctx.render(), { once: true })
  koppelVragen(sh, datum, ctx)
}

/** De vragen die nog open staan van de nieuwste briefing: { datum, vragen }, of null. */
export function openVragenVan(vandaag = amsDatum()) {
  const n = nieuwste(vandaag)
  const vragen = n ? tonenVragen(n.briefing).filter((q) => !antwoorden()[`${n.datum}|${q.id}`]) : []
  return vragen.length ? { datum: n.datum, vragen } : null
}

/** Alleen de vragen, zonder de hele briefing ervoor. */
export function openVragen(datum, ctx) {
  const b = alleBriefings()[datum]
  if (!b) return
  ctx.openSheet(
    `
    <form method="dialog" class="coach-briefing">
      <h2 class="bf-titel" tabindex="-1">Vragen van je coach</h2>
      ${vragenHtml(b, datum, ctx.esc, coachTekst(ctx), ctx.icoon, antwoorden(), { kop: false })}
      <div class="actions"><button type="button" class="btn" id="cancel">Sluiten</button></div>
    </form>`,
    () => {},
  )
  const sh = ctx.sheet
  sh.querySelector('.bf-titel')?.focus({ preventScroll: true })
  sh.scrollTop = 0
  sh.querySelector('#cancel').onclick = ctx.closeSheet
  sh.addEventListener('close', () => ctx.render(), { once: true })
  koppelVragen(sh, datum, ctx)
}

function koppelVragen(sh, datum, ctx) {
  sh.querySelectorAll('.bf-vraag').forEach((v) => {
    const id = v.dataset.vraag
    const stuur = (antwoord) => {
      const tekst = v.querySelector('.bf-vrij input')?.value.trim() || null
      if (!antwoord && !tekst) return
      beantwoord(datum, id, { antwoord, tekst })
      v.querySelectorAll('[data-optie]').forEach((x) => {
        x.classList.toggle('on', x.dataset.optie === antwoord)
        x.setAttribute('aria-pressed', x.dataset.optie === antwoord)
      })
      const p = v.querySelector('p')
      if (!p.querySelector('.bf-klaar')) p.insertAdjacentHTML('beforeend', klaarHtml(ctx.icoon))
      ctx.showToast('Antwoord gaat naar de coach')
    }
    v.querySelectorAll('[data-optie]').forEach((x) => (x.onclick = () => stuur(x.dataset.optie)))
    v.querySelector('[data-stuur]')?.addEventListener('click', () => stuur(antwoorden()[`${datum}|${id}`]?.antwoord || null))
  })
}

/** Antwoord lokaal bewaren en (via de wachtrij) naar de coach. */
export function beantwoord(datum, vraagId, { antwoord = null, tekst = null }) {
  const a = antwoorden()
  a[`${datum}|${vraagId}`] = { antwoord, tekst }
  const grens = plusDagen(amsDatum(), -BEWAAR_DAGEN)
  for (const k of Object.keys(a)) if (k.slice(0, 10) < grens) delete a[k]
  schrijf(LS.antwoorden, a)
  return verstuur('antwoord', { datum, vraag_id: vraagId, antwoord: antwoord ? antwoord.slice(0, 120) : null, tekst }).catch(() => {})
}

// ---------- Archief (onderaan de tab Coach) ----------

export function archiefHtml(ctx, vandaag = amsDatum(), { open = false } = {}) {
  const alle = alleBriefings()
  const grens = plusDagen(vandaag, -(ARCHIEF_DAGEN - 1))
  const dagen = Object.keys(alle)
    .filter((d) => d >= grens && d <= vandaag)
    .sort()
    .reverse()
  return `
    <details class="coach-fold coach-archief" data-vouw="briefings"${open ? ' open' : ''}>
      <summary><span class="rij-ico">${ctx.icoon?.('krant') ?? ''}</span><span class="vouw-naam">Eerdere briefings</span><span class="vouw-stand">${dagen.length}</span><span class="rij-pijl">${ctx.pijl ?? ''}</span></summary>
      ${
        dagen.length
          ? `<div class="vouw-lijst">${dagen
              .map((d) => {
                const { licht, tekst } = kopDelen(tekstVan(alle[d]?.kop, 300))
                return `<button type="button" class="coach-rij" data-briefing="${d}"><span class="rij-tekst"><strong>${ctx.esc(dagNaam(d))}${licht ? ` ${lichtPil(licht)}` : ''}</strong>${tekst ? `<small>${coachTekst(ctx)(tekst)}</small>` : ''}</span><span class="rij-pijl">${ctx.pijl ?? ''}</span></button>`
              })
              .join('')}</div>`
          : '<p class="muted">Nog geen briefings op dit apparaat.</p>'
      }
      ${dagen.length < ARCHIEF_DAGEN ? '<button type="button" class="btn block" data-archief-halen>Ontbrekende dagen ophalen</button>' : ''}
    </details>`
}

export function koppelArchief(el, ctx) {
  el.querySelectorAll('.coach-archief [data-briefing]').forEach((b) =>
    b.addEventListener('click', (e) => {
      e.stopPropagation()
      openBriefing(b.dataset.briefing, ctx)
    }),
  )
  el.querySelector('[data-archief-halen]')?.addEventListener('click', async (e) => {
    e.stopPropagation()
    const knop = e.currentTarget
    knop.disabled = true
    knop.textContent = 'Bezig…'
    const n = await haalOntbrekende().catch(() => -1)
    ctx.showToast(n < 0 ? 'Ophalen lukte niet. Probeer het later nog eens.' : n ? `${n} briefing${n === 1 ? '' : 's'} opgehaald` : 'Er waren geen andere briefings.')
    knop.closest('.coach-archief').outerHTML = archiefHtml(ctx, undefined, { open: true })
    koppelArchief(el, ctx)
  })
}

/** Briefings van de laatste 14 dagen die hier nog niet staan ophalen. Geeft het aantal nieuwe. */
export async function haalOntbrekende(vandaag = amsDatum()) {
  const alle = alleBriefings()
  let n = 0
  for (let i = 0; i < ARCHIEF_DAGEN; i++) {
    const d = plusDagen(vandaag, -i)
    if (alle[d]) continue
    const b = await haalBriefing(d)
    if (b && bewaar(d, b, vandaag)) n++
  }
  return n
}
