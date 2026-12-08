'use strict'

// ---------- Oefeningenbibliotheek ----------
// Een gewoon script (zoals profielen.js): app.js gebruikt het meteen voor suggesties, bladeren en "vorige keer";
// de tests en strava/*.js lezen het via globalThis.TarappOefeningen.
//
// Strava is leidend: de bibliotheek bestaat uit Strava's oefeningen (oefeningen/strava-codes.js), met Strava's
// (Engelse) naam. Nederlandse namen en andere schrijfwijzen zijn zoekwoorden (ZOEKWOORDEN hieronder): zo vindt
// "Bankdrukken" of "Squats" gewoon de juiste Strava-oefening, ook in bestaande schema's.
//
// Tarapp slaat bij een oefening géén bibliotheek-id op: de koppeling wordt steeds uit de naam afgeleid (zoek),
// plus de eigen koppelingen die je in de app maakt (state.settings.stravaMap, zie app.js). Zo hoeven bestaande
// gegevens niet om.
;(() => {
  // Per Strava-code: [zoekwoorden (meestal eerst de Nederlandse naam), eenheid, groep].
  // Alleen toevoegen, niet weghalen of verplaatsen: oude logs worden op deze woorden herkend.
  const ZOEKWOORDEN = {
    BARBELL_BENCH_PRESS: [['Bankdrukken', 'Bench press', 'Barbell bench press', 'Bankdrukken barbell'], 'reps', 'borst'],
    DUMBBELL_BENCH_PRESS: [['Bankdrukken dumbbells', 'Dumbbell bench press', 'Dumbbell press'], 'reps', 'borst'],
    INCLINE_BARBELL_BENCH_PRESS: [['Schuin bankdrukken', 'Incline bench press', 'Incline barbell bench press'], 'reps', 'borst'],
    INCLINE_DUMBBELL_BENCH_PRESS: [['Schuin bankdrukken dumbbells', 'Incline dumbbell press', 'Incline dumbbell bench press'], 'reps', 'borst'],
    MACHINE_CHEST_PRESS: [['Chest press machine', 'Chest press', 'Borstpress', 'Machine chest press'], 'reps', 'borst'],
    PUSH_UP_GENERIC: [['Opdrukken', 'Push-ups', 'Push up'], 'reps', 'borst'],
    CHEST_DIP: [['Dips', 'Chest dips', 'Dippen'], 'reps', 'borst'],
    DUMBBELL_FLYE: [['Flyes dumbbells', 'Dumbbell flyes', 'Dumbbell fly'], 'reps', 'borst'],
    CABLE_CROSSOVER: [['Cable fly', 'Cable crossover', 'Kabel flyes'], 'reps', 'borst'],
    PEC_DECK_BUTTERFLY: [['Pec deck', 'Butterfly', 'Pec deck machine'], 'reps', 'borst'],
    PULL_UP_GENERIC: [['Optrekken', 'Pull-ups', 'Pull up'], 'reps', 'rug'],
    MACHINE_ASSISTED_PULL_UP: [['Optrekken met hulp', 'Assisted pull-up', 'Optrekmachine'], 'reps', 'rug'],
    LAT_PULLDOWN: [['Lat pulldown', 'Lat pull down', 'Pulldown'], 'reps', 'rug'],
    SEATED_CABLE_ROW: [['Kabelroeien', 'Seated cable row', 'Cable row', 'Roeien aan de kabel'], 'reps', 'rug'],
    DUMBBELL_ROW: [['Roeien dumbbell', 'Dumbbell row', 'Eenarmig roeien', 'One arm dumbbell row'], 'reps', 'rug'],
    BENT_OVER_BARBELL_ROW: [['Voorovergebogen roeien', 'Barbell row', 'Bent over row', 'Bent over barbell row'], 'reps', 'rug'],
    MACHINE_SEATED_ROW: [['Roeien machine', 'Seated row machine', 'Machine row'], 'reps', 'rug'],
    FACE_PULL: [['Face pulls', 'Facepull'], 'reps', 'rug'],
    BACK_EXTENSION: [['Rugstrekken', 'Back extension', 'Hyperextension'], 'reps', 'rug'],
    BARBELL_DEADLIFT: [['Deadlift', 'Barbell deadlift', 'Conventional deadlift'], 'reps', 'rug'],
    ROMANIAN_DEADLIFTS: [['Roemeense deadlift', 'Romanian deadlift', 'RDL'], 'reps', 'rug'],
    SINGLE_LEG_ROMANIAN_DEADLIFTS: [['Eenbenige Roemeense deadlift', 'Single leg RDL', 'Single leg romanian deadlift'], 'reps', 'rug'],
    DEAD_HANG: [['Hangen aan stang', 'Dead hang', 'Hangen'], 'sec', 'rug'],
    SEATED_DUMBBELL_SHOULDER_PRESS: [['Schouderdrukken dumbbells', 'Dumbbell shoulder press', 'Seated dumbbell shoulder press'], 'reps', 'schouders'],
    OVERHEAD_BARBELL_PRESS: [['Schouderdrukken barbell', 'Overhead press', 'OHP', 'Military press'], 'reps', 'schouders'],
    MACHINE_SEATED_SHOULDER_PRESS: [['Schouderdrukken machine', 'Shoulder press machine', 'Machine shoulder press'], 'reps', 'schouders'],
    LATERAL_RAISE_GENERIC: [['Lateral raises', 'Zijwaarts heffen', 'Side raises', 'Dumbbell lateral raise'], 'reps', 'schouders'],
    DUMBBELL_REAR_DELT_FLY: [['Reverse fly', 'Rear delt fly', 'Reverse flyes'], 'reps', 'schouders'],
    DUMBBELL_SHRUG: [['Shrugs', 'Schouderophalen', 'Dumbbell shrugs'], 'reps', 'schouders'],
    CURL_GENERIC: [['Biceps curls', 'Curls', 'Bicep curl', 'Dumbbell curls'], 'reps', 'armen'],
    DUMBBELL_HAMMER_CURL: [['Hammer curls'], 'reps', 'armen'],
    CABLE_TRICEPS_PUSHDOWN: [['Triceps pushdown', 'Triceps pressdown', 'Cable pushdown'], 'reps', 'armen'],
    OVERHEAD_DUMBBELL_TRICEPS_EXTENSION: [['Triceps extension boven je hoofd', 'Overhead triceps extension', 'Triceps overhead'], 'reps', 'armen'],
    SKULL_CRUSHER: [['Skull crushers', 'Skullcrusher'], 'reps', 'armen'],
    BARBELL_BACK_SQUAT: [['Squat', 'Back squat', 'Barbell squat', 'Squatten'], 'reps', 'benen'],
    GOBLET_SQUAT: [['Goblet squat'], 'reps', 'benen'],
    BARBELL_FRONT_SQUAT: [['Front squat'], 'reps', 'benen'],
    MACHINE_LEG_PRESS: [['Leg press', 'Beenpers'], 'reps', 'benen'],
    MACHINE_LEG_EXTENSION: [['Leg extension', 'Beenstrekken', 'Quad extension'], 'reps', 'benen'],
    MACHINE_LEG_CURL_SEATED: [['Leg curl', 'Hamstring curl', 'Beenbuigen'], 'reps', 'benen'],
    LUNGE_GENERIC: [['Lunges', 'Uitvalspas', 'Uitvalspassen'], 'reps', 'benen'],
    WALKING_LUNGE: [['Walking lunges', 'Wandelende uitvalspas'], 'reps', 'benen'],
    DUMBBELL_SPLIT_SQUAT: [['Split squat', 'Dumbbell split squat'], 'reps', 'benen'],
    DUMBBELL_BULGARIAN_SPLIT_SQUATS: [['Bulgarian split squat', 'Bulgaarse split squat'], 'reps', 'benen'],
    STEP_UP: [['Step-ups', 'Opstappen'], 'reps', 'benen'],
    STEP_DOWN: [['Step-downs', 'Afstappen'], 'reps', 'benen'],
    SPANISH_SQUAT: [['Spanish squat'], 'reps', 'benen'],
    WALL_SIT: [['Wall sit', 'Muurzit', 'Stoeltje tegen de muur'], 'sec', 'benen'],
    NORDIC_CURL: [['Nordic curls', 'Nordic hamstring curl'], 'reps', 'benen'],
    BARBELL_HIP_THRUST: [['Hip thrust', 'Barbell hip thrust'], 'reps', 'billen'],
    GLUTE_BRIDGE: [['Bruggetje', 'Glute bridge', 'Bridge'], 'reps', 'billen'],
    SINGLE_LEG_GLUTE_BRIDGE: [['Eenbenig bruggetje', 'Single leg glute bridge', 'Single leg bridge'], 'reps', 'billen'],
    CLAMS: [['Clamshells', 'Clams', 'Schelpjes'], 'reps', 'billen'],
    LATERAL_WALKS_WITH_BAND_AT_ANKLES: [['Monster walk', 'Band walk', 'Lateral band walk', 'Zijwaarts lopen met band'], 'reps', 'billen'],
    MACHINE_HIP_ABDUCTION: [['Abductie machine', 'Hip abduction machine', 'Abductor machine'], 'reps', 'billen'],
    MACHINE_HIP_ADDUCTION: [['Adductie machine', 'Hip adduction machine', 'Adductor machine'], 'reps', 'billen'],
    HIP_AIRPLANE: [['Hip airplane'], 'reps', 'billen'],
    SL_COPENHAGEN_PLANK: [['Copenhagen plank', 'Copenhagen', 'Kopenhagen plank'], 'sec', 'billen'],
    CALF_RAISE_GENERIC: [['Kuitheffen', 'Calf raises', 'Standing calf raise'], 'reps', 'kuiten'],
    SINGLE_LEG_STANDING_CALF_RAISE: [['Eenbenig kuitheffen', 'Single leg calf raise'], 'reps', 'kuiten'],
    BENT_KNEE_CALF_RAISE: [['Kuitheffen met gebogen knie', 'Bent knee calf raise', 'Soleus raise'], 'reps', 'kuiten'],
    FLOATING_HEEL_DROP: [['Hielzakken', 'Heel drops', 'Eccentric heel drop', 'Excentrisch hielzakken'], 'reps', 'kuiten'],
    TIBIALIS_RAISE: [['Tibialis raises', 'Tib raises', 'Voorvoet optrekken'], 'reps', 'kuiten'],
    PLANK_GENERIC: [['Plank', 'Planken'], 'sec', 'core'],
    SIDE_PLANK: [['Zijplank', 'Side plank'], 'sec', 'core'],
    DEADBUG: [['Dead bug'], 'reps', 'core'],
    BIRD_DOG: [['Bird dog'], 'reps', 'core'],
    CRUNCH: [['Crunches', 'Buikspieroefening'], 'reps', 'core'],
    HANGING_KNEE_RAISE: [['Knieheffen hangend', 'Hanging knee raise'], 'reps', 'core'],
    HANGING_LEG_RAISE: [['Beenheffen hangend', 'Hanging leg raise'], 'reps', 'core'],
    RUSSIAN_TWIST: [['Russian twist'], 'reps', 'core'],
    PALLOF_PRESS: [['Pallof press'], 'reps', 'core'],
    AB_WHEEL_ROLLOUT: [['Ab wheel', 'Ab rollout', 'Ab wheel rollout'], 'reps', 'core'],
    MOUNTAIN_CLIMBER: [['Mountain climbers'], 'reps', 'core'],
    ROWING_MACHINE: [['Roeiergometer', 'Rowing machine', 'Roeimachine', 'Roeien op de ergometer'], 'sec', 'conditie'],
    JUMP_ROPE: [['Touwtjespringen', 'Jump rope', 'Springtouw'], 'sec', 'conditie'],
    BURPEE: [['Burpees'], 'reps', 'conditie'],
    KETTLEBELL_SWING: [['Kettlebell swing', 'KB swing'], 'reps', 'conditie'],
    FARMERS_WALK: [["Farmer's walk", 'Farmers carry', 'Boerenwandeling'], 'sec', 'conditie'],
    BOX_JUMP: [['Box jumps'], 'reps', 'conditie'],
    SIDE_LYING_LEG_RAISE: [['Zijliggende abductie', 'Zijliggend been heffen', 'Side lying leg raise'], 'reps', 'billen'],
    ROW_GENERIC: [['Roeien'], 'reps', 'rug'],
    CLOSE_GRIP_CHIN_UP: [['Chin-ups', 'Chin up'], 'reps', 'rug'],
    BACK_EXTENSION_WITH_OPPOSITE_ARM_AND_LEG_REACH: [['Superman met arm en been'], 'reps', 'rug'],
  }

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

  // Eén oefening per Strava-code, met Strava's naam. Twee codes met dezelfde naam (THRUSTER en THRUSTERS,
  // STEP_UP en STEP_UPS) zijn synoniemen: één blijft, en dan die met zoekwoorden (dus STEP_UP). Zoekwoorden komen pas daarna,
  // op wat nog vrij is.
  const SC = globalThis.TarappStravaCodes
  const OP_SLEUTEL = new Map()
  const OP_CODE = new Map()
  const lijst = []
  if (SC)
    for (const eerst of [true, false])
    for (const [sgroep, codes] of Object.entries(SC.groepen))
      for (const code of codes) {
        if (OP_CODE.has(code) || !!ZOEKWOORDEN[code] !== eerst) continue
        const naam = SC.label(code)
        const k = normaliseer(naam)
        if (OP_SLEUTEL.has(k)) continue
        const [woorden = [], eenheid, groep] = ZOEKWOORDEN[code] || []
        const o = {
          id: code,
          naam,
          ook: '',
          alias: Object.freeze([...woorden]),
          strava: code,
          eenheid: eenheid || (OP_TIJD.test(code) && !GEEN_TIJD.test(code) ? 'sec' : 'reps'),
          groep: groep || UITZONDERING[code] || STRAVA_GROEP[sgroep] || 'heel-lichaam',
          vaak: !!ZOEKWOORDEN[code],
        }
        OP_SLEUTEL.set(k, o)
        OP_CODE.set(code, o)
        lijst.push(o)
      }
  for (const o of lijst) for (const w of o.alias) if (!OP_SLEUTEL.has(normaliseer(w))) OP_SLEUTEL.set(normaliseer(w), o)
  // "Ook bekend als" (vaak de Nederlandse naam) die Tarapp erbij toont: het eerste zoekwoord dat echt bij deze oefening hoort en anders
  // is dan Strava's naam ("Squat" hoort bij Strava's Squat, dus niet bij Barbell back squat).
  for (const o of lijst) {
    o.ook = o.alias.find((w) => OP_SLEUTEL.get(normaliseer(w)) === o && normaliseer(w) !== normaliseer(o.naam)) || ''
    Object.freeze(o)
  }
  const LIJST = Object.freeze(lijst)

  /** Per spiergroep: eerst de veelgebruikte (met Nederlandse naam), daarna de rest, elk op alfabet. */
  const perGroep = () =>
    GROEPEN.map((g) => {
      const os = LIJST.filter((o) => o.groep === g.id)
      const abc = (a, b) => a.naam.localeCompare(b.naam, 'en')
      return { ...g, oefeningen: [...os.filter((o) => o.vaak).sort(abc), ...os.filter((o) => !o.vaak).sort(abc)] }
    }).filter((g) => g.oefeningen.length)

  /**
   * De Strava-oefening bij een naam, Nederlandse naam of andere schrijfwijze, of null. Lukt het niet, dan
   * zonder toevoeging: "Pull-ups · trekken 1", "Squat (zwaar)" en "Lunges – per been" worden ook herkend.
   */
  function zoek(naam) {
    const hele = OP_SLEUTEL.get(normaliseer(naam))
    if (hele) return hele
    const kern = String(naam ?? '').split(/\s[·•—–-]\s|\s\(|:/)[0]
    return kern && kern !== naam ? OP_SLEUTEL.get(normaliseer(kern)) || null : null
  }

  /** De oefening bij een Strava-code (ook een synoniem-code zoals THRUSTERS), of null. */
  const opCode = (code) => OP_CODE.get(code) || (SC?.bestaat(code) ? OP_SLEUTEL.get(normaliseer(SC.label(code))) || null : null)

  /** Wat telt als "dezelfde oefening" (voor vorige keer): de Strava-code, anders de genormaliseerde naam. */
  const sleutel = (naam) => {
    const o = zoek(naam)
    return o ? `lib:${o.id}` : `naam:${normaliseer(naam)}`
  }

  globalThis.TarappOefeningen = Object.freeze({ LIJST, GROEPEN, perGroep, normaliseer, zoek, opCode, sleutel })
})()
