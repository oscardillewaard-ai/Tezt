'use strict'

// Spierenkaart: een eigen, gestileerd lichaam (voor- en achteraanzicht) van eenvoudige vormen. Elke spier heeft
// een eigen vorm met data-spier="<id>" (de ids uit spieren.js). Primair = class "p" (--accent), secundair = class
// "s" (--accent-soft), de rest --line. Alles is tekst: werkt offline.
;(() => {
  // Linkerhelft van het lichaam (x < 50); spiegel() maakt de rechterhelft. viewBox 0 0 100 182.
  const ROMP = 'M36 33 Q50 28 64 33 L70 39 L67 50 L64 84 Q66 92 64 98 L36 98 Q34 92 36 84 L33 50 L30 39 Z'
  const ARM = 'M30 37 Q21 39 21 52 L18 92 L24 93 L31 60 Z'
  const BEEN = 'M36 94 L49.5 98 L48 136 L46.5 171 L37.5 171 L35 136 Z'
  const silhouet = `
    <circle cx="50" cy="15" r="10"/>
    <rect x="45" y="22" width="10" height="10" rx="3"/>
    <path d="${ROMP}"/>
    <path d="${ARM}"/><path d="${ARM}" transform="matrix(-1 0 0 1 100 0)"/>
    <circle cx="20.5" cy="96" r="3.6"/><circle cx="79.5" cy="96" r="3.6"/>
    <path d="${BEEN}"/><path d="${BEEN}" transform="matrix(-1 0 0 1 100 0)"/>
    <ellipse cx="42" cy="174" rx="5.5" ry="2.6"/><ellipse cx="58" cy="174" rx="5.5" ry="2.6"/>`

  const e = (cx, cy, rx, ry) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`
  const p = (d) => `<path d="${d}"/>`
  const VOOR = {
    nek: p('M45.5 25 L50 27 L50 32 L44 31 Z'),
    trapezius: p('M37 34.5 Q43 31.5 45 28 L45.5 32.5 Z'),
    'voorkant-schouder': e(32.5, 41, 5.5, 6.5),
    'zijkant-schouder': e(27.5, 42.5, 3.2, 6.5),
    borst: p('M37 37 Q48.5 34.5 49.2 37.5 L49.2 51 Q42 55 36.5 49.5 Z'),
    biceps: e(27.5, 57, 4.2, 8.5),
    onderarm: e(23.8, 78, 3.6, 11),
    buik: '<rect x="43.4" y="54" width="5.9" height="30" rx="2.8"/>',
    'schuine-buik': p('M36.5 54 L42 56.5 L42 84 L37.5 80 Z'),
    'heup-abductoren': e(36.4, 92, 2.6, 6),
    adductoren: p('M45.8 98 L49.2 100 L48.4 121 L43.5 113 Z'),
    quadriceps: e(41, 114, 5.6, 17),
    kuiten: e(37.8, 149, 2.2, 10),
    scheenbeen: e(42.3, 151, 2.6, 13),
  }
  const ACHTER = {
    nek: p('M45.5 24 L50 24 L50 30 L45 29 Z'),
    trapezius: p('M50 27 L50 52 L41 41 L36.5 35 Q44 32 46 27 Z'),
    'achterkant-schouder': e(31.5, 41, 5.6, 6),
    'zijkant-schouder': e(27, 43, 3, 6.2),
    bovenrug: p('M41.5 42 L49.2 51.5 L49.2 58 L39 52.5 Z'),
    lats: p('M36.2 47 L48.5 60.5 L46.5 75 L38.5 70 Q34.5 60 36.2 47 Z'),
    onderrug: '<rect x="44" y="72" width="5.3" height="16" rx="2.5"/>',
    triceps: e(27.5, 57, 4.2, 8.5),
    onderarm: e(23.8, 78, 3.6, 11),
    'heup-abductoren': e(37.5, 89, 4.2, 3.6),
    bilspieren: e(42.5, 98, 6.8, 7.5),
    hamstrings: e(41.2, 120, 5.4, 14),
    adductoren: p('M47 107 L49.3 109 L49.3 125 L45.6 118 Z'),
    kuiten: e(40.6, 149, 4.8, 12),
  }

  // Een vorm voor links en zijn spiegelbeeld voor rechts (de kaart is symmetrisch).
  const beide = (vorm) => `${vorm}<g transform="matrix(-1 0 0 1 100 0)">${vorm}</g>`

  function aanzicht(vormen, prim, sec, x, label) {
    const spieren = Object.entries(vormen)
      .map(([id, vorm]) => `<g data-spier="${id}" class="${prim.has(id) ? 'p' : sec.has(id) ? 's' : ''}">${beide(vorm)}</g>`)
      .join('')
    return `<g transform="translate(${x} 0)"><g class="lichaam">${silhouet}</g>${spieren}<text x="50" y="181" text-anchor="middle">${label}</text></g>`
  }

  /** De SVG-tekst van de spierenkaart: voor en achter naast elkaar. `oefening` = [primair, secundair] of een bibliotheekoefening. */
  function spierenkaart(oefening, { klein = false } = {}) {
    const sp = Array.isArray(oefening) ? oefening : globalThis.TarappSpieren?.per?.[oefening?.id] || [[], []]
    const prim = new Set(sp[0] || [])
    const sec = new Set(sp[1] || [])
    const titel = (globalThis.TarappSpieren?.SPIEREN || []).filter((m) => prim.has(m.id)).map((m) => m.naam).join(', ')
    return `<svg class="spierenkaart${klein ? ' klein' : ''}" viewBox="0 0 200 184" role="img" aria-label="${titel ? `Spierenkaart: vooral ${titel}` : 'Spierenkaart'}">${aanzicht(VOOR, prim, sec, 0, 'Voor')}${aanzicht(ACHTER, prim, sec, 100, 'Achter')}</svg>`
  }

  const SPIER_IDS = Object.freeze([...new Set([...Object.keys(VOOR), ...Object.keys(ACHTER)])])
  globalThis.TarappLichaam = Object.freeze({ spierenkaart, SPIER_IDS })
})()
