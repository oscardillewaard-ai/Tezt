# Claude Code-opdracht: plaatjes bij oefeningen (spierenkaart en voorbeeldfoto's)

> Open een Claude Code-sessie met `oscardillewaard-ai/Tezt`. Bouwt verder op de oefeningenbibliotheek
> (`public/sportagenda/oefeningen/`, zie `docs/strava-beslissingen.md`). De omgeving moet
> `raw.githubusercontent.com` kunnen lezen (dat kon op 8 december 2026).
>
> Zeg: "Lees docs/oefening-plaatjes-prompt.md en voer alles in één keer uit."

## 0. Werkwijze
- Werk de fases achter elkaar af zonder te stoppen voor akkoord. Commit per fase.
- Kom je een keuze tegen die hier niet staat? Kies de simpelste redelijke optie, schrijf hem op in
  `docs/oefening-plaatjes-beslissingen.md` en ga door.
- Stop **alleen** als doorgaan bestaande gegevens in Tarapp zou kunnen beschadigen, of als fase 3 (foto's) nog geen
  akkoord van Oscar heeft (zie §4).
- Eindig met een korte samenvatting: wat er gebouwd is, wat er getest is, hoeveel oefeningen een spierenkaart en
  hoeveel een foto hebben, en wat Oscar nog moet beslissen.

## 1. Doel
Tik je op een oefening (in een training, een schema of de bladerlijst), dan zie je:
1. **Een spierenkaart:** een lichaam van voren en van achteren, met de primaire spieren fel en de secundaire licht
   gekleurd. Zo zie je in één oogopslag wat de oefening aanspreekt.
2. **Hoe de oefening eruitziet:** twee voorbeeldfoto's (begin- en eindhouding), als die er zijn.
3. Daaronder de naam, de spiergroep, de eenheid en "vorige keer".

De spierenkaart komt er voor **alle** oefeningen. Foto's alleen waar een bruikbare foto bestaat.

## 2. Wat vaststaat (gecontroleerd op 8 december 2026)
- **De bibliotheek** (`TarappOefeningen`) heeft 636 oefeningen: 80 eigen (Nederlands) en de rest van Strava's
  lijst. Elk heeft `strava` en `groep`, nog geen spieren.
- **free-exercise-db** (<https://github.com/yuhonas/free-exercise-db>):
  - De README noemt het "Open Public Domain Exercise Dataset" met badge "License: Unlicense". Er is geen
    LICENSE-bestand (`/main/LICENSE` gaf 404).
  - `dist/exercises.json` bevat 880 oefeningen met `name`, `primaryMuscles`, `secondaryMuscles`, `equipment`,
    `instructions` (Engels) en `images`. 873 oefeningen hebben 2 foto's.
  - Foto's staan op `exercises/<id>/0.jpg` en `1.jpg`: JPEG van 850×567, ±65 KB per stuk.
  - **Waar de foto's oorspronkelijk vandaan komen, staat nergens.** Het zijn professionele studiofoto's. De
    dataset is een herstructurering van `wrkout/exercises.json`, en ook die README noemt geen bron.
  - Spiernamen (17): abdominals, abductors, adductors, biceps, calves, chest, forearms, glutes, hamstrings, lats,
    lower back, middle back, neck, quadriceps, shoulders, traps en triceps.
- **Exacte naam-match** tussen onze bibliotheek en free-exercise-db: 106 van de 636 (36 van de 80 eigen). Met
  slimmer matchen komt er meer bij, maar foto's zullen er niet voor alles zijn.
- **Niet gebruiken:** afbeeldingen of spierkaarten van Strava, Hevy of andere apps. Ook niet "ter inspiratie
  nagetekend".

## 3. Fase 1: spieren per oefening (data)
- Breid `bibliotheek.js` uit met `spieren: { primair: [...], secundair: [...] }` per oefening. Gebruik onze eigen
  spier-ids (Nederlandse labels voor de UI):
  `borst, voorkant-schouder, zijkant-schouder, achterkant-schouder, biceps, triceps, onderarm, buik, schuine-buik,
  lats, bovenrug, trapezius, onderrug, bilspieren, heup-abductoren, adductoren, quadriceps, hamstrings, kuiten,
  scheenbeen, nek`. Dat is fijner dan de 17 van free-exercise-db, want "shoulders" valt hier in drie delen uiteen.
  Dat telt voor revalidatie, en bijvoorbeeld voor `scheenbeen` bij tibialis raises.
- **De 80 eigen oefeningen: met de hand**, goed nagekeken. Die zie je het vaakst.
- **De rest:** een script `scripts/gen-oefening-spieren.mjs` vult de spieren in drie stappen.
  1. Een match met free-exercise-db (genormaliseerde naam, daarna een paar vaste regels zoals "dumbbell" ↔ "db").
     Neem `primaryMuscles` en `secondaryMuscles` over (feiten, geen creatief werk) en vertaal ze naar onze ids.
  2. Geen match? Dan een standaard per Strava-groep, bijvoorbeeld Bench Press = borst + triceps +
     voorkant-schouder, of Calf Raise = kuiten.
  3. Daarna uitzonderingen per code in een kleine tabel.

  Het script schrijft `oefeningen/spieren.js` (een gewoon script, net als `strava-codes.js`) en een rapport
  `docs/oefening-spieren-rapport.md`: hoeveel via een match, hoeveel via de groepsstandaard, en welke matches
  twijfelachtig zijn.
- **Tests:**
  - elke oefening heeft minstens één primaire spier;
  - alle ids zijn geldig;
  - primair en secundair overlappen niet;
  - steekproef: Bankdrukken = borst/triceps/voorkant-schouder, Kuitheffen = kuiten, Tibialis raises =
    scheenbeen, Face pulls = achterkant-schouder/bovenrug, Copenhagen plank = adductoren.

## 4. Fase 2: spierenkaart (eigen tekening) en detailscherm
- **`oefeningen/lichaam.js`:** een **eigen** SVG van een neutraal, gestileerd lichaam (voor- en achteraanzicht naast
  elkaar). Elke spier-id heeft een eigen `<path data-spier="…">`.
  - Simpel en vlak, in de stijl en kleuren van Tarapp: `--accent` voor primair, `--accent-soft` voor secundair,
    `--line` voor de rest. Ook goed in het donkere thema.
  - Zelf tekenen met eenvoudige vormen. Niets overtrekken.
  - Functie `spierenkaart(oefening, { klein })` geeft de SVG-tekst terug.
- **Detailscherm:**
  - Openen met een ⓘ-knopje of een lange tik op een oefening in de training, in de schema-editor en in de
    bladerlijst.
  - Het scherm toont naam, spiergroep, de spierenkaart, een legenda ("Vooral: … · Ook: …", in het Nederlands),
    eenheid en "vorige keer".
  - Plus een knop "Kies deze oefening" als het vanuit de bladerlijst komt.
- **Klein kaartje in de bladerlijst:** alleen als het niet traag wordt met 600+ oefeningen. Meet het. Anders alleen
  in het detailscherm.
- Werkt offline: alles is tekst en SVG, dus geen netwerk nodig.
- **Tests:** de SVG bevat elke spier-id, primair en secundair krijgen de juiste klasse, en het detailscherm opent en
  sluit zonder fouten (jsdom, zoals `tests/strava/bibliotheek.test.mjs`).

## 5. Fase 3: voorbeeldfoto's (alleen na akkoord van Oscar)
**Eerst checken:** staat er in `docs/oefening-plaatjes-beslissingen.md` een regel "Foto's free-exercise-db:
akkoord Oscar (datum)"? Zo niet, bouw fase 3 dan niet. Zet in de samenvatting dat Oscar moet kiezen.

Oscars keuze gaat over het volgende. free-exercise-db zegt dat het publiek domein is, maar zegt niet waar de foto's
vandaan komen. Kies uit:
- **A.** Toch gebruiken. Tarapp is privé (alleen Oscar en Tara, achter de Google-login).
- **B.** Geen foto's, alleen de spierenkaart.
- **C.** Zelf foto's maken van jullie eigen oefeningen (in de gym, met de telefoon) en die per oefening toevoegen.
  Daar bestaat geen twijfel over.

Bij **A**:
- Een script `scripts/gen-oefening-fotos.mjs` kopieert de 2 foto's per gematchte oefening naar
  `public/sportagenda/oefeningen/fotos/<id>-0.webp` en `-1.webp`.
  - Verkleind naar 480 px breed met `sharp` (staat al in devDependencies), ±20–30 KB per stuk.
  - Bron en licentie in `oefeningen/fotos/BRON.md`.
- **Niet** in de precache van de service worker. Een foto wordt pas geladen als je het detailscherm opent, en
  daarna gecachet. Zo blijft de app klein.
- Geen foto: toon alleen de spierenkaart, zonder lege plek.

Bij **C**:
- In het detailscherm een knop "Foto toevoegen" (camera of fotorol). De foto wordt verkleind en opgeslagen in
  IndexedDB `tarapp-oefening-fotos`, en gaat mee in de back-up.

## 6. Afronden
- Ophogen: `APP_VERSION` en `CACHE`, plus `wrangler.toml` `APP_VERSION` zoals gebruikelijk.
- `CHANGELOG`-regel, bijvoorbeeld "💪 Tik op ⓘ bij een oefening en zie welke spieren hij traint".
- README: één alinea.
- `docs/oefening-plaatjes-beslissingen.md` met de keuzes, de dekking (spieren: 100%; foto's: x van 636) en Oscars
  keuze voor de foto's.
- De spierenkaart is later ook bruikbaar voor de deelafbeelding uit `docs/strava-prompt.md` §7 (fase 4).
