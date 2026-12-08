# Claude Code-opdracht: oefeningenbibliotheek en gymtrainingen naar Strava

> Open een Claude Code-sessie met `oscardillewaard-ai/Tezt` (Tarapp in `public/sportagenda/`, de Worker in
> `proxy/voeding/`). De omgeving moet `developers.strava.com` mogen lezen (staat in de omgeving "Tezt").
>
> Zeg: "Lees docs/strava-prompt.md en voer alles in één keer uit."

## 0. Werkwijze
- Werk de fases achter elkaar af zonder te stoppen voor akkoord. Commit per fase met een duidelijke boodschap.
- Kom je een keuze tegen die hier niet staat? Kies de simpelste redelijke optie, schrijf hem op in
  `docs/strava-beslissingen.md` en ga door.
- Stop **alleen** als doorgaan bestaande gegevens in Tarapp of het account zou kunnen beschadigen.
- Wat alleen Oscar kan doen, staat in `docs/strava-stappen-voor-oscar.md`. Werk dat bestand bij als er iets
  verandert.
- Eindig met een korte samenvatting: wat er gebouwd is, wat er getest is en wat Oscar nog moet doen.

## 1. Doel
Na het afronden van een gymtraining in Tarapp tik je op **"Zet op Strava"**. Op Strava verschijnt dan een
krachttraining met tijd, volume, sets, de oefeningenlijst (sets × herhalingen × kg) en, als Strava hem maakt, de
spiergroepenkaart. Zo'n post als die van Hevy, maar dan uit Tarapp. Oscar en Tara koppelen elk hun eigen
Strava-account.

Er komt een **oefeningenbibliotheek** bij. Die is ook zonder Strava nuttig: suggesties tijdens het typen en een
betere "vorige keer".

## 2. Wat vaststaat (officiële Strava-docs, gelezen op 8 december 2026)
Bronnen: <https://developers.strava.com/docs/uploads/>, `/reference/`, `/authentication/`, `/rate-limits/`,
`/webhooks/` en `/changelog/`. Lees `uploads` opnieuw vóór fase 1: het schema is nieuw (21 mei 2026) en kan
veranderen.

**Upload met sets.** Dat gaat met `POST {API}/uploads` (multipart/form-data) en scope `activity:write`.
- Velden: `data_type=json`, `file`, `sport_type`, `name`, `description` en `external_id`.
- Het JSON-bestand werkt alleen voor `WeightTraining`, `HighIntensityIntervalTraining`, `Workout` en `Crossfit`.
- Verplicht in het bestand: `version: "1.0"`, `start_time` (ISO met `Z` of offset), `utc_offset` (seconden),
  `elapsed_time` (seconden) en `sets` (minstens één).
- Optioneel in het bestand: `active_time`, `total_calories`, `creator.name` en `streams` (`time`, `active`,
  `heartrate`).
- Per set: `exercise_type` (verplicht, een vaste code), en optioneel `repetitions`, `weight` (kg), `duration` (s),
  `start_time`, `distance` (m) en `calories`.
- De verwerking loopt asynchroon. Vraag de status op met `GET {API}/uploads/{id}`, hooguit één keer per seconde
  (gemiddeld duurt het minder dan 2 s). Een dubbele upload geeft
  `error: "... duplicate of activity 123"`.
- Er zijn **656 `exercise_type`-codes in 34 groepen** (654 uniek, een paar staan in twee groepen), zoals
  "Bench Press" en "Squat". De lijst staat in `public/sportagenda/oefeningen/strava-codes.js`.

**Zonder sets.** `POST {API}/activities` maakt een gewone activiteit met `name`, `sport_type`,
`start_date_local`, `elapsed_time`, `description` en `visibility`. Sinds november 2026 kan `visibility` ook
`followers_only` of `only_me` zijn.

**Wat niet kan:**
- Een activiteit verwijderen via de API. Dat endpoint bestaat niet in de reference.
- Een foto toevoegen. Er is geen openbaar endpoint voor media, dus een afbeelding zoals die van Hevy kan niet
  via de API.
- Sets teruglezen. Dat hebben we ook niet nodig.

**OAuth:**
- De gebruiker gaat naar `https://www.strava.com/oauth/authorize?client_id&redirect_uri&response_type=code&scope=activity:write&state`.
- De Worker wisselt de code in met `POST https://www.strava.com/oauth/token`, met client_id **en client_secret**.
- Het access token is 6 uur geldig (`expires_at`).
- **Het refresh token kan bij elke verversing veranderen, en dan werkt het oude niet meer.** Sla het nieuwe dus
  altijd op.
- Controleer de `scope` in de callback, want de gebruiker kan `activity:write` uitvinken.
- `redirect_uri` moet binnen het "Authorization Callback Domain" van de Strava-app vallen.
- PKCE staat niet in de docs. We gebruiken het dus niet.
- Ontkoppelen kan met het deauthorize-endpoint (sinds juni 2026).

**Webhook (verplicht volgens Strava's voorwaarden).** Strava meldt zo dat iemand de koppeling intrekt.
- Eén subscription per app, aangemaakt met `POST {API}/push_subscriptions` (client_id, client_secret,
  callback_url en verify_token).
- De callback moet een `GET` met `hub.challenge` binnen 2 s beantwoorden met `{"hub.challenge": ...}`.
- Een melding dat de koppeling is ingetrokken heeft `"updates": {"authorized": "false"}` en `owner_id` (het id van
  de sporter).

**Limieten:**
- Een nieuwe app heeft 1 sporter. Oscar kan dat in het dashboard zelf ophogen naar 10, zonder beoordeling.
- Uploads tellen niet mee voor de leeslimiet. Overall 200 per 15 min en 2.000 per dag. Ruim genoeg.

**Adres.** `{API}` is nu `https://www.strava.com/api/v3`. Vanaf 4 januari 2027 is
`https://api-v3.strava.com` beschikbaar. Maak het een Worker-var `STRAVA_API_BASE`.

**Voorwaarden.** Tarapp schrijft alleen naar Strava en leest er niets van. Zo blijft het buiten de regels over
tonen aan anderen en AI-gebruik. **Strava-gegevens gaan nooit naar de coach of naar healthbridge-data.**

**Nog te controleren bij de eerste echte upload** (schrijf de uitkomst in `docs/strava-beslissingen.md`):
1. Of de spiergroepenkaart verschijnt bij een JSON-upload. Ontwikkelaars van Liftosaur en activsync melden van
   wel.
2. Of `visibility` ook als veld bij `/uploads` werkt. De changelog zegt van wel, maar het staat niet in de
   veldenlijst van de uploads-pagina.

## 3. Wat er al in Tarapp zit (geverifieerd)
- Een gymlog staat in `session.log` = `{ startedAt, endedAt, exercises[] }` (`startWorkout`, `app.js` ±2690).
  Per oefening is er `name`, `unit` (`'reps'` of `'sec'`), `superset`, `note` en
  `sets[] = { kg, reps, note, done }`. `kg` en `reps` zijn **strings**.
- Bij afronden (`'wo-finish'`, ±3016) wordt `endedAt` gezet, plus `duration` (min) en `done`. Daarna volgt
  `afterTick(s, true)`.
- "Vorige keer" zoekt nu op exacte naam (`trim().toLowerCase()`, ±2513).
- In de standaardschema's (bovenaan `app.js`) staat `'Optrekken / lat pulldown'`. Dat zijn voor Strava twee
  oefeningen.
- De Worker (`proxy/voeding/worker.js`) heeft routes per module: `/account/*`, `/coach/*` en `/push/*`.
  - `ingelogdeGebruiker(env, kv, request)` geeft `{ sub, email }`.
  - `versleutel` en `ontsleutel` (in `account.js`) versleutelen gegevens per account.
  - De KV-binding heet `VOEDING`, en er draait elke 15 min een cron.
  - De workflow `.github/workflows/voeding-worker.yml` test en zet de Worker neer. Ook de secrets gaan daarlangs.
- Functies worden lui geladen met `import()` (voeding, account, coach). Doe dat hier ook.
- Bij een release: `APP_VERSION` in `app.js`, `CACHE` in `sw.js`, een regel in `CHANGELOG` en `APP_VERSION` in
  `wrangler.toml` ophogen.

## 4. Fase 1: oefeningenbibliotheek ✅ (gebouwd in v55)
Keuzes en afwijkingen van dit plan: zie `docs/strava-beslissingen.md`.

**Bestanden:**
- `scripts/gen-strava-oefeningen.mjs` haalt de lijst uit de uploads-pagina en schrijft
  `public/sportagenda/oefeningen/strava-codes.js`. Daarin staat
  `{ bron, gelezen: 'YYYY-MM-DD', groepen: { 'Bench Press': ['BENCH_PRESS_GENERIC', ...] } }`.
  - Leesbare labels maak je van de code: `SEATED_CABLE_ROW` → "Seated cable row".
  - Wordt lui geladen, alleen in de koppelkiezer.
- `public/sportagenda/oefeningen/bibliotheek.js` bevat ±50 oefeningen die Oscar en Tara echt doen, als
  `{ id, naam, alias: [], strava, eenheid, groep }`.
  - Begin met de 15 uit de standaardschema's. Splits daarbij "Optrekken" en "Lat pulldown" in twee oefeningen.
  - Neem de gangbare gym-oefeningen mee.
  - Neem de herstel- en knie/hiel-oefeningen mee die in Strava's lijst staan: `SPANISH_SQUAT`, `TIBIALIS_RAISE`,
    `FLOATING_HEEL_DROP`, `SL_COPENHAGEN_PLANK`, `CLAMS`, `HIP_AIRPLANE`, `GLUTE_BRIDGE`, `WALL_SIT`,
    `STEP_DOWN` …
  - Kijk ook in healthbridge-data/coach welke oefeningen in de schema's voorkomen, als die repo erbij is.

  Startpunt (geverifieerd in de lijst):

  | naam | strava | eenheid |
  |---|---|---|
  | Bankdrukken | `BARBELL_BENCH_PRESS` | reps |
  | Schouderdrukken dumbbells | `SEATED_DUMBBELL_SHOULDER_PRESS` | reps |
  | Schuin bankdrukken dumbbells | `INCLINE_DUMBBELL_BENCH_PRESS` | reps |
  | Lateral raises | `LATERAL_RAISE_GENERIC` | reps |
  | Triceps pushdown | `CABLE_TRICEPS_PUSHDOWN` | reps |
  | Optrekken | `PULL_UP_GENERIC` | reps |
  | Lat pulldown | `LAT_PULLDOWN` | reps |
  | Kabelroeien | `SEATED_CABLE_ROW` | reps |
  | Face pulls | `FACE_PULL` | reps |
  | Biceps curls | `CURL_GENERIC` | reps |
  | Hangen aan stang | `DEAD_HANG` | sec |
  | Squat | `BARBELL_BACK_SQUAT` | reps |
  | Roemeense deadlift | `ROMANIAN_DEADLIFTS` | reps |
  | Lunges | `LUNGE_GENERIC` | reps |
  | Kuitheffen | `CALF_RAISE_GENERIC` | reps |
  | Plank | `PLANK_GENERIC` | sec |

**Gedrag:**
- Bij een oefening toevoegen (in een log of een schema) komen er suggesties uit de bibliotheek, met een `datalist`
  of een eigen lijstje. **Vrije tekst blijft altijd kunnen.**
- Kies je een bibliotheekoefening, dan krijgt de oefening het optionele veld `lib: '<id>'`. Een nieuwe oefening
  neemt `unit` uit de bibliotheek over.
- **Geen migratie.** Een oude oefening zonder `lib` wordt herkend op genormaliseerde naam of alias: kleine letters,
  geen spaties of leestekens aan het eind, en een meervoud-s mag ("Squats" = "Squat").
- "Vorige keer" zoekt eerst op `lib` en daarna op naam.
- Eigen koppelingen: `state.settings.stravaMap = { '<genormaliseerde naam>': 'CODE' }`. Die gaan mee in de
  back-up en de account-sync, want ze staan in `state`.

**Tests** (`tests/strava/bibliotheek.test.mjs`):
- Elke `strava`-code in de bibliotheek komt voor in `strava-codes.js`.
- Ids zijn uniek.
- Normaliseren en matchen werkt, inclusief de standaardschema's.
- Een oude log zonder `lib` wordt herkend.

## 5. Fase 2: Strava-koppeling in de Worker (`proxy/voeding/strava.js`) ✅ (gebouwd in v56)
Routes (alles behalve `callback` en `webhook` alleen met `ingelogdeGebruiker`):

| Route | Wat |
|---|---|
| `GET /strava/config` | `{ actief, gekoppeld, naam }`. `actief` = de secrets staan er |
| `POST /strava/start` | maakt `state` (willekeurig, KV `strava-state:<state>` → `sub`, 10 min geldig) en geeft de authorize-URL terug |
| `GET /strava/callback` | controleert `state`, wisselt `code` in, controleert of `scope` `activity:write` bevat, slaat op en stuurt door naar de app (`…/sportagenda/#strava=ok` of `#strava=fout-<reden>`) |
| `POST /strava/upload` | zie hieronder |
| `GET /strava/upload/<id>` | status opvragen (als de app het "bezig"-antwoord kreeg) |
| `POST /strava/ontkoppel` | deauthorize bij Strava, daarna de KV-gegevens wissen |
| `GET` en `POST /strava/webhook` | `GET`: `hub.verify_token` vergelijken met `STRAVA_VERIFY_TOKEN` en `hub.challenge` teruggeven. `POST`: bij `authorized: "false"` de tokens van die `owner_id` wissen. Altijd snel 200 |

**Opslag:**
- `strava:<sub>` = `versleutel({ access, refresh, expiresAt, athleteId, naam })`.
- Index `strava-atleet:<athleteId>` → `sub`, voor de webhook.

**Token ophalen:**
- Is het token nog meer dan 5 min geldig, gebruik het dan.
- Anders: refresh en **direct** opslaan, met een eventueel nieuw refresh token.
- Geeft de refresh 400 of 401, wis dan de koppeling en geef `{ fout: 'opnieuw-koppelen' }` terug.

**Upload** (`POST /strava/upload`, body `{ sessieId, naam, beschrijving, sportType, zichtbaarheid, bestand }`):
- De Worker controleert de vorm: verplichte velden, minstens één set, `start_time` eindigt op `Z`, codes kloppen
  qua vorm (`/^[A-Z0-9_]+$/`) en maximaal 64 KB.
- Heeft `bestand.sets` minstens één set: multipart naar `/uploads` met `data_type=json` en
  `external_id=tarapp-<sessieId>[.<poging>]`. Daarna tot 5× met 1 s ertussen de status opvragen.
- Zonder sets met code: `POST /activities` met de beschrijving.
- Antwoord: `{ status: 'klaar', activityId }`, `{ status: 'bezig', uploadId }` of `{ status: 'dubbel', activityId }`.
  Het id komt uit `/duplicate of activity (\d+)/` (`activityId` mag dan `null` zijn). Anders `{ fout }`.
- Limiet per account: hooguit 30 uploads per dag (KV-teller), zodat een fout in de app niet de hele app-limiet
  opmaakt.

**Instellingen:**
- Secrets `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` en `STRAVA_VERIFY_TOKEN`.
- Var `STRAVA_API_BASE` (standaard `https://www.strava.com/api/v3`).
- Ontbreekt een secret, dan geeft `/strava/config` `actief: false` terug. De statuspagina krijgt een regel
  "ℹ️ Strava staat uit / ✅ Strava staat aan".

**Workflow** (`voeding-worker.yml`):
- Zet de drie secrets, zoals bij de coach.
- Voeg een stap toe die de webhook-subscription aanmaakt als die er nog niet is: eerst `GET push_subscriptions`,
  dan `POST` met `callback_url=https://tarapp-voeding.<…>.workers.dev/strava/webhook`.
- Mag nooit falen. Bij een probleem alleen een `::warning::`.

**Tests** (`tests/strava/worker.test.mjs`, met nep-fetch en nep-KV zoals in `tests/coach/`):
- Bij een ongeldige `state` wordt de callback geweigerd.
- Zonder `activity:write` in `scope` volgt een nette foutmelding.
- Na een refresh wordt het nieuwe refresh token opgeslagen.
- Een refresh die mislukt wist de koppeling.
- De multipart-upload heeft de juiste velden.
- Een dubbele upload wordt herkend.
- De webhook-challenge werkt, en een melding dat de koppeling is ingetrokken wist de tokens.
- Zonder login: 401.

## 6. Fase 3: "Zet op Strava" in Tarapp (`public/sportagenda/strava/`) ✅ (gebouwd in v56)
**`kern.js`** (puur, getest) met `maakUpload(sessie, { bibliotheek, stravaMap, sjabloonNaam })`. Die geeft
`{ bestand, naam, beschrijving, sportType, zonderCode: [namen] }` terug:
- Alleen sets met `done === true`.
- `reps` = `parseInt`. Is het geen getal, laat het veld dan weg en zet de tekst in de beschrijving.
- Bij `unit === 'sec'`: `duration` = het getal en geen `repetitions`.
- `kg`: komma wordt punt, `parseFloat`. Is het leeg of 0, laat `weight` dan weg (lichaamsgewicht).
- `start_time = new Date(startedAt).toISOString()`.
- `utc_offset = -new Date(startedAt).getTimezoneOffset() * 60`.
- `elapsed_time = max(60, round((endedAt - startedAt) / 1000))`.
- `creator: { name: 'Tarapp' }`.
- `sportType`: `WeightTraining` voor het type gym. Andere types die per oefening loggen (heupblok, enkelroutine)
  krijgen `Workout`.
- `naam` = de naam van het schema, of anders die van het type.
- `beschrijving` (Nederlands, kort):
  - per oefening `Bankdrukken 3×8 @ 60 kg` (bij wisselend gewicht `60–65 kg`);
  - supersets met "+";
  - oefeningen zonder code staan ook gewoon in de lijst;
  - PR's ("🏆 PR: Squat 85 kg"), berekend uit eerdere afgeronde logs met hetzelfde `lib`/naam;
  - als laatste regel "Gelogd met Tarapp".

**`ui.js`:**
- **Meer → Strava:**
  - koppelen en ontkoppelen, met de naam van het gekoppelde account;
  - standaard zichtbaarheid (iedereen, volgers of alleen ik);
  - schakelaar "Na afronden vragen" (standaard aan).
  - Alleen zichtbaar als je bent ingelogd en `/strava/config` `actief` geeft.
- **Na `wo-finish`** (en in "Log bekijken" van een afgeronde gymtraining) komt een kaart **"Zet op Strava"** met
  een voorbeeld: naam (aanpasbaar), tijd, volume (Σ kg × reps), aantal sets en de oefeningen.
  - Oefeningen zonder code tonen een knop **"Koppel"**. Die opent een zoeklijst over `strava-codes.js` en
    onthoudt de keuze in `stravaMap`.
  - **Nooit automatisch posten.** Verwijderen kan niet via de API, dus de gebruiker bevestigt altijd zelf.
- Na het versturen staat in de sessie `s.strava = { activityId, status, at, hash }`. Toon daarna
  "✅ Staat op Strava" met een link naar `https://www.strava.com/activities/<id>`.
  - Is de log daarna veranderd (de hash wijkt af): "Aangepast na het versturen. Verwijder hem eerst op Strava en
    tik dan Opnieuw versturen". Dat gebruikt een nieuwe `external_id`-poging.
- Fouten in gewone taal: geen internet, opnieuw koppelen nodig, dubbel ("staat er al op") of daglimiet. Een
  Worker die niet reageert mag de rest van Tarapp niet raken.

**Tests** (`tests/strava/kern.test.mjs`):
- Het bestand voldoet aan het schema uit §2: verplichte velden, `Z`, minstens één set en getallen in plaats van
  strings.
- Sets die niet gedaan zijn, gaan niet mee.
- `sec` wordt `duration`.
- Lichaamsgewicht heeft geen `weight`.
- Komma-kg werkt.
- Geen sets met code: `zonderCode` gevuld, de rest leeg (de Worker kiest dan `/activities`).
- PR-detectie werkt.
- De volume-berekening klopt.

Voeg `test:strava` toe aan `package.json` en `npm test`, en aan de workflow.

## 7. Fase 4 (los, optioneel): deelafbeelding zoals bij Hevy
Een foto kan niet via de API (zie §2). Wel kan Tarapp een **eigen** deelafbeelding maken:
- een canvas van 1080×1350 met naam, tijd, volume, sets en PR's;
- een eenvoudig **eigen** lichaamssilhouet in SVG waarop de gewerkte spiergroepen oplichten. De groep komt uit de
  bibliotheek of de Strava-groep;
- in de stijl en kleuren van Tarapp. **Niet** de afbeeldingen of de opmaak van Hevy of Strava namaken.
- Knop **"Deel afbeelding"** met `navigator.share({ files })`. Lukt dat niet, dan downloaden. Daarna voegt de
  gebruiker hem in de Strava-app zelf als foto toe.

Bouw dit pas als fase 1 t/m 3 werken en Oscar het wil.

## 8. Afronden
- Ophogen: `APP_VERSION`, `CACHE` en `wrangler.toml` `APP_VERSION`.
- `CHANGELOG`-regel, bijvoorbeeld "🏋️ Zet je gymtraining met één tik op Strava, met al je sets" en "📚 Suggesties
  bij oefeningen".
- README: korte alinea onder Tarapp.
- `docs/strava-beslissingen.md` met de gemaakte keuzes en de uitkomst van de twee controles uit §2.
