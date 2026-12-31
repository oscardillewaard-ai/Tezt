// Briefing renderen (coach/briefing.js): alle sectietypes, ontbrekende/onbekende velden, voedingsbalken, micro-status.
import './nep-opslag.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { alleBriefings, balkProcent, bewaar, kaartHtml, microStatus, nieuwste, openVragenVan, renderBriefing, tonenVragen } from '../../public/sportagenda/coach/briefing.js'
import { LS } from '../../public/sportagenda/coach/opslag.js'

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const doc = (html) => new JSDOM(`<div id="r">${html}</div>`).window.document.getElementById('r')

// Het voorbeeld uit de opdracht (§7b).
const VOORBEELD = {
  schema: 'tarapp-briefing/1',
  profiel: 'oscar',
  datum: '2027-01-14',
  modus: 'dag',
  gemaakt: '2027-01-14T05:47:00+01:00',
  kop: 'Knie/hiel: 🟡 — Skiberg van vandaag wordt 6 km vlak rustig',
  secties: [
    { titel: 'Gisteren', type: 'tabel', kolommen: ['gepland', 'gedaan', 'km', 'hm'], rijen: [['rustig 6 km', '6,2 km', '6,2', '12']] },
    { titel: 'Vandaag', type: 'lijst', items: ['Gym A — benen', 'kcal-doel 2.950'] },
    { titel: 'Debrief', type: 'tekst', tekst: 'HR netjes in Z2, drift 3%.' },
  ],
  voeding: {
    gisteren: { kcal: 2710, eiwit_g: 162, kh_g: 330, vet_g: 81, vezels_g: 31, volledig: true },
    doel: { kcal: 2950, eiwit_g: 175, kh_g: 350, vet_g: 78, vezels_g: 35 },
    week: { kcal: 2800, eiwit_g: 168, kh_g: 335, vet_g: 80, vezels_g: 29, dagen_volledig: 5 },
    micros: [{ stof: 'ijzer', eenheid: 'mg', min: 9, max: 12, referentie: 11, status: 'ok', bron: 'geschat', zekerheid: 'middel' }],
    tips: ['Kalium laag deze week: aardappel of banaan bij de lunch.'],
  },
  herstel: { gewicht_7d: 83.4, rusthartslag: 51, hrv: 58, slaap_min: 412, signalen: [] },
  vragen: [{ id: 'sessie-gisteren', tekst: 'Hoe voelde de run van gisteren?', opties: ['Makkelijk', 'Goed', 'Zwaar'], vrij: true }],
}

test('voorbeeld uit de opdracht: alle drie sectietypes, voeding, herstel en vraag', () => {
  const r = doc(renderBriefing(VOORBEELD, { esc }))
  assert.match(r.querySelector('.bf-kop').textContent, /Skiberg van vandaag/)
  // tabel
  const th = [...r.querySelectorAll('.bf-sectie table:not(.bf-micros) th')].map((x) => x.textContent)
  assert.deepEqual(th, ['gepland', 'gedaan', 'km', 'hm'])
  assert.equal(r.querySelector('.bf-sectie table:not(.bf-micros) td').textContent, 'rustig 6 km')
  // lijst
  assert.deepEqual(
    [...r.querySelectorAll('.bf-sectie > ul li')].slice(0, 2).map((x) => x.textContent),
    ['Gym A — benen', 'kcal-doel 2.950'],
  )
  // tekst
  assert.ok([...r.querySelectorAll('.coach-tekst')].some((x) => x.textContent === 'HR netjes in Z2, drift 3%.'))
  // voeding: 5 balken gisteren + 5 week
  assert.equal(r.querySelectorAll('.bf-balk').length, 10)
  assert.match(r.querySelector('.bf-voeding').textContent, /5 dagen volledig/)
  assert.match(r.querySelector('.bf-voeding').textContent, /Kalium laag/)
  // micro
  assert.equal(r.querySelector('.bf-micros .bf-status').className, 'bf-status ok')
  assert.equal(r.querySelector('.bf-micros .bf-bron').textContent, 'geschat')
  assert.match(r.querySelector('.bf-micros').textContent, /9–12 mg/)
  // herstel
  assert.match(r.textContent, /83,4/)
  assert.match(r.textContent, /6u52/)
  // vraag: drie knoppen en een tekstveld
  const v = r.querySelector('.bf-vraag')
  assert.equal(v.dataset.vraag, 'sessie-gisteren')
  assert.deepEqual([...v.querySelectorAll('[data-optie]')].map((b) => b.textContent), ['Makkelijk', 'Goed', 'Zwaar'])
  assert.ok(v.querySelector('.bf-vrij input'))
})

test('voedingsbalken: procent van het doel, afgekapt, en kleur onder/goed/boven', () => {
  assert.equal(balkProcent(2710, 2950), 92)
  assert.equal(balkProcent(5000, 2000), 130)
  assert.equal(balkProcent(0, 100), 0)
  assert.equal(balkProcent(null, 100), null)
  assert.equal(balkProcent(100, 0), null)
  assert.equal(balkProcent('100', 100), null, 'alleen echte getallen')
  const r = doc(renderBriefing({ voeding: { doel: { kcal: 2000, eiwit_g: 100, vet_g: 50 }, gisteren: { kcal: 1500, eiwit_g: 100, vet_g: 80 } } }, { esc }))
  assert.deepEqual(
    [...r.querySelectorAll('.bf-balk-vul')].map((x) => x.classList[1]),
    ['onder', 'goed', 'boven'],
  )
  assert.equal(r.querySelectorAll('.bf-balk').length, 3, 'zonder doel geen balk (kh_g, vezels_g)')
})

test('micro-status: ok / laag / onbekend / boven grens, onbekende status → onbekend; gemeten/geschat', () => {
  assert.deepEqual(microStatus('ok'), ['ok', 'ok'])
  assert.deepEqual(microStatus('laag'), ['laag', 'laag'])
  assert.deepEqual(microStatus('boven grens'), ['boven', 'boven grens'])
  assert.deepEqual(microStatus('boven_grens'), ['boven', 'boven grens'])
  assert.deepEqual(microStatus('raar'), ['onbekend', 'onbekend'])
  assert.deepEqual(microStatus(undefined), ['onbekend', 'onbekend'])
  const r = doc(
    renderBriefing(
      {
        voeding: {
          micros: [
            { stof: 'kalium', eenheid: 'mg', waarde: 2900, status: 'laag', bron: 'gemeten' },
            { stof: 'vit D', status: 'boven grens' },
            { stof: 'zink', status: 'wie weet' },
            { status: 'ok' }, // geen stof: overslaan
            'onzin',
          ],
        },
      },
      { esc },
    ),
  )
  const rijen = [...r.querySelectorAll('.bf-micros tbody tr')]
  assert.equal(rijen.length, 3)
  assert.deepEqual(
    rijen.map((x) => x.querySelector('.bf-status').className),
    ['bf-status laag', 'bf-status boven', 'bf-status onbekend'],
  )
  assert.equal(rijen[0].querySelector('.bf-bron.gemeten').textContent, 'gemeten')
  assert.match(rijen[0].textContent, /2\.900 mg/)
  assert.match(rijen[1].textContent, /\?/, 'zonder getallen een vraagteken, geen fout')
})

test('ontbrekende en onbekende velden: nooit een fout, onbekend sectietype overgeslagen', () => {
  for (const b of [null, undefined, 'tekst', 42, [], {}, { secties: 'nee' }, { secties: [null, 1, 'x', { type: 'grafiek', data: [1] }] }, { voeding: 'veel' }, { herstel: [] }, { vragen: {} }, { kop: { a: 1 } }]) {
    const html = renderBriefing(b, { esc })
    assert.equal(typeof html, 'string')
    assert.doesNotMatch(html, /undefined|\[object Object\]|NaN/)
  }
  const r = doc(renderBriefing({ kop: 'Hoi', toekomstigVeld: { x: 1 }, secties: [{ type: 'grafiek', titel: 'Nieuw' }, { type: 'tekst', titel: 'Oud', tekst: 'blijft' }] }, { esc }))
  assert.doesNotMatch(r.textContent, /Nieuw/)
  assert.match(r.textContent, /blijft/)
  // tabel met rijen als objecten en ongelijke lengtes
  const t = doc(renderBriefing({ secties: [{ type: 'tabel', kolommen: ['a', 'b'], rijen: [{ a: 1, b: 2 }, ['x'], ['p', 'q', 'r']] }] }, { esc }))
  assert.deepEqual([...t.querySelectorAll('tbody tr')].map((x) => x.children.length), [3, 3, 3])
  // lege lijst of tabel: geen kop zonder inhoud
  assert.equal(renderBriefing({ secties: [{ type: 'lijst', titel: 'Leeg', items: [] }, { type: 'tabel', titel: 'Leeg2', rijen: [] }] }, { esc }).includes('Leeg'), false)
})

test('tekst wordt altijd ontsnapt (geen HTML van buiten)', () => {
  const html = renderBriefing({ kop: '<img src=x onerror=alert(1)>', secties: [{ type: 'lijst', items: ['<b>x</b>'] }], vragen: [{ id: 'q1', tekst: '<script>', opties: ['"><svg>'] }] }, { esc })
  assert.doesNotMatch(html, /<img|<b>|<script>|<svg>/)
})

test('vragen: geldige id nodig; wat de check-in al vraagt (knie/hiel/pijn) wordt niet nog eens gesteld', () => {
  const b = {
    vragen: [
      { id: 'knie-ochtend', tekst: 'Knie vanochtend?', opties: ['0', '1'] },
      { id: 'hiel_links', tekst: 'Hiel?' },
      { id: 'pijn', tekst: 'Pijn?' },
      { id: 'sessie-gisteren', tekst: 'Hoe ging het?', opties: ['Goed'] },
      { id: 'met spatie', tekst: 'Ongeldig' },
      { tekst: 'Zonder id' },
      { id: 'leeg' },
      { id: 'kniebuiging-gym', tekst: 'Hoe ging de kniebuiging in de gym?' },
    ],
  }
  assert.deepEqual(
    tonenVragen(b).map((q) => q.id),
    ['sessie-gisteren', 'kniebuiging-gym'],
  )
})

test('gegeven antwoord is zichtbaar (gekozen knop en ✓)', () => {
  const r = doc(renderBriefing(VOORBEELD, { esc, antwoorden: { '2027-01-14|sessie-gisteren': { antwoord: 'Goed', tekst: null } } }))
  assert.equal(r.querySelector('[data-optie].on').textContent, 'Goed')
  assert.ok(r.querySelector('.bf-klaar'))
})

test('bewaren: nieuw of gewijzigd = true, ouder dan 30 dagen opgeruimd; kaart met badge tot hij gelezen is', () => {
  localStorage.clear()
  assert.equal(bewaar('2027-01-14', VOORBEELD, '2027-01-14'), true)
  assert.equal(bewaar('2027-01-14', VOORBEELD, '2027-01-14'), false, 'zelfde briefing: niet opnieuw "nieuw"')
  assert.equal(bewaar('2026-12-01', { kop: 'oud' }, '2027-01-14'), true)
  assert.equal(bewaar('2027-01-25', { kop: 'x' }, '2027-02-20'), true)
  assert.deepEqual(Object.keys(alleBriefings()), ['2027-01-25'], 'ouder dan 30 dagen lokaal opgeruimd')
  assert.equal(bewaar('geen-datum', VOORBEELD), false)

  localStorage.clear()
  bewaar('2027-01-14', VOORBEELD, '2027-01-14')
  const ctx = { esc }
  assert.equal(nieuwste('2027-01-14').datum, '2027-01-14')
  let k = doc(kaartHtml(ctx, '2027-01-14'))
  assert.ok(k.querySelector('.coach-badge'), 'nieuwe briefing: badge')
  assert.match(k.textContent, /Skiberg/)
  assert.equal(openVragenVan('2027-01-14').vragen.length, 1, 'vraag staat open')
  localStorage.setItem(LS.briefingGezien, JSON.stringify('2027-01-14|2027-01-14T05:47:00+01:00'))
  k = doc(kaartHtml(ctx, '2027-01-14'))
  assert.equal(k.querySelector('.coach-badge'), null, 'gelezen: geen badge meer')
  assert.equal(kaartHtml(ctx, '2027-01-20'), '', 'te oud voor de kaart (alleen nog in het archief)')
})

test('sectie balken: kolommen met waarde, doel-streepje en geplande week; rommel wordt overgeslagen', async () => {
  const { balkenItems, kopDelen, kaartTegels } = await import('../../public/sportagenda/coach/briefing.js')
  const s = {
    titel: 'Loop-km per week',
    type: 'balken',
    eenheid: 'km',
    items: [{ label: '2 nov', waarde: 23 }, ['9 nov', 31.8, 30], { label: '30 nov', waarde: 0, gepland: true }, { label: 'kapot', waarde: 'veel' }, { waarde: 5 }],
  }
  assert.equal(balkenItems(s).length, 3)
  const r = doc(renderBriefing({ secties: [s] }, { esc }))
  assert.equal(r.querySelectorAll('.bf-kolom').length, 3)
  assert.equal(r.querySelectorAll('.bf-kolom-doel').length, 1)
  assert.ok(r.querySelector('.bf-kolom.gepland'))
  assert.match(r.textContent, /31,8/)
  assert.match(r.textContent, /streepje = doel/)
  // Verkeerslicht vooraan de kop wordt een label
  assert.deepEqual(kopDelen('🟡 Vandaag rustig'), { licht: ['geel', 'Geel'], tekst: 'Vandaag rustig' })
  assert.equal(kopDelen('Geen licht').licht, null)
  assert.match(doc(renderBriefing({ kop: '🔴 Niet lopen' }, { esc })).querySelector('.bf-licht.rood').textContent, /Rood/)
  // Tegels: alleen gemeten waarden, onvolledige dag gemarkeerd
  const t = kaartTegels({ voeding: { gisteren: { kcal: 994, volledig: false }, doel: { kcal: 2800, eiwit_g: 165 }, week: { eiwit_g: 136 } }, herstel: { rusthartslag: null, hrv: 43 } })
  assert.deepEqual(
    t.map((x) => x[1]),
    ['kcal gisteren (onvolledig)', 'eiwit (week)', 'HRV'],
  )
  assert.equal(t[1][2], 'laag')
})
