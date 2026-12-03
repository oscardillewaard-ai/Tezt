// Coachbriefing: de dagelijkse briefing van de coach (coach/<profiel>/briefing/YYYY-MM-DD.json in healthbridge-data).
// Kaart bovenaan vandaag, tik → de hele briefing. Vragen beantwoord je met één tik (POST /coach/antwoord).
// renderBriefing() is puur (tekst erin, HTML eruit) en getest in tests/coach/briefing.test.mjs:
// onbekende velden en sectietypes worden genegeerd, ontbrekende velden overgeslagen, nooit een fout.

import { amsDatum, plusDagen } from './kern.js'
import { LS, lees, schrijf } from './opslag.js'
import { haalBriefing, verstuur } from './sync.js'

const BEWAAR_DAGEN = 30
const ARCHIEF_DAGEN = 14
const MAG_ID = /^[\p{L}\p{N}_.:-]{1,80}$/u
// Wat de ochtend-check-in al vraagt, stelt de briefing niet nog eens (afspraak met de coach; dit is de vangrail).
const AL_IN_CHECKIN = /^(pijn|knie|hiel)(\b|[-_])/i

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

function sectieHtml(s, esc) {
  if (!isObj(s)) return ''
  const titel = tekstVan(s.titel, 120)
  const kop = titel ? `<h3>${esc(titel)}</h3>` : ''
  if (s.type === 'tekst' || (!s.type && s.tekst)) return tekstVan(s.tekst) ? `<section class="bf-sectie">${kop}<p class="coach-tekst">${esc(tekstVan(s.tekst))}</p></section>` : ''
  if (s.type === 'lijst') {
    const items = (Array.isArray(s.items) ? s.items : []).map((x) => (isObj(x) ? tekstVan(x.tekst ?? x.titel, 500) : tekstVan(x, 500))).filter(Boolean)
    return items.length ? `<section class="bf-sectie">${kop}<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>` : ''
  }
  if (s.type === 'tabel') {
    const kol = (Array.isArray(s.kolommen) ? s.kolommen : []).map((k) => tekstVan(k, 60))
    const rijen = (Array.isArray(s.rijen) ? s.rijen : []).slice(0, 60).map((r) => (Array.isArray(r) ? r : isObj(r) ? kol.map((k) => r[k]) : [r]).map((c) => tekstVan(c, 200)))
    if (!rijen.length) return ''
    const n = Math.max(kol.length, ...rijen.map((r) => r.length))
    const vul = (r) => Array.from({ length: n }, (_, i) => r[i] ?? '')
    return `<section class="bf-sectie">${kop}<div class="bf-tabel-wrap"><table class="bf-tabel">${kol.length ? `<thead><tr>${vul(kol).map((k) => `<th>${esc(k)}</th>`).join('')}</tr></thead>` : ''}<tbody>${rijen.map((r) => `<tr>${vul(r).map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`
  }
  return '' // onbekend sectietype: overslaan
}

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

function voedingHtml(v, esc) {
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
  const tips = (Array.isArray(v.tips) ? v.tips : []).map((t) => tekstVan(t, 300)).filter(Boolean)
  if (tips.length) blokken.push(`<h4>Tips</h4><ul>${tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`)
  return blokken.length ? `<section class="bf-sectie bf-voeding"><h3>🍽️ Voeding</h3>${blokken.join('')}</section>` : ''
}

function herstelHtml(h, esc) {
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
  return `<section class="bf-sectie"><h3>💤 Herstel</h3>${tegels.length ? `<div class="detail-stats">${tegels.map(([w, e]) => `<div><strong>${esc(w)}</strong><span>${esc(e)}</span></div>`).join('')}</div>` : ''}${sig.length ? `<ul>${sig.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}</section>`
}

/** Vragen die getoond worden (geldige id, niet wat de check-in al vraagt). */
export const tonenVragen = (b) => (Array.isArray(b?.vragen) ? b.vragen : []).filter((q) => isObj(q) && MAG_ID.test(q.id || '') && tekstVan(q.tekst) && !AL_IN_CHECKIN.test(q.id)).slice(0, 10)

function vragenHtml(b, datum, esc, gegeven) {
  const vragen = tonenVragen(b)
  if (!vragen.length) return ''
  return `<section class="bf-sectie bf-vragen"><h3>❓ Vragen van de coach</h3>${vragen
    .map((q) => {
      const a = gegeven[`${datum}|${q.id}`] || {}
      const opties = (Array.isArray(q.opties) ? q.opties : []).map((o) => tekstVan(o, 60)).filter(Boolean).slice(0, 8)
      return `<div class="bf-vraag" data-vraag="${esc(q.id)}">
        <p>${esc(tekstVan(q.tekst, 300))}${a.antwoord || a.tekst ? ' <span class="bf-klaar">✓</span>' : ''}</p>
        ${opties.length ? `<div class="coach-chips">${opties.map((o) => `<button type="button" data-optie="${esc(o)}" class="${a.antwoord === o ? 'on' : ''}">${esc(o)}</button>`).join('')}</div>` : ''}
        ${q.vrij || !opties.length ? `<div class="bf-vrij"><input type="text" maxlength="300" placeholder="Kort antwoord (mag leeg)" value="${esc(a.tekst || '')}" /><button type="button" class="btn" data-stuur>Stuur</button></div>` : ''}
      </div>`
    })
    .join('')}</section>`
}

/**
 * De hele briefing als HTML. [esc] maakt tekst veilig. Gooit nooit: bij iets onverwachts een korte melding.
 * @param {object} b de briefing   @param {object} o { esc, datum, antwoorden }
 */
export function renderBriefing(b, { esc, datum = b?.datum, antwoorden: gegeven = {} } = {}) {
  try {
    if (!isObj(b)) return '<p class="muted">Deze briefing kan niet gelezen worden.</p>'
    const kop = tekstVan(b.kop, 300)
    const modus = tekstVan(b.modus, 20)
    const delen = [
      `<p class="muted">${modus && modus !== 'dag' ? `${esc(modus.charAt(0).toUpperCase() + modus.slice(1))}briefing · ` : ''}${datum ? esc(datum) : ''}${tekstVan(b.gemaakt) ? ` · ${esc(tekstVan(b.gemaakt).slice(11, 16))}` : ''}</p>`,
      kop ? `<p class="bf-kop">${esc(kop)}</p>` : '',
      ...(Array.isArray(b.secties) ? b.secties.slice(0, 30).map((s) => sectieHtml(s, esc)) : []),
      voedingHtml(b.voeding, esc),
      herstelHtml(b.herstel, esc),
      vragenHtml(b, datum, esc, gegeven),
    ]
    return delen.filter(Boolean).join('')
  } catch {
    return '<p class="muted">Deze briefing kan niet helemaal getoond worden.</p>'
  }
}

/** Is er een recente briefing die nog niet geopend is? (stip op de Coach-tab) */
export function nieuweBriefing(vandaag = amsDatum()) {
  const n = nieuwste(vandaag)
  return !!n && !isGezien(n.datum, n.briefing)
}

/** Kaart bovenaan vandaag (leeg als er geen recente briefing is). */
export function kaartHtml(ctx, vandaag = amsDatum()) {
  const n = nieuwste(vandaag)
  if (!n) return ''
  const { datum, briefing: b } = n
  const nieuw = !isGezien(datum, b)
  const open = tonenVragen(b).filter((q) => !antwoorden()[`${datum}|${q.id}`]).length
  return `
    <button type="button" class="card coach-briefing-kaart" data-briefing="${datum}">
      <span class="coach-kop"><strong>📰 Coachbriefing${datum === vandaag ? '' : ` <span class="muted">· ${ctx.esc(datum)}</span>`}</strong>${nieuw ? '<span class="coach-badge">Nieuw</span>' : ''}</span>
      ${tekstVan(b.kop, 300) ? `<span class="bf-kop">${ctx.esc(tekstVan(b.kop, 300))}</span>` : ''}
      <span class="muted">${open ? `${open} ${open === 1 ? 'vraag' : 'vragen'} voor jou · ` : ''}Tik om te lezen ›</span>
    </button>`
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
      <h2>📰 Coachbriefing</h2>
      ${renderBriefing(b, { esc: ctx.esc, datum, antwoorden: antwoorden() })}
      <div class="actions"><button type="button" class="btn" id="cancel">Sluiten</button></div>
    </form>`,
    () => {},
  )
  const sh = ctx.sheet
  sh.querySelector('#cancel').onclick = () => {
    ctx.closeSheet()
    ctx.render()
  }
  sh.querySelectorAll('.bf-vraag').forEach((v) => {
    const id = v.dataset.vraag
    const stuur = (antwoord) => {
      const tekst = v.querySelector('.bf-vrij input')?.value.trim() || null
      if (!antwoord && !tekst) return
      beantwoord(datum, id, { antwoord, tekst })
      v.querySelectorAll('[data-optie]').forEach((x) => x.classList.toggle('on', x.dataset.optie === antwoord))
      const p = v.querySelector('p')
      if (!p.querySelector('.bf-klaar')) p.insertAdjacentHTML('beforeend', ' <span class="bf-klaar">✓</span>')
      ctx.showToast('Antwoord gaat naar de coach ✓')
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

// ---------- Archief (Meer → Coach) ----------

export function archiefHtml(ctx, vandaag = amsDatum()) {
  const alle = alleBriefings()
  const grens = plusDagen(vandaag, -(ARCHIEF_DAGEN - 1))
  const dagen = Object.keys(alle)
    .filter((d) => d >= grens && d <= vandaag)
    .sort()
    .reverse()
  return `
    <section class="card coach-archief">
      <h2>Briefings <span class="muted">(laatste ${ARCHIEF_DAGEN} dagen)</span></h2>
      ${
        dagen.length
          ? `<ul class="coach-lijst">${dagen.map((d) => `<li><button type="button" class="linkbtn" data-briefing="${d}">${ctx.esc(d)}</button>${tekstVan(alle[d]?.kop, 300) ? ` <span class="muted">· ${ctx.esc(tekstVan(alle[d].kop, 300))}</span>` : ''}</li>`).join('')}</ul>`
          : '<p class="muted">Nog geen briefings op dit apparaat.</p>'
      }
      ${dagen.length < ARCHIEF_DAGEN ? '<button type="button" class="btn block" data-archief-halen>Ontbrekende dagen ophalen</button>' : ''}
    </section>`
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
    ctx.showToast(n < 0 ? 'Ophalen lukte niet. Probeer het later nog eens.' : n ? `${n} briefing${n === 1 ? '' : 's'} opgehaald ✓` : 'Er waren geen andere briefings.')
    knop.closest('.coach-archief').outerHTML = archiefHtml(ctx)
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
