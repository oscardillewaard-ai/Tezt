# Claude Code-opdracht: profielen (Oscar/Tara), coachkoppeling en briefing in Tarapp

> Open een Claude Code-sessie met **beide** repo's:
> - `oscardillewaard-ai/Tezt`: Tarapp (`public/sportagenda/`) en de Worker (`proxy/voeding/`);
> - `oscardillewaard-ai/healthbridge-data`: de privé-datarepo die de coach leest.
>
> Zet dit bestand in Tezt als `docs/coach-prompt.md` en zeg: "Lees docs/coach-prompt.md en voer alles in één keer
> uit."

## 0. Werkwijze: in één keer door
- **Werk alle fases achter elkaar af zonder te stoppen voor akkoord.** Commit per fase met een duidelijke
  boodschap.
- Kom je een keuze tegen die hier niet staat? Kies de simpelste redelijke optie, schrijf hem op in
  `docs/coach-beslissingen.md` (in Tezt) en ga door.
- Stop **alleen** als doorgaan bestaande gegevens in Tarapp, het account of healthbridge-data zou kunnen
  beschadigen.
- Dingen die alleen Oscar kan doen (token aanmaken, secret zetten, PR samenvoegen) bereid je voor en zet je aan het
  eind in `docs/coach-stappen-voor-oscar.md` als korte genummerde checklist, met per stap waar hij moet tikken.
- Eindig met een korte samenvatting:
  - wat er gebouwd is;
  - wat er getest is;
  - wat Oscar nog moet doen;
  - wat de coach (Claude) moet weten om schema's te plaatsen.

## 0b. Oscar wil zelf zo min mogelijk doen
Oscar doet hooguit dit:
1. één GitHub-token aanmaken en als repo-secret zetten;
2. de PR samenvoegen (de bestaande workflow `voeding-worker.yml` zet de Worker neer);
3. in Tarapp één keer zijn profiel kiezen en "Coachkoppeling" aanzetten.

Geen tokens in de app intypen, geen handmatige imports.

## 1. Eerst verkennen, dan bouwen
Lees vóór je iets bouwt (en vat het in 10–15 regels samen in `docs/coach-beslissingen.md`):
- `public/sportagenda/app.js`:
  - opslag (`KEY = 'sportagenda.v1'`), `state.sessions`, `state.blocks`, `state.templates`;
  - het importeren van een trainingsblok-JSON (`#import-file`, de parser die `painSpot` teruggeeft,
    `BLOCK_EXTRA_TYPES`);
  - de pijnvraag na een run (`tracksShin`, `painSpot`, `painLabel`);
  - `COMPLIMENTS`, `CHEERS`, `CHANGELOG`, het welkomstscherm ("Hoi Tara!");
  - de intervals.icu-import;
  - `APP_VERSION` en `sw.js` (`CACHE`).
- `public/sportagenda/account/`:
  - `account.js` en `kern.js`: inloggen met Google, sync per record, wat per apparaat blijft.
- `public/sportagenda/voeding/`:
  - de instelling `persoon` (`PERSONEN = ['oscar','tara']`) en `doorsturen` (standaard Oscar aan, Tara uit);
  - hoe de keuze bij de eerste keer openen gevraagd wordt.
- `proxy/voeding/worker.js`, `proxy/voeding/account.js`, `wrangler.toml`, `.github/workflows/voeding-worker.yml`:
  - routes, CORS (`ALLOWED_ORIGINS`), KV, hoe secrets naar de Worker gaan;
  - hoe een ingelogde gebruiker herkend wordt.
- `healthbridge-data/README.md`: de bestaande afspraken voor de coach (null ≠ 0, Amsterdamse tijd).

## 2. Wat we bouwen

| Deel | Wat | Kort |
|---|---|---|
| A | **Profiel** | één app-brede keuze Oscar / Tara; de app past zich daarop aan |
| B | **Coach → Tarapp** | de coach zet schema's, aanpassingen en berichten in Tarapp, via bestanden in healthbridge-data die de Worker doorgeeft |
| C | **Tarapp → coach** | ochtend-check-in (knie, hiel links en rechts, ...), scores na een training en sessiestatus gaan meteen naar healthbridge-data |
| D | **Direct verkeerslicht** | de app geeft na elke check-in meteen groen / geel / rood advies, met drempels die de coach in het plan zet |
| E | **Briefing in Tarapp** | de dagelijkse coachbriefing (training, knie/hiel, macro's, micro's, tips) verschijnt in Tarapp; vragen van de coach beantwoord je met één tik |

```
Coach (Claude) ──git push──▶ healthbridge-data/coach/oscar/plan.json, berichten.json
                                        ▲                     │
                     PUT (GitHub API)   │                     │ GET (GitHub API, secret-token)
                                        │                     ▼
Tarapp ──POST /coach/checkin, /status──▶ Worker (KV-cache + wachtrij) ──GET /coach/plan, /berichten──▶ Tarapp
```

## 3. Harde eisen (zoals bij Voeding)
- **Een functie ín Tarapp, geen nieuwe Tarapp.** Eigen map `public/sportagenda/coach/`, met lazy `import()`. In
  `app.js` alleen minimale haakjes:
  - de profielkeuze;
  - de check-in-kaart;
  - de pijnvraag na een training;
  - de import- en merge-aanroep;
  - de changelog.
- **Eigen opslag** met prefix `coach.` (localStorage) en/of IndexedDB `tarapp-coach`. Bestaande sleutels nooit
  hernoemen. De enige migratie is §4.2, met een back-up vooraf.
- **Uitzetbaar:** instelling "Coachkoppeling" (Meer → Instellingen). Uit = niets geladen, niets verstuurd; de data
  blijft bewaard.
- **Local-first:** alles wordt eerst lokaal bewaard. Versturen gaat via een wachtrij die het later opnieuw probeert.
  Een Worker of GitHub die niet bereikbaar is, mag de rest van Tarapp niet raken.
- **Regressie:** voor Tara verandert er **niets** zolang zij de coachkoppeling niet aanzet. Dat geldt voor het
  welkom, de complimentjes, de scheenpijnvraag, de agenda en de voeding. Leg dat vast met tests.
- **Conventies:**
  - Nederlandse UI in de bestaande toon;
  - `APP_VERSION` en `CACHE` in `sw.js` ophogen;
  - twee `CHANGELOG`-items (profiel, coachkoppeling);
  - `npm run lint`, `npm run audit` en de tests groen.

## 4. Deel A: profiel

### 4.1 Eén bron van waarheid
- Nieuwe app-brede instelling `profiel`: `'oscar' | 'tara'`. Leg de lijst en de profielconfiguratie vast in één
  module (`coach/profielen.js` of een gedeelde plek), niet als losse `if`s door de code.
- Vragen bij de eerste keer openen (zelfde stijl als de voedingskeuze), daarna te wijzigen in Meer → Profiel.
- Gaat mee met de account-sync als iemand ingelogd is.

### 4.2 Migratie
- Staat er al `voeding.instellingen.persoon`, dan wordt dat het startprofiel. Vraag het dan niet opnieuw.
- De voedingsmodule leest voortaan het app-profiel. De oude sleutel blijft als terugval leesbaar en wordt niet
  verwijderd.
- Maak vóór de migratie een back-up zoals Tarapp dat al doet bij inloggen.

### 4.3 Wat zich per profiel aanpast

| Onderdeel | Tara | Oscar |
|---|---|---|
| Welkom, complimentjes, cheers | zoals nu (ongewijzigd) | eigen korte lijst, vrolijk, trail- en coachgetint, niet romantisch; welkom "Hoi Oscar!" |
| Pijnplekken na een training | `['scheen']` (zoals nu) | `['knie', 'hiel links', 'hiel rechts']`; het coachplan kan dit overschrijven |
| Ochtend-check-in | uit (zelf aan te zetten) | aan |
| Coachkoppeling | uit (opt-in, eigen map `coach/tara/`) | aan (`coach/oscar/`) |
| Voeding doorsturen | uit (zoals nu) | aan (zoals nu) |
| Hartslagzones | leeg / instelbaar | Z1 ≤125 · Z2 126–156 · Z3 157–172 · Z4 173–187 · Z5 ≥188; het coachplan kan ze bijwerken |

Pijnplekken worden een **lijst**. Het huidige `painSpot` is één plek: maak er meerdere van, met terugval op één plek
voor oude blokken.

## 5. Deel B: coach → Tarapp

### 5.1 Contract in healthbridge-data (maak het skelet aan)
```
coach/
  README.md                       # uitleg voor de coach (zie §8)
  schema/plan.schema.json         # JSON Schema, ook gebruikt door de Worker
  schema/checkin.schema.json
  schema/status.schema.json
  schema/berichten.schema.json
  oscar/plan.json                 # schrijft de coach
  oscar/berichten.json            # schrijft de coach
  oscar/checkins/YYYY-MM-DD.json  # schrijft de Worker
  oscar/status/YYYY-MM-DD.json    # schrijft de Worker
  oscar/briefing/YYYY-MM-DD.json  # schrijft de coach (dagelijkse briefing, §7b)
  oscar/antwoorden/YYYY-MM-DD.json # schrijft de Worker (antwoorden op vragen uit de briefing)
  tara/...                        # pas als Tara de koppeling aanzet
```

### 5.2 `plan.json`
Achterwaarts compatibel met de trainingsblok-JSON die Tarapp nu al importeert (`weken[].dagen[]` met `dag`, `datum`,
`sessie`, `omvang`, `type`). Nieuwe velden zijn optioneel.

```json
{
  "schema": "tarapp-coach-plan/1",
  "profiel": "oscar",
  "versie": "2026-12-03T15:00:00+01:00",
  "bron": "coach",
  "naam": "Opbouw 2027 — lopen en wandelen naar de DMT",
  "periode": "11 januari – 8 augustus 2027",
  "pijnplekken": ["knie", "hiel links", "hiel rechts"],
  "zones": { "Z1": [0,125], "Z2": [126,156], "Z3": [157,172], "Z4": [173,187], "Z5": [188,220] },
  "regels": {
    "verkeerslicht": {
      "knie":  { "groen_tijdens_max": 2, "groen_ochtend_max": 1, "rood_tijdens_min": 4 },
      "hiel":  { "groen_tijdens_max": 3, "geel_ochtend_boven_basis": 1, "rood_ochtend_boven_basis": 3, "basis_dagen": 7 },
      "rood_bij_mank": true
    }
  },
  "weken": [
    { "code": "L1", "periode": "11 – 17 jan · start", "km": 10, "hm": 0, "wandel_km": 5,
      "dagen": [
        { "id": "2027-01-12-run", "dag": "dinsdag", "datum": "2027-01-12", "sessie": "rustig onverhard",
          "omvang": "3 km", "type": "run", "doel_hr": { "max": 145 }, "notitie": "vlak, borstband" },
        { "dag": "zaterdag", "datum": "2027-01-16",
          "sessies": [
            { "id": "2027-01-16-long", "sessie": "long run", "omvang": "5 km", "type": "long", "check48": true }
          ] }
      ] }
  ]
}
```

- **`versie`** moet bij elke nieuwe versie oplopen. Tarapp importeert alleen een hogere versie.
- **`id`**: een stabiele sleutel per sessie. Ontbreekt die, maak er een uit datum + type + volgnummer.
- **`sessies`**: meerdere trainingen op één dag (Oscar mag twee trainingen per dag doen). Een dag met alleen de
  oude velden is één sessie.
- **Bekende `type`s:** `gym`, `rust`, `run`, `long`, `luhrs` (= Skiberg; accepteer ook `skiberg`), `afdaal`,
  `woonwerk`, `klim`, `race`, `thuis`, `fiets`, `wandel`. Een onbekend type wordt `overig` met een waarschuwing in
  de console. Nooit crashen.
- **Optioneel per sessie:**
  - `details` (tekst of lijst met blokken);
  - `doel_hr` (`min`/`max`);
  - `rpe`;
  - `notitie`;
  - `check48` (dan vraagt Tarapp 2 dagen later in de ochtend-check-in naar de knie "48 uur na ...").

### 5.3 Samenvoegen in Tarapp
- Sessies uit het plan krijgen `bron: 'coach'` en `coachId`.
- Bij een nieuwe versie:
  - nieuwe sessies erbij;
  - gewijzigde sessies bijwerken, **maar niet als Oscar die sessie zelf aanpaste of verschoof**;
  - sessies die niet meer in het plan staan weghalen, **alleen als ze in de toekomst liggen en niet afgevinkt zijn**;
  - eigen sessies van de gebruiker nooit aanraken.
- Heeft de gebruiker een coachsessie aangepast of verschoven, dan blijft zijn versie staan, gemarkeerd als
  `aangepast`, en dat gaat terug in de status (§6.3).
- Na een update een toast: "Coach heeft je schema bijgewerkt: 3 nieuw · 2 aangepast · 1 vervallen", met een knop
  om de wijzigingen te zien.
- Het plan verschijnt als een blok in de bestaande blokweergave (zoals een geïmporteerd trainingsblok), met de
  pijnplekken en zones uit het plan.

### 5.4 Berichten
`berichten.json` bevat een lijst `{ id, datum, titel, tekst }`. Nieuwe berichten komen als kaart op de
week-/startweergave met een badge. "Gelezen" gaat terug als status.

### 5.5 Ophalen
- Op deze momenten:
  - bij het openen;
  - bij `visibilitychange`;
  - elke 15 minuten zolang de app open staat;
  - met de knop "Nu ophalen" in Meer → Coach.
- Met ETag / `If-None-Match`.
- Offline blijft het laatste plan staan.

## 6. Deel C: Tarapp → coach

### 6.1 Ochtend-check-in
Een kaart bovenaan vandaag, vanaf 04:00 tot hij ingevuld is. Alleen als hij aanstaat voor het profiel. Hooguit
±20 seconden, één tik per vraag:
- per pijnplek 0–10 (Oscar: knie, hiel links, hiel rechts);
- ochtendstijfheid hiel: geen / <5 min / 5–30 min / >30 min;
- werkdag vandaag: licht / middel / zwaar;
- optioneel: rusthartslag (getal) en een notitie;
- de knop "zelfde als gisteren";
- bij een sessie met `check48` twee dagen eerder een extra vraag: "Knie 48 uur na ⟨sessie⟩?".

### 6.2 Na een training
De bestaande pijnvraag wordt meerdere plekken:
- per plek: pijn **tijdens** (0–10);
- RPE 1–10;
- de vraag "liep je mank of moest je stoppen?" (ja/nee);
- optioneel een notitie.

Voor Tara (scheen) blijft de flow precies zoals nu.

### 6.3 Sessiestatus
Afvinken bestaat al. Verstuur per sessie:
- `gedaan` / `aangepast` / `overgeslagen`;
- een reden (keuzelijst plus vrije tekst);
- de werkelijke duur of afstand als die bekend is (intervals.icu-import).

Ook "bericht gelezen" gaat mee als status.

### 6.4 Bestandsformaat (schrijft de Worker)
`coach/oscar/checkins/2027-01-14.json`:
```json
{
  "schema": "tarapp-checkin/1",
  "profiel": "oscar",
  "datum": "2027-01-14",
  "ochtend": { "tijd": "06:12", "pijn": { "knie": 1, "hiel links": 3, "hiel rechts": 2 },
               "stijfheid_hiel": "5-30", "werkdag": "zwaar", "rusthartslag": 52, "notitie": null,
               "check48": { "sessie_id": "2027-01-12-run", "knie": 1 } },
  "na_training": [ { "sessie_id": "2027-01-14-run", "pijn_tijdens": { "knie": 1, "hiel links": 2, "hiel rechts": 2 },
                     "rpe": 4, "mank": false, "notitie": null } ],
  "verkeerslicht": { "kleur": "geel", "reden": ["hiel links ochtend +2 boven basis"] },
  "bijgewerkt": "2027-01-14T19:40:00+01:00"
}
```

- Updates op dezelfde dag worden samengevoegd (laatste waarde per veld wint, `na_training` wordt aangevuld op
  `sessie_id`).
- `null` betekent niet ingevuld, nooit 0.
- Status per dag gaat in `coach/oscar/status/YYYY-MM-DD.json` in dezelfde stijl.

## 7. Deel D: verkeerslicht in de app
- Een pure functie `verkeerslicht(checkins, regels)` met unit tests. De drempels komen uit `plan.regels`. Defaults
  (uit de trainingslei van de coach):

  | Licht | Knie | Hiel |
  |---|---|---|
  | **groen** | ≤2 tijdens en ≤1 's ochtends | ≤3 tijdens en 's ochtends niet boven de basis (mediaan van de laatste 7 ochtenden) |
  | **geel** | 3 tijdens, of 's ochtends hoger dan gisteren | 's ochtends 1–2 boven de basis |
  | **rood** | ≥4 tijdens, of mank | 's ochtends ≥3 boven de basis, of 3 dagen op rij stijgend |

- Banner op vandaag:

  | Licht | Tekst | Extra |
  |---|---|---|
  | groen | "Door volgens plan 💚" | |
  | geel | "Herhaal het niveau van vorige week: geen nieuwe prikkel, geen heuvels of afdalen vandaag" | |
  | rood | "Vandaag niet hardlopen: fiets of wandel vlak binnen de pijngrens. De coach is op de hoogte." | knop **"Wissel vandaag naar fietsen"** |

  De knop markeert de geplande run als `aangepast` en zet er een fietssessie voor in de plaats. Verder verandert
  de app het plan niet uit zichzelf.
- De kleur en de reden gaan mee in het check-in-bestand.

## 7b. Deel E: de briefing in Tarapp
Oscar wil zo min mogelijk in Claude lezen en terugtypen. De coach schrijft elke ochtend (±05:45) een briefing naar
`coach/oscar/briefing/YYYY-MM-DD.json`; Tarapp toont hem.

**Formaat** (`coach/schema/briefing.schema.json`):
```json
{
  "schema": "tarapp-briefing/1",
  "profiel": "oscar",
  "datum": "2027-01-14",
  "modus": "dag",
  "gemaakt": "2027-01-14T05:47:00+01:00",
  "kop": "Knie/hiel: 🟡 — Skiberg van vandaag wordt 6 km vlak rustig",
  "secties": [
    { "titel": "Gisteren", "type": "tabel", "kolommen": ["gepland", "gedaan", "km", "hm"], "rijen": [["rustig 6 km", "6,2 km", "6,2", "12"]] },
    { "titel": "Vandaag", "type": "lijst", "items": ["Gym A — benen", "kcal-doel 2.950"] },
    { "titel": "Debrief", "type": "tekst", "tekst": "HR netjes in Z2, drift 3%." }
  ],
  "voeding": {
    "gisteren": { "kcal": 2710, "eiwit_g": 162, "kh_g": 330, "vet_g": 81, "vezels_g": 31, "volledig": true },
    "doel":     { "kcal": 2950, "eiwit_g": 175, "kh_g": 350, "vet_g": 78, "vezels_g": 35 },
    "week":     { "kcal": 2800, "eiwit_g": 168, "kh_g": 335, "vet_g": 80, "vezels_g": 29, "dagen_volledig": 5 },
    "micros": [
      { "stof": "ijzer", "eenheid": "mg", "min": 9, "max": 12, "referentie": 11, "status": "ok", "bron": "geschat", "zekerheid": "middel" }
    ],
    "tips": ["Kalium laag deze week: aardappel of banaan bij de lunch."]
  },
  "herstel": { "gewicht_7d": 83.4, "rusthartslag": 51, "hrv": 58, "slaap_min": 412, "signalen": [] },
  "vragen": [
    { "id": "sessie-gisteren", "tekst": "Hoe voelde de run van gisteren?", "opties": ["Makkelijk", "Goed", "Zwaar"], "vrij": true }
  ]
}
```
- **Weergave:** een kaart "Coachbriefing" bovenaan vandaag (met de `kop` erin), tik → volledige briefing in de
  stijl van Tarapp. Secties `tekst`, `lijst` en `tabel` generiek renderen. Een **voedingsweergave** met balken voor
  kcal en macro's tegen het doel (gisteren en weekgemiddelde) en een micro-tabel met statuskleur (ok / laag /
  onbekend / boven grens) en het label gemeten/geschat. Onbekende velden negeren, nooit crashen.
- **Vragen:** als knoppen (`opties`), met optioneel een kort tekstveld (`vrij`). Antwoorden gaan via
  `POST /coach/antwoord` naar `coach/oscar/antwoorden/YYYY-MM-DD.json` (`{ vraag_id, antwoord, tekst, tijd }`,
  samenvoegen per dag). Wat de check-in al vraagt (knie, hiel), stelt de briefing niet opnieuw.
- **Melding:** is er een nieuwe briefing en staat Tarapp open of komt hij op de voorgrond, dan een badge op de kaart.
  (Een pushmelding komt van de bestaande geplande taak van de coach; Tarapp hoeft zelf geen push te bouwen.)
- **Archief:** in Meer → Coach de briefings van de laatste 14 dagen; ouder dan 30 dagen lokaal opruimen.
- Alleen voor profielen met de coachkoppeling aan. Tara ziet niets.

## 8. Worker (`proxy/voeding/`, nieuwe module `coach.js` naast `account.js`)
- **Routes:**

  | Route | Wat |
  |---|---|
  | `GET /coach/plan` | geeft het plan voor het profiel van de ingelogde gebruiker |
  | `GET /coach/berichten` | geeft de berichten |
  | `POST /coach/checkin` | schrijft een check-in |
  | `POST /coach/status` | schrijft een status |
  | `GET /coach/briefing?datum=` | geeft de briefing van die dag (standaard vandaag, anders de nieuwste) |
  | `POST /coach/antwoord` | schrijft een antwoord op een vraag uit de briefing |

- **GitHub-toegang:** via de contents-API met het secret `HEALTHBRIDGE_TOKEN`: een fine-grained token, alleen repo
  `healthbridge-data`, Contents read/write. Repo en branch als vars in `wrangler.toml`
  (`HB_REPO = "oscardillewaard-ai/healthbridge-data"`, `HB_BRANCH = "main"`).
- **Lezen:** KV-cache van 2–5 minuten plus ETag.
- **Schrijven:**
  - valideren tegen het schema: waarden 0–10, datum niet verder dan 1 dag in de toekomst, bekende velden;
  - `PUT` met `sha`, en bij een conflict opnieuw lezen en samenvoegen;
  - snel `200` teruggeven;
  - lukt GitHub niet, dan in een KV-wachtrij zetten en opnieuw proberen (bij het volgende verzoek en via een
    cron-trigger);
  - idempotent met een `id` dat de app maakt.
- **Toegang:**
  - hergebruik de bestaande account-sessie (inloggen met Google via de Worker);
  - koppel account aan profiel met het secret `TARAPP_COACH_PROFIELEN` (`oscar=<gmail>,tara=<gmail>`), zodat Tara's
    account nooit Oscars bestanden kan lezen of schrijven en omgekeerd;
  - blijkt het account op Oscars toestellen niet in gebruik, voeg dan een terugval toe in de stijl van de voeding
    (de app maakt zelf een token en registreert het). Kies, leg het vast in `docs/coach-beslissingen.md` en ga door.
- **Nooit een GitHub-token in de app of in de openbare repo.** CORS alleen voor de bestaande `ALLOWED_ORIGINS`.
  Geen gezondheidsdata in logs.
- **Deploy:** breid `.github/workflows/voeding-worker.yml` uit. Het repo-secret `HEALTHBRIDGE_TOKEN` (en
  `TARAPP_COACH_PROFIELEN`) gaan met `wrangler secret put` mee, net als de account-secrets. Ontbreekt het secret,
  dan een `::notice::` en staat de coachkoppeling netjes uit.

## 9. healthbridge-data
- Maak het `coach/`-skelet (§5.1) met de zes JSON-schema's (plan, checkin, status, berichten, briefing, antwoord) en voorbeeldbestanden in `coach/schema/voorbeelden/`.
  Zet **geen** echt plan neer: dat doet de coach.
- Voeg aan `README.md` een sectie **"Coachkoppeling (voor de coach)"** toe, en een uitgebreidere versie in
  `coach/README.md`:
  - paden;
  - schema's;
  - `versie` moet oplopen;
  - een plan zet je neer met een commit op `main`, en Tarapp haalt het binnen ±5–15 minuten op;
  - check-ins en status schrijft de Worker;
  - null ≠ 0, tijden in Europe/Amsterdam.
- Optioneel: een kleine GitHub Action die bij een push de JSON in `coach/` tegen de schema's valideert. Laat de
  bestaande `healthbridge.yml` en de HealthBridge-app ongemoeid.

## 10. Tests en kwaliteit
- **Unit tests** (in de stijl van `tests/voeding/*.test.mjs`, `node --test`):
  - samenvoegen van een plan: nieuw, gewijzigd, vervallen, door de gebruiker aangepast, afgevinkt verleden blijft;
  - type-mapping, inclusief onbekend type;
  - `verkeerslicht` met alle randgevallen;
  - briefing renderen: alle sectietypes, ontbrekende en onbekende velden, voedingsbalken en micro-status;
  - profielmigratie (`voeding.persoon` → `profiel`);
  - Tara-regressie: welkom, complimentjes, scheenpijnflow gelijk;
  - Worker-validatie en schrijven naar GitHub (gemockte `fetch`, inclusief `sha`-conflict en wachtrij);
  - de offline-wachtrij in de app.
- Bestaande tests, `lint` en `audit` groen.
- Handmatige checklist in de eindsamenvatting:
  - profiel kiezen;
  - check-in invullen;
  - plan-update zien;
  - rood scenario;
  - briefing lezen en een vraag met één tik beantwoorden;
  - koppeling uitzetten;
  - offline gebruik.

## 11. `docs/coach-stappen-voor-oscar.md` (zo kort mogelijk)
1. **Token maken.** GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token.
   - Resource owner: `oscardillewaard-ai`.
   - Repository access: *Only select repositories* → `healthbridge-data`.
   - Permissions: *Contents → Read and write*.
   - Vervaldatum: 1 jaar. Zet een herinnering in je agenda.
2. **Secrets zetten.** Repo **Tezt** → Settings → Secrets and variables → Actions:
   - `HEALTHBRIDGE_TOKEN` = het token;
   - `TARAPP_COACH_PROFIELEN` = `oscar=<jouw gmail>,tara=<gmail van Tara>`.
3. **PR samenvoegen.** De workflow zet de Worker neer. Al samengevoegd? Dan Actions → voeding-worker →
   Run workflow.
4. **In Tarapp.** Kies je profiel (eenmalig) → Meer → Coach → Coachkoppeling aan.

## 12. Voor de coach (zet dit ook in `coach/README.md`)
- De coach schrijft `coach/oscar/plan.json` en `coach/oscar/berichten.json` met een git-commit op `main` van
  healthbridge-data, en hoogt `versie` op.
- De coach schrijft elke ochtend `coach/oscar/briefing/<datum>.json` en leest `coach/oscar/antwoorden/` de dag erna.
- De coach leest `coach/oscar/checkins/` en `coach/oscar/status/` in de dagbriefing, bij een debrief of als Oscar
  iets vraagt.
- De verkeerslichtdrempels staan in `plan.regels.verkeerslicht`. Pas ze daar aan, niet in de code.
