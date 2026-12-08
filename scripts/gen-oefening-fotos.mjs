// Voorbeeldfoto's bij oefeningen uit free-exercise-db (yuhonas, "Unlicense"; herkomst van de foto's onbekend,
// gebruikt met akkoord van Oscar: docs/oefening-plaatjes-beslissingen.md).
//
// Per oefening met een free-exercise-db-koppeling (TarappSpieren.bron, uit gen-oefening-spieren.mjs) de begin- en
// eindfoto, verkleind naar 480 px breed als webp, in public/sportagenda/oefeningen/fotos/<CODE>-0.webp en -1.webp.
// Schrijft ook oefeningen/fotos.js (welke codes een foto hebben) en fotos/BRON.md.
//
//   node scripts/gen-oefening-fotos.mjs [map-met-free-exercise-db-exercises]
//
// Zonder map haalt het de foto's van raw.githubusercontent.com. Bestaande webp's worden overgeslagen.
import { mkdir, writeFile, readFile, access } from 'node:fs/promises'
import sharp from 'sharp'

const ROOT = new URL('../public/sportagenda/oefeningen/', import.meta.url)
const FOTOS = new URL('fotos/', ROOT)
const BRON = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/'
const lokaal = process.argv[2]

await import(new URL('spieren.js', ROOT))
const { bron } = globalThis.TarappSpieren
await mkdir(FOTOS, { recursive: true })

const bestaat = (u) => access(u).then(() => true, () => false)
async function haal(id, k) {
  if (lokaal) return readFile(`${lokaal}/${id}/${k}.jpg`)
  const r = await fetch(`${BRON}${encodeURIComponent(id)}/${k}.jpg`)
  if (!r.ok) throw new Error(`${id}/${k}.jpg: HTTP ${r.status}`)
  return Buffer.from(await r.arrayBuffer())
}

const gelukt = []
const mislukt = []
let bytes = 0
for (const [code, id] of Object.entries(bron)) {
  try {
    for (const k of [0, 1]) {
      const doel = new URL(`${code}-${k}.webp`, FOTOS)
      if (!(await bestaat(doel))) {
        const webp = await sharp(await haal(id, k)).resize({ width: 480, withoutEnlargement: true }).webp({ quality: 70 }).toBuffer()
        await writeFile(doel, webp)
      }
      bytes += (await readFile(doel)).length
    }
    gelukt.push(code)
  } catch (e) {
    mislukt.push(`${code} (${id}): ${e.message}`)
  }
}

const vandaag = new Date().toISOString().slice(0, 10)
await writeFile(
  new URL('fotos.js', ROOT),
  `'use strict'

// Welke oefeningen een voorbeeldfoto hebben (oefeningen/fotos/<CODE>-0.webp en -1.webp). GEGENEREERD door
// scripts/gen-oefening-fotos.mjs (${vandaag}): niet met de hand aanpassen.
;(() => {
  const codes = new Set(${JSON.stringify(gelukt.sort())})
  globalThis.TarappFotos = Object.freeze({ has: (code) => codes.has(code), aantal: codes.size })
})()
`,
)
await writeFile(
  new URL('BRON.md', FOTOS),
  `# Bron van de voorbeeldfoto's

- **Bron:** [free-exercise-db](https://github.com/yuhonas/free-exercise-db) van yuhonas. De README noemt het project
  publiek domein ("Unlicense"). Er staat geen LICENSE-bestand bij en waar de foto's oorspronkelijk vandaan komen,
  staat er niet bij.
- **Keuze:** Oscar heeft op 8 december 2026 gekozen voor optie A: toch gebruiken, omdat Tarapp privé is (alleen
  Oscar en Tara, achter de Google-login). Zie \`docs/oefening-plaatjes-beslissingen.md\`.
- **Bewerking:** verkleind naar 480 px breed, webp (kwaliteit 70), door \`scripts/gen-oefening-fotos.mjs\`.
- **Koppeling:** per Strava-code welke free-exercise-db-oefening erbij hoort: \`TarappSpieren.bron\` in
  \`oefeningen/spieren.js\`.
- ${gelukt.length} oefeningen, ${gelukt.length * 2} foto's, samen ${Math.round(bytes / 1024)} KB (${vandaag}).
`,
)
console.log(`${gelukt.length} oefeningen met foto's, ${Math.round(bytes / 1024)} KB; mislukt: ${mislukt.length}`)
for (const m of mislukt) console.log('  ' + m)
