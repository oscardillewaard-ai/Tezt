# Handleiding: Strava koppelen aan Tarapp

Voor Oscar. Duurt ±20 minuten, op een laptop (de Strava-ontwikkelaarspagina werkt niet in de Strava-app).
Je hebt nodig: je Strava-account, toegang tot de GitHub-repo **Tezt** en een telefoon met Tarapp.

Kort overzicht:

| Stap | Waar | Wat |
|---|---|---|
| 1 | strava.com | Een "API-app" maken; je krijgt een Client ID en Client Secret |
| 2 | github.com | Drie geheimen in de repo zetten |
| 3 | github.com | De branch samenvoegen, zodat de Worker opnieuw neerkomt |
| 4 | Tarapp | Koppelen en een testtraining versturen |
| 5 | strava.com | Ruimte maken voor Tara (van 1 naar 10 sporters) |

---

## Stap 1. De Strava-app aanmaken

1. Log in op <https://www.strava.com> en ga naar <https://www.strava.com/settings/api>.
   (Of: rechtsboven je foto → **Settings** → in het menu links **My API Application**.)
2. Vul het formulier in:

   | Veld | Invullen |
   |---|---|
   | **Application Name** | `Tarapp` |
   | **Category** | `Training` |
   | **Club** | leeg laten |
   | **Website** | `https://oscardillewaard-ai.github.io/Tezt/sportagenda/` |
   | **Application Description** | `Persoonlijke trainingsapp. Zet afgeronde krachttrainingen met sets op Strava, alleen als de gebruiker daarom vraagt.` |
   | **Authorization Callback Domain** | `tarapp-voeding.oscar-dillewaard.workers.dev` |

   Let op bij het callback-domein: **zonder** `https://`, zonder `/` erachter en zonder pad. Een typfout hier is de
   meest voorkomende reden dat koppelen niet werkt.
3. Vink de API-voorwaarden aan en klik **Create**.
4. Strava vraagt om een **icoon**. Gebruik `public/sportagenda/icons/icon-512.png` uit de repo (of een ander vierkant
   plaatje) en sla op.
5. Je ziet nu de pagina van je app. Daar staan:
   - **Client ID**: een getal, bijvoorbeeld `123456`;
   - **Client Secret**: klik op **show** om hem te zien. Dit is een wachtwoord: plak hem alleen in stap 2,
     nergens anders (niet in een chat, niet in een bestand in de repo).

   De velden **Your Access Token** en **Your Refresh Token** op die pagina heb je **niet** nodig. Tarapp maakt zijn
   eigen sleutels per gebruiker.

## Stap 2. De drie geheimen in GitHub zetten

1. Ga naar de repo **Tezt** op GitHub → **Settings** (tabblad bovenaan) → links **Secrets and variables** →
   **Actions**.
2. Klik **New repository secret** en maak deze drie aan (naam precies zo, hoofdletters en underscores):

   | Name | Secret |
   |---|---|
   | `STRAVA_CLIENT_ID` | de Client ID uit stap 1 (alleen het getal) |
   | `STRAVA_CLIENT_SECRET` | de Client Secret uit stap 1 |
   | `STRAVA_VERIFY_TOKEN` | een zelfverzonnen willekeurige tekst van ±20 letters en cijfers, bijvoorbeeld `tarapp7k2mq9xw4zr8bn` |

   Het verify-token hoef je nergens anders te onthouden. Het is alleen een wachtwoordje tussen de Worker en Strava
   voor de melding "iemand heeft Tarapp ontkoppeld".

## Stap 3. Samenvoegen, zodat de Worker opnieuw neerkomt

1. Voeg de branch `ccr-24318804-j0rf99` samen met `main` (via een PR).
2. GitHub start vanzelf de workflow **voeding-worker** (tabblad **Actions**). Die test, zet de Worker neer, zet de
   drie geheimen erop en meldt de webhook aan bij Strava. Wacht tot hij groen is (±2 minuten).
3. **Controle:** open <https://tarapp-voeding.oscar-dillewaard.workers.dev/>. Daar moet staan:
   **✅ Strava staat aan**.
   - Staat er "ℹ️ Strava staat uit": een van de drie geheimen ontbreekt of heeft een typfout in de naam. Herstel
     het in stap 2 en start de workflow opnieuw (**Actions** → **voeding-worker** → **Run workflow**, of **Re-run**).
   - Een gele waarschuwing bij de laatste stap "Strava-webhook aanmelden" is niet erg: koppelen en uploaden werken
     dan gewoon. Alleen merkt Tarapp dan niet vanzelf dat iemand op Strava.com de toegang intrekt. Opnieuw draaien
     lost het meestal op.

   - De Tarapp-rij **Meer → Strava** verschijnt pas als de Worker zegt dat Strava aanstaat. Tarapp vraagt dat bij
     het openen na, hooguit één keer per dag. Het kan dus tot een dag duren voor de rij er staat. Zonder secrets
     blijft de rij weg, ook voor Tara.
   - Er staat nog geen regel over Strava in "Wat is er nieuw". Vraag Claude om die toe te voegen (met een nieuwe
     versie) zodra Strava werkt, dan ziet Tara het ook.

## Stap 4. Koppelen en testen in Tarapp

1. **Eerst de zichtbaarheid veilig zetten.** Open de Strava-app → **Jij** → tandwiel → **Privacyinstellingen** →
   **Activiteiten** → **Alleen jij**. Zo ziet niemand je testtraining.
   (Waarom in de Strava-app? Bij een training mét sets kan Tarapp de zichtbaarheid niet zelf kiezen; dan geldt je
   standaard uit Strava. De keuze onder Meer → Strava in Tarapp werkt alleen voor trainingen zonder gekoppelde
   oefeningen.)
2. Open Tarapp, zorg dat je bent ingelogd (Meer → Account) en ga naar **Meer → Strava** → **Koppelen met Strava**.
3. Je komt bij Strava. Log in als dat gevraagd wordt en laat **"Upload your activities from Tarapp to Strava"**
   aangevinkt. Klik **Authorize**.
4. Je komt terug in Tarapp met een melding dat het gelukt is. Onder Meer → Strava staat nu je naam.
5. **Testtraining:** start een gymtraining (bijvoorbeeld uit een schema), vink een paar sets af en rond af. Na de
   confetti vraagt Tarapp **Zet op Strava**. Controleer het voorbeeld en tik onderaan **Zet op Strava** (of **Niet nu** voor later: de knop staat dan in het overzicht van de training).
6. Kijk in Strava of de training er staat, met de sets, de herhalingen en de kilo's.
7. Zet de zichtbaarheid in de Strava-app daarna terug naar wat je wilt (bijvoorbeeld **Volgers**).

## Stap 5. Ruimte maken voor Tara

Een nieuwe Strava-app staat in **Single Player Mode**: alleen jij (de maker) kunt koppelen. Voor Tara:

1. Ga weer naar <https://www.strava.com/settings/api>.
2. Zoek in het **API Settings Dashboard** de knop om de capaciteit te verhogen naar **10 sporters**. Volgens de
   Strava-documentatie kun je dit zelf doen; Strava hoeft het niet goed te keuren.
3. Tara doet daarna stap 4 op haar eigen telefoon, met haar eigen Tarapp-account en Strava-account.

Zie je die knop niet? Dat melden meer ontwikkelaars op het Strava-forum. Kijk dan in de
[Strava Developer Community Hub](https://communityhub.strava.com/developers-api-7) hoe het op dat moment werkt.
Meer dan 10 heb je voor Tarapp niet nodig, en daarvoor zou Strava een beoordeling doen (die vaak weken duurt).

---

## Als het niet lukt

| Wat je ziet | Wat er mis is | Oplossing |
|---|---|---|
| Strava zegt `redirect_uri invalid` of "Bad Request" | Het callback-domein klopt niet | Stap 1: callback-domein precies `tarapp-voeding.oscar-dillewaard.workers.dev` |
| Tarapp: koppelen duurde te lang | Je deed er langer dan 10 minuten over bij Strava | Gewoon opnieuw op Koppelen tikken |
| Tarapp: geen toestemming om te uploaden | Het vinkje "Upload your activities" stond uit | Opnieuw koppelen en het vinkje aan laten |
| Tarapp: "Koppelen afgebroken" | Je klikte **Cancel** bij Strava | Opnieuw koppelen |
| Tarapp: "Koppelen met Strava lukte niet" | De Client Secret klopt niet, of Strava had een storing | Stap 2 nakijken; stap 3 opnieuw draaien |
| Tarapp: Strava staat uit | De geheimen staan niet op de Worker | Stap 3, controle-link |
| Tara kan niet koppelen, jij wel | Nog in Single Player Mode | Stap 5 |
| "Je hebt vandaag al veel naar Strava gestuurd" | Daglimiet van Tarapp zelf | Morgen weer; dit is een rem tegen een app die blijft proberen |
| Training staat twee keer op Strava | Hoort niet te gebeuren: Tarapp geeft elke training een vast kenmerk | Verwijder er één op Strava en meld het even |

## Ontkoppelen

- In Tarapp: **Meer → Strava → Ontkoppelen**. Tarapp gooit je Strava-sleutels weg en meldt het bij Strava.
- Of op Strava: **Settings** → **My Apps** → **Tarapp** → **Revoke Access**. Tarapp merkt dat via de webhook.
- Trainingen die al op Strava staan, blijven daar staan. Verwijderen doe je in Strava zelf.

## Wat Tarapp wel en niet doet

- Tarapp mag alleen **activiteiten uploaden** (`activity:write`). Het leest je Strava-ritten en -loopjes niet.
- Tarapp post **nooit vanzelf**. Er staat altijd een knop tussen, en je ziet eerst wat er komt.
- Je Strava-sleutels staan versleuteld in de Worker, gekoppeld aan je Tarapp-account. Ze komen niet op je telefoon.
