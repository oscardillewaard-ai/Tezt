'use strict'

// ---------- Oefeningenbibliotheek ----------
// Een gewoon script (zoals profielen.js): app.js gebruikt het meteen voor suggesties en "vorige keer";
// de tests en (later) strava/*.js lezen het via globalThis.TarappOefeningen.
//
// Per oefening: een vaste id (nooit hergebruiken), de Nederlandse naam die Tarapp toont, aliassen
// (zo herkent Tarapp ook "Squats" of "Romanian deadlift"), de exercise_type-code voor Strava
// (zie oefeningen/strava-codes.js), de eenheid en een spiergroep.
//
// Tarapp slaat bij een oefening géén bibliotheek-id op: de koppeling wordt steeds uit de naam
// afgeleid (zie zoek). Zo hoeven bestaande gegevens niet om, en wordt een eigen oefening vanzelf
// herkend zodra hij hier (als naam of alias) bij komt.
;(() => {
  // [id, naam, aliassen, strava, eenheid ('reps' of 'sec'), groep]
  const RIJEN = [
    // Borst
    ['bankdrukken', 'Bankdrukken', ['Bench press', 'Barbell bench press', 'Bankdrukken barbell'], 'BARBELL_BENCH_PRESS', 'reps', 'borst'],
    ['bankdrukken-db', 'Bankdrukken dumbbells', ['Dumbbell bench press', 'Dumbbell press'], 'DUMBBELL_BENCH_PRESS', 'reps', 'borst'],
    ['schuin-bankdrukken', 'Schuin bankdrukken', ['Incline bench press', 'Incline barbell bench press'], 'INCLINE_BARBELL_BENCH_PRESS', 'reps', 'borst'],
    ['schuin-bankdrukken-db', 'Schuin bankdrukken dumbbells', ['Incline dumbbell press', 'Incline dumbbell bench press'], 'INCLINE_DUMBBELL_BENCH_PRESS', 'reps', 'borst'],
    ['chest-press', 'Chest press machine', ['Chest press', 'Borstpress', 'Machine chest press'], 'MACHINE_CHEST_PRESS', 'reps', 'borst'],
    ['opdrukken', 'Opdrukken', ['Push-ups', 'Push up'], 'PUSH_UP_GENERIC', 'reps', 'borst'],
    ['dips', 'Dips', ['Chest dips', 'Dippen'], 'CHEST_DIP', 'reps', 'borst'],
    ['flyes-db', 'Flyes dumbbells', ['Dumbbell flyes', 'Dumbbell fly'], 'DUMBBELL_FLYE', 'reps', 'borst'],
    ['cable-fly', 'Cable fly', ['Cable crossover', 'Kabel flyes'], 'CABLE_CROSSOVER', 'reps', 'borst'],
    ['pec-deck', 'Pec deck', ['Butterfly', 'Pec deck machine'], 'PEC_DECK_BUTTERFLY', 'reps', 'borst'],
    // Rug
    ['optrekken', 'Optrekken', ['Pull-ups', 'Pull up'], 'PULL_UP_GENERIC', 'reps', 'rug'],
    ['optrekken-hulp', 'Optrekken met hulp', ['Assisted pull-up', 'Optrekmachine'], 'MACHINE_ASSISTED_PULL_UP', 'reps', 'rug'],
    ['lat-pulldown', 'Lat pulldown', ['Lat pull down', 'Pulldown'], 'LAT_PULLDOWN', 'reps', 'rug'],
    ['kabelroeien', 'Kabelroeien', ['Seated cable row', 'Cable row', 'Roeien aan de kabel'], 'SEATED_CABLE_ROW', 'reps', 'rug'],
    ['roeien-db', 'Roeien dumbbell', ['Dumbbell row', 'Eenarmig roeien', 'One arm dumbbell row'], 'DUMBBELL_ROW', 'reps', 'rug'],
    ['roeien-barbell', 'Voorovergebogen roeien', ['Barbell row', 'Bent over row', 'Bent over barbell row'], 'BENT_OVER_BARBELL_ROW', 'reps', 'rug'],
    ['roeien-machine', 'Roeien machine', ['Seated row machine', 'Machine row'], 'MACHINE_SEATED_ROW', 'reps', 'rug'],
    ['face-pulls', 'Face pulls', ['Facepull'], 'FACE_PULL', 'reps', 'rug'],
    ['rugstrekken', 'Rugstrekken', ['Back extension', 'Hyperextension'], 'BACK_EXTENSION', 'reps', 'rug'],
    ['deadlift', 'Deadlift', ['Barbell deadlift', 'Conventional deadlift'], 'BARBELL_DEADLIFT', 'reps', 'rug'],
    ['roemeense-deadlift', 'Roemeense deadlift', ['Romanian deadlift', 'RDL'], 'ROMANIAN_DEADLIFTS', 'reps', 'rug'],
    ['rdl-eenbenig', 'Eenbenige Roemeense deadlift', ['Single leg RDL', 'Single leg romanian deadlift'], 'SINGLE_LEG_ROMANIAN_DEADLIFTS', 'reps', 'rug'],
    ['hangen', 'Hangen aan stang', ['Dead hang', 'Hangen'], 'DEAD_HANG', 'sec', 'rug'],
    // Schouders
    ['schouderdrukken-db', 'Schouderdrukken dumbbells', ['Dumbbell shoulder press', 'Seated dumbbell shoulder press'], 'SEATED_DUMBBELL_SHOULDER_PRESS', 'reps', 'schouders'],
    ['schouderdrukken', 'Schouderdrukken barbell', ['Overhead press', 'OHP', 'Military press'], 'OVERHEAD_BARBELL_PRESS', 'reps', 'schouders'],
    ['schouderdrukken-machine', 'Schouderdrukken machine', ['Shoulder press machine', 'Machine shoulder press'], 'MACHINE_SEATED_SHOULDER_PRESS', 'reps', 'schouders'],
    ['lateral-raises', 'Lateral raises', ['Zijwaarts heffen', 'Side raises', 'Dumbbell lateral raise'], 'LATERAL_RAISE_GENERIC', 'reps', 'schouders'],
    ['reverse-fly', 'Reverse fly', ['Rear delt fly', 'Reverse flyes'], 'DUMBBELL_REAR_DELT_FLY', 'reps', 'schouders'],
    ['shrugs', 'Shrugs', ['Schouderophalen', 'Dumbbell shrugs'], 'DUMBBELL_SHRUG', 'reps', 'schouders'],
    // Armen
    ['biceps-curls', 'Biceps curls', ['Curls', 'Bicep curl', 'Dumbbell curls'], 'CURL_GENERIC', 'reps', 'armen'],
    ['hammer-curls', 'Hammer curls', [], 'DUMBBELL_HAMMER_CURL', 'reps', 'armen'],
    ['triceps-pushdown', 'Triceps pushdown', ['Triceps pressdown', 'Cable pushdown'], 'CABLE_TRICEPS_PUSHDOWN', 'reps', 'armen'],
    ['triceps-overhead', 'Triceps extension boven je hoofd', ['Overhead triceps extension', 'Triceps overhead'], 'OVERHEAD_DUMBBELL_TRICEPS_EXTENSION', 'reps', 'armen'],
    ['skull-crushers', 'Skull crushers', ['Skullcrusher'], 'SKULL_CRUSHER', 'reps', 'armen'],
    // Benen
    ['squat', 'Squat', ['Back squat', 'Barbell squat', 'Squatten'], 'BARBELL_BACK_SQUAT', 'reps', 'benen'],
    ['goblet-squat', 'Goblet squat', [], 'GOBLET_SQUAT', 'reps', 'benen'],
    ['front-squat', 'Front squat', [], 'BARBELL_FRONT_SQUAT', 'reps', 'benen'],
    ['leg-press', 'Leg press', ['Beenpers'], 'MACHINE_LEG_PRESS', 'reps', 'benen'],
    ['leg-extension', 'Leg extension', ['Beenstrekken', 'Quad extension'], 'MACHINE_LEG_EXTENSION', 'reps', 'benen'],
    ['leg-curl', 'Leg curl', ['Hamstring curl', 'Beenbuigen'], 'MACHINE_LEG_CURL_SEATED', 'reps', 'benen'],
    ['lunges', 'Lunges', ['Uitvalspas', 'Uitvalspassen'], 'LUNGE_GENERIC', 'reps', 'benen'],
    ['walking-lunges', 'Walking lunges', ['Wandelende uitvalspas'], 'WALKING_LUNGE', 'reps', 'benen'],
    ['split-squat', 'Split squat', ['Dumbbell split squat'], 'DUMBBELL_SPLIT_SQUAT', 'reps', 'benen'],
    ['bulgarian-split-squat', 'Bulgarian split squat', ['Bulgaarse split squat'], 'DUMBBELL_BULGARIAN_SPLIT_SQUATS', 'reps', 'benen'],
    ['step-ups', 'Step-ups', ['Opstappen'], 'STEP_UP', 'reps', 'benen'],
    ['step-downs', 'Step-downs', ['Afstappen'], 'STEP_DOWN', 'reps', 'benen'],
    ['spanish-squat', 'Spanish squat', [], 'SPANISH_SQUAT', 'reps', 'benen'],
    ['wall-sit', 'Wall sit', ['Muurzit', 'Stoeltje tegen de muur'], 'WALL_SIT', 'sec', 'benen'],
    ['nordic-curls', 'Nordic curls', ['Nordic hamstring curl'], 'NORDIC_CURL', 'reps', 'benen'],
    // Billen en heup
    ['hip-thrust', 'Hip thrust', ['Barbell hip thrust'], 'BARBELL_HIP_THRUST', 'reps', 'billen'],
    ['bruggetje', 'Bruggetje', ['Glute bridge', 'Bridge'], 'GLUTE_BRIDGE', 'reps', 'billen'],
    ['bruggetje-eenbenig', 'Eenbenig bruggetje', ['Single leg glute bridge', 'Single leg bridge'], 'SINGLE_LEG_GLUTE_BRIDGE', 'reps', 'billen'],
    ['clamshells', 'Clamshells', ['Clams', 'Schelpjes'], 'CLAMS', 'reps', 'billen'],
    ['monster-walk', 'Monster walk', ['Band walk', 'Lateral band walk', 'Zijwaarts lopen met band'], 'LATERAL_WALKS_WITH_BAND_AT_ANKLES', 'reps', 'billen'],
    ['abductie-machine', 'Abductie machine', ['Hip abduction machine', 'Abductor machine'], 'MACHINE_HIP_ABDUCTION', 'reps', 'billen'],
    ['adductie-machine', 'Adductie machine', ['Hip adduction machine', 'Adductor machine'], 'MACHINE_HIP_ADDUCTION', 'reps', 'billen'],
    ['hip-airplane', 'Hip airplane', [], 'HIP_AIRPLANE', 'reps', 'billen'],
    ['copenhagen-plank', 'Copenhagen plank', ['Copenhagen', 'Kopenhagen plank'], 'SL_COPENHAGEN_PLANK', 'sec', 'billen'],
    // Kuiten en onderbeen
    ['kuitheffen', 'Kuitheffen', ['Calf raises', 'Standing calf raise'], 'CALF_RAISE_GENERIC', 'reps', 'kuiten'],
    ['kuitheffen-eenbenig', 'Eenbenig kuitheffen', ['Single leg calf raise'], 'SINGLE_LEG_STANDING_CALF_RAISE', 'reps', 'kuiten'],
    ['kuitheffen-gebogen', 'Kuitheffen met gebogen knie', ['Bent knee calf raise', 'Soleus raise'], 'BENT_KNEE_CALF_RAISE', 'reps', 'kuiten'],
    ['hielzakken', 'Hielzakken', ['Heel drops', 'Eccentric heel drop', 'Excentrisch hielzakken'], 'FLOATING_HEEL_DROP', 'reps', 'kuiten'],
    ['tibialis-raises', 'Tibialis raises', ['Tib raises', 'Voorvoet optrekken'], 'TIBIALIS_RAISE', 'reps', 'kuiten'],
    // Core
    ['plank', 'Plank', ['Planken'], 'PLANK_GENERIC', 'sec', 'core'],
    ['zijplank', 'Zijplank', ['Side plank'], 'SIDE_PLANK', 'sec', 'core'],
    ['dead-bug', 'Dead bug', [], 'DEADBUG', 'reps', 'core'],
    ['bird-dog', 'Bird dog', [], 'BIRD_DOG', 'reps', 'core'],
    ['crunches', 'Crunches', ['Buikspieroefening'], 'CRUNCH', 'reps', 'core'],
    ['knieheffen-hangend', 'Knieheffen hangend', ['Hanging knee raise'], 'HANGING_KNEE_RAISE', 'reps', 'core'],
    ['beenheffen-hangend', 'Beenheffen hangend', ['Hanging leg raise'], 'HANGING_LEG_RAISE', 'reps', 'core'],
    ['russian-twist', 'Russian twist', [], 'RUSSIAN_TWIST', 'reps', 'core'],
    ['pallof-press', 'Pallof press', [], 'PALLOF_PRESS', 'reps', 'core'],
    ['ab-wheel', 'Ab wheel', ['Ab rollout', 'Ab wheel rollout'], 'AB_WHEEL_ROLLOUT', 'reps', 'core'],
    ['mountain-climbers', 'Mountain climbers', [], 'MOUNTAIN_CLIMBER', 'reps', 'core'],
    // Conditie
    ['roeiergometer', 'Roeiergometer', ['Rowing machine', 'Roeimachine', 'Roeien op de ergometer'], 'ROWING_MACHINE', 'sec', 'conditie'],
    ['touwtjespringen', 'Touwtjespringen', ['Jump rope', 'Springtouw'], 'JUMP_ROPE', 'sec', 'conditie'],
    ['burpees', 'Burpees', [], 'BURPEE', 'reps', 'conditie'],
    ['kettlebell-swing', 'Kettlebell swing', ['KB swing'], 'KETTLEBELL_SWING', 'reps', 'conditie'],
    ['farmers-walk', "Farmer's walk", ['Farmers carry', 'Boerenwandeling'], 'FARMERS_WALK', 'sec', 'conditie'],
    ['box-jumps', 'Box jumps', [], 'BOX_JUMP', 'reps', 'conditie'],
  ]

  // Spiergroepen, in de volgorde waarin Tarapp ze toont.
  const GROEPEN = Object.freeze([
    ['borst', 'Borst'],
    ['rug', 'Rug'],
    ['schouders', 'Schouders'],
    ['armen', 'Armen'],
    ['benen', 'Benen'],
    ['billen', 'Billen & heup'],
    ['kuiten', 'Kuiten & onderbeen'],
    ['core', 'Core'],
    ['conditie', 'Conditie'],
    ['heel-lichaam', 'Hele lichaam'],
    ['mobiliteit', 'Mobiliteit & warming-up'],
  ].map(([id, naam]) => Object.freeze({ id, naam })))

  // ---------- De rest van Strava's oefeningen (oefeningen/strava-codes.js) ----------
  // Engelse naam uit de code. Spiergroep: per Strava-groep, met uitzonderingen per oefening.
  const STRAVA_GROEP = {
    'Bench Press': 'borst', 'Calf Raise': 'kuiten', Cardio: 'conditie', Carry: 'conditie', Chop: 'core', Core: 'core',
    Curl: 'armen', Deadlift: 'rug', Flye: 'borst', 'Hip Raise': 'billen', 'Hip Stability': 'billen', 'Hip Swing': 'conditie',
    Hyperextension: 'rug', 'Lateral Raise': 'schouders', 'Leg Curl': 'benen', 'Leg Raise': 'core', Lunge: 'benen',
    'Olympic Lift': 'heel-lichaam', Plank: 'core', Plyo: 'conditie', 'Pull Up': 'rug', 'Push Up': 'borst', Row: 'rug',
    'Shoulder Press': 'schouders', 'Shoulder Stability': 'schouders', Shrug: 'schouders', 'Sit Up': 'core', Squat: 'benen',
    'Total Body': 'heel-lichaam', 'Triceps Extension': 'armen', 'Warm Up': 'mobiliteit', 'Hip Thrust': 'billen',
    'Lower Leg': 'kuiten', 'Quad Extension': 'benen',
  }
  const UITZONDERING = {
    CHEST_DIP: 'borst', ASSISTED_CHEST_DIP: 'borst', WEIGHTED_CHEST_DIP: 'borst', RING_DIP: 'borst',
    MUSCLE_UP: 'rug', BAR_MUSCLE_UP: 'rug', RING_MUSCLE_UP: 'rug', ROPE_CLIMB: 'rug', GHD_BACK_EXTENSIONS: 'rug',
    HANDSTAND_PUSH_UP: 'schouders', PIKE_PUSH_UP: 'schouders',
    BANDED_HAMSTRING_CURL: 'benen', STEP_UPS: 'benen', KNEE_DRIVE: 'benen', STEP_DOWN: 'benen',
    ROLL_DOWN: 'core', CAT_COW: 'mobiliteit', THRUSTER: 'heel-lichaam', THRUSTERS: 'heel-lichaam',
    LANDMINE_SQUAT_AND_PRESS: 'heel-lichaam',
  }
  // Oefeningen op tijd (houdingen, dragen, stretches, cardiotoestellen); de rest telt herhalingen.
  const OP_TIJD = /(HOLD|PLANK|WALL_SIT|DEAD_HANG|BAR_HOLDS|CARRY|FARMERS_WALK|OVERHEAD_WALK|STRETCH|POSE|JUMP_ROPE|ROWING_MACHINE|SKI_ERG|ASSAULT_BIKE|STAIRMASTER|^RUNNING$|BATTLE_ROPES)/
  const GEEN_TIJD = /(PUSH_UP|SHOULDER_TAP|ARM_RAISE|TWIST|PULL_THROUGH|LEG_RAISE|HIP_FLEXION|JACKKNIFE)/

  const eigen = RIJEN.map(([id, naam, alias, strava, eenheid, groep]) =>
    Object.freeze({ id, naam, alias: Object.freeze(alias), strava, eenheid, groep, eigen: true }),
  )
  const SC = globalThis.TarappStravaCodes
  const stravaRest = []
  if (SC) {
    const bezet = new Set(eigen.map((o) => o.strava))
    for (const [sgroep, codes] of Object.entries(SC.groepen))
      for (const code of codes) {
        if (bezet.has(code)) continue
        bezet.add(code)
        stravaRest.push(
          Object.freeze({
            id: `strava-${code.toLowerCase().replace(/_/g, '-')}`,
            naam: SC.label(code),
            alias: Object.freeze([]),
            strava: code,
            eenheid: OP_TIJD.test(code) && !GEEN_TIJD.test(code) ? 'sec' : 'reps',
            groep: UITZONDERING[code] || STRAVA_GROEP[sgroep] || 'heel-lichaam',
            eigen: false,
          }),
        )
      }
  }

  // Vergelijkingssleutel voor een naam: kleine letters, zonder accenten, leestekens en spaties, en per
  // woord zonder meervoud-s. Zo zijn "Push-ups", "push up" en "Pushups" hetzelfde, en "Squats" = "Squat".
  function normaliseer(naam) {
    return String(naam ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/['’`]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .split(' ')
      .map((w) => (w.length >= 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
      .join('')
  }

  // Eerst de eigen oefeningen; een Strava-oefening waarvan de naam al bezet is (zoals BARBELL_SQUAT naast
  // "Squat", of THRUSTERS naast THRUSTER) is een synoniem en komt niet in de lijst. In de koppelkiezer van
  // de Strava-koppeling blijven alle codes wel te kiezen.
  const OP_SLEUTEL = new Map()
  const lijst = []
  for (const o of [...eigen, ...stravaRest]) {
    const sleutels = [o.naam, ...o.alias].map(normaliseer)
    if (!o.eigen && OP_SLEUTEL.has(sleutels[0])) continue
    for (const k of sleutels) if (!OP_SLEUTEL.has(k)) OP_SLEUTEL.set(k, o)
    lijst.push(o)
  }
  const LIJST = Object.freeze(lijst)

  /** Per spiergroep: eerst de eigen (Nederlandse) oefeningen, daarna de rest op alfabet. */
  const perGroep = () =>
    GROEPEN.map((g) => {
      const os = LIJST.filter((o) => o.groep === g.id)
      const abc = (a, b) => a.naam.localeCompare(b.naam, 'nl')
      return { ...g, oefeningen: [...os.filter((o) => o.eigen).sort(abc), ...os.filter((o) => !o.eigen).sort(abc)] }
    }).filter((g) => g.oefeningen.length)

  /** De bibliotheekoefening bij een naam (of alias), of null. */
  const zoek = (naam) => OP_SLEUTEL.get(normaliseer(naam)) || null

  /** Wat telt als "dezelfde oefening" (voor vorige keer): de bibliotheek-id, anders de genormaliseerde naam. */
  const sleutel = (naam) => {
    const o = zoek(naam)
    return o ? `lib:${o.id}` : `naam:${normaliseer(naam)}`
  }

  globalThis.TarappOefeningen = Object.freeze({ LIJST, GROEPEN, perGroep, normaliseer, zoek, sleutel })
})()
