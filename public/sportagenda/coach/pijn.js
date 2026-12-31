// Pijnvraag na een training met meer dan één plek (Oscar: knie, hiel links, hiel rechts), of met de coachkoppeling aan.
// Voor Tara (één plek, scheen) gebruikt app.js gewoon de bestaande vraag; dit bestand wordt dan niet geladen.
// Er gaat hier niets over het netwerk: met de coachkoppeling aan geeft dit het resultaat door aan coach/ui.js.

const knoppen = (naam, waarde, van = 0, tot = 10) =>
  Array.from({ length: tot - van + 1 }, (_, j) => {
    const i = van + j
    const k = i <= 2 ? 'low' : i <= 5 ? 'mid' : 'high'
    return `<button type="button" class="shin-btn ${naam === 'rpe' ? '' : k} ${waarde === i ? 'on' : ''}" data-veld="${naam}" data-waarde="${i}">${i}</button>`
  }).join('')

const groot = (p) => p.charAt(0).toUpperCase() + p.slice(1)

/**
 * @param {object} s de training (wordt bijgewerkt: pijn, shin = hoogste, rpe, mank, pijnNotitie)
 * @param {object} ctx { esc, sheet, openSheet, closeSheet, save, render, painSpots, coachAan, naTraining }
 */
export function openNaTraining(s, ctx) {
  const { esc, sheet } = ctx
  const plekken = ctx.painSpots(s)
  const keuze = { pijn: { ...(s.pijn || {}) }, rpe: Number.isInteger(s.rpe) ? s.rpe : null, mank: typeof s.mank === 'boolean' ? s.mank : null }
  // Een oude score (alleen s.shin) hoort bij de eerste plek.
  if (!s.pijn && Number.isInteger(s.shin) && plekken.length === 1) keuze.pijn[plekken[0]] = s.shin
  ctx.openSheet(
    `
    <form method="dialog" class="coach-pijn">
      <h2>${ctx.icoon?.('hardlopen') ?? ''}Hoe ging het?</h2>
      <p class="muted">Pijn <strong>tijdens</strong> de training · 0 = geen · 10 = ergst denkbaar</p>
      ${plekken
        .map(
          (p) => `
        <fieldset class="coach-vraag" data-plek="${esc(p)}">
          <legend>${esc(groot(p))}</legend>
          <div class="shin-grid">${knoppen(`pijn:${esc(p)}`, keuze.pijn[p])}</div>
        </fieldset>`,
        )
        .join('')}
      <fieldset class="coach-vraag">
        <legend>Hoe zwaar voelde het? <span class="muted">(RPE 1–10)</span></legend>
        <div class="shin-grid rpe">${knoppen('rpe', keuze.rpe, 1, 10)}</div>
      </fieldset>
      <fieldset class="coach-vraag">
        <legend>Liep je mank of moest je stoppen?</legend>
        <div class="segmented">
          <button type="button" data-veld="mank" data-waarde="nee" class="${keuze.mank === false ? 'on' : ''}">Nee</button>
          <button type="button" data-veld="mank" data-waarde="ja" class="${keuze.mank === true ? 'on' : ''}">Ja</button>
        </div>
      </fieldset>
      <label class="coach-notitie">Notitie <span class="muted">(mag leeg)</span>
        <input type="text" name="notitie" maxlength="300" value="${esc(s.pijnNotitie || '')}" />
      </label>
      <div class="actions">
        <button type="button" class="btn" id="cancel">Overslaan</button>
        <button type="button" class="btn primary" id="opslaan">Opslaan</button>
      </div>
    </form>`,
    () => {},
  )
  sheet.querySelector('#cancel').onclick = ctx.closeSheet
  sheet.querySelectorAll('[data-veld]').forEach((b) => {
    b.onclick = () => {
      const { veld, waarde } = b.dataset
      if (veld === 'rpe') keuze.rpe = keuze.rpe === Number(waarde) ? null : Number(waarde)
      else if (veld === 'mank') keuze.mank = waarde === 'ja'
      else {
        const p = veld.slice(5)
        keuze.pijn[p] = keuze.pijn[p] === Number(waarde) ? null : Number(waarde)
      }
      const nu = veld === 'rpe' ? keuze.rpe : veld === 'mank' ? (keuze.mank ? 'ja' : 'nee') : keuze.pijn[veld.slice(5)]
      b.parentElement.querySelectorAll('[data-veld]').forEach((x) => x.classList.toggle('on', String(nu) === x.dataset.waarde))
    }
  })
  sheet.querySelector('#opslaan').onclick = () => {
    const pijn = {}
    for (const p of plekken) pijn[p] = Number.isInteger(keuze.pijn[p]) ? keuze.pijn[p] : null // null = niet ingevuld, nooit 0
    const scores = Object.values(pijn).filter(Number.isInteger)
    s.pijn = pijn
    if (scores.length) s.shin = Math.max(...scores) // het bestaande overzicht (en de badge) blijft werken
    else delete s.shin
    s.rpe = keuze.rpe
    s.mank = keuze.mank
    const notitie = sheet.querySelector('[name=notitie]').value.trim()
    s.pijnNotitie = notitie || null
    ctx.save()
    ctx.closeSheet()
    ctx.render()
    if (ctx.coachAan()) ctx.naTraining?.(s, { pijn_tijdens: pijn, rpe: keuze.rpe, mank: keuze.mank, notitie: notitie || null })
  }
}
