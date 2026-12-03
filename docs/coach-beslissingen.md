# Coach en profielen: beslissingen

Keuzes die niet (helemaal) in `docs/coach-prompt.md` stonden, met de reden. Steeds de simpelste redelijke optie.

## Verkenning (vóór het bouwen)

- **Opslag:** alles van Tarapp staat in één localStorage-sleutel `sportagenda.v1` (`state`: `sessions`, `blocks`,
  `templates`, `types`, `series`, `plans`, `body`, `settings`). `save()` stuurt het event `tarapp:opgeslagen`.
- **Trainingsblok-import:** `readBlockText` → `blockPlan` (weken[].dagen[] met `dag`/`datum`/`sessie`/`omvang`/`type`,
  krachtschema's, routines, combi's als "wandelen + klimmen") → `importBlock`. Een blok heeft één `painSpot`, gehaald
  uit `regels` ("Kniepijn ≤2/10" → knie), standaard `scheen`. `BLOCK_EXTRA_TYPES` voegt thuis/routine/warming/wedstrijd toe.
- **Pijnvraag:** `tracksShin` = alleen hardlopen; na afvinken (`afterTick`) en na een horloge-import opent
  `openShinSheet`; die bewaart één getal in `session.shin` (0–10). `painLabel` maakt er "Scheenpijn" van.
- **Toon:** `COMPLIMENTS`, `CHEERS`, het welkom "Hoi Tara! 💛" en de changelog-teksten zijn helemaal op Tara gericht.
- **Intervals.icu:** sleutel in `localStorage` (`ICU_STORE`), haalt activiteiten op, vinkt trainingen af met duur en
  afstand (`duration`, `distance` in meters, `icuId`) en vraagt daarna naar de pijn.
- **Versie:** `APP_VERSION` (48) in app.js, `CACHE` in sw.js, `APP_VERSION` ook in `wrangler.toml`.
- **Account:** sinds v44 opent Tarapp **alleen na inloggen met Google**. De Worker geeft een sessiecode (KV:
  `sess:<sha256>` → `{ sub, email, exp }`); sync per record (`settings` is één record; `seenVersion` en
  `reminderLast` blijven per apparaat). Bij het eerste inloggen wordt er een back-up gemaakt (IndexedDB `tarapp-account`).
- **Voeding:** `voeding.instellingen.persoon` (`oscar`/`tara`) wordt bij de eerste keer openen gevraagd;
  `doorsturen: null` volgt de persoon (Oscar aan, Tara uit).
- **Worker** (`proxy/voeding/worker.js`): CORS alleen voor `ALLOWED_ORIGINS`, KV-binding `VOEDING`, `/account/*` in
  `account.js`. Secrets gaan via `wrangler secret put` in `voeding-worker.yml`, deploy alleen vanaf de hoofdbranch
  `claude/gpx-ultrarace-trainingen-zf6zci` (dat is de standaardbranch van Tezt).
- **healthbridge-data:** dagbestanden in Europe/Amsterdam, `null` is "geen data", nooit 0.

## Profiel

1. **`profielen.js` staat naast `app.js`, niet in `coach/`** (de opdracht noemt "of een gedeelde plek"). Het is een
   gewoon script dat vóór `app.js` laadt, zodat het welkom en het complimentje meteen goed getekend worden (met een
   lazy import zou Oscar heel even een Tara-complimentje zien). Het zet `globalThis.TarappProfielen`; de tests
   importeren het gewoon. Een waarde `null` in de configuratie betekent "de ingebouwde versie van Tarapp": Tara's
   teksten blijven dus letterlijk in `app.js` staan en veranderen niet.
2. **Het profiel staat in `state.settings.profiel`** en gaat daardoor vanzelf mee met de account-sync.
3. **Volgorde bij openen:** inloggen → (eenmalig) profiel kiezen → welkom. Is `voeding.instellingen.persoon` er al, dan
   wordt dat stil het profiel en verschijnt er geen keuzescherm. Alleen wie nog nooit Voeding gebruikte, krijgt één keer
   de vraag "Wie gebruikt Tarapp op dit apparaat?".
4. **Back-up vóór de migratie:** `coach.backup.profiel` in localStorage met de oude `settings` en de ruwe
   `voeding.instellingen`. Alleen die twee veranderen of worden gelezen; een kopie van de hele state zou localStorage
   onnodig vol kunnen maken. Lukt de back-up niet, dan wordt er niet gemigreerd (dan vraagt Tarapp het profiel).
5. **Voeding volgt het app-profiel** (`volgProfiel` in `voeding/ui.js`) en schrijft `persoon` mee, zodat de bestaande
   sync en Healthbridge-koppeling gewoon blijven werken. Kies je in Voeding een persoon, dan verandert het app-profiel
   mee: één keuze voor heel Tarapp.
6. **Hartslagzones:** Meer → Profiel. Volgorde: zones uit het coachplan → zelf ingesteld (`settings.zones`) →
   standaard van het profiel (Oscar) → geen (Tara).
7. **"Wat is er nieuw"** zegt voor Oscar niet "speciaal voor de liefste", maar heeft een eigen intro (`nieuwIntro`).
8. **Lint was al rood vóór deze opdracht** (3 fouten): de React-hooksregel zag de functie `useEmoji` in `app.js` aan voor
   een hook. Hernoemd naar `emojiGekozen`; verder niets veranderd.

## Worker

9. **Geen terugval met een eigen token nodig.** Tarapp opent sinds v44 alleen na inloggen met Google, dus op elk
   toestel van Oscar is er een account-sessie. `coach.js` hergebruikt die via een nieuwe export
   `ingelogdeGebruiker` in `account.js` (dezelfde controle: geldige sessie én nog toegang).
10. **Het account bepaalt het profiel, niet de app.** De Worker kijkt alleen naar `TARAPP_COACH_PROFIELEN`. Een account
    dat daar niet in staat, krijgt 403. Een `plan.json` met een ander `profiel` dan de map wordt niet doorgegeven.
11. **Schrijven gaat altijd via de KV-wachtrij** (`coach:q:<profiel>:<tijd>-<id>`): de app krijgt meteen 200, daarna
    schrijft de Worker (`waitUntil`). Lukt GitHub niet, dan blijft het item staan en probeert de Worker het opnieuw bij
    het volgende coachverzoek en elke 15 minuten via de cron-trigger. De volgorde blijft behouden; bij de eerste fout
    stopt een ronde.
12. **Idempotent:** elk id dat de app meestuurt, wordt 45 dagen onthouden (`coach:id:<profiel>:<id>`). Daarnaast is
    samenvoegen zelf idempotent, dus dubbel verwerken kan geen kwaad.
13. **Validatie staat in code** (`coach/kern.js`, gedeeld met de app). De JSON-schema's in healthbridge-data beschrijven
    precies hetzelfde contract voor de coach; een Action daar controleert de bestanden die de coach neerzet. Een
    JSON-schema-validator in de Worker zou een extra afhankelijkheid zijn voor hetzelfde resultaat.
14. **Lezen:** KV-cache van 3 minuten; daarna vraagt de Worker GitHub met `If-None-Match` (een 304 kost geen
    rate-limit). Is GitHub even weg, dan geeft de Worker de laatste bekende versie. Naar de app gaat een eigen ETag
    (de sha van het bestand), zodat de app een 304 krijgt als er niets veranderd is.
15. **Commitberichten** zijn neutraal ("coach: check-in 2027-01-14 (oscar)"): geen scores of pijn in berichten of logs.
16. **Statusregel "Open"**: naast `gedaan`/`aangepast`/`overgeslagen` kent de status ook `open`, zodat "toch niet
    gedaan" (vinkje weg) ook bij de coach goed terechtkomt.
17. **De briefing-routes uit de tweede versie van de opdracht** (`GET /coach/briefing`, `POST /coach/antwoord`) zitten
    meteen in `coach.js`, zodat de Worker maar één keer open hoeft.
18. **De test-job in de workflow draait nu ook `npm ci`** (voor jsdom in de Tara-regressietest) en de coachtests. De
    workflow start ook bij wijzigingen in `app.js`, `profielen.js` en `coach/`, zodat de regressietest altijd meedraait.

## App

19. **Coachmodule pas laden als de koppeling aanstaat** (`coach/ui.js`, `briefing.js`, `opslag.js`, `sync.js`). Eén
    uitzondering: de pijnvraag met meer plekken (`coach/pijn.js`) laadt ook met de koppeling uit als het profiel meer
    dan één pijnplek heeft (Oscar). Die doet niets over het netwerk en schrijft alleen in de training zelf; zo hoeft de
    uitgebreide vraag niet in `app.js`. Voor Tara (één plek) blijft het de bestaande vraag.
20. **Coachkoppeling en check-in zijn per apparaat** (`coach.aan`, `coach.checkin` in localStorage) en volgen zolang je
    niets kiest het profiel: Oscar aan, Tara uit. Zo hoeft Oscar in stap 4 niets aan te zetten, en ziet Tara niets
    tot zij het zelf aanzet.
21. **Het coachvak staat alleen boven de huidige week** (week- en doorlopende weergave), niet in de maandweergave of
    andere weken. Zonder koppeling staat er geen leeg `div` in de HTML: Tara's weekweergave is byte voor byte gelijk
    (regressietest).
22. **Vaste id's voor coachtrainingen** (`c_<coachId>`) en het coachblok (`coachplan_<profiel>`): haalt een tweede
    apparaat hetzelfde plan op, dan maakt de account-sync geen dubbele trainingen. Een versie die al in de (gesyncte)
    blokken staat, wordt niet opnieuw toegepast en geeft geen tweede melding.
23. **Nieuwe trainingen vanaf maandag van deze week**, weghalen alleen vanaf vandaag (§5.3). Een training uit het plan
    in het verleden van deze week die nog niet bestond, komt er dus wel bij (dan zie je wat er gepland stond).
24. **"Wissel vandaag naar fietsen" verandert de run zelf** in fietsen (titel "Fietsen, vlak en binnen de pijngrens",
    status `aangepast`, reden `pijn`), in plaats van een tweede training ernaast te zetten. Zo blijft de koppeling met
    de coachsessie (`coachId`) bestaan en ziet de coach in de status `aangepast_naar.type = fietsen`. Met
    "Ongedaan maken". Het geldt voor alle niet-afgevinkte runs van vandaag, ook eigen trainingen (die gaan niet naar
    de coach).
25. **Check-ins bewaart de app 60 dagen lokaal** (per apparaat) voor het verkeerslicht (basis = mediaan van 7
    ochtenden). Een check-in op een ander apparaat telt daar dus niet mee; de coach ziet ze wel allemaal.
26. **Pijn na training:** per plek pijn tijdens (0–10), RPE, mank, notitie. In de training: `pijn` per plek en
    `shin` = de hoogste score, zodat het bestaande overzicht ("scheenpijn"-grafiek, badge) blijft werken.
27. **Status naar de coach:** na elk opslaan (1,5 s later) vergelijkt de app de status van coachtrainingen met wat al
    verstuurd is (`coach.status`) en stuurt alleen wat veranderd is, per dag één verzending (max. 30 per keer).
    "Open" gaat alleen mee als er eerder iets anders was verstuurd (bijv. vinkje weer weg). Trainingen ouder dan
    30 dagen gaan niet meer mee.
28. **Wachtrij in de app:** op volgorde, met oplopende wachttijd (30 s … 30 min). 400/413 (ongeldig) = weggooien met
    een waarschuwing in de console; 401/403/503/5xx en offline = later opnieuw. "Nu ophalen" en weer online proberen
    meteen. De tests vonden hier een echte fout (de wachtrij bleef hangen na een ronde zonder werk); opgelost.
29. **Briefing:** de kaart toont de nieuwste briefing van vandaag, gisteren of eergisteren; ouder alleen in het archief.
    De badge "Nieuw" blijft tot je hem opent (per datum + `gemaakt`, dus ook een bijgewerkte briefing krijgt weer een
    badge). Antwoorden gaan naar `antwoorden/<datum van de briefing>.json`.
30. **Vragen over knie/hiel uit de briefing** (id begint met `pijn`, `knie` of `hiel`) toont de app niet: dat vraagt de
    check-in al. Afgesproken in `coach/README.md`; dit is de vangrail.
31. **Archief:** de briefings die op dit apparaat staan (laatste 14 dagen) plus een knop "Ontbrekende dagen ophalen"
    (één verzoek per dag, alleen als je erom vraagt). Lokaal na 30 dagen opgeruimd.
32. **Melding na een plan-update** is een eigen toast met de knop "Bekijk" (de bestaande toast kent alleen
    "Ongedaan maken"); die opent de lijst met wijzigingen.
33. **Precache:** de coachbestanden gaan pas de offline-cache in als de koppeling aanstaat (`coach-precache`, zoals
    Voeding), niet in de vaste shell. Tara downloadt ze dus nooit.

## healthbridge-data

34. **Schema's beschrijven precies wat de Worker schrijft**; getest door de voorbeelden én echte uitvoer van de
    rekenkern (`voegCheckinSamen`, `voegStatusSamen`, `voegAntwoordSamen`) tegen de schema's te valideren (ajv).
    Schema's voor wat de coach schrijft laten onbekende velden toe (vooruit compatibel); die van de Worker zijn
    strikter.
35. **De validatie-Action** draait alleen bij wijzigingen aan schema's, plan, berichten en briefing (en bij PR's), niet
    op de commits van de Worker (check-ins, status, antwoorden): dat zou elke check-in Actions-minuten kosten. Hij
    controleert ook dat een dagbestand naar zijn `datum` heet.
