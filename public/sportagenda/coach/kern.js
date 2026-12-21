// Coachkoppeling van Tarapp: rekenkern zonder DOM of netwerk.
// Gebruikt door de app (coach/*.js) én de Worker (proxy/voeding/coach.js), getest in tests/coach/.
//
//   plan.json (coach) ──normaliseerPlan──▶ sessies ──voegPlanSamen──▶ state.sessions / state.blocks
//   check-in, status, antwoord (app) ──valideer…──▶ Worker ──voeg…Samen──▶ healthbridge-data
//
// Afspraken (zoals in healthbridge-data): null = niet ingevuld, nooit 0. Datums en tijden in Europe/Amsterdam.

export const SCHEMA = {
  plan: 'tarapp-coach-plan/1',
  checkin: 'tarapp-checkin/1',
  status: 'tarapp-status/1',
  berichten: 'tarapp-berichten/1',
  briefing: 'tarapp-briefing/1',
  antwoord: 'tarapp-antwoord/1',
}

export const PROFIELEN = ['oscar', 'tara']
export const DATUM_RE = /^\d{4}-\d{2}-\d{2}$/
const ID_RE = /^[\p{L}\p{N}_.:-]{1,80}$/u
const PLEK_RE = /^[\p{L}][\p{L} -]{0,29}$/u

// ---------- Tijd (Europe/Amsterdam) ----------

const AMS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Amsterdam',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
  timeZoneName: 'shortOffset',
})

function amsDelen(ms) {
  const d = Object.fromEntries(AMS.formatToParts(new Date(ms)).map((p) => [p.type, p.value]))
  const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(d.timeZoneName || '')
  const offset = m ? `${m[1]}${m[2].padStart(2, '0')}:${m[3] || '00'}` : '+00:00'
  return { ...d, offset }
}

/** Datum (YYYY-MM-DD) in Amsterdam. */
export const amsDatum = (ms = Date.now()) => {
  const d = amsDelen(ms)
  return `${d.year}-${d.month}-${d.day}`
}
/** Tijdstip als ISO-tekst met de Amsterdamse offset, bijv. 2027-01-14T19:40:00+01:00. */
export const amsIso = (ms = Date.now()) => {
  const d = amsDelen(ms)
  return `${d.year}-${d.month}-${d.day}T${d.hour}:${d.minute}:${d.second}${d.offset}`
}
/** Uur:minuut in Amsterdam. */
export const amsTijd = (ms = Date.now()) => {
  const d = amsDelen(ms)
  return `${d.hour}:${d.minute}`
}

export function plusDagen(datum, n) {
  const [y, m, d] = datum.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return t.toISOString().slice(0, 10)
}
const isDatum = (v) => typeof v === 'string' && DATUM_RE.test(v) && plusDagen(v, 0) === v
/** Maandag van de week van [datum]. */
export function maandag(datum) {
  const [y, m, d] = datum.split('-').map(Number)
  const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
  return plusDagen(datum, -dow)
}

// ---------- Soorten training ----------

/** Soort in het coachplan → activiteit in Tarapp. null = geen agenda-item (rustdag). */
export const COACH_TYPES = {
  gym: 'gym',
  rust: null,
  run: 'hardlopen',
  long: 'hardlopen',
  luhrs: 'hardlopen', // = Skiberg
  skiberg: 'hardlopen',
  afdaal: 'hardlopen',
  woonwerk: 'hardlopen',
  klim: 'klimmen',
  race: 'wedstrijd',
  thuis: 'thuis',
  fiets: 'fietsen',
  wandel: 'wandelen',
}
export const COACH_TYPE_NAMEN = {
  gym: 'Gym',
  run: 'Rustig lopen',
  long: 'Long run',
  luhrs: 'Skiberg',
  skiberg: 'Skiberg',
  afdaal: 'Afdalen',
  woonwerk: 'Woon-werk',
  klim: 'Klimmen',
  race: 'Wedstrijd',
  thuis: 'Thuistraining',
  fiets: 'Fietsen',
  wandel: 'Wandelen',
  overig: 'Training',
}
/** Activiteiten die Tarapp misschien nog niet kent (naast de standaardlijst). */
export const COACH_EXTRA_TYPES = [
  { id: 'thuis', name: 'Thuistraining', emoji: '🏠' },
  { id: 'wedstrijd', name: 'Wedstrijd', emoji: '🏁' },
  { id: 'overig', name: 'Overig', emoji: '⭐' },
]

/** Soort uit het plan naar { coachType, typeId }. Onbekend wordt 'overig' (met een waarschuwing), nooit een fout. */
export function typeVan(type, waarschuw = () => {}) {
  const t = String(type ?? '').trim().toLowerCase()
  if (Object.hasOwn(COACH_TYPES, t)) return { coachType: t === 'skiberg' ? 'luhrs' : t, typeId: COACH_TYPES[t] }
  waarschuw(`Coachplan: onbekende soort "${type}", wordt "overig".`)
  return { coachType: 'overig', typeId: 'overig' }
}

// ---------- Plan normaliseren ----------

const tekst = (v, max = 500) => (v === null || v === undefined ? '' : String(v).trim().slice(0, max))
const capFirst = (v) => (v ? v.charAt(0).toUpperCase() + v.slice(1) : v)
const getal = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null)

function detailsTekst(d) {
  if (!d) return ''
  if (typeof d === 'string') return tekst(d, 2000)
  if (Array.isArray(d))
    return d
      .map((x) => (typeof x === 'string' ? x : x && typeof x === 'object' ? [x.titel || x.naam, x.omvang || x.duur, x.tekst || x.notitie].map((y) => tekst(y, 300)).filter(Boolean).join(' · ') : ''))
      .filter(Boolean)
      .join('\n')
      .slice(0, 2000)
  return ''
}

function hrTekst(h) {
  if (!h || typeof h !== 'object') return ''
  const min = getal(h.min)
  const max = getal(h.max)
  if (min !== null && max !== null) return `HR ${min}–${max}`
  if (max !== null) return `HR ≤${max}`
  if (min !== null) return `HR ≥${min}`
  return ''
}

// ---------- Schema's in het plan (kracht, klimmen) ----------

/** "2 × 12–15 p.b." -> 2 sets van "12–15 p.b."; "3 × 20 s" en "10 min" -> seconden. Zelfde schrijfwijze als een trainingsblok-JSON. */
export function setsVan(str) {
  const s = tekst(str, 60)
  const m = /^(\d+)\s*[×x]\s*(.+)$/i.exec(s)
  const rest = (m ? m[2] : s).trim()
  const sets = m ? Math.min(20, Math.max(1, Number(m[1]))) : 1
  const t = /^(\d+(?:[.,]\d+)?)\s*(s|sec|min)$/i.exec(rest)
  if (t) return { sets, reps: String(Math.round(Number(t[1].replace(',', '.')) * (/min/i.test(t[2]) ? 60 : 1))), unit: 'sec' }
  return { sets, reps: rest, unit: 'reps' }
}

const SCHEMA_PREFIX = 'ct_'
const isCoachSchemaId = (id) => String(id || '').startsWith(SCHEMA_PREFIX)
/** Vaste id per schema, zodat twee apparaten hetzelfde maken (account-sync). */
export const coachSchemaId = (profiel, sleutel) => `${SCHEMA_PREFIX}${profiel || 'eigen'}_${sleutel}`

/** plan.kracht ({ sleutel: { naam, noot, oefeningen: [{ oefening, sets, toelichting, kopje, superset }] } }) naar een lijst. */
function schemasVan(kracht, waarschuw) {
  if (!kracht || typeof kracht !== 'object' || Array.isArray(kracht)) return []
  const uit = []
  for (const [sleutel, k] of Object.entries(kracht)) {
    if (!ID_RE.test(sleutel) || !Array.isArray(k?.oefeningen)) {
      waarschuw(`Coachplan: schema "${tekst(sleutel, 40)}" is niet te lezen en overgeslagen.`)
      continue
    }
    const exercises = k.oefeningen
      .filter((x) => tekst(x?.oefening, 80))
      .map((x, i) => ({ name: tekst(x.oefening, 80), ...setsVan(x.sets), superset: i > 0 && x.superset === true, info: tekst(x.toelichting, 300), section: tekst(x.kopje, 60) }))
    if (exercises.length) uit.push({ sleutel, naam: tekst(k.naam, 80) || sleutel, noot: tekst(k.noot, 500), exercises })
  }
  return uit
}

/**
 * De schema's van het plan samenvoegen met die in Tarapp. Alleen een schema dat de coach echt veranderde wordt
 * vervangen (je ingevulde gewichten per oefening blijven); eigen schema's worden nooit aangeraakt.
 */
function voegSchemasSamen(templates, plan, { profiel, blokId, sessions }) {
  const nieuw = new Map((plan.schemas || []).map((k) => [coachSchemaId(profiel, k.sleutel), k]))
  const inGebruik = new Set(sessions.map((s) => s.templateId))
  const gewijzigd = []
  const uit = []
  const maak = (id, k, oud) => ({
    id,
    name: k.naam,
    note: k.noot,
    blockId: blokId,
    bron: 'coach',
    coachBasis: JSON.stringify(k),
    exercises: k.exercises.map((e, i) => ({ id: `${id}_${i}`, ...e, weight: oud?.exercises?.find((o) => o.name === e.name)?.weight || '' })),
  })
  for (const t of templates) {
    if (t.bron !== 'coach' || !isCoachSchemaId(t.id)) uit.push(t)
    else if (nieuw.has(t.id)) {
      const k = nieuw.get(t.id)
      if (t.coachBasis === JSON.stringify(k)) uit.push(t)
      else {
        uit.push(maak(t.id, k, t))
        gewijzigd.push({ id: t.id, naam: k.naam })
      }
      nieuw.delete(t.id)
    } else if (inGebruik.has(t.id)) uit.push(t)
  }
  for (const [id, k] of nieuw) uit.push(maak(id, k))
  return { templates: uit, gewijzigd }
}

/** Is dit iets wat op een (coach)plan lijkt? */
export const isPlan = (o) => !!o && typeof o === 'object' && Array.isArray(o.weken) && o.weken.some((w) => Array.isArray(w?.dagen))

/**
 * Plan uit healthbridge-data naar een vaste vorm. Gooit alleen als het echt geen plan is.
 * Elke sessie krijgt een stabiele coachId (het `id` uit het plan, anders datum-soort-volgnummer).
 */
export function normaliseerPlan(plan, { waarschuw = () => {} } = {}) {
  if (!isPlan(plan)) throw new Error('Dit is geen coachplan (er staan geen weken met dagen in).')
  const schemas = schemasVan(plan.kracht, waarschuw)
  const schemaSleutels = new Set(schemas.map((k) => k.sleutel))
  const sessies = []
  const ids = new Set()
  const volg = new Map()
  const weken = []
  plan.weken.forEach((w, wi) => {
    const code = tekst(w?.code, 20) || `W${wi + 1}`
    const datums = []
    for (const dag of Array.isArray(w?.dagen) ? w.dagen : []) {
      if (!dag || typeof dag !== 'object') continue
      if (!isDatum(dag.datum)) {
        waarschuw(`Coachplan: dag zonder geldige datum in week ${code} overgeslagen.`)
        continue
      }
      datums.push(dag.datum)
      const items = Array.isArray(dag.sessies) ? dag.sessies.filter((x) => x && typeof x === 'object') : [dag]
      for (const it of items) {
        const { coachType, typeId } = typeVan(it.type ?? (/km/.test(tekst(it.omvang)) ? 'run' : 'overig'), waarschuw)
        if (typeId === null) continue // rustdag
        const sleutel = `${dag.datum}-${coachType}`
        const n = (volg.get(sleutel) || 0) + 1
        volg.set(sleutel, n)
        let coachId = ID_RE.test(String(it.id ?? '')) ? String(it.id) : `${sleutel}-${n}`
        if (ids.has(coachId)) {
          waarschuw(`Coachplan: id "${coachId}" komt twee keer voor; de tweede krijgt een volgnummer.`)
          let k = 2
          while (ids.has(`${coachId}-${k}`)) k++
          coachId = `${coachId}-${k}`
        }
        ids.add(coachId)
        const schema = tekst(it.schema, 80)
        if (schema && !schemaSleutels.has(schema)) waarschuw(`Coachplan: schema "${schema}" bij ${coachId} bestaat niet.`)
        const omvang = tekst(it.omvang, 80)
        const min = /(\d+)\s*min\b/i.exec(omvang)
        const km = /(\d+(?:[.,]\d+)?)\s*km\b/i.exec(omvang)
        sessies.push({
          coachId,
          schema: schemaSleutels.has(schema) ? schema : '',
          datum: dag.datum,
          week: code,
          coachType,
          typeId,
          titel: capFirst(tekst(it.sessie, 120)) || COACH_TYPE_NAMEN[coachType] || 'Training',
          omvang,
          duurMin: min ? Number(min[1]) : null,
          afstandKm: km ? Number(km[1].replace(',', '.')) : null,
          notitie: tekst(it.notitie),
          details: detailsTekst(it.details),
          doelHr: it.doel_hr && typeof it.doel_hr === 'object' ? { min: getal(it.doel_hr.min), max: getal(it.doel_hr.max) } : null,
          rpe: getal(it.rpe),
          check48: it.check48 === true,
          tijd: /^\d{2}:\d{2}$/.test(String(it.tijd || '')) ? it.tijd : '',
        })
      }
    }
    datums.sort()
    weken.push({
      code,
      periode: tekst(w?.periode, 80),
      km: getal(w?.km) || 0,
      hm: getal(w?.hm) || 0,
      descent: 0,
      wandelKm: getal(w?.wandel_km) || 0,
      start: datums.length ? maandag(datums[0]) : '',
    })
  })
  const plekken = Array.isArray(plan.pijnplekken) ? plan.pijnplekken.map((p) => tekst(p, 30).toLowerCase()).filter((p) => PLEK_RE.test(p)) : []
  return {
    versie: tekst(plan.versie, 40),
    profiel: PROFIELEN.includes(plan.profiel) ? plan.profiel : null,
    naam: tekst(plan.naam, 120) || 'Coachplan',
    periode: tekst(plan.periode, 120),
    pijnplekken: plekken.length ? [...new Set(plekken)] : null,
    zones: geldigeZones(plan.zones),
    regels: plan.regels && typeof plan.regels === 'object' ? plan.regels : {},
    weken,
    schemas,
    sessies,
  }
}

function geldigeZones(z) {
  if (!z || typeof z !== 'object') return null
  const out = {}
  for (const k of ['Z1', 'Z2', 'Z3', 'Z4', 'Z5']) {
    const v = z[k]
    if (!Array.isArray(v) || v.length !== 2 || !v.every((x) => Number.isFinite(x) && x >= 0 && x <= 250) || v[0] > v[1]) return null
    out[k] = [v[0], v[1]]
  }
  return out
}

/** Nieuwere versie? Versies zijn ISO-tijdstempels (of andere oplopende tekst); vergelijk als tijd waar het kan. */
export function isNieuwer(versie, vorige) {
  if (!versie) return false
  if (!vorige) return true
  const a = Date.parse(versie)
  const b = Date.parse(vorige)
  if (Number.isFinite(a) && Number.isFinite(b)) return a > b
  return String(versie) > String(vorige)
}

// ---------- Samenvoegen in Tarapp ----------

/** De velden van een Tarapp-training die de coach bepaalt. */
export function coachVelden(n) {
  const note = [n.omvang, hrTekst(n.doelHr), n.rpe !== null && n.rpe !== undefined ? `RPE ${n.rpe}` : '', n.notitie].filter(Boolean).join(' · ')
  return { typeId: n.typeId, title: n.titel, date: n.datum, time: n.tijd || '', duration: n.duurMin ?? '', note }
}
const VELDEN = ['typeId', 'title', 'date', 'time', 'duration', 'note']
const basisVan = (s) => Object.fromEntries(VELDEN.map((k) => [k, s[k] ?? '']))
const zelfdeVelden = (a, b) => VELDEN.every((k) => String(a?.[k] ?? '') === String(b?.[k] ?? ''))

/** Heeft de gebruiker deze coachtraining zelf aangepast of verschoven? */
export const doorGebruikerAangepast = (s) => !!s?.coachBasis && (s.aangepast === true || !zelfdeVelden(s, s.coachBasis))
const isGeschiedenis = (s) => !!(s.done || s.log || s.runLog)

/** Leesbare regels voor de blokweergave (die verwacht een lijst teksten). */
export function regelsTekst(regels) {
  const v = regels?.verkeerslicht
  if (!v || typeof v !== 'object') return []
  const uit = []
  for (const [plek, r] of Object.entries(v)) {
    if (!r || typeof r !== 'object') continue
    const d = []
    if (r.groen_tijdens_max !== undefined) d.push(`groen ≤${r.groen_tijdens_max} tijdens`)
    if (r.groen_ochtend_max !== undefined) d.push(`≤${r.groen_ochtend_max} 's ochtends`)
    if (r.geel_ochtend_boven_basis !== undefined) d.push(`geel 's ochtends +${r.geel_ochtend_boven_basis} boven de basis`)
    if (r.rood_tijdens_min !== undefined) d.push(`rood ≥${r.rood_tijdens_min} tijdens`)
    if (r.rood_ochtend_boven_basis !== undefined) d.push(`rood 's ochtends +${r.rood_ochtend_boven_basis} boven de basis`)
    if (r.basis_dagen !== undefined) d.push(`basis = mediaan van ${r.basis_dagen} ochtenden`)
    if (d.length) uit.push(`${capFirst(plek)}: ${d.join(', ')}`)
  }
  if (v.rood_bij_mank) uit.push('Mank gelopen of moeten stoppen: rood')
  return uit
}

/**
 * Een (nieuwe versie van een) plan samenvoegen met de trainingen in Tarapp.
 * - nieuw: erbij (vanaf de maandag van deze week; oudere sessies uit het plan worden overgeslagen);
 * - gewijzigd: bijwerken, behalve als de gebruiker hem zelf aanpaste/verschoof of hij al gedaan is;
 * - niet meer in het plan: weg, alleen als hij vandaag of later is, niet afgevinkt en niet zelf aangepast;
 * - eigen trainingen van de gebruiker (zonder bron 'coach') worden nooit aangeraakt.
 * Met overschrijfEigen (de gebruiker gaf akkoord op het nieuwe plan) wint de coach ook bij trainingen die de
 * gebruiker zelf aanpaste of verschoof. Afgevinkte trainingen en een rood-wissel wegens pijn blijven altijd staan.
 * Schema's uit plan.kracht worden eigen Tarapp-schema's; een sessie met `schema` wordt eraan gekoppeld, tenzij je
 * zelf al een ander schema bij die training koos.
 * Geeft nieuwe lijsten terug (de invoer blijft ongewijzigd) en een telling voor de melding.
 * Id's zijn vast (c_<coachId>, coachplan_<profiel>), zodat twee apparaten van dezelfde persoon hetzelfde maken.
 */
export const coachSessieId = (coachId) => `c_${coachId}`
export const coachBlokId = (profiel) => `coachplan_${profiel || 'eigen'}`

/** Door het verkeerslicht (rood, pijn) gewisseld: nooit overschrijven, ook niet met akkoord. */
const pijnWissel = (s) => s?.coachStatus?.status === 'aangepast' && s.coachStatus.reden === 'pijn'
const eigenBeschermd = (s, overschrijfEigen) => doorGebruikerAangepast(s) && (!overschrijfEigen || pijnWissel(s))

export function voegPlanSamen({ sessions = [], blocks = [], templates = [] }, plan, { vandaag, profiel = plan.profiel, overschrijfEigen = false } = {}) {
  const vanaf = maandag(vandaag)
  const oudBlok = blocks.find((b) => b.bron === 'coach' && (!profiel || !b.profiel || b.profiel === profiel))
  const blok = {
    ...(oudBlok || { id: coachBlokId(profiel), templateIds: [] }),
    bron: 'coach',
    profiel: profiel || null,
    naam: plan.naam,
    periode: plan.periode,
    versie: plan.versie,
    race: oudBlok?.race || null,
    weeks: plan.weken.map(({ code, periode, km, hm, descent, start }) => ({ code, periode, km, hm, descent, start })),
    painSpot: plan.pijnplekken?.[0] || oudBlok?.painSpot || null,
    pijnplekken: plan.pijnplekken || oudBlok?.pijnplekken || null,
    zones: plan.zones || oudBlok?.zones || null,
    coachRegels: plan.regels || {},
    regels: regelsTekst(plan.regels),
    templateIds: (plan.schemas || []).map((k) => coachSchemaId(profiel, k.sleutel)),
  }
  const telling = { nieuw: 0, aangepast: 0, vervallen: 0, behouden: 0, overschreven: 0 }
  const wijzigingen = []
  const inPlan = new Set(plan.sessies.map((n) => n.coachId))
  const bestaand = new Map(sessions.filter((s) => s.bron === 'coach' && s.coachId).map((s) => [s.coachId, s]))
  const uit = []
  for (const s of sessions) {
    if (s.bron !== 'coach' || !s.coachId) {
      uit.push(s)
      continue
    }
    if (inPlan.has(s.coachId)) {
      uit.push(s) // wordt hieronder eventueel vervangen door een bijgewerkte kopie
      continue
    }
    const magWeg = !isGeschiedenis(s) && s.date >= vandaag && !eigenBeschermd(s, overschrijfEigen)
    if (magWeg) {
      telling.vervallen++
      wijzigingen.push({ soort: 'vervallen', titel: s.title, datum: s.date, eigen: doorGebruikerAangepast(s) || undefined })
    } else uit.push(s)
  }
  // Alleen een leeg schema of een schema van de coach wordt (weer) gezet; een eigen keuze blijft.
  const schemaVoor = (n, s) => (s?.templateId && !isCoachSchemaId(s.templateId) ? s.templateId : n.schema ? coachSchemaId(profiel, n.schema) : '')
  for (const n of plan.sessies) {
    const velden = coachVelden(n)
    const info = { coachType: n.coachType, details: n.details || null, doelHr: n.doelHr, rpe: n.rpe, check48: n.check48, afstandKm: n.afstandKm }
    const s = bestaand.get(n.coachId)
    if (!s) {
      if (n.datum < vanaf) continue
      // Vaste id (uit coachId): haalt een tweede apparaat hetzelfde plan op, dan geeft de account-sync geen dubbele trainingen.
      uit.push({ id: coachSessieId(n.coachId), ...velden, templateId: schemaVoor(n), done: false, blockId: blok.id, blockWeek: n.week, bron: 'coach', coachId: n.coachId, coachBasis: basisVan(velden), coachInfo: info })
      telling.nieuw++
      wijzigingen.push({ soort: 'nieuw', titel: velden.title, datum: velden.date })
      continue
    }
    const i = uit.indexOf(s)
    if (overschrijfEigen && doorGebruikerAangepast(s) && !isGeschiedenis(s) && !pijnWissel(s)) {
      const { aangepast: _weg, ...rest } = s
      uit[i] = { ...rest, ...velden, templateId: schemaVoor(n, s), blockId: blok.id, blockWeek: n.week, coachBasis: basisVan(velden), coachInfo: info }
      telling.overschreven++
      wijzigingen.push({ soort: 'overschreven', titel: velden.title, datum: velden.date, was: s.date !== velden.date ? s.date : undefined })
      continue
    }
    if (doorGebruikerAangepast(s)) {
      uit[i] = { ...s, aangepast: true, templateId: isGeschiedenis(s) ? s.templateId || '' : schemaVoor(n, s), blockId: blok.id, coachInfo: info }
      telling.behouden++
      if (!zelfdeVelden(velden, s.coachBasis)) wijzigingen.push({ soort: 'behouden', titel: s.title, datum: s.date })
      continue
    }
    if (isGeschiedenis(s)) {
      uit[i] = { ...s, blockId: blok.id }
      continue
    }
    const templateId = schemaVoor(n, s)
    if (!zelfdeVelden(velden, s) || templateId !== (s.templateId || '')) {
      uit[i] = { ...s, ...velden, templateId, blockId: blok.id, blockWeek: n.week, coachBasis: basisVan(velden), coachInfo: info }
      telling.aangepast++
      wijzigingen.push({ soort: 'aangepast', titel: velden.title, datum: velden.date, was: s.date !== velden.date ? s.date : undefined })
    } else uit[i] = { ...s, blockId: blok.id, blockWeek: n.week, coachInfo: info }
  }
  // Meer trainingen op een dag: de volgorde van het plan aanhouden (bijv. eerst klimmen, dan kracht).
  const plek = new Map(plan.sessies.map((n, i) => [n.coachId, i]))
  const vanPlan = (s) => s.bron === 'coach' && plek.has(s.coachId)
  const opVolgorde = uit.filter(vanPlan).sort((a, b) => plek.get(a.coachId) - plek.get(b.coachId))
  uit.forEach((s, i) => vanPlan(s) && (uit[i] = null))
  for (let i = 0, k = 0; i < uit.length; i++) if (uit[i] === null) uit[i] = opVolgorde[k++]
  const nieuweBlokken = oudBlok ? blocks.map((b) => (b === oudBlok ? blok : b)) : [...blocks, blok]
  const sch = voegSchemasSamen(templates, plan, { profiel, blokId: blok.id, sessions: uit })
  for (const g of sch.gewijzigd) {
    const eerste = uit.filter((s) => s.templateId === g.id && s.date >= vandaag && !isGeschiedenis(s)).sort((a, b) => (a.date < b.date ? -1 : 1))[0]
    if (!eerste) continue
    telling.aangepast++
    wijzigingen.push({ soort: 'aangepast', titel: `Schema: ${g.naam}`, datum: eerste.date })
  }
  return { sessions: uit, blocks: nieuweBlokken, templates: sch.templates, blok, telling, wijzigingen }
}

/** "3 nieuw · 2 aangepast · 1 vervallen" (alleen wat er is). */
export function tellingTekst(t) {
  return [t.nieuw ? `${t.nieuw} nieuw` : '', t.aangepast || t.overschreven ? `${(t.aangepast || 0) + (t.overschreven || 0)} aangepast` : '', t.vervallen ? `${t.vervallen} vervallen` : ''].filter(Boolean).join(' · ')
}

// ---------- Verkeerslicht ----------

export const STANDAARD_REGELS = {
  knie: { groen_tijdens_max: 2, groen_ochtend_max: 1, rood_tijdens_min: 4, geel_ochtend_hoger_dan_gisteren: true },
  hiel: { groen_tijdens_max: 3, geel_ochtend_boven_basis: 1, rood_ochtend_boven_basis: 3, basis_dagen: 7, rood_stijgend_dagen: 3, basis_min_metingen: 3 },
  rood_bij_mank: true,
}
const ERG = { groen: 0, geel: 1, rood: 2 }

const mediaan = (a) => {
  const s = [...a].sort((x, y) => x - y)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const pijnVan = (c, plek) => {
  const v = c?.ochtend?.pijn?.[plek]
  return Number.isFinite(v) ? v : null
}

/** Regels voor één plek: eigen regel > regel voor de soort ("hiel" voor "hiel links") > standaard. */
function regelVoor(plek, regels) {
  const soort = plek.split(' ')[0]
  const v = regels && typeof regels === 'object' ? regels : {}
  const eigen = { ...(v[soort] || {}), ...(v[plek] || {}) }
  const basisStijl = soort === 'hiel' || eigen.basis_dagen !== undefined || eigen.geel_ochtend_boven_basis !== undefined
  return { basisStijl, ...(basisStijl ? STANDAARD_REGELS.hiel : STANDAARD_REGELS.knie), ...eigen }
}

/**
 * Groen / geel / rood uit de check-ins. [checkins]: lijst (of object per datum) van dagbestanden zoals in
 * healthbridge-data (`ochtend.pijn`, `na_training[].pijn_tijdens`, `.mank`). [regels] = plan.regels.verkeerslicht.
 * Gekeken wordt naar de ochtend van [vandaag] en de trainingen van vandaag en gisteren.
 * Geeft { kleur: 'groen'|'geel'|'rood'|null, reden: [...], perPlek: { plek: kleur } }; null = niets om te beoordelen.
 */
export function verkeerslicht(checkins, regels = STANDAARD_REGELS, { vandaag } = {}) {
  const lijst = (Array.isArray(checkins) ? checkins : Object.values(checkins || {})).filter((c) => c && isDatum(c.datum)).sort((a, b) => a.datum.localeCompare(b.datum))
  if (!lijst.length) return { kleur: null, reden: [], perPlek: {} }
  const dag = vandaag || lijst[lijst.length - 1].datum
  const per = new Map(lijst.map((c) => [c.datum, c]))
  const nu = per.get(dag)
  const gisteren = per.get(plusDagen(dag, -1))
  const trainingen = [...(gisteren?.na_training || []), ...(nu?.na_training || [])].filter((t) => t && typeof t === 'object')
  const plekken = new Set()
  for (const c of [nu, gisteren]) for (const k of Object.keys(c?.ochtend?.pijn || {})) plekken.add(k)
  for (const t of trainingen) for (const k of Object.keys(t.pijn_tijdens || {})) plekken.add(k)

  const uitslag = { kleur: null, reden: [], perPlek: {} }
  const meld = (kleur, reden) => {
    if (uitslag.kleur === null || ERG[kleur] > ERG[uitslag.kleur]) {
      uitslag.kleur = kleur
      uitslag.reden = []
    }
    if (reden && kleur === uitslag.kleur) uitslag.reden.push(reden)
  }

  const v = regels && typeof regels === 'object' ? regels : {}
  if ((v.rood_bij_mank ?? true) && trainingen.some((t) => t.mank === true)) meld('rood', 'mank gelopen of moeten stoppen')

  for (const plek of [...plekken].sort()) {
    const r = regelVoor(plek, v)
    const tijdensWaarden = trainingen.map((t) => t.pijn_tijdens?.[plek]).filter(Number.isFinite)
    const tijdens = tijdensWaarden.length ? Math.max(...tijdensWaarden) : null
    const ochtend = pijnVan(nu, plek)
    if (tijdens === null && ochtend === null) continue
    const signalen = [] // [kleur, reden]
    if (tijdens !== null) {
      if (r.rood_tijdens_min !== undefined && tijdens >= r.rood_tijdens_min) signalen.push(['rood', `${plek} ${tijdens} tijdens de training`])
      else if (r.groen_tijdens_max !== undefined && tijdens > r.groen_tijdens_max) signalen.push(['geel', `${plek} ${tijdens} tijdens de training`])
    }
    if (ochtend !== null && !r.basisStijl) {
      if (r.groen_ochtend_max !== undefined && ochtend > r.groen_ochtend_max) signalen.push(['geel', `${plek} ${ochtend} 's ochtends`])
      const g = pijnVan(gisteren, plek)
      if (r.geel_ochtend_hoger_dan_gisteren !== false && g !== null && ochtend > g) signalen.push(['geel', `${plek} 's ochtends hoger dan gisteren (${g} → ${ochtend})`])
    }
    if (ochtend !== null && r.basisStijl) {
      const vorige = []
      for (let i = 1; i <= r.basis_dagen; i++) {
        const w = pijnVan(per.get(plusDagen(dag, -i)), plek)
        if (w !== null) vorige.push(w)
      }
      if (vorige.length >= (r.basis_min_metingen ?? 3)) {
        const basis = mediaan(vorige)
        const boven = Math.round((ochtend - basis) * 10) / 10
        if (boven >= r.rood_ochtend_boven_basis) signalen.push(['rood', `${plek} ochtend +${boven} boven de basis`])
        else if (boven >= r.geel_ochtend_boven_basis) signalen.push(['geel', `${plek} ochtend +${boven} boven de basis`])
      }
      // Een aantal dagen op rij gestegen (elke ochtend hoger dan de vorige).
      const n = r.rood_stijgend_dagen
      if (n) {
        const reeks = Array.from({ length: n + 1 }, (_, i) => pijnVan(per.get(plusDagen(dag, -n + i)), plek))
        if (reeks.every((x) => x !== null) && reeks.every((x, i) => i === 0 || x > reeks[i - 1])) signalen.push(['rood', `${plek} ${n} dagen op rij gestegen`])
      }
    }
    const ergste = signalen.reduce((k, [s]) => (ERG[s] > ERG[k] ? s : k), 'groen')
    uitslag.perPlek[plek] = ergste
    if (!signalen.length) meld('groen')
    for (const [k, reden] of signalen) meld(k, reden)
  }
  return uitslag
}

export const VERKEERSLICHT_TEKST = {
  groen: 'Door volgens plan 💚',
  geel: 'Herhaal het niveau van vorige week: geen nieuwe prikkel, geen heuvels of afdalen vandaag',
  rood: 'Vandaag niet hardlopen: fiets of wandel vlak binnen de pijngrens. De coach is op de hoogte.',
}

// ---------- Check-in, status en antwoorden: valideren ----------

const STIJFHEID = ['geen', '<5', '5-30', '>30']
const WERKDAG = ['licht', 'middel', 'zwaar']
export const STATUSSEN = ['gedaan', 'aangepast', 'overgeslagen', 'open']
export const REDENEN = ['pijn', 'moe', 'ziek', 'werk', 'tijd', 'weer', 'anders']

class Ongeldig extends Error {}
const fout = (m) => {
  throw new Ongeldig(m)
}
function alleen(o, sleutels, waar) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) fout(`${waar} moet een object zijn`)
  for (const k of Object.keys(o)) if (!sleutels.includes(k)) fout(`onbekend veld ${waar}.${k}`)
}
const score = (v, waar, min = 0, max = 10) => {
  if (v === null || v === undefined) return null
  if (!Number.isInteger(v) || v < min || v > max) fout(`${waar} moet een heel getal van ${min} tot ${max} zijn`)
  return v
}
const keuze = (v, lijst, waar) => {
  if (v === null || v === undefined) return null
  if (!lijst.includes(v)) fout(`${waar} moet een van ${lijst.join(', ')} zijn`)
  return v
}
const vrijeTekst = (v, waar, max = 500) => {
  if (v === null || v === undefined || v === '') return null
  if (typeof v !== 'string') fout(`${waar} moet tekst zijn`)
  return v.trim().slice(0, max) || null
}
const sessieId = (v, waar) => {
  if (typeof v !== 'string' || !ID_RE.test(v)) fout(`${waar} is geen geldige sessie-id`)
  return v
}
function pijnLijst(o, waar) {
  if (o === null || o === undefined) return null
  if (typeof o !== 'object' || Array.isArray(o)) fout(`${waar} moet een object zijn`)
  const uit = {}
  const sleutels = Object.keys(o)
  if (sleutels.length > 8) fout(`${waar}: te veel pijnplekken`)
  for (const k of sleutels) {
    if (!PLEK_RE.test(k)) fout(`${waar}: ongeldige pijnplek "${k}"`)
    uit[k] = score(o[k], `${waar}.${k}`)
  }
  return uit
}
function datumVeld(v, vandaag) {
  if (!isDatum(v)) fout('datum moet YYYY-MM-DD zijn')
  if (v > plusDagen(vandaag, 1)) fout('datum ligt te ver in de toekomst')
  if (v < plusDagen(vandaag, -400)) fout('datum ligt te ver in het verleden')
  return v
}
const idVeld = (v) => {
  if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(v)) fout('id ontbreekt of is ongeldig')
  return v
}
function verkeerslichtVeld(v) {
  if (v === null || v === undefined) return null
  alleen(v, ['kleur', 'reden'], 'verkeerslicht')
  return {
    kleur: keuze(v.kleur, ['groen', 'geel', 'rood'], 'verkeerslicht.kleur'),
    reden: Array.isArray(v.reden) ? v.reden.slice(0, 20).map((r, i) => vrijeTekst(r, `verkeerslicht.reden[${i}]`, 200)).filter(Boolean) : [],
  }
}

function probeer(fn) {
  try {
    return { ok: true, waarde: fn() }
  } catch (e) {
    if (e instanceof Ongeldig) return { ok: false, fout: e.message }
    throw e
  }
}

/** Check-in uit de app controleren en opschonen. Geeft { ok, waarde } of { ok: false, fout }. */
export function valideerCheckin(b, { vandaag = amsDatum() } = {}) {
  return probeer(() => {
    alleen(b, ['id', 'datum', 'ochtend', 'na_training', 'verkeerslicht'], 'check-in')
    const uit = { id: idVeld(b.id), datum: datumVeld(b.datum, vandaag) }
    if (b.ochtend !== undefined && b.ochtend !== null) {
      const o = b.ochtend
      alleen(o, ['tijd', 'pijn', 'stijfheid_hiel', 'werkdag', 'rusthartslag', 'notitie', 'check48'], 'ochtend')
      if (o.tijd !== undefined && o.tijd !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(o.tijd)) fout('ochtend.tijd moet UU:MM zijn')
      let c48 = null
      if (o.check48 !== undefined && o.check48 !== null) {
        alleen(o.check48, ['sessie_id', 'knie'], 'ochtend.check48')
        c48 = { sessie_id: sessieId(o.check48.sessie_id, 'ochtend.check48.sessie_id'), knie: score(o.check48.knie, 'ochtend.check48.knie') }
      }
      uit.ochtend = {}
      // Alleen wat de app meestuurt; een ontbrekend veld laat de vorige waarde staan.
      if ('tijd' in o) uit.ochtend.tijd = o.tijd ?? null
      if ('pijn' in o) uit.ochtend.pijn = pijnLijst(o.pijn, 'ochtend.pijn')
      if ('stijfheid_hiel' in o) uit.ochtend.stijfheid_hiel = keuze(o.stijfheid_hiel, STIJFHEID, 'ochtend.stijfheid_hiel')
      if ('werkdag' in o) uit.ochtend.werkdag = keuze(o.werkdag, WERKDAG, 'ochtend.werkdag')
      if ('rusthartslag' in o) uit.ochtend.rusthartslag = score(o.rusthartslag, 'ochtend.rusthartslag', 25, 150)
      if ('notitie' in o) uit.ochtend.notitie = vrijeTekst(o.notitie, 'ochtend.notitie')
      if ('check48' in o) uit.ochtend.check48 = c48
    }
    if (b.na_training !== undefined && b.na_training !== null) {
      if (!Array.isArray(b.na_training) || b.na_training.length > 10) fout('na_training moet een lijst (max. 10) zijn')
      uit.na_training = b.na_training.map((t, i) => {
        alleen(t, ['sessie_id', 'pijn_tijdens', 'rpe', 'mank', 'notitie'], `na_training[${i}]`)
        if (t.mank !== undefined && t.mank !== null && typeof t.mank !== 'boolean') fout(`na_training[${i}].mank moet ja/nee zijn`)
        return {
          sessie_id: sessieId(t.sessie_id, `na_training[${i}].sessie_id`),
          pijn_tijdens: pijnLijst(t.pijn_tijdens, `na_training[${i}].pijn_tijdens`),
          rpe: score(t.rpe, `na_training[${i}].rpe`, 1, 10),
          mank: t.mank ?? null,
          notitie: vrijeTekst(t.notitie, `na_training[${i}].notitie`),
        }
      })
    }
    if ('verkeerslicht' in b) uit.verkeerslicht = verkeerslichtVeld(b.verkeerslicht)
    return uit
  })
}

/** Sessiestatus (en "bericht gelezen") uit de app controleren. */
export function valideerStatus(b, { vandaag = amsDatum() } = {}) {
  return probeer(() => {
    alleen(b, ['id', 'datum', 'sessies', 'berichten_gelezen'], 'status')
    const uit = { id: idVeld(b.id), datum: datumVeld(b.datum, vandaag), sessies: [], berichten_gelezen: [] }
    if (b.sessies !== undefined) {
      if (!Array.isArray(b.sessies) || b.sessies.length > 30) fout('sessies moet een lijst (max. 30) zijn')
      uit.sessies = b.sessies.map((s, i) => {
        const w = `sessies[${i}]`
        alleen(s, ['sessie_id', 'status', 'reden', 'reden_tekst', 'werkelijk', 'titel', 'type', 'datum', 'aangepast_naar'], w)
        let werkelijk = null
        if (s.werkelijk !== undefined && s.werkelijk !== null) {
          alleen(s.werkelijk, ['duur_min', 'afstand_km'], `${w}.werkelijk`)
          const duur = s.werkelijk.duur_min
          const km = s.werkelijk.afstand_km
          if (duur !== undefined && duur !== null && !(Number.isFinite(duur) && duur >= 0 && duur <= 2000)) fout(`${w}.werkelijk.duur_min klopt niet`)
          if (km !== undefined && km !== null && !(Number.isFinite(km) && km >= 0 && km <= 500)) fout(`${w}.werkelijk.afstand_km klopt niet`)
          werkelijk = { duur_min: duur ?? null, afstand_km: km ?? null }
        }
        let naar = null
        if (s.aangepast_naar !== undefined && s.aangepast_naar !== null) {
          alleen(s.aangepast_naar, ['datum', 'type', 'titel', 'notitie'], `${w}.aangepast_naar`)
          naar = {
            datum: s.aangepast_naar.datum === undefined || s.aangepast_naar.datum === null ? null : datumVeld(s.aangepast_naar.datum, plusDagen(vandaag, 365)),
            type: vrijeTekst(s.aangepast_naar.type, `${w}.aangepast_naar.type`, 40),
            titel: vrijeTekst(s.aangepast_naar.titel, `${w}.aangepast_naar.titel`, 120),
            notitie: vrijeTekst(s.aangepast_naar.notitie, `${w}.aangepast_naar.notitie`, 300),
          }
        }
        return {
          sessie_id: sessieId(s.sessie_id, `${w}.sessie_id`),
          status: keuze(s.status, STATUSSEN, `${w}.status`) ?? fout(`${w}.status ontbreekt`),
          reden: keuze(s.reden, REDENEN, `${w}.reden`),
          reden_tekst: vrijeTekst(s.reden_tekst, `${w}.reden_tekst`),
          werkelijk,
          titel: vrijeTekst(s.titel, `${w}.titel`, 120),
          type: vrijeTekst(s.type, `${w}.type`, 40),
          datum: s.datum === undefined || s.datum === null ? null : datumVeld(s.datum, plusDagen(vandaag, 365)),
          aangepast_naar: naar,
        }
      })
    }
    if (b.berichten_gelezen !== undefined) {
      if (!Array.isArray(b.berichten_gelezen) || b.berichten_gelezen.length > 50) fout('berichten_gelezen moet een lijst zijn')
      uit.berichten_gelezen = b.berichten_gelezen.map((x, i) => sessieId(x, `berichten_gelezen[${i}]`))
    }
    if (!uit.sessies.length && !uit.berichten_gelezen.length) fout('status is leeg')
    return uit
  })
}

/** Antwoord op een vraag uit de briefing controleren. */
export function valideerAntwoord(b, { vandaag = amsDatum() } = {}) {
  return probeer(() => {
    alleen(b, ['id', 'datum', 'vraag_id', 'antwoord', 'tekst'], 'antwoord')
    const uit = {
      id: idVeld(b.id),
      datum: datumVeld(b.datum, vandaag),
      vraag_id: sessieId(b.vraag_id, 'vraag_id'),
      antwoord: vrijeTekst(b.antwoord, 'antwoord', 120),
      tekst: vrijeTekst(b.tekst, 'tekst', 1000),
    }
    if (uit.antwoord === null && uit.tekst === null) fout('antwoord is leeg')
    return uit
  })
}

// ---------- Samenvoegen in de dagbestanden (Worker) ----------

const SCHOON = (o) => JSON.parse(JSON.stringify(o ?? null))

/** Check-in in het dagbestand zetten: laatste waarde per veld wint, na_training aangevuld op sessie_id. */
export function voegCheckinSamen(bestaand, inkomend, { profiel, nu = Date.now() } = {}) {
  const doc = SCHOON(bestaand) || {}
  const uit = {
    schema: SCHEMA.checkin,
    profiel,
    datum: inkomend.datum,
    ochtend: doc.ochtend ?? null,
    na_training: Array.isArray(doc.na_training) ? doc.na_training : [],
    verkeerslicht: doc.verkeerslicht ?? null,
    bijgewerkt: amsIso(nu),
  }
  if (inkomend.ochtend) {
    const o = { tijd: null, pijn: null, stijfheid_hiel: null, werkdag: null, rusthartslag: null, notitie: null, check48: null, ...(uit.ochtend || {}) }
    for (const [k, v] of Object.entries(inkomend.ochtend)) {
      if (k === 'pijn' && v && o.pijn) o.pijn = { ...o.pijn, ...v }
      else o[k] = v
    }
    uit.ochtend = o
  }
  for (const t of inkomend.na_training || []) {
    const i = uit.na_training.findIndex((x) => x?.sessie_id === t.sessie_id)
    if (i === -1) uit.na_training.push(t)
    else {
      const oud = uit.na_training[i]
      const samen = { ...oud, ...t }
      if (t.pijn_tijdens && oud.pijn_tijdens) samen.pijn_tijdens = { ...oud.pijn_tijdens, ...t.pijn_tijdens }
      else if (!t.pijn_tijdens && oud.pijn_tijdens) samen.pijn_tijdens = oud.pijn_tijdens
      uit.na_training[i] = samen
    }
  }
  if ('verkeerslicht' in inkomend) uit.verkeerslicht = inkomend.verkeerslicht
  return uit
}

/** Status in het dagbestand zetten: per sessie_id de laatste waarde, gelezen berichten samen. */
export function voegStatusSamen(bestaand, inkomend, { profiel, nu = Date.now() } = {}) {
  const doc = SCHOON(bestaand) || {}
  const sessies = Array.isArray(doc.sessies) ? doc.sessies : []
  for (const s of inkomend.sessies || []) {
    const i = sessies.findIndex((x) => x?.sessie_id === s.sessie_id)
    if (i === -1) sessies.push(s)
    else sessies[i] = { ...sessies[i], ...s }
  }
  const gelezen = [...new Set([...(Array.isArray(doc.berichten_gelezen) ? doc.berichten_gelezen : []), ...(inkomend.berichten_gelezen || [])])].sort()
  return { schema: SCHEMA.status, profiel, datum: inkomend.datum, sessies, berichten_gelezen: gelezen, bijgewerkt: amsIso(nu) }
}

/** Antwoord in het dagbestand zetten: per vraag_id het laatste antwoord. */
export function voegAntwoordSamen(bestaand, inkomend, { profiel, nu = Date.now() } = {}) {
  const doc = SCHOON(bestaand) || {}
  const antwoorden = Array.isArray(doc.antwoorden) ? doc.antwoorden : []
  const nieuw = { vraag_id: inkomend.vraag_id, antwoord: inkomend.antwoord, tekst: inkomend.tekst, tijd: amsIso(nu) }
  const i = antwoorden.findIndex((x) => x?.vraag_id === inkomend.vraag_id)
  if (i === -1) antwoorden.push(nieuw)
  else antwoorden[i] = nieuw
  return { schema: SCHEMA.antwoord, profiel, datum: inkomend.datum, antwoorden, bijgewerkt: amsIso(nu) }
}

// ---------- Status van een training (app) ----------

/**
 * Wat er over een coachtraining naar de coach gaat, of null als het geen coachtraining is.
 * Werkelijke duur en afstand alleen als ze gemeten zijn (horloge via intervals.icu).
 */
export function statusVanSessie(s) {
  if (s?.bron !== 'coach' || !s.coachId) return null
  const eigen = doorGebruikerAangepast(s)
  let status = 'open'
  if (s.coachStatus?.status === 'overgeslagen') status = 'overgeslagen'
  else if (s.done) status = eigen || s.coachStatus?.status === 'aangepast' ? 'aangepast' : 'gedaan'
  else if (eigen || s.coachStatus?.status === 'aangepast') status = 'aangepast'
  const gemeten = !!s.icuId
  const b = s.coachBasis || {}
  const naar = status === 'aangepast' && !zelfdeVelden(s, b) ? { datum: s.date !== b.date ? s.date : null, type: s.typeId !== b.typeId ? s.typeId : null, titel: s.title !== b.title ? s.title || null : null, notitie: s.note !== b.note ? s.note || null : null } : null
  return {
    sessie_id: s.coachId,
    status,
    reden: status === 'gedaan' || status === 'open' ? null : (s.coachStatus?.reden ?? null),
    reden_tekst: status === 'gedaan' || status === 'open' ? null : (s.coachStatus?.reden_tekst ?? null),
    werkelijk: gemeten ? { duur_min: Number(s.duration) || null, afstand_km: s.distance > 0 ? Math.round(s.distance / 10) / 100 : null } : null,
    titel: s.title || null,
    type: s.coachInfo?.coachType || null,
    datum: b.date || s.date,
    aangepast_naar: naar,
  }
}
