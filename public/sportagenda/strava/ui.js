// Strava in Tarapp: koppelen (Meer → Strava) en "Zet op Strava" na een gymtraining. Praat met de Worker
// (proxy/voeding/strava.js) met de account-sessie van Tarapp. Nooit automatisch posten: verwijderen kan
// niet via Strava's API, dus de gebruiker bevestigt altijd zelf.
import { logHash, maakUpload } from './kern.js'

export const WORKER_URL = 'https://tarapp-voeding.oscar-dillewaard.workers.dev'
const CACHE = 'tarapp.strava' // { actief, gekoppeld, naam, at }
const ZICHTBAAR = [
  ['everyone', 'Iedereen'],
  ['followers_only', 'Volgers'],
  ['only_me', 'Alleen ik'],
]

let fetchFn = (...a) => fetch(...a)
let wacht = (ms) => new Promise((r) => setTimeout(r, ms))
/** Alleen voor de tests. */
export const _zet = (f, w) => {
  fetchFn = f
  if (w) wacht = w
}

function sessie() {
  try {
    const s = JSON.parse(localStorage.getItem('tarapp.account'))
    return s?.sessie && s.exp > Date.now() ? s.sessie : null
  } catch {
    return null
  }
}

export function gecachet() {
  try {
    return JSON.parse(localStorage.getItem(CACHE)) || null
  } catch {
    return null
  }
}
const bewaarCache = (c) => localStorage.setItem(CACHE, JSON.stringify({ ...c, at: Date.now() }))

/** Fout in gewone taal. */
export function foutTekst(f) {
  return (
    {
      'niet-ingelogd': 'Log opnieuw in (Meer → Account).',
      'opnieuw-koppelen': 'De koppeling met Strava werkt niet meer. Koppel opnieuw onder Meer → Strava.',
      'niet-gekoppeld': 'Koppel eerst je Strava-account onder Meer → Strava.',
      daglimiet: 'Je hebt vandaag al veel naar Strava gestuurd. Probeer het morgen nog eens.',
      'strava-onbereikbaar': 'Strava reageert nu niet. Probeer het zo nog eens.',
      'strava-weigert': 'Strava wilde deze training niet hebben.',
      uit: 'Strava staat nog niet aan op de server. Oscar moet nog een stap doen (zie docs/strava-stappen-voor-oscar.md).',
      offline: 'Geen verbinding. Probeer het opnieuw als je internet hebt.',
      ongeldig: 'Er klopt iets niet aan deze training. Laat het Oscar weten.',
    }[f] || `Er ging iets mis (${f}).`
  )
}

async function vraag(pad, { method = 'GET', body } = {}) {
  const token = sessie()
  if (!token) return { fout: 'niet-ingelogd' }
  let res
  try {
    res = await fetchFn(WORKER_URL + pad, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    return { fout: 'offline' }
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok && !data.fout) return { fout: res.status === 401 ? 'niet-ingelogd' : `fout-${res.status}` }
  return data
}

/** Config ophalen en onthouden (voor het knopje na een training, ook offline). */
export async function ververs() {
  const c = await vraag('/strava/config')
  if (c.fout) return gecachet()
  bewaarCache(c)
  return c
}

const instellingen = (state) => ({ zichtbaarheid: 'followers_only', vragen: true, ...(state.settings?.strava || {}) })

// ---------- Meer → Strava ----------

export async function mountMeer(el, ctx) {
  const { esc } = ctx
  const teken = (c) => {
    const st = ctx.getState()
    const ins = instellingen(st)
    if (!c) {
      el.innerHTML = '<section class="card"><p class="muted">Strava kan nu niet laden. Controleer je internet.</p></section>'
      return
    }
    if (!c.actief) {
      el.innerHTML = `<section class="card"><h2>Strava</h2><p class="muted">${esc(foutTekst('uit'))}</p></section>`
      return
    }
    el.innerHTML = `
      <section class="card strava-card">
        <h2>Strava</h2>
        ${
          c.gekoppeld
            ? `<p>Gekoppeld met <strong>${esc(c.naam || 'je Strava-account')}</strong>.</p>
               <p class="muted">Na een gymtraining kun je hem met al je sets en kilo's op Strava zetten. Tarapp post nooit vanzelf.</p>
               <button type="button" class="btn danger block" id="strava-uit">Ontkoppelen</button>`
            : `<p class="muted">Koppel je Strava-account, dan kun je na een gymtraining je sets, herhalingen en kilo's op Strava zetten. Tarapp vraagt alleen toestemming om activiteiten toe te voegen.</p>
               <button type="button" class="btn strava-btn block" id="strava-aan">Koppelen met Strava</button>`
        }
      </section>
      <section class="card">
        <label class="field">Wie mag je trainingen zien
          <select id="strava-zicht">${ZICHTBAAR.map(([v, n]) => `<option value="${v}" ${ins.zichtbaarheid === v ? 'selected' : ''}>${n}</option>`).join('')}</select>
        </label>
        <p class="muted">Geldt voor trainingen zonder sets met een Strava-oefening. Voor gymtrainingen met sets bepaal je het in de Strava-app (standaard-zichtbaarheid).</p>
        <label class="pref-row"><span class="pref-label">Na afronden vragen<small>"Zet op Strava?" als je een gymtraining afrondt</small></span>
          <input type="checkbox" class="switch" id="strava-vragen" ${ins.vragen ? 'checked' : ''} aria-label="Na afronden vragen" /></label>
      </section>`
    const zet = (k, v) => {
      st.settings.strava = { ...instellingen(st), [k]: v }
      ctx.save()
    }
    el.querySelector('#strava-zicht').onchange = (e) => zet('zichtbaarheid', e.target.value)
    el.querySelector('#strava-vragen').onchange = (e) => zet('vragen', e.target.checked)
    el.querySelector('#strava-aan')?.addEventListener('click', async (e) => {
      e.target.disabled = true
      const r = await vraag('/strava/start', { method: 'POST' })
      if (r.url) location.href = r.url
      else {
        e.target.disabled = false
        ctx.showToast(foutTekst(r.fout))
      }
    })
    el.querySelector('#strava-uit')?.addEventListener('click', async () => {
      if (!confirm('Strava ontkoppelen? Wat al op Strava staat, blijft daar staan.')) return
      const r = await vraag('/strava/ontkoppel', { method: 'POST' })
      if (r.fout) return ctx.showToast(foutTekst(r.fout))
      bewaarCache({ ...c, gekoppeld: false, naam: '' })
      teken({ ...c, gekoppeld: false, naam: '' })
      ctx.showToast('Strava ontkoppeld')
    })
  }
  teken(gecachet())
  const c = await ververs()
  if (el.isConnected) teken(c)
}

/** Terug van Strava (#strava=ok of #strava=fout-…): melding, en de stand vernieuwen. */
export async function verwerkTerugkeer(hash, ctx) {
  const uitkomst = String(hash).replace(/^#?strava=/, '')
  const tekst =
    uitkomst === 'ok'
      ? 'Gekoppeld met Strava 🎉'
      : {
          'fout-rechten': 'Tarapp kreeg geen toestemming om activiteiten toe te voegen. Koppel opnieuw en laat dat vinkje aan.',
          'fout-verlopen': 'Het koppelen duurde te lang. Probeer het opnieuw.',
          'fout-geweigerd': 'Koppelen afgebroken.',
          'fout-uit': foutTekst('uit'),
        }[uitkomst] || 'Koppelen met Strava lukte niet. Probeer het opnieuw.'
  ctx.showToast(tekst)
  await ververs()
}

// ---------- Zet op Strava ----------

/** Mag het knopje "Zet op Strava" er staan? (gekoppeld volgens de laatst bekende stand) */
export const kanPosten = () => !!(sessie() && gecachet()?.actief && gecachet()?.gekoppeld)
export const vraagNaAfronden = (state) => kanPosten() && instellingen(state).vragen

/** De upload voor een sessie, met de koppelingen en PR's van Tarapp. */
function upload(s, ctx) {
  const st = ctx.getState()
  const tpl = s.templateId && ctx.templateById(s.templateId)
  return maakUpload(s, {
    codeVoor: (n) => ctx.libExercise(n)?.strava || null,
    sleutel: ctx.exerciseKey,
    eerdere: st.sessions,
    sjabloonNaam: s.title || tpl?.name || '',
    typeNaam: ctx.typeById(s.typeId)?.name || 'Training',
    gym: s.typeId === 'gym' || !!s.templateId,
  })
}

/** Status van een eerder verstuurde sessie: 'nee', 'klaar', 'bezig' of 'aangepast'. */
export function stravaStand(s) {
  if (!s.strava?.activityId && s.strava?.status !== 'bezig') return 'nee'
  if (s.strava.status === 'bezig') return 'bezig'
  return s.strava.hash && s.log && s.strava.hash !== logHash(s.log) ? 'aangepast' : 'klaar'
}

export const activiteitUrl = (id) => `https://www.strava.com/activities/${encodeURIComponent(id)}`

export function openZetOpStrava(s, ctx) {
  const { esc } = ctx
  const st = ctx.getState()
  const ins = instellingen(st)
  const u = upload(s, ctx)
  const stand = stravaStand(s)
  const minuten = Math.round(u.bestand.elapsed_time / 60)
  const oefeningen = s.log.exercises.filter((e) => e.sets.some((x) => x.done))
  const lijst = oefeningen
    .map((e) => {
      const lib = ctx.libExercise(e.name)
      const n = e.sets.filter((x) => x.done).length
      return `<li class="strava-ex" data-naam="${esc(e.name)}">
        <span class="grow">${esc(e.name)} <span class="muted">· ${n} ${n === 1 ? 'set' : 'sets'}</span>${lib ? `<br><small class="muted">Strava: ${esc(lib.naam)}</small>` : '<br><small class="warn-text">Niet gekoppeld: komt alleen in de beschrijving</small>'}</span>
        ${lib ? '' : '<button type="button" class="btn strava-koppel">Koppel</button>'}
        <div class="strava-koppel-slot"></div>
      </li>`
    })
    .join('')
  const opnieuw = stand === 'aangepast' || stand === 'klaar'
  ctx.openSheet(
    `<form method="dialog" class="strava-sheet">
      <h2>Zet op Strava</h2>
      ${
        stand === 'aangepast'
          ? '<p class="warn-text">Je hebt deze training aangepast nadat hij op Strava kwam. Verwijder hem eerst op Strava en tik dan op Opnieuw versturen; anders staat hij er twee keer op.</p>'
          : stand === 'klaar'
            ? `<p>Staat al op Strava. <a href="${activiteitUrl(s.strava.activityId)}" target="_blank" rel="noopener">Bekijk op Strava ↗</a></p>`
            : ''
      }
      <label class="field">Naam<input name="naam" value="${esc(u.naam)}" maxlength="200" required /></label>
      <div class="strava-stats">
        <div><small>Tijd</small><strong>${minuten} min</strong></div>
        <div><small>Volume</small><strong>${Math.round(u.volume).toLocaleString('nl-NL')} kg</strong></div>
        <div><small>Sets</small><strong>${u.aantalSets}</strong></div>
      </div>
      ${u.prs.length ? `<p>${u.prs.map((p) => `🏆 PR: ${esc(p.naam)} ${String(p.kg).replace('.', ',')} kg`).join('<br>')}</p>` : ''}
      <ul class="strava-lijst">${lijst}</ul>
      ${u.bestand.sets.length ? '' : '<p class="muted">Geen enkele oefening is gekoppeld aan een Strava-oefening. Tarapp zet hem dan als gewone activiteit op Strava, met je sets in de beschrijving.</p>'}
      <details class="strava-voorbeeld"><summary>Beschrijving op Strava</summary><pre>${esc(u.beschrijving)}</pre></details>
      <p class="muted">Strava kan een activiteit niet via Tarapp verwijderen. Weghalen doe je in de Strava-app.</p>
      <div class="actions">
        <button type="button" class="btn" id="strava-later">Niet nu</button>
        <button type="submit" class="btn strava-btn" id="strava-stuur">${opnieuw ? 'Opnieuw versturen' : 'Zet op Strava'}</button>
      </div>
    </form>`,
    () => false,
  )
  const sheet = ctx.sheet
  sheet.querySelector('#strava-later').onclick = ctx.closeSheet
  // Koppel: de lijst met alle Strava-oefeningen, de keuze geldt voortaan voor deze naam.
  sheet.querySelector('.strava-lijst').addEventListener('click', (e) => {
    const knop = e.target.closest('.strava-koppel')
    if (!knop) return
    const li = knop.closest('.strava-ex')
    const slot = li.querySelector('.strava-koppel-slot')
    if (slot.innerHTML) return void (slot.innerHTML = '')
    slot.innerHTML = ctx.pickerHtml({ eigen: false })
    ctx.wirePicker(slot, (_naam, code) => {
      ctx.linkStrava(li.dataset.naam, code)
      openZetOpStrava(s, ctx)
    })
    const zoek = slot.querySelector('.ex-picker-search')
    zoek.value = li.dataset.naam.split(/\s[·•—–-]\s|\s\(|:|\//)[0].trim()
    zoek.dispatchEvent(new zoek.ownerDocument.defaultView.Event('input'))
  })
  sheet.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault()
    const knop = sheet.querySelector('#strava-stuur')
    if (opnieuw && stand === 'klaar' && !confirm('Deze training staat al op Strava. Nog een keer versturen? Verwijder hem dan eerst op Strava.')) return
    knop.disabled = true
    knop.textContent = 'Versturen…'
    const naam = sheet.querySelector('[name="naam"]').value.trim() || u.naam
    const poging = opnieuw ? (s.strava?.poging || 0) + 1 : s.strava?.poging || 0
    const verzoek = { sessieId: s.id, poging, naam, beschrijving: u.beschrijving, sportType: u.sportType, zichtbaarheid: ins.zichtbaarheid, bestand: u.bestand }
    let r = await vraag('/strava/upload', { method: 'POST', body: verzoek })
    // Nog bezig: een paar keer navragen.
    for (let i = 0; i < 3 && r.status === 'bezig' && r.uploadId; i++) {
      await wacht(2000)
      const n = await vraag(`/strava/upload/${r.uploadId}`)
      if (!n.fout) r = { ...n, uploadId: n.uploadId || r.uploadId }
    }
    if (r.fout) {
      knop.disabled = false
      knop.textContent = opnieuw ? 'Opnieuw versturen' : 'Zet op Strava'
      if (r.fout === 'opnieuw-koppelen') bewaarCache({ ...(gecachet() || {}), gekoppeld: false })
      return ctx.showToast(foutTekst(r.fout))
    }
    s.strava = { status: r.status, activityId: r.activityId || null, uploadId: r.uploadId || null, at: Date.now(), hash: logHash(s.log), poging }
    ctx.save()
    ctx.closeSheet()
    ctx.render()
    if (r.status === 'dubbel') ctx.showToast('Deze training stond al op Strava 👍')
    else if (r.status === 'bezig') ctx.showToast('Strava is hem nog aan het verwerken. Hij verschijnt zo in je feed.')
    else ctx.showToast('Staat op Strava! 🎉')
  })
}

/** Regel voor het overzicht van een afgeronde training (openWorkoutSheet). */
export function standHtml(s, esc) {
  const stand = stravaStand(s)
  if (stand === 'nee') return kanPosten() ? '<button type="button" class="btn strava-btn block" id="strava-zet">Zet op Strava</button>' : ''
  if (stand === 'bezig') return '<p class="muted strava-stand">Strava is hem nog aan het verwerken.</p>'
  const link = s.strava.activityId ? ` <a href="${activiteitUrl(s.strava.activityId)}" target="_blank" rel="noopener">Bekijk ↗</a>` : ''
  if (stand === 'aangepast') return `<p class="warn-text strava-stand">Aangepast nadat hij op Strava kwam.${link}</p>${kanPosten() ? '<button type="button" class="btn block" id="strava-zet">Opnieuw versturen</button>' : ''}`
  return `<p class="strava-stand">✅ Staat op Strava.${link}</p>`
}
