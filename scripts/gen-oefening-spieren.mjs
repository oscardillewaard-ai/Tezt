// Bepaalt per oefening uit de bibliotheek welke spieren hij vooral (primair) en ook (secundair) traint, en
// schrijft public/sportagenda/oefeningen/spieren.js (een gewoon script) en docs/oefening-spieren-rapport.md.
//
//   node scripts/gen-oefening-spieren.mjs                 # free-exercise-db van GitHub
//   node scripts/gen-oefening-spieren.mjs exercises.json  # van een opgeslagen kopie
//
// Volgorde per oefening:
//   1. de veelgebruikte oefeningen (de Strava-codes met zoekwoorden in bibliotheek.js): met de hand (EIGEN);
//   2. uitzonderingen per Strava-code (CODE);
//   3. een match op naam met free-exercise-db (Unlicense; spieren zijn feiten): hun spieren, vertaald;
//   4. trefwoorden in de code (TREFWOORD), bijv. HAMSTRING of CALF;
//   5. de standaard van de Strava-groep (GROEP).
// Bij 1 en 3 onthouden we ook welke free-exercise-db-oefening erbij hoort (voor de foto's, zie
// scripts/gen-oefening-fotos.mjs).
import fs from 'node:fs'

const FEDB = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json'
const DIR = new URL('../public/sportagenda/oefeningen/', import.meta.url)

// Eigen spier-ids, met het Nederlandse label en of ze voor (v), achter (a) of op beide (va) te zien zijn.
export const SPIEREN = [
  ['borst', 'borst', 'v'],
  ['voorkant-schouder', 'voorkant schouders', 'v'],
  ['zijkant-schouder', 'zijkant schouders', 'va'],
  ['achterkant-schouder', 'achterkant schouders', 'a'],
  ['biceps', 'biceps', 'v'],
  ['triceps', 'triceps', 'a'],
  ['onderarm', 'onderarmen', 'va'],
  ['buik', 'buikspieren', 'v'],
  ['schuine-buik', 'schuine buikspieren', 'v'],
  ['lats', 'brede rugspieren', 'a'],
  ['bovenrug', 'bovenrug', 'a'],
  ['trapezius', 'trapezius', 'va'],
  ['onderrug', 'onderrug', 'a'],
  ['bilspieren', 'bilspieren', 'a'],
  ['heup-abductoren', 'zijkant heup', 'va'],
  ['adductoren', 'binnenkant dij', 'va'],
  ['quadriceps', 'voorkant dij', 'v'],
  ['hamstrings', 'achterkant dij', 'a'],
  ['kuiten', 'kuiten', 'va'],
  ['scheenbeen', 'scheenbeen', 'v'],
  ['nek', 'nek', 'va'],
]
const GELDIG = new Set(SPIEREN.map((s) => s[0]))

// 1. Veelgebruikte oefeningen, per Strava-code: [primair, secundair, free-exercise-db-id of null].
const EIGEN = {
  BARBELL_BENCH_PRESS: [['borst'], ['triceps', 'voorkant-schouder'], 'Barbell_Bench_Press_-_Medium_Grip'],
  DUMBBELL_BENCH_PRESS: [['borst'], ['triceps', 'voorkant-schouder'], 'Dumbbell_Bench_Press'],
  INCLINE_BARBELL_BENCH_PRESS: [['borst', 'voorkant-schouder'], ['triceps'], 'Barbell_Incline_Bench_Press_-_Medium_Grip'],
  INCLINE_DUMBBELL_BENCH_PRESS: [['borst', 'voorkant-schouder'], ['triceps'], 'Incline_Dumbbell_Press'],
  MACHINE_CHEST_PRESS: [['borst'], ['triceps', 'voorkant-schouder'], 'Leverage_Chest_Press'],
  PUSH_UP_GENERIC: [['borst'], ['triceps', 'voorkant-schouder', 'buik'], 'Pushups'],
  CHEST_DIP: [['borst', 'triceps'], ['voorkant-schouder'], 'Dips_-_Chest_Version'],
  DUMBBELL_FLYE: [['borst'], ['voorkant-schouder'], 'Dumbbell_Flyes'],
  CABLE_CROSSOVER: [['borst'], ['voorkant-schouder'], 'Cable_Crossover'],
  PEC_DECK_BUTTERFLY: [['borst'], ['voorkant-schouder'], 'Butterfly'],
  PULL_UP_GENERIC: [['lats'], ['biceps', 'bovenrug', 'onderarm'], 'Pullups'],
  MACHINE_ASSISTED_PULL_UP: [['lats'], ['biceps', 'bovenrug'], 'Band_Assisted_Pull-Up'],
  LAT_PULLDOWN: [['lats'], ['biceps', 'bovenrug'], 'Wide-Grip_Lat_Pulldown'],
  SEATED_CABLE_ROW: [['bovenrug', 'lats'], ['biceps', 'achterkant-schouder'], 'Seated_Cable_Rows'],
  DUMBBELL_ROW: [['lats', 'bovenrug'], ['biceps', 'achterkant-schouder'], 'One-Arm_Dumbbell_Row'],
  BENT_OVER_BARBELL_ROW: [['bovenrug', 'lats'], ['biceps', 'achterkant-schouder', 'onderrug'], 'Bent_Over_Barbell_Row'],
  MACHINE_SEATED_ROW: [['bovenrug', 'lats'], ['biceps', 'achterkant-schouder'], 'Leverage_Iso_Row'],
  FACE_PULL: [['achterkant-schouder', 'bovenrug'], ['trapezius'], 'Face_Pull'],
  BACK_EXTENSION: [['onderrug'], ['bilspieren', 'hamstrings'], 'Hyperextensions_Back_Extensions'],
  BARBELL_DEADLIFT: [['hamstrings', 'bilspieren', 'onderrug'], ['quadriceps', 'trapezius', 'onderarm'], 'Barbell_Deadlift'],
  ROMANIAN_DEADLIFTS: [['hamstrings', 'bilspieren'], ['onderrug', 'onderarm'], 'Romanian_Deadlift'],
  SINGLE_LEG_ROMANIAN_DEADLIFTS: [['hamstrings', 'bilspieren'], ['onderrug', 'heup-abductoren'], null],
  DEAD_HANG: [['onderarm'], ['lats', 'bovenrug'], null],
  SEATED_DUMBBELL_SHOULDER_PRESS: [['voorkant-schouder'], ['triceps', 'zijkant-schouder'], 'Dumbbell_Shoulder_Press'],
  OVERHEAD_BARBELL_PRESS: [['voorkant-schouder'], ['triceps', 'zijkant-schouder', 'trapezius'], 'Standing_Military_Press'],
  MACHINE_SEATED_SHOULDER_PRESS: [['voorkant-schouder'], ['triceps', 'zijkant-schouder'], 'Machine_Shoulder_Military_Press'],
  LATERAL_RAISE_GENERIC: [['zijkant-schouder'], ['trapezius'], 'Side_Lateral_Raise'],
  DUMBBELL_REAR_DELT_FLY: [['achterkant-schouder'], ['bovenrug'], 'Reverse_Flyes'],
  DUMBBELL_SHRUG: [['trapezius'], ['onderarm'], 'Dumbbell_Shrug'],
  CURL_GENERIC: [['biceps'], ['onderarm'], 'Dumbbell_Bicep_Curl'],
  DUMBBELL_HAMMER_CURL: [['biceps', 'onderarm'], [], 'Hammer_Curls'],
  CABLE_TRICEPS_PUSHDOWN: [['triceps'], [], 'Triceps_Pushdown'],
  OVERHEAD_DUMBBELL_TRICEPS_EXTENSION: [['triceps'], [], 'Standing_Dumbbell_Triceps_Extension'],
  SKULL_CRUSHER: [['triceps'], [], 'EZ-Bar_Skullcrusher'],
  BARBELL_BACK_SQUAT: [['quadriceps', 'bilspieren'], ['hamstrings', 'adductoren', 'onderrug'], 'Barbell_Squat'],
  GOBLET_SQUAT: [['quadriceps', 'bilspieren'], ['adductoren', 'buik'], 'Goblet_Squat'],
  BARBELL_FRONT_SQUAT: [['quadriceps'], ['bilspieren', 'buik', 'bovenrug'], 'Front_Barbell_Squat'],
  MACHINE_LEG_PRESS: [['quadriceps', 'bilspieren'], ['hamstrings', 'adductoren'], 'Leg_Press'],
  MACHINE_LEG_EXTENSION: [['quadriceps'], [], 'Leg_Extensions'],
  MACHINE_LEG_CURL_SEATED: [['hamstrings'], ['kuiten'], 'Seated_Leg_Curl'],
  LUNGE_GENERIC: [['quadriceps', 'bilspieren'], ['hamstrings', 'adductoren'], 'Dumbbell_Lunges'],
  WALKING_LUNGE: [['quadriceps', 'bilspieren'], ['hamstrings', 'adductoren'], 'Bodyweight_Walking_Lunge'],
  DUMBBELL_SPLIT_SQUAT: [['quadriceps', 'bilspieren'], ['hamstrings', 'adductoren'], 'Split_Squat_with_Dumbbells'],
  DUMBBELL_BULGARIAN_SPLIT_SQUATS: [['quadriceps', 'bilspieren'], ['hamstrings', 'adductoren'], null],
  STEP_UP: [['quadriceps', 'bilspieren'], ['hamstrings', 'kuiten'], 'Dumbbell_Step_Ups'],
  STEP_DOWN: [['quadriceps'], ['bilspieren', 'heup-abductoren'], null],
  SPANISH_SQUAT: [['quadriceps'], ['bilspieren'], null],
  WALL_SIT: [['quadriceps'], ['bilspieren'], null],
  NORDIC_CURL: [['hamstrings'], ['bilspieren', 'kuiten'], 'Natural_Glute_Ham_Raise'],
  BARBELL_HIP_THRUST: [['bilspieren'], ['hamstrings', 'quadriceps'], 'Barbell_Hip_Thrust'],
  GLUTE_BRIDGE: [['bilspieren'], ['hamstrings', 'onderrug'], 'Butt_Lift_Bridge'],
  SINGLE_LEG_GLUTE_BRIDGE: [['bilspieren'], ['hamstrings'], 'Single_Leg_Glute_Bridge'],
  CLAMS: [['heup-abductoren'], ['bilspieren'], null],
  LATERAL_WALKS_WITH_BAND_AT_ANKLES: [['heup-abductoren', 'bilspieren'], [], 'Monster_Walk'],
  MACHINE_HIP_ABDUCTION: [['heup-abductoren'], ['bilspieren'], 'Thigh_Abductor'],
  MACHINE_HIP_ADDUCTION: [['adductoren'], [], 'Thigh_Adductor'],
  HIP_AIRPLANE: [['bilspieren', 'heup-abductoren'], ['hamstrings', 'buik'], null],
  SL_COPENHAGEN_PLANK: [['adductoren'], ['schuine-buik', 'buik'], null],
  CALF_RAISE_GENERIC: [['kuiten'], [], 'Standing_Calf_Raises'],
  SINGLE_LEG_STANDING_CALF_RAISE: [['kuiten'], [], null],
  BENT_KNEE_CALF_RAISE: [['kuiten'], [], 'Seated_Calf_Raise'],
  FLOATING_HEEL_DROP: [['kuiten'], [], null],
  TIBIALIS_RAISE: [['scheenbeen'], [], null],
  PLANK_GENERIC: [['buik'], ['schuine-buik', 'voorkant-schouder'], 'Plank'],
  SIDE_PLANK: [['schuine-buik'], ['buik', 'heup-abductoren'], 'Side_Bridge'],
  DEADBUG: [['buik'], ['schuine-buik'], 'Dead_Bug'],
  BIRD_DOG: [['onderrug', 'bilspieren'], ['buik', 'achterkant-schouder'], null],
  CRUNCH: [['buik'], [], 'Crunches'],
  HANGING_KNEE_RAISE: [['buik'], ['onderarm'], null],
  HANGING_LEG_RAISE: [['buik'], ['onderarm', 'schuine-buik'], 'Hanging_Leg_Raise'],
  RUSSIAN_TWIST: [['schuine-buik'], ['buik'], 'Russian_Twist'],
  PALLOF_PRESS: [['schuine-buik', 'buik'], [], 'Pallof_Press'],
  AB_WHEEL_ROLLOUT: [['buik'], ['lats', 'voorkant-schouder'], 'Ab_Roller'],
  MOUNTAIN_CLIMBER: [['buik'], ['quadriceps', 'voorkant-schouder'], 'Mountain_Climbers'],
  ROWING_MACHINE: [['bovenrug', 'quadriceps'], ['lats', 'biceps', 'hamstrings', 'bilspieren'], 'Rowing_Stationary'],
  JUMP_ROPE: [['kuiten'], ['quadriceps', 'voorkant-schouder'], 'Rope_Jumping'],
  BURPEE: [['quadriceps', 'borst'], ['bilspieren', 'voorkant-schouder', 'buik', 'triceps'], 'Burpees'],
  KETTLEBELL_SWING: [['bilspieren', 'hamstrings'], ['onderrug', 'voorkant-schouder', 'buik'], 'One-Arm_Kettlebell_Swings'],
  FARMERS_WALK: [['onderarm', 'trapezius'], ['buik', 'schuine-buik', 'kuiten'], 'Farmers_Walk'],
  BOX_JUMP: [['quadriceps', 'bilspieren'], ['kuiten', 'hamstrings'], 'Front_Box_Jump'],
}

// 2. Uitzonderingen per Strava-code: [primair, secundair].
const CODE = {
  CHEST_DIP: [['borst', 'triceps'], ['voorkant-schouder']],
  ASSISTED_CHEST_DIP: [['borst', 'triceps'], ['voorkant-schouder']],
  WEIGHTED_CHEST_DIP: [['borst', 'triceps'], ['voorkant-schouder']],
  RING_DIP: [['borst', 'triceps'], ['voorkant-schouder']],
  MUSCLE_UP: [['lats'], ['biceps', 'triceps', 'borst']],
  BAR_MUSCLE_UP: [['lats'], ['biceps', 'triceps', 'borst']],
  RING_MUSCLE_UP: [['lats'], ['biceps', 'triceps', 'borst']],
  ROPE_CLIMB: [['lats', 'onderarm'], ['biceps']],
  HANDSTAND_PUSH_UP: [['voorkant-schouder'], ['triceps', 'trapezius']],
  PIKE_PUSH_UP: [['voorkant-schouder'], ['triceps', 'borst']],
  HANDSTAND_HOLD: [['voorkant-schouder'], ['triceps', 'buik']],
  FRONT_RAISE: [['voorkant-schouder'], ['zijkant-schouder']],
  PLATE_FRONT_RAISE: [['voorkant-schouder'], ['zijkant-schouder']],
  OVERHEAD_PLATE_RAISE: [['voorkant-schouder'], ['trapezius']],
  KETTLEBELL_HALO: [['voorkant-schouder'], ['buik', 'trapezius']],
  KETTLEBELL_AROUND_THE_WORLD: [['voorkant-schouder'], ['buik']],
  GHD_BACK_EXTENSIONS: [['onderrug'], ['bilspieren', 'hamstrings']],
  SUPERMAN: [['onderrug'], ['bilspieren', 'achterkant-schouder']],
  SWISSBALL_BACK_EXTENSION: [['onderrug'], ['bilspieren']],
  ROLL_DOWN: [['buik'], []],
  DUMBBELL_PULLOVER: [['lats'], ['borst', 'triceps']],
  MACHINE_PULLOVER: [['lats'], ['borst']],
  SLED_PULL: [['hamstrings', 'bilspieren'], ['onderarm', 'bovenrug']],
  STEP_UPS: [['quadriceps', 'bilspieren'], ['hamstrings', 'kuiten']],
  KNEE_DRIVE: [['quadriceps', 'buik'], ['bilspieren']],
  STEP_DOWN: [['quadriceps'], ['bilspieren', 'heup-abductoren']],
  THRUSTER: [['quadriceps', 'voorkant-schouder'], ['bilspieren', 'triceps']],
  THRUSTERS: [['quadriceps', 'voorkant-schouder'], ['bilspieren', 'triceps']],
  DUMBBELL_THRUSTERS: [['quadriceps', 'voorkant-schouder'], ['bilspieren', 'triceps']],
  WALL_BALL: [['quadriceps', 'voorkant-schouder'], ['bilspieren', 'triceps']],
  LANDMINE_SQUAT_AND_PRESS: [['quadriceps', 'voorkant-schouder'], ['bilspieren', 'triceps']],
  SQUAT_TO_CALF_RAISE: [['quadriceps', 'kuiten'], ['bilspieren']],
  MACHINE_LEG_EXTENSION: [['quadriceps'], []],
  ABDUCTOR_SIDE_LEG_RAISE: [['heup-abductoren'], ['bilspieren']],
  CLAMS: [['heup-abductoren'], ['bilspieren']],
  LATERAL_WALK: [['heup-abductoren'], ['bilspieren']],
  GOOD_MORNING: [['hamstrings', 'onderrug'], ['bilspieren']],
  CABLE_GOOD_MORNING: [['hamstrings', 'onderrug'], ['bilspieren']],
  BARBELL_GOOD_MORNING: [['hamstrings', 'onderrug'], ['bilspieren']],
  BANDED_HAMSTRING_CURL: [['hamstrings'], []],
  ROWING_MACHINE: [['bovenrug', 'quadriceps'], ['lats', 'biceps', 'hamstrings']],
  SKI_ERG: [['lats', 'triceps'], ['buik', 'onderarm']],
  JUMP_ROPE: [['kuiten'], ['quadriceps', 'voorkant-schouder']],
  DOUBLE_UNDERS: [['kuiten'], ['quadriceps', 'voorkant-schouder']],
  BATTLE_ROPES: [['voorkant-schouder'], ['buik', 'onderarm']],
  ASSAULT_BIKE: [['quadriceps'], ['voorkant-schouder', 'hamstrings']],
  RUNNING: [['quadriceps', 'kuiten'], ['hamstrings', 'bilspieren']],
  STAIRMASTER: [['quadriceps', 'bilspieren'], ['kuiten']],
  SLED_PUSH: [['quadriceps', 'bilspieren'], ['kuiten', 'voorkant-schouder']],
  HIGH_KNEES: [['quadriceps'], ['kuiten', 'buik']],
  JUMPING_JACKS: [['kuiten', 'heup-abductoren'], ['voorkant-schouder']],
  NECK_TILTS: [['nek'], ['trapezius']],
  CAT_COW: [['onderrug'], ['buik']],
  TIBIALIS_RAISE: [['scheenbeen'], []],
}

// 4. Trefwoorden in de code (eerste treffer telt).
const TREFWOORD = [
  [/WRIST|FOREARM|WRIST_ROLLER/, [['onderarm'], []]],
  [/COPENHAGEN|ADDUCT/, [['adductoren'], []]],
  [/ABDUCT|FIRE_HYDRANT|CLAM/, [['heup-abductoren'], ['bilspieren']]],
  [/SIDE_PLANK|SIDEPLANK|OBLIQUE|RUSSIAN_TWIST|SIDE_BEND|WOODCHOP|WINDMILL/, [['schuine-buik'], ['buik']]],
  [/REAR_DELT|REVERSE_FLY|PULLAPART|PULL_APART|EXTERNAL_ROTATION/, [['achterkant-schouder'], ['bovenrug']]],
  [/HAMSTRING/, [['hamstrings'], []]],
  [/QUAD/, [['quadriceps'], []]],
  [/HIP_FLEXOR/, [['quadriceps'], ['buik']]],
  [/CALF|SOLEUS|HEEL|TOE_WALK|ANKLE/, [['kuiten'], []]],
  [/PIGEON|PIRIFORMIS|GLUTE/, [['bilspieren'], []]],
  [/CHEST/, [['borst'], []]],
  [/LAT_STRETCH/, [['lats'], []]],
  [/TRICEP/, [['triceps'], []]],
  [/BICEP/, [['biceps'], []]],
  [/NECK/, [['nek'], []]],
  [/SHOULDER|ARM_CIRCLES|ARM_SWING|SLEEPER/, [['voorkant-schouder', 'achterkant-schouder'], []]],
  [/THORACIC|SPINAL|COBRA|CHILDS|LYING_HIP_ROCKS/, [['onderrug'], ['bovenrug']]],
  [/LEG_SWING|LEG_CIRCLES|HIP_CIRCLES|NINETY_NINETY|WORLDS_GREATEST/, [['bilspieren', 'adductoren'], ['hamstrings']]],
]

// 5. Standaard per Strava-groep: [primair, secundair].
const GROEP = {
  'Bench Press': [['borst'], ['triceps', 'voorkant-schouder']],
  'Calf Raise': [['kuiten'], []],
  Cardio: [['quadriceps'], ['kuiten', 'bilspieren']],
  Carry: [['onderarm', 'trapezius'], ['buik', 'schuine-buik']],
  Chop: [['schuine-buik'], ['buik', 'voorkant-schouder']],
  Core: [['buik'], ['schuine-buik']],
  Curl: [['biceps'], ['onderarm']],
  Deadlift: [['hamstrings', 'bilspieren'], ['onderrug', 'onderarm', 'trapezius']],
  Flye: [['borst'], ['voorkant-schouder']],
  'Hip Raise': [['bilspieren'], ['hamstrings']],
  'Hip Stability': [['heup-abductoren', 'bilspieren'], []],
  'Hip Swing': [['bilspieren', 'hamstrings'], ['onderrug', 'voorkant-schouder']],
  Hyperextension: [['onderrug'], ['bilspieren', 'hamstrings']],
  'Lateral Raise': [['zijkant-schouder'], ['trapezius']],
  'Leg Curl': [['hamstrings'], ['kuiten']],
  'Leg Raise': [['buik'], ['quadriceps']],
  Lunge: [['quadriceps', 'bilspieren'], ['hamstrings', 'adductoren']],
  'Olympic Lift': [['quadriceps', 'bilspieren', 'trapezius'], ['hamstrings', 'voorkant-schouder', 'onderrug']],
  Plank: [['buik'], ['schuine-buik', 'voorkant-schouder']],
  Plyo: [['quadriceps', 'bilspieren'], ['kuiten', 'hamstrings']],
  'Pull Up': [['lats'], ['biceps', 'bovenrug']],
  'Push Up': [['borst'], ['triceps', 'voorkant-schouder']],
  Row: [['bovenrug', 'lats'], ['biceps', 'achterkant-schouder']],
  'Shoulder Press': [['voorkant-schouder'], ['triceps', 'zijkant-schouder']],
  'Shoulder Stability': [['achterkant-schouder', 'bovenrug'], ['trapezius']],
  Shrug: [['trapezius'], ['onderarm']],
  'Sit Up': [['buik'], ['schuine-buik']],
  Squat: [['quadriceps', 'bilspieren'], ['hamstrings', 'adductoren']],
  'Total Body': [['quadriceps', 'borst'], ['bilspieren', 'voorkant-schouder', 'buik']],
  'Triceps Extension': [['triceps'], []],
  'Warm Up': [['bilspieren'], ['hamstrings', 'quadriceps']],
  'Hip Thrust': [['bilspieren'], ['hamstrings']],
  'Lower Leg': [['scheenbeen'], []],
  'Quad Extension': [['quadriceps'], []],
}

// free-exercise-db-spieren -> eigen ids. "shoulders" hangt af van de oefening.
function vanFedb(spier, naam) {
  const n = naam.toUpperCase()
  if (spier === 'shoulders')
    return /LATERAL|SIDE_LATERAL|UPRIGHT/.test(n.replace(/ /g, '_'))
      ? 'zijkant-schouder'
      : /REAR|REVERSE|FACE|ROW|PULL|EXTERNAL/.test(n)
        ? 'achterkant-schouder'
        : 'voorkant-schouder'
  return {
    abdominals: 'buik', abductors: 'heup-abductoren', adductors: 'adductoren', biceps: 'biceps', calves: 'kuiten',
    chest: 'borst', forearms: 'onderarm', glutes: 'bilspieren', hamstrings: 'hamstrings', lats: 'lats',
    'lower back': 'onderrug', 'middle back': 'bovenrug', neck: 'nek', quadriceps: 'quadriceps', traps: 'trapezius',
    triceps: 'triceps',
  }[spier]
}

// ---------- Uitvoeren ----------

await import(new URL('strava-codes.js', DIR))
await import(new URL('bibliotheek.js', DIR))
const O = globalThis.TarappOefeningen
const SC = globalThis.TarappStravaCodes

const bestand = process.argv[2]
const fedb = JSON.parse(bestand ? fs.readFileSync(bestand, 'utf8') : await fetch(FEDB).then((r) => r.text()))
const fedbOpId = new Map(fedb.map((e) => [e.id, e]))
// Op naam: de genormaliseerde naam, en ook zonder toevoeging na " - " ("Barbell Bench Press - Medium Grip").
const fedbOpNaam = new Map()
for (const e of fedb) for (const n of [e.name, e.name.split(' - ')[0]]) if (!fedbOpNaam.has(O.normaliseer(n))) fedbOpNaam.set(O.normaliseer(n), e)

const stravaGroep = {}
for (const [g, codes] of Object.entries(SC.groepen)) for (const c of codes) stravaGroep[c] ??= g

for (const code of Object.keys(EIGEN)) if (!O.opCode(code) || O.opCode(code).id !== code) throw new Error(`EIGEN: ${code} staat niet (zo) in de bibliotheek`)

const schoon = ([p, s]) => {
  const prim = [...new Set(p)].filter((x) => GELDIG.has(x))
  const sec = [...new Set(s)].filter((x) => GELDIG.has(x) && !prim.includes(x))
  return [prim, sec]
}

const per = {}
const bron = {}
const telling = { eigen: 0, code: 0, match: 0, trefwoord: 0, groep: 0 }
const twijfel = []
for (const o of O.LIJST) {
  let r = null
  let via = ''
  if (EIGEN[o.id]) {
    const [p, s, fid] = EIGEN[o.id]
    r = [p, s]
    via = 'eigen'
    if (fid) {
      if (!fedbOpId.has(fid)) throw new Error(`${o.id}: free-exercise-db kent ${fid} niet`)
      bron[o.id] = fid
    }
  } else if (CODE[o.strava]) {
    r = CODE[o.strava]
    via = 'code'
  }
  if (!EIGEN[o.id]) {
    const e = [o.naam, ...o.alias].map((n) => fedbOpNaam.get(O.normaliseer(n))).find(Boolean)
    if (e) {
      bron[o.id] = e.id
      if (!r) {
        r = [e.primaryMuscles.map((m) => vanFedb(m, e.name)), e.secondaryMuscles.map((m) => vanFedb(m, e.name))]
        via = 'match'
        if (e.category === 'stretching' && o.groep !== 'mobiliteit') twijfel.push(`${o.naam} (${o.strava}) ↔ ${e.name}: stretch bij een krachtoefening`)
      }
    }
  }
  if (!r) {
    const t = TREFWOORD.find(([re]) => re.test(o.strava))
    if (t) {
      r = t[1]
      via = 'trefwoord'
    }
  }
  if (!r) {
    r = GROEP[stravaGroep[o.strava]] || [['buik'], []]
    via = 'groep'
  }
  const [p, s] = schoon(r)
  if (!p.length) throw new Error(`${o.id}: geen primaire spier`)
  per[o.id] = [p, s]
  telling[via]++
}

const gelezen = new Date().toISOString().slice(0, 10)
fs.writeFileSync(
  new URL('spieren.js', DIR),
  `'use strict'

// Spieren per oefening uit de bibliotheek: [primair, secundair]; en welke free-exercise-db-oefening erbij
// hoort (voor de foto's). GEGENEREERD door scripts/gen-oefening-spieren.mjs (${gelezen}): niet met de hand
// aanpassen, maar het script.
;(() => {
  const SPIEREN = ${JSON.stringify(SPIEREN.map(([id, naam, zijde]) => ({ id, naam, zijde })))}
  const per = ${JSON.stringify(per)}
  const bron = ${JSON.stringify(bron)}
  globalThis.TarappSpieren = Object.freeze({ SPIEREN, per, bron })
})()
`,
)

const regel = (k, uitleg) => `| ${uitleg} | ${telling[k]} |`
fs.writeFileSync(
  new URL('../docs/oefening-spieren-rapport.md', import.meta.url),
  `# Spieren per oefening: rapport

Gemaakt door \`scripts/gen-oefening-spieren.mjs\` op ${gelezen}. ${O.LIJST.length} oefeningen, elk met minstens één
primaire spier.

| Hoe bepaald | Aantal |
|---|---|
${regel('eigen', 'Met de hand (veelgebruikte oefeningen)')}
${regel('code', 'Uitzondering per Strava-code')}
${regel('match', 'Naam-match met free-exercise-db')}
${regel('trefwoord', 'Trefwoord in de code')}
${regel('groep', 'Standaard van de Strava-groep')}

Een free-exercise-db-oefening (voor foto's) hoort bij ${Object.keys(bron).length} oefeningen.

## Twijfelachtige matches
${twijfel.length ? twijfel.map((t) => `- ${t}`).join('\n') : '- Geen.'}
`,
)
console.log(telling, 'fedb-koppeling:', Object.keys(bron).length, 'twijfel:', twijfel.length)
