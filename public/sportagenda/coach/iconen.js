// Emoji in teksten van de coach (berichten, briefing) als Tarapp-icoon tonen. Puur en getest in
// tests/coach/iconen.test.mjs. De coach mag dus gewoon emoji blijven schrijven; bekende worden een lijnicoon,
// onbekende vallen weg. Heeft iemand bij Meer → Weergave voor emoji gekozen, dan blijft de tekst zoals hij is.

// Met [uitleg]: het icoon draagt betekenis en krijgt een naam voor schermlezers.
const ICOON = {
  '🟢': ['stip-groen', 'groen'],
  '🟡': ['stip-geel', 'geel'],
  '🟠': ['stip-geel', 'oranje'],
  '🔴': ['stip-rood', 'rood'],
  '✅': ['vink', 'gedaan'],
  '✔': ['vink', 'gedaan'],
  '❌': ['kruis', 'niet'],
  '⚠': ['letop', 'let op'],
  '❗': ['letop', 'let op'],
  '❓': ['vraag'],
  '📋': ['schemas'],
  '📝': ['schemas'],
  '📰': ['krant'],
  '💬': ['bubbel'],
  '📚': ['boek'],
  '🔗': ['link'],
  '📅': ['agenda'],
  '📆': ['agenda'],
  '🏃': ['hardlopen'],
  '🚴': ['fietsen'],
  '🚲': ['fietsen'],
  '🚶': ['wandelen'],
  '🥾': ['wandelen'],
  '🧗': ['klimmen'],
  '⛰': ['klimmen'],
  '🏔': ['klimmen'],
  '🏊': ['zwemmen'],
  '🧘': ['yoga'],
  '🏋': ['gym'],
  '💪': ['kracht'],
  '🏁': ['wedstrijd'],
  '🔥': ['warming'],
  '⏱': ['timer'],
  '⏰': ['timer'],
  '⌚': ['horloge'],
  '🔁': ['herhaal'],
  '🔄': ['herhaal'],
  '⚖': ['weegschaal'],
  '🍽': ['voeding'],
  '🍎': ['voeding'],
  '🍌': ['voeding'],
  '🦵': ['been'],
  '💤': ['maan'],
  '😴': ['maan'],
  '🌙': ['maan'],
  '☀': ['zon'],
  '🌞': ['zon'],
  '🔔': ['bel'],
  '📌': ['pin'],
  '✏': ['potlood'],
  '⭐': ['ster'],
  '💚': ['hartje'],
  '❤': ['hartje'],
  '😀': ['smiley'],
  '🙂': ['smiley'],
  '😊': ['smiley'],
}

// Eén zichtbare emoji: ook met huidskleur, geslacht (samengevoegd met U+200D) of als vlag.
// Gewone teksttekens zoals ©, ™ en ↔ tellen pas mee als er een emoji-aanduiding (U+FE0F) achter staat.
const DEEL = '(?:\\p{Emoji_Presentation}|\\p{Extended_Pictographic}\\uFE0F|[\\u26A0\\u2714\\u270F\\u2600\\u23F1\\u2696\\u26F0\\u2764\\u{1F3CB}\\u{1F3D4}\\u{1F37D}])\\uFE0F?\\p{Emoji_Modifier}?'
const EMOJI = new RegExp(`\\p{Regional_Indicator}{2}|${DEEL}(?:\\u200D(?:\\p{Extended_Pictographic}|[\\u2640\\u2642])\\uFE0F?\\p{Emoji_Modifier}?)*`, 'gu')

/** Emoji in [html] (al veilig gemaakte tekst) vervangen; [icoon](naam) geeft de HTML van een icoon. */
export function metIconen(html, icoon) {
  const uit = String(html)
    .replace(/([0-9#*])\uFE0F?\u20E3/gu, '$1') // 1️⃣ → 1
    .replace(EMOJI, (e) => {
      const [naam, uitleg] = ICOON[[...e][0]] || []
      if (!naam) return ''
      return `<span class="coach-teken"${uitleg ? ` role="img" aria-label="${uitleg}"` : ''}>${icoon(naam)}</span>`
    })
  // Alleen een onbekende emoji (bijv. een antwoordknop): dan liever de emoji dan niets.
  return uit.trim() || !String(html).trim() ? uit : String(html)
}

/** Tekst van de coach veilig maken én emoji vervangen. Zonder iconen in [ctx] (tests) alleen veilig. */
export const coachTekst = (ctx) => (s) => (ctx.icoon && !ctx.emoji ? metIconen(ctx.esc(s), ctx.icoon) : ctx.esc(s))
