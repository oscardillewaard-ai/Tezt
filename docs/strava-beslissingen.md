# Strava-koppeling: gemaakte keuzes

Bij `docs/strava-prompt.md`. Nieuwste fase onderaan.

## Fase 1: oefeningenbibliotheek (v55)

- **Twee gewone scripts, zoals `profielen.js`.**
  - `oefeningen/bibliotheek.js` laadt direct (in `index.html` en de service worker), want "vorige keer" en de
    suggesties hebben het meteen nodig. Het is ±10 KB.
  - `oefeningen/strava-codes.js` (±20 KB) wordt nog nergens geladen. Fase 3 laadt het pas in de koppelkiezer.
- **Geen `lib`-veld opgeslagen (afwijking van het plan).** Tarapp leidt de bibliotheekoefening steeds af uit de
  naam (`TarappOefeningen.zoek`). Voordelen:
  - geen nieuw veld in opslag, back-up en sync;
  - een naam die je achteraf aanpast, klopt meteen weer;
  - een eigen oefening wordt vanzelf herkend zodra hij als naam of alias in de bibliotheek komt.

  Nadeel: een alias weghalen uit de bibliotheek ontkoppelt oude logs. Daarom: aliassen alleen toevoegen, niet
  weghalen of verplaatsen.
- **Normaliseren:** kleine letters, geen accenten, apostroffen, leestekens of spaties, en per woord een
  meervoud-s eraf (niet bij -ss, zoals "press"). "Push-ups" = "pushups" = "Push up". De test bewaakt dat geen naam
  of alias bij twee oefeningen hoort.
- **"Vorige keer"** vergelijkt nu `sleutel(naam)`: dezelfde bibliotheekoefening, of anders dezelfde genormaliseerde
  naam. Gevolg: "Squats" en "Back squat" delen hun geschiedenis. Eerder telde alleen precies dezelfde naam
  (behalve hoofdletters).
- **Suggesties via `<datalist>`:** bij "Oefening toevoegen" tijdens een training (was `prompt()`, nu een
  invoerscherm) en in de schema-editor.
  - Eerst je eigen namen uit schema's en logs (ook die niet in de bibliotheek staan), daarna de bibliotheek, elke
    oefening één keer.
  - Vrije tekst blijft kunnen.
  - Kies je een bibliotheekoefening, dan wordt de eenheid overgenomen (Plank, Wall sit, Hangen = seconden). De
    naam blijft zoals je hem typte.
- **De standaardschema's zijn niet aangepast.** Zo verandert er niets voor bestaande installaties (Tara-regressie).
  "Optrekken / lat pulldown" wordt bewust niet herkend. In fase 3 kiest de gebruiker eenmalig welke Strava-oefening
  het is.
- **De inhoud (80 oefeningen)** komt uit de standaardschema's, gangbare gym-oefeningen en knie-, hiel- en
  heupoefeningen die in Strava's lijst staan. healthbridge-data bevatte geen namen van losse oefeningen (alleen
  sessietitels).
- **Alle Strava-oefeningen erin (op verzoek van Oscar).** De bibliotheek = de 80 eigen oefeningen + alle overige
  Strava-codes (Engelse naam uit de code, bijv. "Single leg RDL knee drive"), samen 636.
  - Synoniemen vallen weg: een code waarvan de naam al bij een andere oefening hoort (`BARBELL_SQUAT` naast "Squat",
    `THRUSTERS` naast `THRUSTER`; 20 stuks). In de koppelkiezer van fase 3 blijven alle 656 codes kiesbaar.
  - **Spiergroepen** (11): Borst, Rug, Schouders, Armen, Benen, Billen & heup, Kuiten & onderbeen, Core,
    Conditie, Hele lichaam, Mobiliteit & warming-up. Per Strava-groep een spiergroep, met uitzonderingen per
    oefening (`UITZONDERING` in `bibliotheek.js`, bijv. dips → Borst, muscle-ups → Rug).
  - Eenheid voor Strava-oefeningen: seconden bij houdingen, dragen, stretches en cardiotoestellen (`OP_TIJD`),
    anders herhalingen. Een gok op naam; in een schema pas je hem gewoon aan.
  - `strava-codes.js` laadt daarom nu ook direct (±20 KB), vóór `bibliotheek.js`.
- **Bladeren per spiergroep:** "📚 Bladeren per spiergroep" in het toevoegscherm en "📚 Uit de bibliotheek" in de
  schema-editor. Inklapbare groepen, eerst "Jouw oefeningen" (eigen namen die niet in de bibliotheek staan), per
  groep eerst de Nederlandse. Zoeken kijkt ook naar aliassen ("row" vindt Kabelroeien). De lijst wordt pas getekend
  na een tik. In de schema-editor voegt elke tik een rij toe en blijft de lijst open.
- **`strava-codes.js` is gegenereerd** met `node scripts/gen-strava-oefeningen.mjs` (op 8 december 2026: 656 codes,
  34 groepen). Opnieuw draaien als Strava de lijst uitbreidt. De test controleert dat elke code in de bibliotheek
  bestaat.

## Fase 1b: alleen Strava-oefeningen (v56)

Op verzoek van Oscar ("die 80 eigen oefeningen kunnen weg, alleen de oefeningen van Strava erin, die zijn
leidend"). Dit vervangt de punten hierboven over de 80 eigen oefeningen en "Alle Strava-oefeningen erin".

- **De bibliotheek bestaat alleen uit Strava-oefeningen (652).**
  - Eén per code: `id` = Strava-code, `naam` = Strava's naam (uit de code).
  - Synoniemen vallen weg, op naam. Bij twee codes met dezelfde naam blijft de code met zoekwoorden (`STEP_UP`
    boven `STEP_UPS`). `opCode()` vindt ook het synoniem.
- **De 80 oude eigen namen zijn zoekwoorden geworden** (`ZOEKWOORDEN` in `bibliotheek.js`, per code met eenheid
  en spiergroep). Zo blijven "Bankdrukken", "Kabelroeien" en de standaardschema's herkend.
  - Een zoekwoord telt alleen als het nog geen Strava-naam is: Strava wint. "Squat" is Strava's eigen Squat
    (`SQUAT_GENERIC`), niet meer Barbell back squat. "Bench press" is `BENCH_PRESS_GENERIC`.
  - Het eerste zoekwoord dat echt bij de oefening hoort, toont Tarapp als `ook` ("Barbell bench press ·
    Bankdrukken").
  - Deze oefeningen zijn `vaak` en staan bovenaan hun spiergroep (84).
- **Toevoegingen worden genegeerd bij herkennen:** "Pull-ups · trekken 1" en "Squat (zwaar)" vinden de oefening
  vóór ` · `, ` (`, ` – ` of `:`.
- **Bestaande schema's koppelen, zonder te hernoemen.**
  - Oscars schema's staan in de telefoon (localStorage), niet in de repo. Ze zijn dus niet vooraf te koppelen.
  - In de schema-editor staat onder elke oefening "Strava: <naam>" of "🔗 Kies de Strava-oefening". Kiezen
    opent de spiergroepenlijst (alleen Strava, de zoekbalk al gevuld met de naam).
  - De keuze komt in `state.settings.stravaMap` (genormaliseerde naam → code). Die gaat mee met sync en back-up.
  - De naam in het schema en in oude logs blijft zoals hij is (Tara-veilig, niets verloren).
  - `libExercise` en "vorige keer" kijken eerst naar `stravaMap`, dan naar de bibliotheek.
- **Gevolg voor "vorige keer":** "Back squat" en "Squats" delen hun geschiedenis niet meer (andere Strava-oefening).
  "Squat" en "Squats" wel.
- **Spieren per oefening** staan in `oefeningen/spieren.js`, gegenereerd door `scripts/gen-oefening-spieren.mjs`.
  - Met de hand voor de veelgebruikte oefeningen, daarna in deze volgorde: code-uitzonderingen,
    free-exercise-db op naam, trefwoorden, en de spiergroep.
  - Verantwoording: `docs/oefening-spieren-rapport.md`.
