import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normaliseerPlan,
  typeVan,
  voegPlanSamen,
  doorGebruikerAangepast,
  tellingTekst,
  isNieuwer,
  verkeerslicht,
  valideerCheckin,
  valideerStatus,
  valideerAntwoord,
  voegCheckinSamen,
  voegStatusSamen,
  voegAntwoordSamen,
  statusVanSessie,
  regelsTekst,
  amsDatum,
  amsIso,
  maandag,
  plusDagen,
} from '../../public/sportagenda/coach/kern.js'

// ---------- Hulpjes ----------

let n = 0
const uid = () => `id${++n}`
const plan = (dagen, extra = {}) => ({
  schema: 'tarapp-coach-plan/1',
  profiel: 'oscar',
  versie: '2026-12-03T15:00:00+01:00',
  naam: 'Opbouw',
  weken: [{ code: 'L1', periode: 'start', km: 10, dagen }],
  ...extra,
})
const VANDAAG = '2026-12-09' // woensdag; maandag = 2026-12-07

// ---------- Soorten ----------

test('type-mapping: alle bekende soorten, skiberg = luhrs, rust = geen training', () => {
  const verwacht = { gym: 'gym', run: 'hardlopen', long: 'hardlopen', luhrs: 'hardlopen', afdaal: 'hardlopen', woonwerk: 'hardlopen', klim: 'klimmen', race: 'wedstrijd', thuis: 'thuis', fiets: 'fietsen', wandel: 'wandelen' }
  for (const [t, id] of Object.entries(verwacht)) assert.equal(typeVan(t).typeId, id, t)
  assert.deepEqual(typeVan('Skiberg'), { coachType: 'luhrs', typeId: 'hardlopen' })
  assert.equal(typeVan('rust').typeId, null)
})

test('type-mapping: onbekend wordt overig met een waarschuwing, nooit een fout', () => {
  const w = []
  assert.deepEqual(typeVan('kitesurfen', (m) => w.push(m)), { coachType: 'overig', typeId: 'overig' })
  assert.deepEqual(typeVan(undefined, (m) => w.push(m)).typeId, 'overig')
  assert.equal(w.length, 2)
  assert.match(w[0], /kitesurfen/)
})

// ---------- Plan normaliseren ----------

test('normaliseren: oude velden, meerdere sessies per dag, ids en notities', () => {
  const p = normaliseerPlan(
    plan([
      { id: '2026-12-08-run', dag: 'dinsdag', datum: '2026-12-08', sessie: 'rustig onverhard', omvang: '3 km', type: 'run', doel_hr: { max: 145 }, notitie: 'vlak' },
      { dag: 'zaterdag', datum: '2026-12-12', sessies: [{ sessie: 'long run', omvang: '5 km', type: 'long', check48: true }, { sessie: 'gym', type: 'gym', omvang: '45 min' }, { sessie: 'gym 2', type: 'gym' }] },
      { dag: 'zondag', datum: '2026-12-13', type: 'rust', sessie: 'rust' },
    ]),
  )
  assert.deepEqual(p.sessies.map((s) => s.coachId), ['2026-12-08-run', '2026-12-12-long-1', '2026-12-12-gym-1', '2026-12-12-gym-2'])
  assert.equal(p.sessies[0].titel, 'Rustig onverhard')
  assert.equal(p.sessies[0].afstandKm, 3)
  assert.equal(p.sessies[1].check48, true)
  assert.equal(p.sessies[2].duurMin, 45)
  assert.equal(p.weken[0].start, '2026-12-07')
})

test('normaliseren: dubbele id krijgt een volgnummer, dag zonder datum wordt overgeslagen', () => {
  const w = []
  const p = normaliseerPlan(plan([{ id: 'x', datum: '2026-12-08', type: 'run' }, { id: 'x', datum: '2026-12-09', type: 'run' }, { dag: 'maandag', type: 'run' }]), { waarschuw: (m) => w.push(m) })
  assert.deepEqual(p.sessies.map((s) => s.coachId), ['x', 'x-2'])
  assert.equal(w.length, 2)
})

test('normaliseren: geen plan = duidelijke fout; ongeldige zones = geen zones', () => {
  assert.throws(() => normaliseerPlan({ naam: 'x' }), /geen coachplan/)
  assert.equal(normaliseerPlan(plan([], { zones: { Z1: [0, 'x'] } })).zones, null)
  assert.deepEqual(normaliseerPlan(plan([], { pijnplekken: ['Knie', 'hiel links', '<b>'] })).pijnplekken, ['knie', 'hiel links'])
})

test('versie: alleen hoger telt', () => {
  assert.equal(isNieuwer('2026-12-03T15:00:00+01:00', '2026-12-03T14:00:00+01:00'), true)
  assert.equal(isNieuwer('2026-12-03T15:00:00+01:00', '2026-12-03T15:00:00+01:00'), false)
  assert.equal(isNieuwer('2026-12-03T14:00:00Z', '2026-12-03T15:30:00+01:00'), false) // zelfde moment: 15:00+01 = 14:00Z
  assert.equal(isNieuwer('v2', null), true)
  assert.equal(isNieuwer('', 'v1'), false)
})

// ---------- Samenvoegen ----------

function startToestand() {
  const p = normaliseerPlan(
    plan([
      { id: 'verleden', datum: '2026-12-01', sessie: 'oud', type: 'run' }, // vorige week: niet inplannen
      { id: 'ma', datum: '2026-12-07', sessie: 'gym', type: 'gym' },
      { id: 'di', datum: '2026-12-08', sessie: 'rustig', omvang: '3 km', type: 'run' },
      { id: 'do', datum: '2026-12-10', sessie: 'skiberg', omvang: '4 km', type: 'luhrs' },
      { id: 'vr', datum: '2026-12-11', sessie: 'fietsen', type: 'fiets' },
      { id: 'za', datum: '2026-12-12', sessie: 'long', omvang: '5 km', type: 'long' },
    ]),
  )
  const eigen = { id: 'eigen1', typeId: 'klimmen', title: 'Klimmen met Tara', date: '2026-12-10', done: false }
  const r = voegPlanSamen({ sessions: [eigen], blocks: [] }, p, { vandaag: VANDAAG, uid })
  return { r, eigen }
}

test('samenvoegen: eerste plan zet sessies vanaf deze week erbij, als blok met bron coach', () => {
  const { r, eigen } = startToestand()
  assert.equal(r.telling.nieuw, 5)
  assert.ok(!r.sessions.some((s) => s.coachId === 'verleden'))
  assert.equal(r.blocks.length, 1)
  assert.equal(r.blok.bron, 'coach')
  const di = r.sessions.find((s) => s.coachId === 'di')
  assert.equal(di.bron, 'coach')
  assert.equal(di.id, 'c_di', 'vaste id: geen dubbelen als een tweede apparaat hetzelfde plan ophaalt')
  assert.equal(r.blok.id, 'coachplan_oscar')
  assert.equal(di.blockId, r.blok.id)
  assert.equal(di.typeId, 'hardlopen')
  assert.equal(di.note, '3 km')
  assert.ok(r.sessions.includes(eigen), 'eigen sessie onaangeroerd')
})

test('samenvoegen: nieuw, gewijzigd, vervallen, door de gebruiker aangepast en afgevinkt verleden', () => {
  const { r } = startToestand()
  const s = r.sessions.map((x) => ({ ...x }))
  const vind = (id) => s.find((x) => x.coachId === id)
  vind('ma').done = true // afgevinkt, en de coach wil hem weg: blijft
  vind('di').done = true // afgevinkt, coach wijzigt hem: blijft zoals hij was
  vind('vr').date = '2026-12-13' // door Oscar verschoven: zijn versie blijft
  const vrVoor = { ...vind('vr') }
  const p2 = normaliseerPlan(
    plan(
      [
        { id: 'di', datum: '2026-12-08', sessie: 'rustig', omvang: '4 km', type: 'run' },
        { id: 'do', datum: '2026-12-10', sessie: 'skiberg', omvang: '6 km', type: 'luhrs' }, // gewijzigd
        { id: 'vr', datum: '2026-12-11', sessie: 'fietsen lang', type: 'fiets' }, // coach wijzigt, maar Oscar verschoof hem
        { id: 'zo', datum: '2026-12-13', sessie: 'wandelen', type: 'wandel' }, // nieuw
        // 'ma' (afgevinkt) en 'za' (toekomst, open) staan er niet meer in
      ],
      { versie: '2026-12-09T08:00:00+01:00' },
    ),
  )
  const r2 = voegPlanSamen({ sessions: s, blocks: r.blocks }, p2, { vandaag: VANDAAG, uid })
  assert.deepEqual(r2.telling, { nieuw: 1, aangepast: 1, vervallen: 1, behouden: 1, overschreven: 0 })
  assert.equal(tellingTekst(r2.telling), '1 nieuw · 1 aangepast · 1 vervallen')
  const v = (id) => r2.sessions.find((x) => x.coachId === id)
  assert.ok(v('ma')?.done, 'afgevinkte sessie blijft, ook al staat hij niet meer in het plan')
  assert.equal(v('di').note, '3 km', 'afgevinkt verleden wordt niet herschreven')
  assert.equal(v('do').note, '6 km')
  assert.equal(v('vr').date, '2026-12-13')
  assert.equal(v('vr').title, vrVoor.title)
  assert.equal(v('vr').aangepast, true)
  assert.equal(v('za'), undefined, 'open toekomstige sessie die niet meer in het plan staat is weg')
  assert.ok(v('zo'))
  assert.equal(r2.blocks.length, 1, 'zelfde blok, niet een tweede')
  assert.ok(r2.sessions.some((x) => x.id === 'eigen1'))
  // De invoer is niet veranderd.
  assert.equal(s.find((x) => x.coachId === 'do').note, '4 km')
})

test('samenvoegen: vervallen alleen vanaf vandaag; gisteren open blijft staan', () => {
  const p = normaliseerPlan(plan([{ id: 'ma', datum: '2026-12-07', type: 'gym' }, { id: 'wo', datum: '2026-12-09', type: 'gym' }]))
  const r = voegPlanSamen({ sessions: [], blocks: [] }, p, { vandaag: VANDAAG, uid })
  const r2 = voegPlanSamen(r, normaliseerPlan(plan([])), { vandaag: VANDAAG, uid })
  assert.deepEqual(r2.sessions.map((s) => s.coachId), ['ma'])
  assert.equal(r2.telling.vervallen, 1)
})

test('samenvoegen: zelf aangepaste toekomstige sessie die uit het plan valt, blijft staan', () => {
  const p = normaliseerPlan(plan([{ id: 'za', datum: '2026-12-12', type: 'long', sessie: 'long' }]))
  const r = voegPlanSamen({ sessions: [], blocks: [] }, p, { vandaag: VANDAAG, uid })
  r.sessions[0] = { ...r.sessions[0], title: 'Long run met Pim' }
  assert.equal(doorGebruikerAangepast(r.sessions[0]), true)
  const r2 = voegPlanSamen(r, normaliseerPlan(plan([])), { vandaag: VANDAAG, uid })
  assert.equal(r2.sessions.length, 1)
  assert.equal(r2.telling.vervallen, 0)
})

test('samenvoegen met akkoord: de coach wint ook bij zelf aangepaste en verschoven sessies', () => {
  const p = normaliseerPlan(
    plan([
      { id: 'do', datum: '2026-12-10', sessie: 'fietsen', type: 'fiets' },
      { id: 'za', datum: '2026-12-12', sessie: 'long', omvang: '5 km', type: 'long' },
    ]),
  )
  const r = voegPlanSamen({ sessions: [], blocks: [] }, p, { vandaag: VANDAAG, uid })
  const s = r.sessions.map((x) => ({ ...x }))
  s.find((x) => x.coachId === 'do').date = '2026-12-11' // door Oscar verschoven
  s.find((x) => x.coachId === 'za').title = 'Long run met Pim' // door Oscar aangepast
  const p2 = normaliseerPlan(plan([{ id: 'do', datum: '2026-12-10', sessie: 'testrun 2 km', omvang: '2 km', type: 'run' }], { versie: '2026-12-09T09:00:00+01:00' }))
  // Zonder akkoord: zijn versie blijft, en 'za' (zelf aangepast) vervalt niet.
  const zonder = voegPlanSamen({ sessions: s, blocks: r.blocks }, p2, { vandaag: VANDAAG, uid })
  assert.equal(zonder.sessions.find((x) => x.coachId === 'do').date, '2026-12-11')
  assert.ok(zonder.sessions.find((x) => x.coachId === 'za'))
  // Met akkoord: coachversie, en de zelf aangepaste sessie die uit het plan viel is weg.
  const met = voegPlanSamen({ sessions: s, blocks: r.blocks }, p2, { vandaag: VANDAAG, uid, overschrijfEigen: true })
  const d = met.sessions.find((x) => x.coachId === 'do')
  assert.equal(d.date, '2026-12-10')
  assert.equal(d.typeId, 'hardlopen')
  assert.equal(d.aangepast, undefined)
  assert.equal(doorGebruikerAangepast(d), false, 'na akkoord weer gewoon een coachtraining')
  assert.equal(met.sessions.find((x) => x.coachId === 'za'), undefined)
  assert.equal(met.telling.overschreven, 1)
  assert.equal(met.telling.vervallen, 1)
  assert.equal(met.wijzigingen.find((x) => x.soort === 'vervallen').eigen, true)
  assert.equal(tellingTekst(met.telling), '1 aangepast · 1 vervallen')
})

test('samenvoegen met akkoord: afgevinkt en een rood-wissel wegens pijn blijven staan', () => {
  const p = normaliseerPlan(plan([{ id: 'di', datum: '2026-12-08', sessie: 'rustig', omvang: '3 km', type: 'run' }, { id: 'wo', datum: '2026-12-09', sessie: 'rustig', omvang: '3 km', type: 'run' }]))
  const r = voegPlanSamen({ sessions: [], blocks: [] }, p, { vandaag: VANDAAG, uid })
  const s = r.sessions.map((x) => ({ ...x }))
  Object.assign(s.find((x) => x.coachId === 'di'), { done: true, title: 'anders gedaan' })
  Object.assign(s.find((x) => x.coachId === 'wo'), { typeId: 'fietsen', aangepast: true, coachStatus: { status: 'aangepast', reden: 'pijn' } })
  const p2 = normaliseerPlan(plan([{ id: 'di', datum: '2026-12-08', sessie: 'rustig', omvang: '4 km', type: 'run' }, { id: 'wo', datum: '2026-12-09', sessie: 'rustig', omvang: '4 km', type: 'run' }], { versie: '2026-12-09T09:00:00+01:00' }))
  const met = voegPlanSamen({ sessions: s, blocks: r.blocks }, p2, { vandaag: VANDAAG, uid, overschrijfEigen: true })
  assert.equal(met.sessions.find((x) => x.coachId === 'di').title, 'anders gedaan')
  assert.equal(met.sessions.find((x) => x.coachId === 'wo').typeId, 'fietsen')
  assert.equal(met.telling.overschreven, 0)
  const leeg = voegPlanSamen({ sessions: s, blocks: r.blocks }, normaliseerPlan(plan([], { versie: '2026-12-09T10:00:00+01:00' })), { vandaag: VANDAAG, uid, overschrijfEigen: true })
  assert.ok(leeg.sessions.find((x) => x.coachId === 'wo'), 'rood-wissel vervalt niet')
})

test('samenvoegen: pijnplekken, zones en regels komen op het blok', () => {
  const p = normaliseerPlan(
    plan([], {
      pijnplekken: ['knie', 'hiel links'],
      zones: { Z1: [0, 125], Z2: [126, 156], Z3: [157, 172], Z4: [173, 187], Z5: [188, 220] },
      regels: { verkeerslicht: { knie: { groen_tijdens_max: 2, rood_tijdens_min: 4 }, rood_bij_mank: true } },
    }),
  )
  const r = voegPlanSamen({ sessions: [], blocks: [{ id: 'ander', naam: 'Eigen blok', painSpot: 'scheen' }] }, p, { vandaag: VANDAAG, uid })
  assert.equal(r.blocks.length, 2)
  assert.deepEqual(r.blok.pijnplekken, ['knie', 'hiel links'])
  assert.equal(r.blok.painSpot, 'knie')
  assert.equal(r.blok.zones.Z2[1], 156)
  assert.deepEqual(r.blok.regels, ['Knie: groen ≤2 tijdens, rood ≥4 tijdens', 'Mank gelopen of moeten stoppen: rood'])
  assert.deepEqual(regelsTekst(null), [])
})

// ---------- Verkeerslicht ----------

const dag = (datum, ochtend, na) => ({ datum, ochtend: ochtend ? { pijn: ochtend } : null, na_training: na || [] })

test('verkeerslicht knie: groen, geel en rood met de standaarddrempels', () => {
  assert.equal(verkeerslicht([dag('2026-12-09', { knie: 1 }, [{ pijn_tijdens: { knie: 2 } }])]).kleur, 'groen')
  const geel = verkeerslicht([dag('2026-12-09', { knie: 1 }, [{ pijn_tijdens: { knie: 3 } }])])
  assert.equal(geel.kleur, 'geel')
  assert.deepEqual(geel.reden, ['knie 3 tijdens de training'])
  assert.equal(verkeerslicht([dag('2026-12-09', { knie: 0 }, [{ pijn_tijdens: { knie: 4 } }])]).kleur, 'rood')
  assert.equal(verkeerslicht([dag('2026-12-09', { knie: 2 })]).kleur, 'geel', 'ochtend 2 is boven de groene grens')
})

test('verkeerslicht knie: hoger dan gisteren is geel, training van gisteren telt mee', () => {
  const r = verkeerslicht([dag('2026-12-08', { knie: 0 }, [{ pijn_tijdens: { knie: 1 } }]), dag('2026-12-09', { knie: 1 })])
  assert.equal(r.kleur, 'geel')
  assert.match(r.reden[0], /hoger dan gisteren \(0 → 1\)/)
  const rood = verkeerslicht([dag('2026-12-08', null, [{ pijn_tijdens: { knie: 5 } }]), dag('2026-12-09', { knie: 0 })])
  assert.equal(rood.kleur, 'rood')
})

test('verkeerslicht: mank is altijd rood (tenzij de coach het uitzet)', () => {
  const c = [dag('2026-12-09', { knie: 0 }, [{ pijn_tijdens: { knie: 0 }, mank: true }])]
  assert.deepEqual(verkeerslicht(c), { kleur: 'rood', reden: ['mank gelopen of moeten stoppen'], perPlek: { knie: 'groen' } })
  assert.equal(verkeerslicht(c, { rood_bij_mank: false }).kleur, 'groen')
})

test('verkeerslicht hiel: basis = mediaan van de laatste 7 ochtenden', () => {
  const week = ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'].map((d, i) => dag(d, { 'hiel links': [2, 1, 2, 3, 2, 1, 2][i] }))
  assert.equal(verkeerslicht([...week, dag('2026-12-09', { 'hiel links': 2 })]).kleur, 'groen')
  const geel = verkeerslicht([...week, dag('2026-12-09', { 'hiel links': 4 })])
  assert.equal(geel.kleur, 'geel')
  assert.deepEqual(geel.reden, ['hiel links ochtend +2 boven de basis'])
  assert.equal(verkeerslicht([...week, dag('2026-12-09', { 'hiel links': 5 })]).kleur, 'rood')
  assert.equal(verkeerslicht([...week, dag('2026-12-09', { 'hiel links': 2 }, [{ pijn_tijdens: { 'hiel links': 4 } }])]).kleur, 'geel', 'hiel >3 tijdens is niet groen')
})

test('verkeerslicht hiel: drie dagen op rij gestegen is rood, ook zonder basis', () => {
  const c = [dag('2026-12-06', { 'hiel rechts': 0 }), dag('2026-12-07', { 'hiel rechts': 1 }), dag('2026-12-08', { 'hiel rechts': 2 }), dag('2026-12-09', { 'hiel rechts': 3 })]
  const r = verkeerslicht(c)
  assert.equal(r.kleur, 'rood')
  assert.match(r.reden.join(), /3 dagen op rij gestegen/)
  // Een gat in de reeks telt niet als "op rij".
  const gat = [c[0], c[1], c[3]]
  assert.notEqual(verkeerslicht(gat).kleur, 'rood')
})

test('verkeerslicht hiel: te weinig ochtenden voor een basis = alleen de pijn tijdens telt', () => {
  assert.equal(verkeerslicht([dag('2026-12-08', { 'hiel links': 1 }), dag('2026-12-09', { 'hiel links': 6 })]).kleur, 'groen')
})

test('verkeerslicht: drempels uit het plan gaan voor, eigen regel per plek ook', () => {
  const c = [dag('2026-12-09', { knie: 0 }, [{ pijn_tijdens: { knie: 3 } }])]
  assert.equal(verkeerslicht(c, { knie: { groen_tijdens_max: 3, rood_tijdens_min: 5 } }).kleur, 'groen')
  assert.equal(verkeerslicht(c, { knie: { rood_tijdens_min: 3 } }).kleur, 'rood')
  const s = [dag('2026-12-09', { scheen: 2 })]
  assert.equal(verkeerslicht(s).kleur, 'geel', 'onbekende plek volgt de kniestijl')
  assert.equal(verkeerslicht(s, { scheen: { groen_ochtend_max: 2 } }).kleur, 'groen')
})

test('verkeerslicht: geen gegevens of alles null = geen kleur; ergste plek wint', () => {
  assert.deepEqual(verkeerslicht([]), { kleur: null, reden: [], perPlek: {} })
  assert.equal(verkeerslicht([dag('2026-12-09', { knie: null, 'hiel links': null })]).kleur, null)
  const r = verkeerslicht([dag('2026-12-09', { knie: 0, 'hiel links': 0 }, [{ pijn_tijdens: { knie: 4, 'hiel links': 4 } }])])
  assert.equal(r.kleur, 'rood')
  assert.deepEqual(r.perPlek, { 'hiel links': 'geel', knie: 'rood' })
  assert.deepEqual(r.reden, ['knie 4 tijdens de training'])
  // Object per datum mag ook.
  assert.equal(verkeerslicht({ a: dag('2026-12-09', { knie: 0 }) }).kleur, 'groen')
})

// ---------- Validatie ----------

const id = 'abcdefgh1234'
test('check-in valideren: geldig voorbeeld uit de opdracht', () => {
  const r = valideerCheckin(
    {
      id,
      datum: '2027-01-14',
      ochtend: { tijd: '06:12', pijn: { knie: 1, 'hiel links': 3, 'hiel rechts': 2 }, stijfheid_hiel: '5-30', werkdag: 'zwaar', rusthartslag: 52, notitie: null, check48: { sessie_id: '2027-01-12-run', knie: 1 } },
      na_training: [{ sessie_id: '2027-01-14-run', pijn_tijdens: { knie: 1, 'hiel links': 2, 'hiel rechts': 2 }, rpe: 4, mank: false, notitie: null }],
      verkeerslicht: { kleur: 'geel', reden: ['hiel links ochtend +2 boven basis'] },
    },
    { vandaag: '2027-01-14' },
  )
  assert.equal(r.ok, true, r.fout)
  assert.equal(r.waarde.ochtend.pijn['hiel links'], 3)
})

test('check-in valideren: buiten 0–10, onbekende velden, toekomst en kapotte id worden geweigerd', () => {
  const v = (b) => valideerCheckin({ id, datum: '2027-01-14', ...b }, { vandaag: '2027-01-14' })
  assert.match(v({ ochtend: { pijn: { knie: 11 } } }).fout, /0 tot 10/)
  assert.match(v({ ochtend: { pijn: { knie: 2.5 } } }).fout, /heel getal/)
  assert.match(v({ ochtend: { hoofdpijn: 1 } }).fout, /onbekend veld ochtend.hoofdpijn/)
  assert.match(v({ extra: 1 }).fout, /onbekend veld/)
  assert.match(v({ ochtend: { stijfheid_hiel: 'veel' } }).fout, /stijfheid_hiel/)
  assert.match(v({ na_training: [{ sessie_id: 'x', rpe: 0 }] }).fout, /1 tot 10/)
  assert.match(v({ na_training: [{ sessie_id: 'x', mank: 'ja' }] }).fout, /ja\/nee/)
  assert.match(valideerCheckin({ id, datum: '2027-01-16' }, { vandaag: '2027-01-14' }).fout, /toekomst/)
  assert.equal(valideerCheckin({ id, datum: '2027-01-15' }, { vandaag: '2027-01-14' }).ok, true, 'morgen mag nog')
  assert.match(valideerCheckin({ id: 'kort', datum: '2027-01-14' }, { vandaag: '2027-01-14' }).fout, /id/)
  assert.match(valideerCheckin({ id, datum: '2027-02-30' }, { vandaag: '2027-01-14' }).fout, /YYYY-MM-DD/)
  assert.match(valideerCheckin(null).fout, /object/)
})

test('check-in valideren: null blijft null (niet ingevuld), geen 0', () => {
  const r = valideerCheckin({ id, datum: '2027-01-14', ochtend: { pijn: { knie: null }, rusthartslag: null } }, { vandaag: '2027-01-14' })
  assert.deepEqual(r.waarde.ochtend, { pijn: { knie: null }, rusthartslag: null })
})

test('status en antwoord valideren', () => {
  const s = valideerStatus({ id, datum: '2027-01-14', sessies: [{ sessie_id: 'a', status: 'overgeslagen', reden: 'pijn', reden_tekst: 'knie zeurde' }], berichten_gelezen: ['b1'] }, { vandaag: '2027-01-14' })
  assert.equal(s.ok, true, s.fout)
  assert.match(valideerStatus({ id, datum: '2027-01-14', sessies: [{ sessie_id: 'a', status: 'misschien' }] }, { vandaag: '2027-01-14' }).fout, /status/)
  assert.match(valideerStatus({ id, datum: '2027-01-14', sessies: [{ sessie_id: 'a' }] }, { vandaag: '2027-01-14' }).fout, /ontbreekt/)
  assert.match(valideerStatus({ id, datum: '2027-01-14' }, { vandaag: '2027-01-14' }).fout, /leeg/)
  assert.equal(valideerAntwoord({ id, datum: '2027-01-14', vraag_id: 'sessie-gisteren', antwoord: 'Goed' }, { vandaag: '2027-01-14' }).ok, true)
  assert.match(valideerAntwoord({ id, datum: '2027-01-14', vraag_id: 'q' }, { vandaag: '2027-01-14' }).fout, /leeg/)
})

// ---------- Samenvoegen in dagbestanden ----------

const NU = Date.parse('2027-01-14T18:40:00Z')
test('check-in samenvoegen: laatste waarde per veld wint, na_training op sessie_id', () => {
  const a = voegCheckinSamen(null, { datum: '2027-01-14', ochtend: { tijd: '06:12', pijn: { knie: 1, 'hiel links': 3 }, werkdag: 'zwaar' } }, { profiel: 'oscar', nu: NU })
  assert.equal(a.schema, 'tarapp-checkin/1')
  assert.equal(a.ochtend.notitie, null)
  assert.equal(a.bijgewerkt, '2027-01-14T19:40:00+01:00')
  const b = voegCheckinSamen(a, { datum: '2027-01-14', ochtend: { pijn: { knie: 2 } }, na_training: [{ sessie_id: 'r1', pijn_tijdens: { knie: 1 }, rpe: 4, mank: false, notitie: null }] }, { profiel: 'oscar', nu: NU })
  assert.deepEqual(b.ochtend.pijn, { knie: 2, 'hiel links': 3 })
  assert.equal(b.ochtend.werkdag, 'zwaar')
  const c = voegCheckinSamen(b, { datum: '2027-01-14', na_training: [{ sessie_id: 'r1', rpe: 5 }, { sessie_id: 'r2', rpe: 3 }], verkeerslicht: { kleur: 'geel', reden: [] } }, { profiel: 'oscar', nu: NU })
  assert.equal(c.na_training.length, 2)
  assert.equal(c.na_training[0].rpe, 5)
  assert.deepEqual(c.na_training[0].pijn_tijdens, { knie: 1 })
  assert.equal(c.verkeerslicht.kleur, 'geel')
  // Nog een keer hetzelfde: zelfde uitkomst (idempotent).
  assert.deepEqual(voegCheckinSamen(c, { datum: '2027-01-14', na_training: [{ sessie_id: 'r2', rpe: 3 }] }, { profiel: 'oscar', nu: NU }), c)
})

test('status en antwoorden samenvoegen', () => {
  const a = voegStatusSamen(null, { datum: '2027-01-14', sessies: [{ sessie_id: 'a', status: 'gedaan' }], berichten_gelezen: ['m2'] }, { profiel: 'oscar', nu: NU })
  const b = voegStatusSamen(a, { datum: '2027-01-14', sessies: [{ sessie_id: 'a', status: 'aangepast', reden: 'pijn' }, { sessie_id: 'b', status: 'overgeslagen' }], berichten_gelezen: ['m1', 'm2'] }, { profiel: 'oscar', nu: NU })
  assert.deepEqual(b.sessies.map((s) => s.status), ['aangepast', 'overgeslagen'])
  assert.deepEqual(b.berichten_gelezen, ['m1', 'm2'])
  const x = voegAntwoordSamen(null, { datum: '2027-01-14', vraag_id: 'q1', antwoord: 'Goed', tekst: null }, { profiel: 'oscar', nu: NU })
  const y = voegAntwoordSamen(x, { datum: '2027-01-14', vraag_id: 'q1', antwoord: 'Zwaar', tekst: 'kuiten' }, { profiel: 'oscar', nu: NU })
  assert.equal(y.antwoorden.length, 1)
  assert.equal(y.antwoorden[0].antwoord, 'Zwaar')
  assert.equal(y.schema, 'tarapp-antwoord/1')
})

// ---------- Status van een training ----------

test('status van een training: gedaan, aangepast, overgeslagen en gemeten waarden', () => {
  const basis = { typeId: 'hardlopen', title: 'Rustig', date: '2027-01-12', time: '', duration: '', note: '3 km' }
  const s = { id: 'x', ...basis, bron: 'coach', coachId: 'r1', coachBasis: basis, coachInfo: { coachType: 'run' } }
  assert.equal(statusVanSessie({ ...s, done: false }).status, 'open')
  assert.equal(statusVanSessie({ ...s, done: true }).status, 'gedaan')
  const icu = statusVanSessie({ ...s, done: true, icuId: '9', duration: 31, distance: 3240 })
  assert.deepEqual(icu.werkelijk, { duur_min: 31, afstand_km: 3.24 })
  assert.equal(statusVanSessie({ ...s, done: true }).werkelijk, null, 'geplande duur is geen gemeten duur')
  const verschoven = statusVanSessie({ ...s, date: '2027-01-13' })
  assert.equal(verschoven.status, 'aangepast')
  assert.equal(verschoven.datum, '2027-01-12')
  assert.equal(verschoven.aangepast_naar.datum, '2027-01-13')
  const over = statusVanSessie({ ...s, coachStatus: { status: 'overgeslagen', reden: 'ziek', reden_tekst: 'griep' } })
  assert.deepEqual([over.status, over.reden, over.reden_tekst], ['overgeslagen', 'ziek', 'griep'])
  assert.equal(statusVanSessie({ id: 'eigen', typeId: 'gym' }), null)
})

// ---------- Tijd ----------

test('Amsterdamse tijd, ook rond de zomertijd', () => {
  assert.equal(amsIso(Date.parse('2027-01-14T18:40:00Z')), '2027-01-14T19:40:00+01:00')
  assert.equal(amsIso(Date.parse('2027-07-01T22:30:00Z')), '2027-07-02T00:30:00+02:00')
  assert.equal(amsDatum(Date.parse('2026-12-31T23:30:00Z')), '2027-01-01')
  assert.equal(maandag('2026-12-13'), '2026-12-07')
  assert.equal(plusDagen('2027-02-28', 1), '2027-03-01')
})

// ---------- Schema's (kracht, klimmen) in het plan ----------

const KRACHT = {
  A: { naam: 'Gym A — benen', noot: 'eerst klimmen', oefeningen: [{ oefening: 'Barbell hip thrust', sets: '3 × 8–10', kopje: 'Heup' }, { oefening: 'Side plank', sets: '2 × 20 s', superset: true }, { oefening: 'Inlopen', sets: '1 × 10 min' }] },
}
const metSchema = (extra = {}, kracht = KRACHT) =>
  normaliseerPlan(plan([{ datum: '2026-12-10', id: 'g1', sessie: 'Gym A', type: 'gym', schema: 'A', ...extra }], { kracht }))

test('schema: komt als Tarapp-schema mee en is aan de training gekoppeld', () => {
  const r = voegPlanSamen({ templates: [{ id: 'eigen', name: 'Push', exercises: [] }] }, metSchema(), { vandaag: VANDAAG })
  assert.deepEqual(r.templates.map((t) => t.id), ['eigen', 'ct_oscar_A'])
  const [a, b, c] = r.templates[1].exercises
  assert.deepEqual([a.sets, a.reps, a.unit, a.section], [3, '8–10', 'reps', 'Heup'])
  assert.deepEqual([b.sets, b.reps, b.unit, b.superset], [2, '20', 'sec', true])
  assert.deepEqual([c.sets, c.reps, c.unit], [1, '600', 'sec'])
  assert.equal(r.sessions[0].templateId, 'ct_oscar_A')
  assert.deepEqual(r.blok.templateIds, ['ct_oscar_A'])
})

test('schema: bestaande training krijgt het schema als wijziging, een eigen keuze en een afgevinkte training blijven', () => {
  const oud = voegPlanSamen({}, metSchema({ schema: undefined }, null), { vandaag: VANDAAG })
  assert.equal(oud.sessions[0].templateId, '')
  const r = voegPlanSamen(oud, metSchema(), { vandaag: VANDAAG })
  assert.equal(r.sessions[0].templateId, 'ct_oscar_A')
  assert.equal(r.telling.aangepast, 1)
  const eigen = { ...oud, sessions: [{ ...oud.sessions[0], templateId: 'mijn' }] }
  assert.equal(voegPlanSamen(eigen, metSchema(), { vandaag: VANDAAG }).sessions[0].templateId, 'mijn')
  const klaar = { ...oud, sessions: [{ ...oud.sessions[0], done: true }] }
  assert.equal(voegPlanSamen(klaar, metSchema(), { vandaag: VANDAAG }).sessions[0].templateId, '')
})

test('schema: zelfde inhoud laat je eigen aanpassing staan; nieuwe inhoud vervangt maar houdt je gewicht', () => {
  const een = voegPlanSamen({}, metSchema(), { vandaag: VANDAAG })
  een.templates[0].exercises[0].weight = '40'
  const gelijk = voegPlanSamen(een, metSchema(), { vandaag: VANDAAG })
  assert.equal(gelijk.templates[0], een.templates[0])
  assert.equal(gelijk.wijzigingen.length, 0)
  const k = structuredClone(KRACHT)
  k.A.oefeningen[0].sets = '4 × 6'
  const anders = voegPlanSamen(een, metSchema({}, k), { vandaag: VANDAAG })
  assert.deepEqual([anders.templates[0].exercises[0].sets, anders.templates[0].exercises[0].weight], [4, '40'])
  assert.match(anders.wijzigingen[0].titel, /Schema: Gym A/)
})

test('schema: vervallen schema verdwijnt, onbekende of kapotte schemas geven alleen een waarschuwing', () => {
  const een = voegPlanSamen({}, metSchema(), { vandaag: VANDAAG })
  const weg = voegPlanSamen(een, metSchema({ schema: undefined }, null), { vandaag: VANDAAG })
  assert.deepEqual([weg.templates.length, weg.sessions[0].templateId], [0, ''])
  const w = []
  const p = normaliseerPlan(plan([{ datum: '2026-12-10', type: 'gym', schema: 'X' }], { kracht: { B: { naam: 'kapot' } } }), { waarschuw: (m) => w.push(m) })
  assert.equal(p.sessies[0].schema, '')
  assert.equal(w.length, 2)
})

test('volgorde: een nieuwe versie zet de trainingen van een dag in de volgorde van het plan', () => {
  const g = { id: 'g', sessie: 'Gym', type: 'gym' }
  const k = { id: 'k', sessie: 'Klimmen', type: 'klim' }
  const p = (...sessies) => normaliseerPlan(plan([{ datum: '2026-12-10', sessies }]))
  const een = voegPlanSamen({ sessions: [{ id: 'eigen', date: '2026-12-10' }] }, p(g, k), { vandaag: VANDAAG })
  const twee = voegPlanSamen(een, p(k, g), { vandaag: VANDAAG })
  assert.deepEqual(twee.sessions.map((s) => s.coachId || s.id), ['eigen', 'k', 'g'])
})
