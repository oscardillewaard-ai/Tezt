'use strict'

// ---------- Begeleide training: tekst van een training -> stappen voor de intervaltimer ----------
// Een gewoon script (zoals profielen.js): app.js gebruikt het via globalThis.TarappBegeleid, de tests ook.
// Leest de vrije tekst van een (coach)training, bijv.
//   "15' inrijden Z2 · 6 × 4': eerste blokken Z3 (150–165), laatste blokken Z4 (166–180) · 1' rustig ertussen · rest uitrijden Z2"
// en maakt daar stappen van in de vorm die de intervaltimer in app.js al kent:
//   { label, steps: [{ t: 'warm'|'work'|'rest'|'cool'|'steady', min, naam, doel, zone }], warmup: 0, cooldown: 0 }
// Herkent hij geen structuur, dan één doorlopend blok (alleen als de duur bekend is). Nooit een fout.
;(() => {
  const MIN = String.raw`(\d+(?:[.,]\d+)?)\s*('|′|’|min(?:uten|uut)?\.?|s\b|sec\.?|seconden|"|″)`
  const num = (x) => Number(String(x).replace(',', '.'))
  const inMin = (n, unit) => (/^(s|sec|seconden|"|″)/i.test(unit) ? n / 60 : n)
  const fmt = (n) => String(Math.round(n * 100) / 100).replace('.', ',')
  const fmtDuur = (min) => (min < 1 ? `${Math.round(min * 60)} s` : `${fmt(min)} min`)

  const WARM_W = String.raw`inrijden|inlopen|inwandelen|inroeien|warming[- ]?up|opwarmen|warm\s*up`
  const COOL_W = String.raw`uitrijden|uitlopen|uitwandelen|uitroeien|cooling[- ]?down|cool\s*down|afkoelen`
  const REST_W = String.raw`rustig|rust|herstel|pauze|dribbel(?:en)?|wandel(?:en)?|soepel`

  // Woorden per soort activiteit (fietsen: inrijden, lopen: inlopen, anders: warming-up).
  function woorden(typeId, titel) {
    const t = `${typeId || ''} ${titel || ''}`.toLowerCase()
    if (/fiets|bike|wielren|mtb|gravel|spinning/.test(t)) return { warm: 'Inrijden', cool: 'Uitrijden', werk: 'Blok' }
    if (/hardlo|run|loop|lopen|luhrs|skiberg|trail|long|afdaal/.test(t)) return { warm: 'Inlopen', cool: 'Uitlopen', werk: 'Blok' }
    return { warm: 'Warming-up', cool: 'Cooling-down', werk: 'Blok' }
  }

  const zonesIn = (txt) => [...String(txt).matchAll(/\bZ([1-5])\b(?:\s*\(?\s*(\d{2,3})\s*[–-]\s*(\d{2,3})\s*\)?)?/gi)].map((m) => ({
    zone: `Z${m[1]}`,
    hr: m[2] ? [Number(m[2]), Number(m[3])] : null,
  }))

  // "Z3 · 150–165" (hartslag uit de tekst, anders uit de zones van het plan of profiel).
  function doelTekst(z, zones, rpe) {
    if (!z) return rpe ? `RPE ${rpe}` : ''
    const hr = z.hr || zones?.[z.zone] || null
    return [z.zone, hr ? `${hr[0]}–${hr[1]}` : '', rpe ? `RPE ${rpe}` : ''].filter(Boolean).join(' · ')
  }

  /**
   * @param {object} s training ({ typeId, title, note, duration, coachInfo })
   * @param {object} [opt] { zones: { Z1: [min, max], ... } }
   * @returns {{ label, steps, warmup, cooldown, totaal } | null}
   */
  function maakGids(s, { zones = null } = {}) {
    if (!s) return null
    const w = woorden(s.typeId, s.title)
    const details = String(s.coachInfo?.details || '')
    const note = String(s.note || '')
    // De opbouw staat meestal in details; staat er niets, dan in de notitie.
    const tekst = /\d\s*[×x*]\s*\d/.test(details) || new RegExp(WARM_W, 'i').test(details) ? details : `${details}\n${note}`
    const rpe = s.coachInfo?.rpe || (/RPE\s*(\d+(?:[.,]\d)?)/i.exec(`${note} ${details}`) || [])[1] || null
    const notaZones = zonesIn(`${note} ${details}`)
    let totaal = Number(s.duration) || null
    if (!totaal) {
      const m = /(?:^|·)\s*(\d+)\s*min\s*(?:·|$)/.exec(note)
      if (m) totaal = Number(m[1])
    }

    const steps = []
    let pos = 0
    // Warming-up: "15' inrijden Z2" of "inrijden 15'"
    const warmRe = new RegExp(String.raw`${MIN}\s*(?:${WARM_W})|(?:${WARM_W})\s*:?\s*${MIN}`, 'i')
    const wm = warmRe.exec(tekst)
    const herhRe = new RegExp(String.raw`(\d+)\s*[×x*]\s*${MIN}`, 'gi')
    const herh = [...tekst.matchAll(herhRe)]
    const coolRe = new RegExp(String.raw`(?:${MIN}\s*)?(?:(rest|resterend|overige?)\s+)?(?:${COOL_W})(?:\s*:?\s*${MIN})?`, 'i')

    if (wm) {
      const min = inMin(num(wm[1] ?? wm[3]), wm[2] ?? wm[4])
      const eind = herh[0]?.index ?? tekst.length
      const z = zonesIn(tekst.slice(wm.index, eind))[0]
      steps.push({ t: 'warm', min, naam: w.warm, doel: z ? doelTekst(z, zones) : 'Rustig', zone: z?.zone || null })
      pos = wm.index + wm[0].length
    }

    for (const [i, m] of herh.entries()) {
      const n = Number(m[1])
      const len = inMin(num(m[2]), m[3])
      if (!n || n > 60 || !len) continue
      const start = m.index + m[0].length
      const eindNaast = herh[i + 1]?.index ?? tekst.length
      const rest = tekst.slice(start, eindNaast)
      const coolIn = coolRe.exec(rest)
      const seg = coolIn ? rest.slice(0, coolIn.index) : rest
      // Rust tussen de blokken: "1' rustig", "rust 90 s", "met 2 min herstel"
      const rm = new RegExp(String.raw`${MIN}\s*(?:${REST_W})|(?:${REST_W})\s*:?\s*${MIN}`, 'i').exec(seg)
      const rustMin = rm ? inMin(num(rm[1] ?? rm[3]), rm[2] ?? rm[4]) : 0
      let zs = zonesIn(seg.slice(0, rm ? rm.index : seg.length))
      if (!zs.length) zs = notaZones.filter((z) => z.zone !== steps[0]?.zone)
      const uniek = zs.filter((z, k) => zs.findIndex((y) => y.zone === z.zone) === k)
      for (let k = 0; k < n; k++) {
        // Twee zones (oplopend): eerste helft de eerste, tweede helft de tweede.
        const z = uniek.length >= 2 ? uniek[k < Math.ceil(n / 2) ? 0 : 1] : uniek[0]
        steps.push({ t: 'work', min: len, naam: `${w.werk} ${k + 1} van ${n}`, doel: doelTekst(z, zones, rpe), zone: z?.zone || null, nr: k + 1, van: n })
        if (rustMin && k < n - 1) steps.push({ t: 'rest', min: rustMin, naam: 'Rust', doel: 'Rustig door, op adem komen' })
      }
      pos = start + seg.length
    }

    const cm = coolRe.exec(tekst.slice(pos))
    if (cm && (steps.length || wm)) {
      const eigen = cm[1] ?? cm[4]
      const z = zonesIn(tekst.slice(pos + cm.index, pos + cm.index + cm[0].length + 12))[0]
      const gedaan = steps.reduce((t, x) => t + x.min, 0)
      const min = eigen ? inMin(num(eigen), cm[2] ?? cm[5]) : totaal ? totaal - gedaan : 0
      if (min > 0) steps.push({ t: 'cool', min: Math.round(min * 100) / 100, naam: w.cool, doel: z ? doelTekst(z, zones) : 'Rustig', zone: z?.zone || null })
    }

    if (!steps.some((x) => x.t === 'work')) {
      // Geen blokken gevonden: één doorlopend blok over de hele duur.
      if (!totaal) return null
      const z = notaZones[0]
      return {
        label: s.title || 'Training',
        steps: [{ t: 'steady', min: totaal, naam: s.title || 'Training', doel: doelTekst(z, zones, rpe) || 'Op gevoel', zone: z?.zone || null }],
        warmup: 0,
        cooldown: 0,
        totaal,
        simpel: true,
      }
    }
    const werk = steps.filter((x) => x.t === 'work')
    return {
      label: s.title || `${werk.length} × ${fmtDuur(werk[0].min)}`,
      steps,
      warmup: 0,
      cooldown: 0,
      totaal: Math.round(steps.reduce((t, x) => t + x.min, 0) * 100) / 100,
      simpel: false,
    }
  }

  // Wat de stem zegt bij het begin van een stap.
  function uitspraak(p) {
    const zone = p.zone ? ` in zone ${p.zone.slice(1)}` : ''
    const hr = /(\d{2,3})–(\d{2,3})/.exec(p.doel || '')
    const hart = hr ? `, hartslag ${hr[1]} tot ${hr[2]}` : ''
    if (p.t === 'warm') return `${p.naam}. Rustig${zone}${hart}.`
    if (p.t === 'cool') return `${p.naam}. Rustig${zone}${hart}.`
    if (p.t === 'rest') return 'Rust. Rustig door.'
    if (p.t === 'work') return `${p.naam}. Aan de bak${zone}${hart}!`
    return `Start${zone}${hart}.`
  }

  globalThis.TarappBegeleid = { maakGids, uitspraak, fmtDuur }
})()
