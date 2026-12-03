// De offline-wachtrij van de app (coach/opslag.js + coach/sync.js), zonder netwerk.
import './nep-opslag.mjs' // eerst: de modules lezen de globale localStorage
import test from 'node:test'
import assert from 'node:assert/strict'
import { LS, bewaarCheckin, checkinVan, lees, nieuwId, nuProberen, verwerkWachtrij, wachtrij, wachttijd, zetInWachtrij } from '../../public/sportagenda/coach/opslag.js'
import { _zetFetch, haalAlles, verstuur } from '../../public/sportagenda/coach/sync.js'

const leeg = () => localStorage.clear()
const ingelogd = () => localStorage.setItem('tarapp.account', JSON.stringify({ sessie: 's'.repeat(43), exp: Date.now() + 864e5 }))

test('id: 24 tekens uit het toegestane alfabet (de Worker eist 8–64)', () => {
  const id = nieuwId()
  assert.match(id, /^[A-Za-z0-9_-]{18}$/)
  assert.notEqual(nieuwId(), id)
})

test('wachttijd loopt op en blijft onder 30 minuten', () => {
  assert.equal(wachttijd(1), 30e3)
  assert.equal(wachttijd(2), 60e3)
  assert.equal(wachttijd(3), 120e3)
  assert.equal(wachttijd(20), 30 * 60e3)
})

test('wachtrij: op volgorde, ok gaat eruit, opnieuw stopt de ronde en wacht', async () => {
  leeg()
  let t = 1000
  zetInWachtrij('checkin', { datum: '2027-01-14' }, t)
  zetInWachtrij('status', { datum: '2027-01-14' }, t)
  const gezien = []
  let antwoord = 'opnieuw'
  const stuur = async (soort) => {
    gezien.push(soort)
    return antwoord
  }
  assert.equal(await verwerkWachtrij(stuur, () => t), 2)
  assert.deepEqual(gezien, ['checkin'], 'na een mislukte poging niet doorgaan: de volgorde moet kloppen')
  assert.equal(wachtrij()[0].pogingen, 1)
  assert.equal(wachtrij()[0].volgende, t + 30e3)

  // Te vroeg: niets proberen.
  assert.equal(await verwerkWachtrij(stuur, () => t + 10e3), 2)
  assert.equal(gezien.length, 1)

  // Weer online: alles gaat, op volgorde.
  antwoord = 'ok'
  t += 31e3
  assert.equal(await verwerkWachtrij(stuur, () => t), 0)
  assert.deepEqual(gezien, ['checkin', 'checkin', 'status'])
})

test('wachtrij: wat de server weigert (400) wordt niet eindeloos herhaald', async () => {
  leeg()
  zetInWachtrij('checkin', { datum: 'onzin' })
  zetInWachtrij('status', { datum: '2027-01-14' })
  const uit = ['weg', 'ok']
  const warn = console.warn
  console.warn = () => {}
  try {
    assert.equal(await verwerkWachtrij(async () => uit.shift()), 0)
  } finally {
    console.warn = warn
  }
})

test('wachtrij: een fout in versturen telt als opnieuw, gegevens blijven staan', async () => {
  leeg()
  zetInWachtrij('checkin', { datum: '2027-01-14', ochtend: { pijn: { knie: 1 } } })
  assert.equal(
    await verwerkWachtrij(async () => {
      throw new Error('kapot')
    }),
    1,
  )
  assert.deepEqual(wachtrij()[0].body.ochtend, { pijn: { knie: 1 } })
  nuProberen()
  assert.equal(wachtrij()[0].volgende, 0, '"Nu ophalen" en weer online: meteen opnieuw proberen')
})

test('id blijft gelijk bij elke poging (de Worker herkent dubbelen)', async () => {
  leeg()
  const item = zetInWachtrij('checkin', { datum: '2027-01-14' })
  const ids = []
  await verwerkWachtrij(async (_s, body) => (ids.push(body.id), 'opnieuw'))
  nuProberen()
  await verwerkWachtrij(async (_s, body) => (ids.push(body.id), 'ok'))
  assert.deepEqual(ids, [item.id, item.id])
})

test('sync: offline → in de wachtrij; daarna online → verstuurd met de account-sessie', async () => {
  leeg()
  ingelogd()
  _zetFetch(async () => {
    throw new TypeError('offline')
  })
  assert.equal(await verstuur('checkin', { datum: '2027-01-14', ochtend: { werkdag: 'zwaar' } }), 1)
  const verzoeken = []
  _zetFetch(async (url, init) => {
    verzoeken.push({ url, init })
    return new Response('{"ok":true}', { status: 200 })
  })
  nuProberen()
  assert.equal(await verstuur('status', { datum: '2027-01-14', sessies: [] }), 0)
  assert.deepEqual(
    verzoeken.map((v) => v.url.replace(/^https:\/\/[^/]+/, '')),
    ['/coach/checkin', '/coach/status'],
  )
  assert.match(verzoeken[0].init.headers.Authorization, /^Bearer s{43}$/)
  assert.ok(!JSON.stringify(verzoeken).includes('ghp_'), 'nooit een GitHub-token vanuit de app')
})

test('sync: 503 (koppeling op de server nog niet ingesteld) blijft wachten, 400 niet', async () => {
  leeg()
  ingelogd()
  _zetFetch(async () => new Response('{"uit":true}', { status: 503 }))
  assert.equal(await verstuur('checkin', { datum: '2027-01-14' }), 1)
  _zetFetch(async () => new Response('{"error":"x"}', { status: 400 }))
  nuProberen()
  const warn = console.warn
  console.warn = () => {}
  try {
    assert.equal(await verstuur('checkin', { datum: '2027-01-14' }), 0)
  } finally {
    console.warn = warn
  }
})

test('haalAlles: offline geeft een nette melding en laat het vorige plan staan', async () => {
  leeg()
  ingelogd()
  localStorage.setItem(LS.plan, JSON.stringify({ versie: 'v1', etag: '"a"' }))
  _zetFetch(async () => {
    throw new TypeError('offline')
  })
  const r = await haalAlles({ vandaag: '2027-01-14' })
  assert.equal(r.plan, null)
  assert.match(r.fout, /Geen verbinding/)
  assert.equal(lees(LS.plan).versie, 'v1')
  assert.match(lees(LS.laatst).fout, /Geen verbinding/)
})

test('haalAlles: ETag mee, 304 = niets nieuws; berichten en briefing worden bewaard', async () => {
  leeg()
  ingelogd()
  localStorage.setItem(LS.plan, JSON.stringify({ versie: 'v1', etag: '"plan1"' }))
  const kop = []
  _zetFetch(async (url, init) => {
    const pad = url.replace(/^https:\/\/[^/]+/, '')
    kop.push([pad, init.headers['If-None-Match'] || null])
    if (pad === '/coach/plan') return new Response(null, { status: 304 })
    if (pad === '/coach/berichten') return Response.json({ berichten: { berichten: [{ id: 'b1', titel: 'Hoi' }, { geen: 'id' }] } }, { headers: { ETag: '"ber1"' } })
    return Response.json({ datum: '2027-01-14', briefing: { kop: 'Goedemorgen' } }, { headers: { ETag: '"bf1"' } })
  })
  const r = await haalAlles({ vandaag: '2027-01-14' })
  assert.equal(r.fout, null)
  assert.equal(r.plan, null)
  assert.deepEqual(r.berichten, [{ id: 'b1', titel: 'Hoi' }])
  assert.deepEqual(r.briefing, { datum: '2027-01-14', briefing: { kop: 'Goedemorgen' } })
  assert.deepEqual(kop[0], ['/coach/plan', '"plan1"'])
  assert.equal(lees(LS.briefingEtag), '"bf1"')
})

test('check-in lokaal: samenvoegen per veld, null blijft null, oude dagen opgeruimd', () => {
  leeg()
  bewaarCheckin({ datum: '2027-01-14', ochtend: { pijn: { knie: 1, 'hiel links': null }, werkdag: 'licht' } }, { profiel: 'oscar' })
  bewaarCheckin({ datum: '2027-01-14', ochtend: { werkdag: 'zwaar' } }, { profiel: 'oscar' })
  const c = checkinVan('2027-01-14')
  assert.equal(c.ochtend.werkdag, 'zwaar')
  assert.equal(c.ochtend.pijn.knie, 1)
  assert.equal(c.ochtend.pijn['hiel links'], null)
  for (let i = 1; i <= 70; i++) bewaarCheckin({ datum: `2026-${String(Math.ceil(i / 28) + 8).padStart(2, '0')}-${String(((i - 1) % 28) + 1).padStart(2, '0')}`, ochtend: { werkdag: 'licht' } }, { profiel: 'oscar' })
  assert.ok(Object.keys(lees(LS.checkins)).length <= 61)
  assert.ok(checkinVan('2027-01-14'), 'de nieuwste blijven staan')
})
