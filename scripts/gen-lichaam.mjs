// Maakt public/sportagenda/oefeningen/lichaam.js (de spierenkaart) uit de lichaamstekening van Rekapp
// (Oscars eigen stretch-app, github.com/oscardillewaard-ai/Rekapp, img/body.svg; kopie in scripts/bron/).
//
//   node scripts/gen-lichaam.mjs [pad-naar-body.svg]
//
// Rekapp heeft 25 regio's (voor x < 100, achter x ≥ 100); Tarapp 21 spieren (spieren.js). REGIO hieronder zegt
// per Rekapp-regio (en zo nodig per vorm in die regio) bij welke Tarapp-spieren hij hoort. Regio's zonder spier
// (enkel, voetzool, heupbuigers) blijven neutraal.
import { readFile, writeFile } from 'node:fs/promises'

const BRON = process.argv[2] || new URL('bron/rekapp-body.svg', import.meta.url)
const DOEL = new URL('../public/sportagenda/oefeningen/lichaam.js', import.meta.url)

// Rekapp-regio → Tarapp-spieren. Een array van arrays: per vorm (in volgorde) eigen spieren.
const REGIO = {
  borst: ['borst'],
  // De eerste twee vormen zijn de schouderkoppen, de laatste twee de bovenarmen (de biceps).
  schouder_voor: [['voorkant-schouder', 'zijkant-schouder'], ['voorkant-schouder', 'zijkant-schouder'], ['biceps'], ['biceps']],
  schouder_achter: ['achterkant-schouder', 'zijkant-schouder'],
  triceps: ['triceps'],
  onderarm_buigers: ['onderarm'],
  onderarm_strekkers: ['onderarm'],
  buik: ['buik'],
  zijkant_romp: ['schuine-buik'],
  latissimus: ['lats'],
  borstwervels: ['bovenrug', 'trapezius'],
  nek: ['nek', 'trapezius'],
  onderrug: ['onderrug'],
  gluteus_max: ['bilspieren'],
  heupdraaiers: ['bilspieren'],
  heup_buitenkant: ['heup-abductoren'],
  adductoren: ['adductoren'],
  rectus_femoris: ['quadriceps'],
  quadriceps_vasti: ['quadriceps'],
  hamstrings: ['hamstrings'],
  gastrocnemius: ['kuiten'],
  soleus: ['kuiten'],
  scheen: ['scheenbeen'],
}

const svg = await readFile(BRON, 'utf8')
// 10 eenheden extra onderaan voor de labels Voor en Achter.
const viewBox = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number).map((n, i) => (i === 3 ? n + 10 : n)).join(' ')
const groepen = [...svg.matchAll(/<g id="([^"]+)"[^>]*>([\s\S]*?)<\/g>/g)].map(([, id, inhoud]) => ({
  id,
  // Alleen de vorm: kleuren en lijnen komen uit Tarapp's CSS.
  vormen: [...inhoud.matchAll(/<(path|ellipse|circle|rect)\b([^>]*?)\/?>/g)].map(([, tag, attrs]) => `<${tag}${attrs.replace(/\s(fill|stroke|stroke-width|stroke-linejoin|class)="[^"]*"/g, '')}/>`),
}))
const silhouet = groepen.find((g) => g.id === 'silhouet')
if (!silhouet) throw new Error('geen silhouet in de tekening')

const regios = []
const gebruikt = new Set()
for (const g of groepen) {
  if (g.id === 'silhouet') continue
  const r = REGIO[g.id]
  if (!r) {
    regios.push({ spieren: [], vormen: g.vormen.join('') })
    continue
  }
  if (Array.isArray(r[0])) {
    if (r.length !== g.vormen.length) throw new Error(`${g.id}: ${g.vormen.length} vormen, ${r.length} in REGIO`)
    g.vormen.forEach((v, i) => regios.push({ spieren: r[i], vormen: v }))
  } else regios.push({ spieren: r, vormen: g.vormen.join('') })
  gebruikt.add(g.id)
}
const onbekend = Object.keys(REGIO).filter((id) => !gebruikt.has(id))
if (onbekend.length) throw new Error(`niet in de tekening: ${onbekend.join(', ')}`)
const ids = [...new Set(regios.flatMap((r) => r.spieren))].sort()

const vandaag = new Date().toISOString().slice(0, 10)
await writeFile(
  DOEL,
  `'use strict'

// Spierenkaart: de lichaamstekening uit Rekapp (Oscars eigen stretch-app), voor en achter naast elkaar. Elke
// regio heeft data-spier met de Tarapp-spieren (ids uit spieren.js) die erbij horen. Primair = class "p"
// (--accent), secundair = class "s", de rest --line. Alles is tekst: werkt offline.
// GEGENEREERD door scripts/gen-lichaam.mjs (${vandaag}): niet met de hand aanpassen, maar het script.
;(() => {
  const VIEWBOX = ${JSON.stringify(viewBox)}
  const SILHOUET = ${JSON.stringify(silhouet.vormen.join(''))}
  const REGIOS = ${JSON.stringify(regios)}

  /** De SVG-tekst van de spierenkaart. \`oefening\` = [primair, secundair] of een bibliotheekoefening. */
  function spierenkaart(oefening, { klein = false } = {}) {
    const sp = Array.isArray(oefening) ? oefening : globalThis.TarappSpieren?.per?.[oefening?.id] || [[], []]
    const prim = new Set(sp[0] || [])
    const sec = new Set(sp[1] || [])
    const titel = (globalThis.TarappSpieren?.SPIEREN || []).filter((m) => prim.has(m.id)).map((m) => m.naam).join(', ')
    const regios = REGIOS.map(({ spieren, vormen }) => {
      const k = spieren.some((m) => prim.has(m)) ? 'p' : spieren.some((m) => sec.has(m)) ? 's' : ''
      return \`<g data-spier="\${spieren.join(' ')}" class="\${k}">\${vormen}</g>\`
    }).join('')
    return \`<svg class="spierenkaart\${klein ? ' klein' : ''}" viewBox="\${VIEWBOX}" role="img" aria-label="\${titel ? \`Spierenkaart: vooral \${titel}\` : 'Spierenkaart'}"><g class="lichaam">\${SILHOUET}</g>\${regios}<text x="50" y="248" text-anchor="middle">Voor</text><text x="150" y="248" text-anchor="middle">Achter</text></svg>\`
  }

  const SPIER_IDS = Object.freeze(${JSON.stringify(ids)})
  globalThis.TarappLichaam = Object.freeze({ spierenkaart, SPIER_IDS })
})()
`,
)
console.log(`${regios.length} vormen, ${ids.length} spieren: ${ids.join(', ')}`)
