// Haalt de lijst met geldige exercise_type-codes uit Strava's uploaddocumentatie en schrijft
// public/sportagenda/oefeningen/strava-codes.js (een gewoon script, net als profielen.js).
//
//   node scripts/gen-strava-oefeningen.mjs            # van developers.strava.com
//   node scripts/gen-strava-oefeningen.mjs pagina.html  # van een opgeslagen kopie
//
// Opnieuw draaien als Strava de lijst uitbreidt; tests/strava/bibliotheek.test.mjs controleert daarna
// of alle codes in de bibliotheek nog bestaan.
import fs from 'node:fs'

const BRON = 'https://developers.strava.com/docs/uploads/'
const UIT = new URL('../public/sportagenda/oefeningen/strava-codes.js', import.meta.url)

const bestand = process.argv[2]
const html = bestand
  ? fs.readFileSync(bestand, 'utf8')
  : await fetch(BRON).then((r) => {
      if (!r.ok) throw new Error(`${BRON} gaf HTTP ${r.status}`)
      return r.text()
    })

const tekst = html
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
  .replace(/<br\s*\/?>|<\/(p|li|tr|h\d|pre|div)>/gi, '\n')
  .replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&')
  .replace(/&nbsp;/g, ' ')

const start = tekst.indexOf('The following exercise_type values are supported')
const eind = tekst.indexOf('Example File', start)
if (start < 0 || eind < 0) throw new Error('Sectie "Supported Exercises" niet gevonden: is de pagina veranderd?')

const groepen = {}
for (const regel of tekst.slice(start, eind).split('\n')) {
  const m = regel.trim().match(/^([A-Za-z][A-Za-z ]+):\s*([A-Z0-9_]+(?:\s*,\s*[A-Z0-9_]+)*)\s*$/)
  if (m) groepen[m[1].trim()] = m[2].split(',').map((c) => c.trim())
}
const aantal = Object.values(groepen).flat().length
if (aantal < 400) throw new Error(`Maar ${aantal} codes gevonden: is de pagina veranderd?`)

const gelezen = new Date().toISOString().slice(0, 10)
const js = `'use strict'

// Geldige exercise_type-codes voor Strava's JSON-upload van krachttrainingen.
// GEGENEREERD door scripts/gen-strava-oefeningen.mjs: niet met de hand aanpassen.
// Bron: ${BRON} (gelezen ${gelezen}, ${aantal} codes in ${Object.keys(groepen).length} groepen).
;(() => {
  const groepen = ${JSON.stringify(groepen, null, 2).replace(/\n/g, '\n  ')}
  const alle = new Set(Object.values(groepen).flat())
  // SEATED_CABLE_ROW -> "Seated cable row"
  const label = (code) => code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ')
  globalThis.TarappStravaCodes = Object.freeze({
    bron: ${JSON.stringify(BRON)},
    gelezen: ${JSON.stringify(gelezen)},
    groepen,
    bestaat: (code) => alle.has(code),
    label,
  })
})()
`
fs.mkdirSync(new URL('.', UIT), { recursive: true })
fs.writeFileSync(UIT, js)
console.log(`${aantal} codes in ${Object.keys(groepen).length} groepen -> ${UIT.pathname}`)
