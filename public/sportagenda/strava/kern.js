// Strava: een afgeronde training omzetten naar wat de Worker (proxy/voeding/strava.js) naar Strava stuurt.
// Puur (geen DOM, geen netwerk), zodat het te testen is. Zie docs/strava-prompt.md §6 en het schema in §2.

const getal = (v) => {
  const n = parseFloat(String(v ?? '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
const heel = (v) => {
  const n = parseInt(String(v ?? '').trim(), 10)
  return Number.isFinite(n) && n >= 0 ? n : null
}
const fmt = (n) => String(Math.round(n * 100) / 100).replace('.', ',')

/** Volume zoals Hevy en Strava: Σ kg × herhalingen van de afgevinkte sets (seconden tellen niet). */
export function volumeVan(log) {
  let v = 0
  for (const e of log?.exercises || []) {
    if (e.unit === 'sec') continue
    for (const s of e.sets || []) if (s.done) v += (getal(s.kg) || 0) * (heel(s.reps) || 0)
  }
  return Math.round(v * 100) / 100
}

/** Korte vingerafdruk van wat er gelogd is: verandert de log na het versturen, dan wijkt hij af. */
export function logHash(log) {
  const tekst = JSON.stringify([log?.startedAt, log?.endedAt, (log?.exercises || []).map((e) => [e.name, e.unit, (e.sets || []).filter((s) => s.done).map((s) => [s.kg, s.reps])])])
  let h = 5381
  for (let i = 0; i < tekst.length; i++) h = ((h * 33) ^ tekst.charCodeAt(i)) >>> 0
  return h.toString(36)
}

/** "3×8 @ 60 kg", "8, 8, 6 @ 60–65 kg", "3×45 s". */
function setsTekst(e, sets) {
  const sec = e.unit === 'sec'
  const aantallen = sets.map((s) => (heel(s.reps) != null ? String(heel(s.reps)) : String(s.reps || '').trim() || '–'))
  const alleGelijk = aantallen.every((a) => a === aantallen[0])
  const deel = alleGelijk ? `${sets.length}×${aantallen[0]}${sec ? ' s' : ''}` : `${aantallen.join(', ')}${sec ? ' s' : ''}`
  const kg = sets.map((s) => getal(s.kg)).filter((k) => k > 0)
  if (!kg.length) return deel
  const min = Math.min(...kg)
  const max = Math.max(...kg)
  return `${deel} @ ${min === max ? fmt(min) : `${fmt(min)}–${fmt(max)}`} kg`
}

/**
 * Maakt de upload voor een afgeronde training.
 * @param {object} sessie  Tarapp-sessie met log
 * @param {object} opt
 * @param {(naam: string) => string|null} opt.codeVoor  Strava-code bij een oefeningnaam (bibliotheek + eigen koppelingen)
 * @param {(naam: string) => string} [opt.sleutel]  wat telt als dezelfde oefening (voor PR's)
 * @param {object[]} [opt.eerdere]  eerdere sessies (voor PR's)
 * @param {string} [opt.sjabloonNaam]  naam van het schema
 * @param {string} [opt.typeNaam]  naam van de activiteit (als er geen schema is)
 * @param {boolean} [opt.gym]  gymtraining (WeightTraining); anders Workout
 */
export function maakUpload(sessie, { codeVoor, sleutel = (n) => String(n).trim().toLowerCase(), eerdere = [], sjabloonNaam = '', typeNaam = 'Training', gym = true } = {}) {
  const log = sessie?.log
  if (!log?.startedAt) throw new Error('geen log')
  const eind = log.endedAt || log.startedAt
  const start = new Date(log.startedAt)
  const sets = []
  const regels = []
  const zonderCode = []
  const tekstAantallen = []
  let aantalSets = 0
  log.exercises.forEach((e, i) => {
    const gedaan = (e.sets || []).filter((s) => s.done)
    if (!gedaan.length) return
    aantalSets += gedaan.length
    const code = codeVoor(e.name) || null
    if (!code) zonderCode.push(e.name)
    for (const s of gedaan) {
      if (!code) continue
      const set = { exercise_type: code }
      const n = heel(s.reps)
      if (e.unit === 'sec') {
        if (n != null) set.duration = n
      } else if (n != null) set.repetitions = n
      else if (String(s.reps || '').trim()) tekstAantallen.push(`${e.name}: ${String(s.reps).trim()}`)
      const kg = getal(s.kg)
      if (kg > 0) set.weight = kg
      sets.push(set)
    }
    const superset = i > 0 && e.superset ? '+ ' : ''
    regels.push(`${superset}${e.name} ${setsTekst(e, gedaan)}`)
  })

  // PR: zwaarder dan ooit (bij dezelfde oefening, in eerder afgeronde trainingen). Alleen als er een eerdere keer is.
  const prs = []
  for (const e of log.exercises) {
    if (e.unit === 'sec') continue
    const nu = Math.max(0, ...(e.sets || []).filter((s) => s.done).map((s) => getal(s.kg) || 0))
    if (!nu) continue
    const k = sleutel(e.name)
    let eerder = null
    for (const o of eerdere) {
      if (o.id === sessie.id || !o.log?.endedAt || o.log.endedAt > (log.endedAt || Infinity)) continue
      for (const x of o.log.exercises || [])
        if (sleutel(x.name) === k) for (const s of x.sets || []) if (s.done && getal(s.kg) != null) eerder = Math.max(eerder ?? 0, getal(s.kg))
    }
    if (eerder != null && nu > eerder && !prs.some((p) => p.naam === e.name)) prs.push({ naam: e.name, kg: nu })
  }

  const beschrijving = [
    ...regels,
    ...(prs.length ? ['', ...prs.map((p) => `🏆 PR: ${p.naam} ${fmt(p.kg)} kg`)] : []),
    ...(tekstAantallen.length ? ['', ...tekstAantallen] : []),
    '',
    'Gelogd met Tarapp',
  ].join('\n')

  return {
    naam: (sjabloonNaam || sessie.title || typeNaam || 'Training').slice(0, 200),
    beschrijving: beschrijving.slice(0, 4000),
    sportType: gym ? 'WeightTraining' : 'Workout',
    bestand: {
      version: '1.0',
      start_time: start.toISOString(),
      utc_offset: -start.getTimezoneOffset() * 60,
      elapsed_time: Math.max(60, Math.round((eind - log.startedAt) / 1000)),
      creator: { name: 'Tarapp' },
      sets,
    },
    zonderCode,
    prs,
    volume: volumeVan(log),
    aantalSets,
  }
}
