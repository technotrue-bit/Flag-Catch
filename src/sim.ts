/**
 * The match simulation. No Three.js here: plain numbers stepped at a fixed
 * 60 Hz, so a seed replays the same match and the tests can run it headless.
 */
import { ANIMALS, type AnimalDef, type Style, canBoost, ceilingOf, cruiseOf, flies, isHeli, isMedicAnimal, shunsWater } from "./animals";
import {
  FLEET,
  HELI,
  clearHulls,
  cpuGoesHome,
  cpuShip,
  craftDef,
  craftDown,
  floatHome,
  floatShip,
  lieAtAnchor,
  shipNear,
  hitHull,
  homeWaters,
  isCarrier,
  jetsLeft,
  mendShip,
  muster,
  sailShip,
  stepLaunch,
  stepRecall,
  stowCraft,
} from "./carrier";
import { burstBomblet, cpuRig, rigCharges, startRigBash, stepRig, stepRigRocket } from "./bigrig";
import { jawsComing } from "./bite";
import { DOGFIGHT, type ShakeHow, aimedAt, awayFrom, bellyBears, chasedBy, clearOfEdge, duelAim, hasWits, justPast, letsYouBy, loopsBack, lostTrack, outclimbed, overGun, pilotRate, pilotTurn, prey, roomToLoop, runAlt, runFrom, runLine, seesComing, shakeOff, stepDogfights, strikeAim, tailPace, tucksUnder } from "./dogfight";
import { LIFT, cpuCourier, cpuLift, dropAll, flyFloor, lifting, rideTalons, sheltered, stepLifts, stepTalons } from "./lift";
import { mulberry32, type RNG } from "./rng";
import {
  type BurnLine,
  STEALTH,
  breakCloak,
  burnEscape,
  cloaked,
  cpuDodgesLaser,
  cpuGatling,
  cpuGunClimb,
  cpuLaser,
  cpuRain,
  gatherLasers,
  heliEvades,
  hidden,
  itemWaits,
  jink,
  markEvade,
  rainBlast,
  raining,
  stepArms,
  stepBurns,
  stepCloak,
  unseen,
} from "./stealth";
import { type NemesisState, REVENGE_BURST_MULT, REVENGE_BURST_TIME, createNemesisState, recordNemesisKo, resetNemesisState } from "./nemesis";
import {
  BASE_Z,
  BRIDGES,
  CONQUEST_CAP_RADIUS,
  CONQUEST_MAP,
  type MapDef,
  WORLD_HALF_X,
  WORLD_HALF_Z,
  ZONE_EDGE,
  conquestFlagSpots,
  fromLayout,
  groundHeight,
  inWorld,
  landOf,
  presetFor,
  mapScale,
  outposts,
  setMap,
  setWorld,
  sightHeight,
  STATION_SPOTS,
  GIGANTIC_STATION_SPOTS,
  worldBuildingSpots,
} from "./terrain";
import { type WorldDef, worldById } from "./worlds";
import { wayThrough } from "./crossing";
import { forRide, keepsFlank, lurkSpot, packSpot, raids, seaIn, tideSpawn, tideZone, waterBy, zonesFrom } from "./tideplan";
import { type TerrainField, getTerrainField, matchField } from "./field";
import { MOTO, cpuConvoy, cpuPistols, cpuRide, cpuSticks, freshMoto, isMoto, stepMoto, stepStuck } from "./moto";
import { type Flake, type IcePatch, SLED, cpuSled, cpuSledRun, cpuSnowStop, freshSnow, isSled, rouse, sledConvoy, sledPatient, sledRounds, slipGrip, snowPace, stepCruise, stepFlakes, stepIces, stepOnIce, stepSled, stepSnowClocks, stepSnowball, throwSnowball } from "./sled";
import { type CpuCop, type SpikeStrip, COP, camouflaged, copCharges, copSquares, cpuLeads, cpuLies, cpuMindsStrip, cpuPatrol, cpuSlipStop, freshPatrol, held, isPatrol, jolted, patrolPace, patrolReady, ripple, shiftMode, stepBeat, stepDraft, stepHeld, stepPatrol, stepPatrolClocks, stepSpikes, streaming, tether } from "./patrol";
import { seaRoom } from "./searoom";
import { PointGrid, SpatialGrid } from "./spatial";
import { PLANS, type TeamBrain, newBrain, pickPlan, switchPlan } from "./plans";
import { allowedAnimals, allowedOn, allowedPick, healerEvery, healersFor, roleFull, roleOf, teamLineup, worldFit } from "./lineup";
import { type MatchRead, chooseRide, chooseStance, learn, lifeReward, noteFight } from "./adapt";
import { type WeatherState, getWeatherForMatch } from "./weather";
import {
  type BotMind,
  type BotSkillTier,
  type CalloutKind,
  applyTierToSkill,
  assignUniqueHandles,
  botConquestRole,
  botStandoffRange,
  botStrafeOffset,
  choosePersonalIntent,
  cloneBotMind,
  createBotMind,
  knowsRival,
  maybeStartQuirk,
  mindRand,
  noteRival,
  onBotDowned,
  onBotKo,
  pickBotCallout,
  scoreBiasForOption,
  stepBotMind,
} from "./botbrain";
import {
  TOUT,
  evalStrategicNet,
  evalTacticalNet,
  isTeamNeuralEnabled,
  learnStrategic,
  learnTactical,
  neuralGoalBias,
  observeRivalHabit,
  tacticalLodInterval,
  type StrategicSensors,
  type TacticalSensors,
} from "./botnet";

export const STEP = 1 / 60;

export type Team = 0 | 1;
export type Medium = "land" | "water" | "air";

/** Feel knobs the prototype exposes in its tune panel. */
export const tune = {
  gravity: 26,
  accel: 26,
  throwSpeed: 20,
  throwLift: 6,
  throwCooldown: 0.65,
  skidFriction: 0.55,
  fireLife: 2.4,
  hitRadius: 1.5,
  stunTime: 1.0,
  popLift: 10,
  popPush: 9,
  grabRadius: 1.8,
  /** Seconds a diver can stay under, how deep they sit, and their speed there. */
  diveBreath: 4,
  diveDepth: 1.1,
  diveSpeed: 0.8,
  /** A flyer's bomb pops everyone this close to where it lands, twice as hard inside bombCore, and takes bombReload seconds to load. */
  bombRadius: 6,
  bombCore: 2.5,
  bombReload: 30,
  /**
   * A flyer's confetti gun: shots a second, their speed and life, and how many
   * confetti hits make one hit. Firing heats it up; gunHeat seconds of fire
   * overheat it, and it then cools for gunCool seconds before it fires again.
   */
  confettiRate: 7,
  confettiSpeed: 26,
  confettiLife: 0.55,
  confettiStings: 5,
  gunHeat: 7,
  gunCool: 3,
  /** How close a confetti shot must pass to sting, and how the gun aims: it locks on to an enemy within this many radians of straight ahead, or angles down to chest height this far ahead. */
  confettiReach: 1.4,
  gunLockCone: 0.45,
  gunAimDist: 10,
  /** How hard locked-on confetti bends toward its target, per second. */
  confettiSeek: 8,
  /** Helicopter lock-on capture net: slower lock-on than the Jet Raven's missile (1.35s vs 0.9s), traps & stuns for 3s. */
  netCooldown: 2.8,
  netLockTime: 1.35,
  netLockRange: 34,
  netLockCone: 0.58,
  netLockKeep: 0.95,
  netSpeed: 22,
  netTurn: 2.7,
  netLife: 1.9,
  netRadius: 2.3,
  netStun: 3.0,
  /** Power ups: how long Shield and Star last, Turbo too, and how fast it goes. */
  itemTime: 7,
  turboTime: 5,
  turboBoost: 1.45,
  starBoost: 1.3,
  /** Seconds a station waits before it offers another item. */
  stationCooldown: 8,
  stationRadius: 2.6,
  lightningRadius: 14,
  blastRadius: 6.5,
  missileSpeed: 24,
  missileTurn: 3.5,
  /** The Glide Fish's special in place of a bomb: this many homing missiles at once, each after its own target. */
  fishMissiles: 3,
  /** Seconds before the Glide Fish can fire its missiles again. */
  fishReload: 30,
  /**
   * The Jet Raven's confetti minigun: rounds a second, their speed (on top of the jet's own) and life, how much
   * spread they leave the barrels with, and how many seconds of fire overheat it and how long it then cools. Rounds
   * are plain bullets: once fired they fly straight on, so a stream fired through a turn trails off in a curve.
   * Each round that connects is a confetti sting (confettiStings of them make a hit).
   */
  minigunRate: 15,
  minigunSpeed: 44,
  minigunLife: 0.6,
  minigunSpread: 0.04,
  minigunHeat: 3.8,
  minigunCool: 2.8,
  /** The minigun tips its stream down onto an enemy within this many radians of straight ahead. */
  minigunCone: 0.22,
  /**
   * The Jet Raven's missile. Hold Jump to lock on to the enemy most nearly ahead (within jetLockCone, out to
   * jetLockRange); kept within jetLockKeep for jetLockTime seconds it is LOCKED, and letting go fires a missile
   * that homes in on them. Let go sooner (or just tap) and it fires straight where the jet points, down at the
   * ground when diving. It bursts on what it hits with a blast a little wider than a bomb's.
   */
  jetLockTime: 0.9,
  jetLockRange: 55,
  jetLockCone: 0.55,
  jetLockKeep: 1.0,
  jetMissileSpeed: 32,
  jetMissileTurn: 3.4,
  jetMissileLife: 3.2,
  jetMissileRadius: 6.8,
  jetMissileCore: 2.2,
  jetMissileReload: 18,
  /**
   * Apache Parrot attack helicopter: nimble gunship agility multiplier, twin side-mounted wing machine guns,
   * air-to-ground explosive rockets (splash slightly smaller than a bomb's), and flares & chaff countermeasures.
   */
  apacheAgile: 1.4,
  dualMgRate: 6.5,
  dualMgSpeed: 40,
  dualMgLife: 0.6,
  dualMgSpread: 0.042,
  dualMgHeat: 3.8,
  dualMgCool: 2.8,
  dualMgCone: 0.24,
  dualMgDamage: 0,
  dualMgOffset: 1.15,
  groundMissileSpeed: 34,
  groundMissileLife: 2.2,
  groundMissileShots: 2,
  groundMissileGap: 0.28,
  groundMissileCooldown: 5,
  groundMissileRadius: 4.1,
  groundMissileCore: 1.6,
  groundMissileDamage: 0.5,
  groundMissileCoreDamage: 1.0,
  flareTime: 3.5,
  flareCooldown: 14,
  /**
   * The Night Bat's bomber has two guns, and SPECIAL switches between them (gunSwapTime seconds a switch).
   *
   * The belly turret: hold FIRE and the bomber tilts over while the turret under it swings (bellyTurn radians a second)
   * onto the rival below or ahead most nearly in front, within bellyArc radians of the nose, and pours rounds down on
   * them: bellyRate a second, plain confetti stings that fly straight at bellySpeed for bellyLife seconds. It points
   * down and level, never up. Holding it heats it, as for the other guns. It stays tilted bellyTilt seconds after the
   * last round.
   */
  gunSwapTime: 0.35,
  bellyRate: 10,
  bellySpeed: 46,
  bellyLife: 0.72,
  bellySpread: 0.045,
  bellyHeat: 4.5,
  bellyCool: 2.8,
  bellyArc: 1.0,
  bellyTurn: 5,
  bellyTilt: 0.35,
  /**
   * The sniping position: hold FIRE and the bomber climbs snipeRise meters, banks over and flies straight on at
   * snipePace of its speed, with a long gun out of its side (the side it's pointed to as it starts). The stick aims
   * that gun: snipeArc radians forward or back of straight out, and always down, from snipeShallow to snipeSteep below
   * level (it starts at snipeDown), swinging at most snipeSwing radians a second. It finds nobody by itself: every round goes just where it
   * points. The sights come up after snipeSet seconds and the first round goes snipeAim seconds after that. Then it
   * fires by itself: three shells snipeGap seconds apart, then after snipeCharge seconds one big one. Every one bursts
   * where it lands, on every rival within its reach: snipeDamage hearts within snipeRadius meters for the first three,
   * bigShotDamage within bigShotRadius for the big one. Then snipeRest seconds, and round again. Let go for snipeKeep seconds and the count starts over. A roll, a loop or a
   * boost breaks it off. Near the edge of the map (snipeEdge meters) it comes round by itself, snipeRound radians a
   * second.
   */
  snipePace: 0.45,
  snipeRise: 7,
  snipeArc: 1.0,
  snipeShallow: 0.35,
  snipeSteep: 1.35,
  snipeDown: 0.75,
  snipeSwing: 3,
  snipeSet: 0.3,
  snipeAim: 1.0,
  snipeRange: 85,
  snipeSpeed: 85,
  snipeLife: 1.1,
  snipeGap: 0.5,
  snipeCharge: 1.0,
  snipeRest: 1.1,
  snipeKeep: 1.5,
  snipeEdge: 16,
  snipeRound: 1.1,
  /**
   * A hit in the sniping position costs a person's gun a beat but doesn't throw the bomber about: snipeBrace of the
   * shove. CPU bombers have no sights to lose, and are thrown about as ever.
   */
  snipeBrace: 0.25,
  snipeDamage: 1,
  snipeRadius: 2.5,
  bigShotDamage: 2,
  bigShotRadius: 4,
  /**
   * The nuke: nukeKills knockouts made in the bomber earn one, and the BOMB button drops it. The bomber climbs at
   * nukeClimb m/s to nukeHeight, lets it go nukeDropAt seconds in, and may stay up there till nukeRun seconds are out.
   * The nuke falls slowly (nukeFall of gravity) and goes off nukeRadius across from the middle to the edge: six of a
   * flyer's bombs wide (bombRadius is one's reach). It does nukeCoreDamage hearts within nukeCore and nukeDamage
   * beyond, to anyone up to nukeTall above the ground. Its own knockouts don't count toward the next one.
   */
  nukeKills: 30,
  nukeClimb: 18,
  nukeHeight: 30,
  nukeDropAt: 1.6,
  nukeRun: 7,
  nukeFall: 0.36,
  nukeRadius: 36,
  nukeCore: 20,
  nukeTall: 14,
  nukeCoreDamage: 5,
  nukeDamage: 2,
  /**
   * The Tank Turtle's sniper cannon (hold FIRE: it stops to aim, let go to shoot). The round flies straight and fast
   * (sniperSpeed for sniperLife seconds, so about 100 m), for sniperDamage hearts; then sniperReload seconds to load
   * the next. It tips the shot onto an enemy (ground or air) within sniperCone radians of the barrel and sniperRange,
   * the full cone once it has been aimed for sniperSteady seconds (a snap shot gets about a third of it).
   * While aiming the hull turns at sniperAimTurn of its usual rate, for a steady aim. A shot fires once the tank is
   * still (under sniperStill m/s): let go while rolling and it brakes, then fires.
   * While aiming it can also look up (to sniperPitchUp radians) and down (to sniperPitchDown), sniperPitchRate radians
   * a second at full stick; driving off, the barrel settles back level. Being high or low counts sniperPitchSlack as
   * much as being off to the side, so a shot at a rival on the ground needs no fuss over hills and dips, but a flyer
   * up in the sky has to be looked up at.
   */
  sniperSpeed: 90,
  sniperLife: 1.15,
  sniperDamage: 1.5,
  sniperSteady: 0.6,
  sniperReload: 2,
  sniperCone: 0.065,
  sniperRange: 100,
  sniperAimTurn: 0.45,
  sniperStill: 0.5,
  sniperPitchRate: 0.8,
  sniperPitchUp: 1.0,
  sniperPitchDown: 0.3,
  sniperPitchSlack: 0.5,
  /**
   * The Tank Turtle's smoke screen (Dive button): a cloud smokeRadius across around where it was laid, for smokeTime
   * seconds. Nobody inside can be locked on to, and a missile chasing someone inside loses them. smokeReload seconds
   * from laying one to the next.
   */
  smokeTime: 7,
  smokeRadius: 7,
  smokeReload: 18,
  /**
   * The Tank Turtle's anti-air turret (Special): it rises out of the hull in aaRaise seconds and turns about looking
   * for enemies in the air within aaRange. It holds one in its sights for tune.jetLockTime to lock on, keeps the
   * lock aaHold seconds (time to call a SALVO: every missile left at once), then fires a homing missile; aaShots
   * missiles, aaGap seconds apart while it keeps the lock, then it folds away and reloads for aaReload.
   */
  aaRange: 55,
  aaRaise: 0.6,
  aaShots: 3,
  aaHold: 0.8,
  aaGap: 0.9,
  aaReload: 30,
  aaMissileSpeed: 34,
  /**
   * The Tank Turtle's close-in gun: a small turret at the front of the hull, opposite the anti-air pod, that's
   * always out and works by itself. It swings (closeGunTurn radians a second) onto the nearest rival within
   * closeGunRange, a flag carrier first and never one hidden in smoke, and while its barrel is on them (within
   * closeGunCone) fires a heavy round every closeGunGap seconds for closeGunDamage hearts. Rounds fly straight at
   * closeGunSpeed, just past its reach, with closeGunSpread of scatter, aimed closeGunLead of the way ahead of the
   * rival's motion, so a rival who jinks can make it miss. A hit stings without making them flinch (see pop), so a
   * rival under fire can still fight back or get away.
   */
  closeGunGap: 0.3,
  closeGunDamage: 0.5,
  closeGunRange: 6,
  closeGunTurn: 3,
  closeGunCone: 0.12,
  closeGunSpeed: 42,
  closeGunSpread: 0.06,
  closeGunLead: 0.3,
  /**
   * How near a heavy round has to pass a rival to hit (smaller than confetti's reach), and how high above or below
   * the tank a rival can be for the gun to go for them (flyers higher up are the anti-air turret's job).
   */
  closeGunHit: 0.8,
  closeGunUp: 3.5,
  closeGunDown: 2,
  /** How far round from straight ahead the gun turns (radians, about 100°): the shell and turtle block it behind. */
  closeGunArc: 1.75,
  /** Knockouts this close together count as a multi KO (double, triple...). */
  multiWindow: 4,
  /** Points for each knockout in a row past the first, up to streakBonusMax. */
  streakBonus: 3,
  streakBonusMax: 15,
  /** Points for knocking out a rival who was on a streak of at least 3. */
  shutdownBonus: 10,
  superJump: 22,
  /**
   * The jump's arc: falling pulls harder than rising (fallGravity), it eases
   * off near the top (apexGravity, while falling slower than apexBand), and a
   * player who lets go of Jump while rising has the rise cut to jumpCut of a
   * full jump's speed, for a short hop. A full, held jump goes as high as ever.
   */
  fallGravity: 1.3,
  apexGravity: 0.6,
  apexBand: 2.5,
  jumpCut: 0.55,
  /** Aim assist: a throw bends up to aimCone radians toward a rival up to aimRange away, aimed where they'll be. */
  aimCone: 0.21,
  aimRange: 22,
  /** Flyers cruise this high over the ground or water: low enough to grab flags and items, and to be hit. */
  flyHeight: 2.2,
  /** Flyers never slow below this share of their top speed. */
  flyMinSpeed: 0.35,
  /** The highest a flyer can climb over the ground or water, for fights in the air out of reach of throws. */
  flyCeiling: 14,
  /** A flyer carrying a flag can't climb above this: it has to stay where the ground can catch it. */
  flyCarryCeiling: 4.5,
  /** How fast a flyer climbs, and how fast it drops when it dives (m/s). */
  climbRate: 7,
  diveRate: 12,
  /** A flyer swooping down fast picks up this much extra speed, for swoopTime seconds after it levels out. */
  swoopBoost: 0.35,
  swoopTime: 0.8,
  /**
   * Flyers' escapes. A barrel roll flicks rollShift metres to one side over rollTime seconds, and shots pass through
   * it meanwhile; it reloads in rollCooldown. A loop pulls up and over in a full backflip, loopHeight up at the top,
   * and over the top it flies back the way it came, so it comes out loopBack metres behind where it pulled up, on the
   * same heading: a chaser overshoots and it lands on their tail. It reloads in loopCooldown.
   */
  rollShift: 7.5,
  rollTime: 0.72,
  rollCooldown: 4,
  loopHeight: 5,
  loopTime: 1.1,
  loopBack: 6,
  loopCooldown: 6,
  /**
   * Planes' boost (every flyer but the helicopter): hold it to fly boostSpeed faster for up to boostTime seconds of
   * meter. Let go and the meter fills back up from wherever it was, empty to full in boostRecharge seconds. Run it dry
   * and it stops until you let go.
   */
  boostTime: 5,
  boostRecharge: 8,
  boostSpeed: 0.6,
  /**
   * The Mammoth's bulldozer blade (AnimalDef.blade), raised while BLADE (the Dive slot) is held: it extends up and out
   * sideways into a wall bladeWide meters across and bladeTall high, standing bladeAhead in front of the dozer. Every
   * shot, hit and stun whose path crosses the wall stops there, so teammates behind it are covered too; nothing from
   * the sides or behind, and nothing dropped from high above. The wall takes bladeHp hearts of damage before it
   * breaks. bladeRegen seconds after the last hit it's whole again (and a broken one comes back). Raised, the dozer
   * crawls at bladeCrawl of its speed; it can stay up as long as it holds.
   */
  bladeHp: 5,
  bladeRegen: 10,
  bladeWide: 7,
  bladeTall: 2.7,
  bladeAhead: 1.85,
  bladeCrawl: 0.6,
  /** A stun the wall stops (the Lion's Roar) costs it this many hearts. */
  bladeStunCost: 1,
  /**
   * Cover behind a raised blade: a patch coverDeep meters deep behind the wall and coverSlack past each end of it.
   * A teammate standing in it is covered from anything coming at the wall's front (within coverArc: how far round to
   * the side, as sideways meters per meter out in front), even round the wall's ends, so getting behind it is easy.
   * A player who steers at it (or lets go of the stick) within coverReach of it is drawn in at up to coverPull m/s, and
   * one in it who isn't pushing hard rides along with the dozer, tucked in behind the blade. There's room for four
   * (COVER_SPOTS): one on each side of the dozer, and two more in behind it.
   */
  coverDeep: 7,
  coverSlack: 0.7,
  coverArc: 1.7,
  coverReach: 3.5,
  coverPull: 3.2,
  /**
   * The COVER button (the ROLL slot, which only flyers use otherwise): pressed within coverCall meters of a teammate's
   * raised blade, you slide straight to a spot behind it, round the wall's end if you have to, at coverSlide m/s (but
   * no more than coverSlideMost times your own pace). It lasts up to coverGoTime seconds, or until you push the stick
   * the other way. For the first coverGuard seconds of it the wall has you: what would hit you hits the wall instead,
   * and costs it the same. That's ready again coverGuardCd seconds after the press. Pressed while you're still
   * reeling from a hit, it goes off as soon as you can move (within coverAsk seconds).
   * A computer teammate's dozer comes to it with its blade down too: it raises it for you there and then (see cpuTank).
   */
  coverCall: 14,
  coverGoTime: 2.2,
  coverSlide: 24,
  coverSlideMost: 3,
  coverGuard: 1.4,
  coverGuardCd: 5,
  coverAsk: 0.9,
  /** Speed multiplier when heading into cover behind a teammate's raised shield (35% faster). */
  coverSpeed: 1.35,
  /** Backing up (Reverse held): this share of top speed on the ground or in the water, and in the air. */
  reverseSpeed: 0.6,
  flyReverse: 0.4,
  /**
   * Helicopters. They yaw at heliYaw times their turn rate when hovering, easing to heliYawFast at full speed (a
   * plane turns at 1x and never slows below flyMinSpeed, so a helicopter turns far tighter and can spin on the spot).
   * They speed up at heliAccel and slow at heliBrake (m/s/s), so a let-go stick glides to a hover, and their path
   * follows the nose at heliGrip, drifting a little wide through turns. Backing up is heliBack of top speed. They rise
   * at heliRise and sink at heliSink (m/s): no plane's dive and swoop.
   */
  heliYaw: 1.9,
  heliYawFast: 1.25,
  heliAccel: 11,
  heliBrake: 9,
  heliGrip: 3.2,
  heliBack: 0.45,
  heliRise: 5.5,
  heliSink: 6.5,
  /**
   * A helicopter slowed below heliLandSpeed (m/s) can sink under flyHeight and set down on its skids on dry ground,
   * where it sits with its rotor idling. Pushing the stick lifts it back off to flyHeight; Up lifts it too.
   */
  heliLandSpeed: 2.5,
  /** Hits an animal can take; the last one knocks it out. */
  maxHits: 3,
  /** A hit that doesn't knock you out only makes you flinch. */
  flinchTime: 0.35,
  /** Teams start on a spiral round their base: this far off the pad, then this much wider each turn (about 6 m between neighbors). */
  startRing: 3,
  startGap: 3.4,
  /** One hit heals back after this long without being hit. */
  healTime: 6,
  /** Seconds out after a knockout, then you're back at a respawn point. */
  outTime: 2,
  /** Seconds of protection after coming back. */
  spawnShield: 1.5,
  /** A medic can plant a respawn flag this often, and keeps this many up. */
  medicCooldown: 30,
  medicFlags: 2,
  /** Enemies touching a respawn flag knock it down. */
  respawnRadius: 1.8,
  /** Frost Floe: how fast your slide turns to follow you (higher grips more). */
  iceGrip: 1.6,
  /** Lava Loop: a burn's cooldown, hop and shove back toward land. */
  burnCooldown: 1.1,
  burnLift: 9,
  burnPush: 13,
  /** Storm Spire: wind strength, lightning's warning and how wide it hits. */
  windSpeed: 4.5,
  strikeWarn: 1.2,
  strikeRadius: 3.5,
  /** Capture and Playful: a tie at the buzzer plays on this long for a winning capture. */
  overtime: 120,
  /** Water animal timed hop-tap window & speed boosts on land. */
  hopWindow: 0.28,
  hopBoost1: 1.45,
  hopBoost2: 1.9,
  /** Assists count if you damaged the target within this many seconds of KO. */
  assistWindow: 5,
  /** Kill restores half a heart. */
  killHeal: 0.5,
  /** Mammoth Forward Bash (2 hearts, 3s cd) & grenade launcher. */
  bashCooldown: 3.0,
  bashDamage: 2,
  bashRange: 4.8,
  /** Seconds a rival the bash hits (and doesn't knock out) stays dazed. */
  bashStun: 1.1,
  /**
   * The Mech Frog. Its sword (FIRE) swings every slashCooldown seconds and cuts every rival within slashRange in front
   * for slashDamage hearts. Two swings one after the other (each within comboTime of the last) set up a third: a spin
   * in the air that comes down smashTime seconds later as a smash, for smashDamage to every rival within smashRange,
   * whichever side they're on, knocking them well back; then smashCooldown to the next swing. Its SHIELD BASH (special) charges forward at shieldBashRush m/s (easing off) behind the
   * shield with the sword pointed out ahead: for shieldBashTime seconds, whoever it runs into within shieldBashReach
   * of its nose is hit once for shieldBashDamage hearts, which ends the charge. shieldBashCooldown to the next.
   */
  slashDamage: 0.5,
  slashRange: 3.4,
  slashCooldown: 0.5,
  comboTime: 1.1,
  smashDamage: 0.5,
  smashRange: 3.9,
  smashTime: 0.43,
  smashCooldown: 0.95,
  /** How much faster the Mech Frog (standing) comes about when it's told to go the other way. */
  pivotBoost: 1.3,
  shieldBashDamage: 1,
  shieldBashRush: 14,
  shieldBashTime: 0.4,
  shieldBashReach: 2.6,
  shieldBashCooldown: 5,
  /**
   * The Mech Frog's raised shield (SHIELD held): a barrier all round it that takes guardHits hits, whatever their size
   * (a burst counts as one: everything within guardGrace seconds of the hit before), then goes down. guardRegen seconds
   * after the last hit it's whole again. Behind it the frog walks at guardPace of its speed; with the stick let go it
   * turns to the nearest rival ahead within guardSeek meters and edges up on them (guardCreep of that pace).
   */
  guardHits: 2,
  guardGrace: 0.4,
  guardRegen: 5,
  guardPace: 0.45,
  guardCreep: 0.6,
  guardSeek: 14,
  /** What's left of the bash's timer after its charge ends, for its follow-through (no hits). */
  shieldBashTail: 0.15,
  /**
   * The Mech Frog's frog form (HOP, the Dive button on land): it bounds along at leapSpeed, 5% slower than the karts
   * (they average about 15 m/s), leaving the ground at leapHop m/s each bound, and Jump is a big leap at leapJump. It
   * can't fight like that: FIRE or the bash stands it back up first. Changing over takes morphTime seconds, before
   * which it can't change again or swing.
   */
  leapSpeed: 14.25,
  leapHop: 6.8,
  leapJump: 13.5,
  morphTime: 0.35,
  /**
   * The Mammoth's grenade launcher (its special): grenadeVolley grenades at once, lobbed on high arcs and fanned
   * grenadeSpread meters apart, grenadeCooldown seconds to reload. They come down around the nearest rival ahead within
   * grenadeRange (where they're headed), or grenadeFar meters out if there's none, about grenadeFlight seconds after
   * they're fired. One that hits a rival on the way goes off then; one that lands rolls on (keeping grenadeRoll of its
   * way, slowing by grenadeRollDrag) and goes off grenadeFuse seconds after landing. Each one's splash is a little less
   * than a flyer's bomb: grenadeDamage hearts within grenadeRadius, grenadeCoreDamage within grenadeCore (a bomb's is
   * 1 and 2 hearts, out to 6 and 2.5 m). A rival a grenade hits is dazed a moment, and the others in the same volley
   * pass over it, so a volley lands one hit on each rival it catches.
   */
  grenadeCooldown: 4.5,
  grenadeVolley: 3,
  grenadeSpread: 2.4,
  grenadeFuse: 1,
  grenadeRoll: 0.4,
  grenadeRollDrag: 2.6,
  grenadeRange: 18,
  grenadeFar: 13,
  grenadeFlight: 0.85,
  grenadeRadius: 5,
  grenadeCore: 2.2,
  grenadeDamage: 1,
  grenadeCoreDamage: 1.5,
  /** Lion Confetti Shotgun & Roar (v1.0: 30s cd, 3s enemy stun, 1.5x 2s team+self buff). */
  shotgunCooldown: 0.78,
  shotgunClose: 6,
  shotgunMid: 12,
  shotgunFar: 18,
  roarCooldown: 30.0,
  roarStunRange: 10,
  roarStunTime: 3.0,
  roarBuffRange: 14,
  roarBuffTime: 2.0,
  roarBuffMult: 1.5,
  /** Glide Fish over-water dive boost (2x -> 1x over 7s) & 3 mini-fish escort. */
  glideDiveDuration: 7.0,
  escortCount: 3,
  escortHp: 1,
  escortDuration: 30.0,
  escortCooldown: 90.0,
  escortFireInterval: 5.0,
  escortRocketDamage: 0.5,
  escortRange: 42,
  escortOrbitRadius: 2.6,
  /** Axolotl exclusive medic kit: Mercy heal beam, 16m healing flag, cluster heal bomb. */
  healBeamInterval: 1.6,
  healBeamSweetMin: 4.0,
  healBeamSweetMax: 8.0,
  healBeamMax: 10.0,
  /** The beam reaches for the nearest teammate this close; it holds on out to healBeamMax. */
  healBeamGrab: 9.0,
  healFlagRadius: 16,
  healFlagDuration: 10.0,
  healFlagCooldown: 90.0,
  healFlagShield: 2.0,
  healFlagHits: 3,
  healBombCooldown: 11.0,
  healBombBlastDamage: 0.5,
  healPickupCount: 3,
  healPickupAmount: 1,
  healPickupLife: 25.0,
  /** Kill-leader crown KO payoff: 4s speed & faster firing boost (stacks with killHeal). */
  crownBuffTime: 4.0,
  crownSpeedBoost: 1.3,
  crownFireMult: 0.65,
  /** Wolf Confetti SMG burst. */
  smgCooldown: 0.63,
  smgBurstCount: 3,
  smgBurstInterval: 0.06,
  smgSpeed: 32,
  smgDamage: 0.5,
  /** Horde mode player stats. */
  hordePlayerHp: 10,
  hordeDamageMult: 2,
  hordeHealSlow: 2,
  /**
   * Horde ring (v1.1): enemies appear all around the defended flag on a ring this many meters out (just past the
   * 105 m view horizon, clipped to the island), and never closer than `hordeRingMin` when farther dry ground exists.
   */
  hordeRingRadius: 110,
  hordeRingMin: 60,
  /**
   * Horde pacing (v1.1). The ring puts enemies about 7 s from the flag instead of the 25+ s of running they had
   * from the north base, so they run at 65% speed (about 11 s to close 110 m) and the first wave
   * holds back 15 s, which puts the first enemy at the flag at about 28 s, as before. Together these bring bot
   * defenders' loss rate back to today's level (see the PR sweep). Set to 1 and 0 for the plain ring.
   */
  hordeEnemySpeed: 0.65,
  hordeFirstDelay: 15,
  /** Conquest Control constants. */
  conquestTarget: 1000,
  conquestDominanceLead: 400,
  conquestDominanceTime: 60,
  conquestDominanceClose: 50,
  conquestDownedTime: 7.0,
  conquestReviveTime: 2.5,
  conquestReviveRadius: 4.5,
  conquestMedicCooldown: 45,
  towerCooldown: 20,
  towerRange: 36,
  towerFireCooldown: 2.4,
  towerHp: 2,
  craterRadius: 2.6,
  craterItemChance: 0.48,
  /**
   * Cow-Piloted Stryker Juggernaut Boss (Conquest winning team & Horde boss waves):
   * 50 hearts, ~5% slower than normal drivers (~14.5 m/s avg -> 13.8 m/s), stops on spotting enemies to deploy
   * hydraulic outriggers & dorsal missile launchers, scans & locks up to 3 enemies for 5s before firing tracking
   * missiles, plus a rapid close-range coaxial machine gun. Defeating all 50 hearts flips it to escort your team.
   */
  strykerMaxHp: 50,
  strykerSpeed: 13.8,
  strykerTurnRate: 1.55,
  strykerRadius: 2.9,
  strykerSightRange: 48,
  strykerKeepRange: 54,
  strykerDeployTime: 1.1,
  strykerPackTime: 0.9,
  strykerLockTime: 5.0,
  strykerMaxLocks: 3,
  strykerMissileSpeed: 28,
  strykerMissileTurn: 3.1,
  strykerMissileLife: 3.8,
  strykerSalvoCd: 3.0,
  strykerMgRange: 20,
  strykerMgRate: 8,
  strykerMgSpeed: 54,
  strykerMgDamage: 0.5,
  strykerFlipTime: 2.2,
};

/**
 * The eight power ups. Drive through a station to pick one up, and press
 * Item to use it. Shield and Star are Devin's: Shield blocks every pop for
 * 7 seconds; Star does too, adds speed, and pops any enemy you bump.
 */
export type ItemKind = "shield" | "star" | "triple" | "missile" | "superjump" | "lightning" | "blast" | "turbo";

export const ITEMS: Record<ItemKind, { name: string; info: string; weight: number }> = {
  shield: { name: "SHIELD", info: "No pops for 7 seconds", weight: 3 },
  star: { name: "STAR", info: "7 seconds unpoppable and faster; bump enemies to pop them", weight: 1 },
  triple: { name: "TRIPLE", info: "Three firecrackers in a fan", weight: 3 },
  missile: { name: "MISSILE", info: "A paper missile that chases the nearest enemy, flag carriers first", weight: 3 },
  superjump: { name: "SUPER JUMP", info: "A huge leap, over water and walls", weight: 2 },
  lightning: { name: "LIGHTNING", info: "Pops every enemy close by", weight: 1.5 },
  blast: { name: "BLAST", info: "Knocks nearby enemies flying", weight: 2 },
  turbo: { name: "TURBO", info: "Much faster for 5 seconds", weight: 3 },
};
const ITEM_KINDS = Object.keys(ITEMS) as ItemKind[];

/**
 * How well a team's CPUs play. Easy reacts late, picks loosely, rarely
 * dodges, aims at where you are rather than where you're going and piles onto
 * one target; Hard reads the score and clock, dodges most shots and spreads
 * out. Your teammates always play Medium; the chosen difficulty sets the rivals.
 */
export type Difficulty = "easy" | "medium" | "hard";

export interface Skill {
  /** Seconds between decisions. */
  react: number;
  /** Randomness added to each choice; more means looser decisions. */
  noise: number;
  /** Chance of seeing a shot coming and dodging it. */
  dodge: number;
  /** How well lined up (radians) a throw must be, and whether it leads a moving target. */
  aimTol: number;
  leads: boolean;
  /** Keenness to throw per step once lined up. */
  throwRate: number;
  /** Share of top speed used; over 1 runs that much past it. */
  pace: number;
  /** Teamwork: 0 lets everyone chase the same target; 3 spreads out like Medium. */
  coord: number;
  /** 0 to 1: reading the score and clock, and steering carriers around enemies. */
  tactics: number;
  /** Backs off to heal at one hit left. */
  cautious: boolean;
  /** Saves power ups for the right moment instead of firing them off. */
  itemSmart: boolean;
}

/**
 * How the rival team plays at each difficulty. Every level is a notch sharper
 * than the human's own teammates (TEAMMATE), because the human tips the
 * balance: rivals no better than the teammates lose to anyone who plays well.
 */
export const SKILLS: Record<Difficulty, Skill> = {
  easy: { react: 0.45, noise: 20, dodge: 0.25, aimTol: 0.22, leads: true, throwRate: 0.05, pace: 0.9, coord: 2, tactics: 0.3, cautious: true, itemSmart: false },
  medium: { react: 0.25, noise: 8, dodge: 0.62, aimTol: 0.14, leads: true, throwRate: 0.085, pace: 0.98, coord: 3, tactics: 0.85, cautious: true, itemSmart: true },
  // Hard runs 5% past full speed (see the boost in step), so a clean getaway takes a good line, not just a head start.
  hard: { react: 0.2, noise: 6, dodge: 0.75, aimTol: 0.12, leads: true, throwRate: 0.1, pace: 1.05, coord: 3, tactics: 1, cautious: true, itemSmart: true },
};

/** The human's CPU teammates, the same at every difficulty. */
export const TEAMMATE: Skill = { react: 0.35, noise: 14, dodge: 0.4, aimTol: 0.18, leads: true, throwRate: 0.06, pace: 0.92, coord: 3, tactics: 0.6, cautious: true, itemSmart: true };

/**
 * The rivals' skill for a team size. With dozens of CPUs a side, small edges
 * add up and one human matters less, so the bigger the teams, the closer
 * Easy and Hard sit to Medium; that keeps each difficulty about as winnable
 * at 64v64 as at 8v8.
 */
export function rivalSkill(d: Difficulty, perTeam: number): Skill {
  const k = Math.min(1, Math.sqrt(8 / Math.max(1, perTeam)));
  const a = SKILLS.medium;
  const b = SKILLS[d];
  const mix = (x: number, y: number) => x + (y - x) * k;
  return {
    react: mix(a.react, b.react),
    noise: mix(a.noise, b.noise),
    dodge: mix(a.dodge, b.dodge),
    aimTol: mix(a.aimTol, b.aimTol),
    leads: k > 0.5 ? b.leads : a.leads,
    throwRate: mix(a.throwRate, b.throwRate),
    pace: mix(a.pace, b.pace),
    coord: mix(a.coord, b.coord),
    tactics: mix(a.tactics, b.tactics),
    cautious: k > 0.5 ? b.cautious : a.cautious,
    itemSmart: k > 0.5 ? b.itemSmart : a.itemSmart,
  };
}

export interface Station {
  id: number;
  x: number;
  z: number;
  /** Seconds until it offers an item again; ready at 0. */
  cd: number;
}

export interface Input {
  /** Desired direction in world space; length 0..1 is the throttle. */
  dirX: number;
  dirZ: number;
  jump: boolean;
  throwPressed: boolean;
  /** Held: water animals stay under while in water. */
  dive?: boolean;
  /**
   * The special button held: the Mech Frog keeps its shield up (its `special` is then the bash), and the Dash Panther
   * goes on getting its sticky bomb onto whoever it's beside.
   */
  guard?: boolean;
  /** Pressed: Axolotl drops a Heal Cluster Bomb (mapped to unused Dive slot Shift/L). */
  bomb?: boolean;
  /** Pressed: use the held power up. */
  useItem?: boolean;
  /** Pressed: a medic plants a respawn flag. */
  plant?: boolean;
  /** Held: a flyer or SMG user fires. */
  fire?: boolean;
  /** With `fire`, on a ship: its button shows the bite, so the press is the jaws' unless it's held (see bite.ts). */
  bite?: boolean;
  /** Pressed: trigger kit special (Mammoth grenade, Lion Roar, Glide Fish Escort, Axolotl Heal Flag). */
  special?: boolean;
  /**
   * With `special`, for the Mammoth: a tap, so the launcher fires just one grenade. Left out (a held press, or a CPU),
   * it fires every grenade it has loaded at once. (From a CPU Sled Penguin: a snowball for its own team to ride over,
   * whoever is ahead.)
   */
  specialOne?: boolean;
  /** Pressed: deploy a Mini Rocket Tower in Conquest Control. */
  tower?: boolean;
  /** Optional coyote-time grace window (seconds) supplied by the player's responsiveness preset. */
  coyoteTime?: number;
  /**
   * Whether the Jump button is physically held, for a person playing (CPUs
   * leave it out). Letting go while rising cuts the jump short.
   */
  jumpHeld?: boolean;
  /** Aim assist on: this player's throws bend toward a rival in front. */
  aim?: boolean;
  /**
   * Held: back up. The animal keeps facing the other way from where it moves, so it can back off a rival while
   * still facing them; with no direction it backs straight up.
   */
  back?: boolean;
  /** Flyers: climb (up to 1) or dive (down to -1). Let go and it holds the height it's at. */
  climb?: number;
  /** Pressed, flyers: a barrel roll to the right (1) or left (-1). */
  roll?: number;
  /** Pressed, flyers: a loop (a backflip up and over). */
  loop?: boolean;
  /** Held, planes: boost (see canBoost). */
  boost?: boolean;
  /**
   * Tank Turtle aiming its cannon: how far up (+) or down (-) to point the barrel, in radians from level. Left out,
   * the barrel stays where it is (and settles level as the tank drives off).
   */
  aimPitch?: number;
  /** Pressed while carrying a flag: ballistic pass toward a forward teammate. */
  flagToss?: boolean;
  /** Pressed while carrying a flag: 1.6s adrenaline sprint-burst (7s cooldown). */
  carrierSprint?: boolean;
}

export const NO_INPUT: Input = {
  dirX: 0,
  dirZ: 0,
  jump: false,
  throwPressed: false,
  dive: false,
  bomb: false,
  useItem: false,
  plant: false,
  fire: false,
  special: false,
  tower: false,
  flagToss: false,
  carrierSprint: false,
};

export interface Player {
  id: number;
  team: Team;
  def: AnimalDef;
  cpu: boolean;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  vy: number;
  /** Knockback velocity, decays on its own. */
  kx: number;
  kz: number;
  onSurface: boolean;
  medium: Medium;
  floatLeft: number;
  jumpWasHeld: boolean;
  stun: number;
  /** Seconds left trapped inside a helicopter capture net (drives the wrapped-net visual). */
  netT: number;
  /** Seconds left lying on its side, knocked over by the Big Rig Duck's grill (it's stunned that long too). */
  tipT: number;
  throwCd: number;
  /** Seconds before this player may grab again after dropping a flag. */
  grabCd: number;
  carrying: number;
  score: number;
  /** Under water: firecrackers and bombs pass over. */
  diving: boolean;
  /** Seconds of dive left; refills at the surface. */
  breath: number;
  /** After running out of breath, a short wait before diving again. */
  diveCd: number;
  /** The power up waiting to be used, and the timers of those running. */
  item: ItemKind | null;
  shieldT: number;
  starT: number;
  turboT: number;
  /** CPU: seconds it has held its item, so it uses it eventually. */
  itemHeld: number;
  /** Hits left before a knockout, and seconds until one heals back. */
  hp: number;
  healCd: number;
  /** Seconds left knocked out; while above 0 the animal is off the field. */
  out: number;
  /** Medics plant respawn flags; medicCd counts down to the next one. */
  medic: boolean;
  medicCd: number;
  /** Medics plant respawn flags; guardians start out as defenders. Day to day jobs come from the team plan (job). */
  role: "attack" | "defend" | "medic";
  /** The job the team plan gave this CPU, and who or what it's for (a player or flag id, or -1). */
  job: Job;
  jobTarget: number;
  /** Raiders: which side they come in from (-1 left, 0 middle, 1 right, as seen from home). Guards: their spot on the patrol ring. */
  lane: number;
  /** Seconds spent pushing on the stick without getting anywhere, and the escape run once stuck. */
  stuckT: number;
  lastX: number;
  lastZ: number;
  unstickT: number;
  unstickX: number;
  unstickZ: number;
  /** Plays at this skill instead of its team's (tests and sims). */
  skill?: Skill;
  /** What the CPU decided to do last, so it sticks with a plan. */
  goalTag: string;
  /** Dodging: a sidestep direction and how long it lasts, a hop, and a pause before the next look. */
  dodgeT: number;
  dodgeX: number;
  dodgeZ: number;
  dodgeJump: number;
  dodgeCd: number;
  thinkCd: number;
  goalX: number;
  goalZ: number;
  /** The way the body is actually moving; lags the heading on ice. */
  sx: number;
  sz: number;
  /** Lava burns at most this often, and so do the flames a Stealth Eagle's laser leaves. */
  burnCd: number;
  /**
   * When it last began an evasive move (match time), and which way a helicopter was last climbing hard; and for a CPU
   * with a laser lock on it, how far into the lock it means to dodge (0 undecided). See stealth.ts.
   */
  evadeAt: number;
  climbWay: number;
  laserPlan: number;
  /**
   * The Stealth Eagle's cloak (see stealth.ts): how long it has flown without fighting (cloaked from cloakAfter seconds
   * on), how long it still has to show itself before it can fire, and what was pressed for meanwhile.
   */
  quietT: number;
  showT: number;
  cloakWant: number;
  /**
   * The Stealth Eagle's lift (see lift.ts). On whoever it's carrying: the plane that has them (-1 for nobody), which talon,
   * and for how long. On the plane: seconds until it can take hold again, and how long a press of GRAB still waits.
   */
  liftBy: number;
  liftSeat: number;
  liftT: number;
  liftCd: number;
  liftAsk: number;
  /**
   * Snow (see sled.ts). On anyone: seconds left going faster off their own team's ice, slower for having taken a rival's
   * snowflake, and slipping; and whose ice they were on a moment ago (0 none, 1 their own team's, 2 a rival's).
   */
  rushT: number;
  chillT: number;
  slipT: number;
  icy: 0 | 1 | 2;
  /**
   * The Sled Penguin: seconds before its guns go back inside (0: they're in), a shot still owed to a quick tap, and
   * seconds of riding till it sheds a snowflake. (quietT is how long it has been out of any fight.)
   */
  gunsT: number;
  gunsTap: boolean;
  flakeT: number;
  /**
   * The Patrol Python (see patrol.ts): whether it's in pursuit (or else in cruiser mode), cruising, and how long it has
   * sat still in cruiser mode (COP.still of it and it's hidden); seconds till it can lay spikes again and till it scans
   * its next rival, and whom its grapple has hold of (-1 nobody). beatT is how long it has been in the mode it's in.
   */
  pursuit: boolean;
  cruiseOn: boolean;
  stillT: number;
  spikeCd: number;
  scanCd: number;
  hookOn: number;
  beatT: number;
  /**
   * What one does to people: seconds left of a teammate's slipstream; whose grapple has hold of it (-1 nobody's) and for
   * how long yet; seconds left spinning out on spikes (below 0: how lately it did); and seconds left marked for the
   * other team to see. Nobody is told that they're marked.
   */
  draftT: number;
  hookBy: number;
  hookT: number;
  spunT: number;
  markT: number;
  /** A CPU's Skill.tactics, kept here for what depends on how sharp its eyes are (see spotRange in patrol.ts). */
  wits: number;
  /**
   * Flyers: seconds until the bomb (the Glide Fish: its missiles) is loaded; below 0, how long it has sat ready. (A ship's
   * bite rides on this, gunCd, bashT and lockTarget: see bite.ts.)
   */
  bombCd: number;
  /** Knockouts in a row without being knocked out, the best run this match, and the run of quick ones (multi KO). */
  streak: number;
  bestStreak: number;
  multi: number;
  /** Rivals this player has knocked out this match, and the times it has been knocked out, for the scoreboard. */
  kos: number;
  outs: number;
  /** Match time of this player's last knockout of a rival. */
  multiT: number;
  /** Flyers: the confetti gun's heat (0 to 1), seconds left cooling after overheating, and until the next shot. */
  heat: number;
  overheat: number;
  gunCd: number;
  /** CPU flyers: holding the trigger. */
  firing: boolean;
  /** Confetti hits taken toward the next hit, and seconds before they wear off. */
  stings: number;
  stingT: number;
  /** CPU runs: what the current run is for, the bend it takes on the way, and the angle it comes in at. */
  runFor: string;
  runOn: boolean;
  runX: number;
  runZ: number;
  run2X: number;
  run2Z: number;
  runStage: number;
  approach: number;
  /** CPU: goes in first and loud to pull the guards away from the real thieves. */
  decoy: boolean;
  /** CPU: its own sway while it runs under fire, so no two run alike, and whether enemies were close at its last look. */
  weave: number;
  pressed: boolean;
  /** The rival this CPU is squaring up to (-1 for none): it slows to face them and throw instead of ramming in. */
  foe: number;
  /** A nudge away from teammates bunched up close, worked out each think so a team spreads out instead of piling up. */
  sepX: number;
  sepZ: number;
  /** Maximum hearts (3 normally, 10 in Horde mode for defenders). */
  maxHp: number;
  /** Assist count this match. */
  assists: number;
  /** Recent enemy damage records for credit on assists (last 5s). */
  damageLog: Array<{ by: number; at: number }>;
  /** Water animal timed hop-tap window, chain (0 | 1 | 2), and active boost duration. */
  hopWindowT: number;
  hopChain: number;
  hopBoostT: number;
  /** Kit special ability cooldown (Mammoth grenade launcher / Lion Roar). */
  specialCd: number;
  /** The Big Rig Duck: seconds until its horn can sound again. */
  hornCd: number;
  /** Seconds left hitting harder (tune.roarBuffMult times), from a Lion's roar or a Big Rig Duck's horn. */
  buffT: number;
  /** Active Mammoth forward bash animation timer. (The Big Rig Duck's lunge, and a ship's bite.) */
  bashT: number;
  /** The Mech Frog: folded down into its hopping frog form, and seconds left changing over (see tune.morphTime). */
  leaping: boolean;
  morphT: number;
  /**
   * Its sword combo: swings made so far (0 to 2; the third is the smash), seconds left to carry it on, and seconds
   * until a smash under way comes down (0 for none).
   */
  swings: number;
  swingT: number;
  smashT: number;
  /**
   * Wolf SMG remaining rounds in current burst & interval timer. (The Mech Frog: 1 while a swing asked for in its
   * frog form waits for it to stand up.)
   */
  smgBurst: number;
  smgTick: number;
  /** Seconds left of its happy face after a knockout. (Its celebration is for bigger things: see celebrate.ts.) */
  celebrateT: number;
  /** Conquest Control: mini rocket tower cooldown (20s). */
  towerCd: number;
  /** Conquest Control: broken-down ride state waiting for medic revive or respawn. */
  downed: boolean;
  reviveT: number;
  reviver: number;
  /** Killer id of the current KO, used to adjust KO to 0.5 if revived in Conquest. */
  killedBy: number;
  /** Conquest squad role for distributed battlefield tactics. */
  conquestRole: "defender" | "pusher" | "flanker" | "medic";
  /** Conquest respawn target: -1 = Auto Frontline, -2 = Home Base, 0..2 = specific owned control flag index. */
  spawnTarget: number;
  /** A ride picked mid-match ("Change character"), taken on the next respawn ("" for none). */
  nextAnimal: string;
  /** Ledge coyote-time grace remaining (seconds). */
  coyoteT: number;
  /** In a jump of its own (not a pop or a super jump): the jump's arc applies. */
  jumpArc?: boolean;
  /** The jump can still be cut short by letting go of Jump. */
  jumpCut?: boolean;
  /** Aim assist is on for this player (from their input). */
  aimAssist?: boolean;
  /** Live combat & objective combo chain count (decays after 5.5s). */
  combo: number;
  /** Seconds remaining before the current combo chain resets. */
  comboT: number;
  /** Flag Carrier Sprint-Burst active duration remaining (seconds). */
  carrierSprintT: number;
  /** Flag Carrier Sprint-Burst cooldown remaining (seconds). */
  carrierSprintCd: number;
  /** Glide Fish over-water dive boost timer (7s winding down from 2x to 1x). */
  glideDiveT: number;
  /** Flyers: the height over the ground or water they hold, from tune.flyHeight up to tune.flyCeiling. */
  alt: number;
  /** Flyers: seconds of swoop speed left after a fast dive. */
  swoopT: number;
  /** Flyers: seconds left of a barrel roll, which way (1 right, -1 left), and until the next one. */
  rollT: number;
  rollDir: number;
  rollCd: number;
  /**
   * Dogfights (dogfight.ts). CPU flyers: the person it has lost track of and for how long, and how long it has chased one
   * who isn't firing back. People: seconds left of a fight they've picked by firing, who with, and the height a
   * helicopter's quick climb or drop is measured from.
   */
  offId: number;
  offT: number;
  chaseT: number;
  engageT: number;
  engageId: number;
  tailAlt: number;
  /** Flyers: seconds left of a loop, and until the next one. */
  loopT: number;
  loopCd: number;
  /** Planes: seconds of boost left in the meter (full is tune.boostTime), boosting this step, and run dry (stays off till let go). */
  boostFuel: number;
  boostOn: boolean;
  boostDry: boolean;
  /**
   * The Mammoth: hearts left in its blade wall (full is tune.bladeHp), raised this step, broken (down till it mends),
   * and seconds till it mends (counting down from the last hit). The Mech Frog's raised shield keeps its hits left, and
   * whether it's broken and when it mends, in the same places (full is tune.guardHits: see wallHp).
   */
  bladeHp: number;
  bladeOn: boolean;
  bladeBroken: boolean;
  bladeMendT: number;
  /** The Mech Frog's shield is up this step (see tune.guardHits). */
  guardOn: boolean;
  /** CPUs: the teammate Mammoth whose raised blade it's taking cover behind, or -1. */
  coverBy: number;
  /** How long it's been in behind one, and seconds till it would go again (see COVER_STAY). */
  coverStay: number;
  coverRest: number;
  /** COVER pressed: seconds left steering itself round behind teammate coverGoId's raised blade (0: not). */
  coverGoT: number;
  coverGoId: number;
  /** On that slide: seconds left with the wall taking its hits for it (see tune.coverGuard), and till that's ready again. */
  coverSafeT: number;
  coverSafeCd: number;
  /** COVER pressed while it couldn't move: seconds left for it to still go off. */
  coverAskT: number;
  /**
   * CPU Mammoths: seconds left holding the wall for a teammate (see cpuTank), how long it has been at it, seconds till
   * it would do it again off its own bat, and the person who pressed COVER on it (-1: nobody).
   */
  tankT: number;
  tankFor: number;
  tankRest: number;
  tankCall: number;
  /** The last Mammoth grenade volley that hit it (see Firecracker.volley): the rest of that volley passes it by. */
  grenadeHitBy: number;
  /** A Mammoth: the volley id of the grenades it has fired since its launcher was last fully loaded. */
  grenadeMag: number;
  /** Backing up this step. */
  reversing: boolean;
  /** Kill-leader crown KO payoff timer (4s speed + faster firing). */
  crownBuffT: number;
  /** Rival Nemesis Revenge Pop speed burst timer (2.5s +28% speed). */
  revengeBuffT: number;
  /** Axolotl Mercy-style lock-on heal beam target player id (-1 if none) & heal tick accumulator. */
  healTarget: number;
  healTick: number;
  /** Previous Dive button state for rising-edge Axolotl bomb trigger when held. */
  diveWasHeld: boolean;
  /**
   * Jet Raven missile lock: the enemy it's locking on to (-1 for none), seconds it has held them in its sights (at
   * tune.jetLockTime it's LOCKED), and seconds Jump has been held (0 when it isn't).
   */
  lockTarget: number;
  lockT: number;
  lockHoldT: number;
  /**
   * Tank Turtle: seconds FIRE has been held to aim the sniper cannon (0 when it isn't), and a shot asked for that
   * fires as soon as the tank has stopped.
   */
  scopeT: number;
  snipeQueued: boolean;
  /** Tank Turtle: how far the sniper barrel points up (+) or down (-), in radians from level. */
  aimPitch: number;
  /** Tank Turtle smoke screen: seconds it has left, and where it was laid. */
  smokeT: number;
  smokeX: number;
  smokeZ: number;
  /** Apache Parrot flares & chaff countermeasures: seconds of missile lock-on/homing immunity left. */
  flareT: number;
  /** Apache Parrot ground-attack missiles left before the 5s recharge (starts at 2). */
  rocketShots: number;
  /**
   * The Night Bat's bomber. Which gun it's on (0 the belly turret, 1 the sniping position); rounds fired of the three
   * before the big one; seconds left tilted over its belly turret (or, sniping, before the count starts over);
   * knockouts toward its next nuke (at tune.nukeKills it's ready); and seconds left of a nuke run. Where the belly
   * turret points rides on closeYaw and closePitch; the sniping gun on closeYaw (over 0 out of the left side, under it
   * the right) and aimPitch, and how long it has been in that position on scopeT.
   */
  gunMode: number;
  snipeN: number;
  tiltT: number;
  nukeKills: number;
  nukeT: number;
  /**
   * Tank Turtle anti-air turret: missiles left while it's up (0 when folded away), how far it has risen (0 to 1),
   * and seconds until it may fire again. Its lock rides on lockTarget/lockT, so the sights and warnings show it.
   */
  aaShots: number;
  aaUp: number;
  aaGap: number;
  /**
   * Tank Turtle close-in gun: which way it points, as a turn from straight ahead and a tilt up (+) or down (-) in
   * radians; seconds until it may fire again (kept a step below zero so rounds come at its own rate); and the rival
   * it's on (-1: none).
   */
  closeYaw: number;
  closePitch: number;
  closeCd: number;
  closeTarget: number;
  /**
   * The Shark Carrier (carrier.ts). What it's at the controls of: 0 its ship, 1 its flight of jets, 2 its helicopter;
   * seconds left of a launch run off the deck, and seconds SHIP has been held to fly home. While its aircraft are out,
   * where the ship lies at anchor, which way it points, its hearts and how many it has whole; `hp`, `x` and the rest
   * are the aircraft's. A CPU captain's helmT counts down to its next look at where to station itself. Aboard ship the
   * deck gun rides on closeYaw (its bearing off the bow), aimPitch (its range, 0 nearest to 1 farthest) and scopeT
   * (seconds aiming), and loads on throwCd; specialCd is how long till the deck can launch.
   */
  craft: number;
  launchT: number;
  recallT: number;
  shipX: number;
  shipZ: number;
  shipH: number;
  shipHp: number;
  shipMax: number;
  helmT: number;
  /**
   * The Dash Panther's motorcycle (moto.ts): rounds left in the pistol it rides with and in its second one, seconds
   * till both are loaded again (0 when they are) and seconds since it last had the trigger down. Its sticky bomb locks
   * on with lockTarget, lockT and lockHoldT, and loads on specialCd.
   */
  clipA: number;
  clipB: number;
  reloadT: number;
  gunIdle: number;
  /** Anyone: seconds till the sticky bomb on them goes off (0: none), and whose it is (-1: nobody's). */
  stickyT: number;
  stickyBy: number;
  /** When the other team's CPUs last had eyes on this animal, and where the one who saw it stood: teammates within earshot of that spot hear the callout. */
  spotT?: number;
  spotX?: number;
  spotZ?: number;
  /** When this animal last called for help, and where from: teammates within earshot of that spot heard it. */
  helpT?: number;
  helpX?: number;
  helpZ?: number;
  /** For a person at the controls: seconds they've been heading somewhere on purpose, and which way (smoothed). */
  leadT?: number;
  leadX?: number;
  leadZ?: number;
  /** Individual autonomous AI personality, memory, mood, and tactical intent. */
  mind: BotMind;
}

/**
 * Capture the flag rules. Each team's flags start in its own base. Steal
 * one from the enemy base and bring it to yours to score. With one flag a
 * side (Capture and Playful) it then goes back to its owners; in Hoard it
 * sits in your base and they can steal it back. A popped carrier drops the flag:
 * its owners touch it to send it home, the thieves can pick it up again,
 * and left alone it goes home on its own.
 */
export type FlagState = "home" | "carried" | "dropped";

export interface Flag {
  id: number;
  /** The team whose flag it is: it always wears their color. */
  owner: Team;
  /** The team whose base the flag belongs to right now. */
  team: Team;
  state: FlagState;
  x: number;
  y: number;
  z: number;
  carrier: number;
  /** Slot in the base ring while home. */
  slot: number;
  /** The base it sits in, or was taken from while carried or dropped. */
  base: number;
  /** Seconds left before a dropped flag goes home by itself. */
  timer: number;
  /** Ballistic toss velocity when passed by a flag carrier. */
  vx?: number;
  vy?: number;
  vz?: number;
  /** Player id who tossed this flag (-1 if dropped by knockout). */
  tossedBy?: number;
  /** Team of the passer, for teammate catch credit. */
  tossTeam?: Team;
  /** Remaining catch-window seconds for a Clutch Pass bonus. */
  tossT?: number;
}

export interface Firecracker {
  id: number;
  owner: number;
  team: Team;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  skidding: boolean;
  life: number;
  /** Dropped by a flyer: falls straight and bursts on landing. */
  bomb: boolean;
  /** A flyer's confetti: flies straight and fast, and stings instead of popping. */
  confetti?: boolean;
  /** Confetti the gun locked on with curves gently toward this player. */
  seek?: number;
  /** A paper missile chasing this player id; -1 for an ordinary shot. */
  homing?: number;
  /** A missile this player shook off with a barrel roll or loop: it never goes after them again. */
  dodged?: number;
  /** Direct damage dealt by special confetti slugs (Wolf SMG / Shotgun pellets). */
  damage?: number;
  /** Optional origin & max steering range for Conquest mini rocket tower missiles. */
  originX?: number;
  originZ?: number;
  maxRange?: number;
  /** Axolotl heal cluster bomb (0.5 blast dmg + splits into 3 heal pickups). */
  healCluster?: boolean;
  /** Visual style hint for special projectiles. */
  style?: "smg" | "pellet" | "shotgun" | "grenade" | "tower" | "minirocket" | "healbomb" | "tracer" | "jetmissile" | "sniper" | "heavy" | "net" | "groundmissile" | "bigshot" | "nuke" | "mortar" | "rigrocket" | "bomblet" | "rain" | "snowball";
  /** How wide it bursts, where that differs from one to the next (the Stealth Eagle's line of bombs). */
  reach?: number;
  /**
   * A Mammoth grenade: the id of the first grenade of its volley (a rival takes one hit a volley). A Big Rig Duck's
   * rocket and its bomblets: the rocket's own id, the same way.
   */
  volley?: number;
  /** One of a Tank Turtle turret's SALVO: it hits even a rival still flinching from the one before. */
  salvo?: boolean;
}

/** Orbiting mini fish companion summoned by Glide Fish (1 HP, fires homing 0.5-dmg mini rocket every 5s). */
export interface MiniFish {
  id: number;
  owner: number;
  team: Team;
  slot: number;
  hp: number;
  life: number;
  fireCd: number;
  angle: number;
  x: number;
  y: number;
  z: number;
}

/** Axolotl special Healing Flag: 16u radius, 1 heart/s to teammates inside, 2s shield then 3 hits to break, lasts 10s. */
export interface HealFlag {
  id: number;
  owner: number;
  team: Team;
  x: number;
  y: number;
  z: number;
  radius: number;
  life: number;
  shieldT: number;
  hitsLeft: number;
  healTick: number;
}

/** Gift-box-with-wrench heal pickup dropped by Axolotl's Heal Cluster Bomb (1 heart to teammates or Axolotl). */
export interface HealPickup {
  id: number;
  owner: number;
  team: Team;
  x: number;
  y: number;
  z: number;
  life: number;
}

/** A forward spawn point a medic planted; knocked out teammates can come back here. */
export interface RespawnFlag {
  id: number;
  team: Team;
  owner: number;
  x: number;
  z: number;
}

/** Conquest Control capture point (3 per map). */
export interface ControlFlag {
  id: number;
  name: string;
  x: number;
  z: number;
  owner: Team | -1;
  /** -1 = Team 1 owned, 0 = neutral, +1 = Team 0 owned. */
  progress: number;
  contested: boolean;
  /** Team whose start base is closest to this flag ("Flag One" = 0, North Flag = 1, Center = -1). */
  homeOf: Team | -1;
  /** Capture zone radius in meters (16m). */
  capRadius: number;
  /** Live [team0, team1] player counts currently inside this capture zone. */
  capCount: [number, number];
}

/** Conquest Control deployable Mini Rocket Tower (20s cd, max 1 per player, 36u homing range). */
export interface RocketTower {
  id: number;
  owner: number;
  team: Team;
  x: number;
  y: number;
  z: number;
  hp: number;
  fireCd: number;
  yaw: number;
}

/** Destructible building on Conquest maps (persists until match ends/resets). */
export interface Building {
  id: number;
  x: number;
  y: number;
  z: number;
  rot: number;
  w: number;
  d: number;
  h: number;
  hp: number;
  maxHp: number;
  state: "intact" | "damaged" | "destroyed";
}

/** Charred lightning crater that may reveal a collectible power-up. */
export interface Crater {
  id: number;
  x: number;
  y: number;
  z: number;
  r: number;
  item: ItemKind | null;
}

/** Horde mode runtime state. */
export interface HordeState {
  wave: number;
  maxWaves: number;
  teamSize: number;
  enemyCap: number;
  /** Enemies left to spawn in the current wave. */
  toSpawn: number;
  /** Active enemies currently on the field. */
  active: number;
  /** Spawn cadence cooldown. */
  spawnCd: number;
  /** Pause timer before the next wave begins. */
  breakT: number;
  /** Total enemies in current wave & defeated count. */
  waveTotal: number;
  waveDefeated: number;
}

/** Conquest Dominance 60s countdown state. */
export interface DominanceState {
  team: Team | -1;
  timer: number;
  /** Lead at the moment dominance triggered (or highest since); closing by 50+ cancels the timer. */
  peakLead: number;
}

export type SimEvent =
  | { kind: "throw"; x: number; y: number; z: number; player: number }
  | { kind: "spray"; x: number; y: number; z: number; player: number }
  | { kind: "netThrow"; x: number; y: number; z: number; player: number }
  | { kind: "netCatch"; x: number; y: number; z: number; player: number; by: number }
  | { kind: "sting"; x: number; y: number; z: number; player: number; by: number }
  | { kind: "bombReady"; player: number }
  | { kind: "overheat"; player: number }
  | { kind: "pop"; x: number; y: number; z: number; player: number; by: number }
  | { kind: "fizzle"; x: number; y: number; z: number }
  | { kind: "grab"; x: number; y: number; z: number; player: number }
  | { kind: "drop"; x: number; y: number; z: number; player: number }
  | { kind: "bank"; x: number; y: number; z: number; player: number; team: Team }
  | { kind: "return"; x: number; y: number; z: number; player: number; team: Team }
  | { kind: "jump"; player: number }
  | { kind: "hopBoost"; x: number; y: number; z: number; player: number; chain: number }
  /** A bomb (or, `small`, a grenade) going off; `reach` is how far it hits, when that isn't one of theirs. */
  | { kind: "boom"; x: number; y: number; z: number; player: number; small?: boolean; reach?: number; mini?: boolean }
  /** A Stealth Eagle (`player`) takes hold of a teammate (`target`), or they're set down, let go themselves, or fall with it. */
  | { kind: "lift"; x: number; y: number; z: number; player: number; target: number; how: "up" | "down" | "off" | "lost" }
  /** The Shark Carrier's deck gun goes off. */
  | { kind: "mortar"; x: number; y: number; z: number; player: number }
  /** A ship's jaws open for `target` (-1: nobody any more), and shut on `n` rivals (see bite.ts). */
  | { kind: "bite"; x: number; y: number; z: number; player: number; target: number }
  | { kind: "chomp"; x: number; y: number; z: number; player: number; n: number }
  /** Its aircraft (`craft` 1 the jets, 2 the helicopter) leave the deck, fly home, or are lost, from (x, y, z). */
  | { kind: "craft"; x: number; y: number; z: number; player: number; by: number; craft: number; how: "launch" | "home" | "lost" }
  /** Its ship, at anchor with the captain away flying, is hit: `hp` hearts left. */
  | { kind: "hull"; x: number; y: number; z: number; player: number; by: number; hp: number }
  | { kind: "dive"; x: number; z: number; player: number }
  /** A flyer's barrel roll (dir 1 right, -1 left) or loop. */
  /** A person's flyer lost whoever was chasing it: by a stunt (or flares), by boosting clear, or they gave up. */
  | { kind: "shake"; x: number; y: number; z: number; player: number; how: ShakeHow }
  | { kind: "stunt"; x: number; y: number; z: number; player: number; move: "roll" | "loop"; dir: number }
  | { kind: "surface"; x: number; z: number; player: number }
  | { kind: "splash"; x: number; z: number; player: number }
  | { kind: "item"; x: number; z: number; player: number; item: ItemKind; station: number }
  | { kind: "use"; x: number; y: number; z: number; player: number; item: ItemKind }
  /**
   * `player`'s shield or blade stops something at (x, y, z). For a Mammoth's blade, also: `dmg` the hearts it cost, `by`
   * whose shot it was, and `target` the teammate it would have hit (only when it was on its way to one in cover).
   */
  | { kind: "block"; x: number; y: number; z: number; player: number; dmg?: number; by?: number; target?: number }
  | { kind: "bladeBreak"; x: number; y: number; z: number; player: number }
  | { kind: "zap"; x: number; y: number; z: number; player: number; by: number }
  | { kind: "hit"; x: number; y: number; z: number; player: number; by: number; hp: number; dmg?: number; fromX?: number; fromZ?: number; veiled?: true }
  | { kind: "ko"; x: number; y: number; z: number; player: number; by: number }
  | { kind: "assist"; x: number; y: number; z: number; player: number; victim: number }
  /** `player` knocked out `n` rivals in a row (and `multi` in quick succession), worth `bonus` extra points. */
  | { kind: "streak"; x: number; y: number; z: number; player: number; n: number; multi: number; bonus: number }
  /** `by` ended `player`'s streak of `n`. */
  | { kind: "shutdown"; x: number; y: number; z: number; player: number; by: number; n: number }
  /** The Glide Fish fired its missiles. */
  | { kind: "missiles"; x: number; y: number; z: number; player: number; n: number }
  | { kind: "bash"; x: number; y: number; z: number; player: number }
  /** The Mech Frog swung its sword: `n` 0 and 1 across and back, 2 the start of the spin into its smash. */
  | { kind: "slash"; x: number; y: number; z: number; player: number; n: number }
  /** That smash came down. */
  | { kind: "smash"; x: number; y: number; z: number; player: number }
  /** The Mech Frog charged with its shield. */
  | { kind: "shieldBash"; x: number; y: number; z: number; player: number }
  /** The Mech Frog folded down into its frog form (`frog`), or stood back up. */
  | { kind: "morph"; x: number; y: number; z: number; player: number; frog: boolean }
  /** A pair of rounds from the Big Rig Duck's machine guns, from between their muzzles. */
  | { kind: "rigGun"; x: number; y: number; z: number; player: number }
  /** The Big Rig Duck lunges with its bash grill. */
  | { kind: "ram"; x: number; y: number; z: number; player: number }
  /** `by`'s grill hit `player` and knocked them over. */
  | { kind: "tip"; x: number; y: number; z: number; player: number; by: number }
  /** The Big Rig Duck's rocket goes up; comes apart on its way down; and one of its bomblets goes off. */
  | { kind: "rigRocket"; x: number; y: number; z: number; player: number }
  | { kind: "cluster"; x: number; y: number; z: number; player: number }
  | { kind: "bomblet"; x: number; y: number; z: number; player: number }
  /** The Big Rig Duck sounded its horn: `n` riders, itself among them, hit harder for a while. */
  | { kind: "rigHorn"; x: number; y: number; z: number; player: number; n: number }
  /** The Mammoth's grenade launcher fired. */
  | { kind: "grenade"; x: number; y: number; z: number; player: number; heading: number }
  | { kind: "shotgun"; x: number; y: number; z: number; player: number; heading: number }
  | { kind: "roar"; x: number; y: number; z: number; player: number }
  | { kind: "smg"; x: number; y: number; z: number; player: number }
  /** A round from the Jet Raven's minigun. */
  | { kind: "minigun"; x: number; y: number; z: number; player: number }
  /** A paired burst from the Apache Parrot's dual side machine guns. */
  | { kind: "dualMg"; x: number; y: number; z: number; player: number }
  /** The Apache Parrot launched a ground-attack missile. */
  | { kind: "groundMissile"; x: number; y: number; z: number; player: number }
  /** The Apache Parrot deployed flares and chaff countermeasures. */
  | { kind: "flares"; x: number; y: number; z: number; player: number }
  /** A round from the Night Bat's belly turret, from its muzzle. */
  | { kind: "belly"; x: number; y: number; z: number; player: number }
  /** The Night Bat's sniping gun fired round `n` of its count: 1, 2, 3, and 4 the big one. */
  | { kind: "snipe"; x: number; y: number; z: number; player: number; n: number }
  /** The Night Bat switched guns: `n` 0 to the belly turret, 1 to the sniping position. */
  | { kind: "gunSwap"; x: number; y: number; z: number; player: number; n: number }
  /** `player`'s bomber has the knockouts for a nuke; starts its climb to drop it; and the nuke goes off. */
  | { kind: "nukeReady"; player: number }
  | { kind: "nukeRun"; x: number; y: number; z: number; player: number }
  // The Stealth Eagle (see stealth.ts): its laser starts on a rival, loses them or lets go, and fires (at x, y, z; not
  // hit: they dodged it); the line it burns along the ground from (x, z) to (tx, tz); and Brings the Rain, along
  // heading h, with each bomb as it goes.
  | { kind: "laserLock"; player: number; target: number }
  | { kind: "laserDrop"; player: number; target: number }
  | { kind: "laser"; x: number; y: number; z: number; player: number; target: number; hit: boolean }
  | { kind: "laserLine"; x: number; z: number; tx: number; tz: number; player: number }
  | { kind: "rain"; x: number; y: number; z: number; player: number; h: number }
  | { kind: "rainDrop"; x: number; y: number; z: number; player: number; n: number }
  /** The Stealth Eagle's cloak comes on, or off. */
  | { kind: "cloak"; x: number; y: number; z: number; player: number; on: boolean }
  | { kind: "nuke"; x: number; y: number; z: number; player: number }
  /** The Jet Raven fired its missile, homing on `target` (-1: fired straight). */
  | { kind: "jetMissile"; x: number; y: number; z: number; player: number; target: number; salvo?: boolean }
  /** The Jet Raven's missile has locked on to `target`. */
  | { kind: "lockOn"; player: number; target: number }
  /** The Tank Turtle's sniper cannon fired, from its muzzle. */
  | { kind: "sniper"; x: number; y: number; z: number; player: number }
  /** A heavy round from the Tank Turtle's close-in gun, from its muzzle, at `target`. */
  | { kind: "closeGun"; x: number; y: number; z: number; player: number; target: number }
  /**
   * A round from the Dash Panther's pistols, from its muzzle along `yaw`: `hand` 1 the left, -1 the right, and whether
   * it's standing still with both out.
   */
  | { kind: "pistol"; x: number; y: number; z: number; player: number; hand: number; yaw: number; dual: boolean }
  /** Its pistols started loading again. */
  | { kind: "reload"; x: number; y: number; z: number; player: number }
  /** `by`'s sticky bomb went on `player`; and it went off. */
  | { kind: "stick"; x: number; y: number; z: number; player: number; by: number }
  | { kind: "stickBoom"; x: number; y: number; z: number; player: number; by: number }
  // The Sled Penguin (see sled.ts): its guns come up out of the hood; a pair of rounds from between their muzzles; the
  // penguin tucks down over the bars; and its snowball, thrown, bursting into a patch of ice, or lost in lava.
  | { kind: "sledOut"; x: number; y: number; z: number; player: number }
  | { kind: "sledGun"; x: number; y: number; z: number; player: number }
  | { kind: "sledTuck"; x: number; y: number; z: number; player: number }
  | { kind: "snowball"; x: number; y: number; z: number; player: number }
  | { kind: "ice"; x: number; y: number; z: number; player: number }
  | { kind: "iceMelt"; x: number; y: number; z: number; player: number }
  /** `player` comes onto ice: their own team's (off they go), or a rival's (their ride steps out). */
  | { kind: "iceRush"; x: number; y: number; z: number; player: number }
  | { kind: "iceSlip"; x: number; y: number; z: number; player: number }
  // The Patrol Python (see patrol.ts): it changes over to pursuit or back; a round out of its side guns (`side` 1 its
  // left); its grapple's arms start to come down; it has hold of `player`; they tug at the line, and come off it
  // (`broke`: they broke loose themselves).
  | { kind: "patrolMode"; x: number; y: number; z: number; player: number; pursuit: boolean }
  | { kind: "copShot"; x: number; y: number; z: number; player: number; side: number }
  | { kind: "grabReady"; x: number; y: number; z: number; player: number }
  | { kind: "grapple"; x: number; y: number; z: number; player: number; by: number }
  | { kind: "tug"; x: number; y: number; z: number; player: number }
  | { kind: "grappleEnd"; x: number; y: number; z: number; player: number; by: number; broke: boolean }
  /** It starts cruising, or stops; and `player` drives into `by`'s slipstream. */
  | { kind: "cruise"; x: number; y: number; z: number; player: number; on: boolean }
  | { kind: "draft"; x: number; y: number; z: number; player: number; by: number }
  /** It hides where it sits, or shows itself; and a hit on it while it's hidden. (Rivals hear of that one only: see room.ts.) */
  | { kind: "camo"; x: number; y: number; z: number; player: number; on: boolean }
  | { kind: "ripple"; x: number; y: number; z: number; player: number }
  /** `by`'s scanner has marked `player`. Only `by`'s team is told. */
  | { kind: "mark"; x: number; y: number; z: number; player: number; by: number }
  /** A strip of spikes goes down (or there's no ground for one), and `player` spins out on one of `by`'s. */
  | { kind: "spikes"; x: number; y: number; z: number; player: number }
  | { kind: "spikesNo"; player: number }
  | { kind: "spun"; x: number; y: number; z: number; player: number; by: number }
  /** `player` took one of `by`'s snowflakes: it healed them, or frosted them. */
  | { kind: "flake"; x: number; y: number; z: number; player: number; by: number; heals: boolean }
  /** A Tank Turtle laid a smoke screen. */
  | { kind: "smoke"; x: number; y: number; z: number; player: number }
  /** A Tank Turtle's anti-air turret rose (up) or folded away after its last missile. */
  /** The Tank Turtle's anti-air turret rose (up) or folded away (after its last missile, or a SALVO of all of them). */
  | { kind: "turret"; x: number; y: number; z: number; player: number; up: boolean; salvo?: boolean }
  | { kind: "respawn"; x: number; y: number; z: number; player: number }
  | { kind: "revive"; x: number; y: number; z: number; player: number; by: number }
  | { kind: "plant"; x: number; z: number; player: number; flag: number }
  | { kind: "unplant"; x: number; z: number; flag: number; by: number }
  | { kind: "towerPlant"; x: number; y: number; z: number; player: number; team: Team; tower: number }
  | { kind: "towerFire"; x: number; y: number; z: number; tower: number; team: Team }
  | { kind: "towerDestroy"; x: number; y: number; z: number; tower: number }
  | { kind: "buildingHit"; x: number; y: number; z: number; building: number; state: "intact" | "damaged" | "destroyed" }
  | { kind: "buildingDestroy"; x: number; y: number; z: number; building: number }
  | { kind: "flagCap"; flag: number; name: string; team: Team; x: number; y: number; z: number }
  | { kind: "wave"; wave: number; maxWaves: number }
  | { kind: "dominance"; team: Team | -1; active: boolean; timer: number }
  | { kind: "crater"; x: number; y: number; z: number; id: number; item: ItemKind | null }
  | { kind: "strike_warn"; x: number; z: number; t: number }
  | { kind: "strike"; x: number; y: number; z: number; craterItem?: ItemKind | null }
  | { kind: "escortSpawn"; x: number; y: number; z: number; player: number }
  | { kind: "escortFire"; x: number; y: number; z: number; player: number }
  | { kind: "escortDown"; x: number; y: number; z: number; owner: number; id: number }
  | { kind: "healBeam"; x: number; y: number; z: number; player: number; target: number }
  | { kind: "healFlagPlant"; x: number; y: number; z: number; player: number; team: Team; id: number }
  | { kind: "healFlagBreak"; x: number; y: number; z: number; id: number }
  | { kind: "healBombBoom"; x: number; y: number; z: number; player: number }
  | { kind: "healPickup"; x: number; y: number; z: number; player: number }
  | { kind: "crownSlay"; x: number; y: number; z: number; player: number; victim: number }
  | { kind: "revengePop"; x: number; y: number; z: number; player: number; victim: number }
  | { kind: "burn"; x: number; y: number; z: number; player: number }
  | { kind: "swap"; x: number; y: number; z: number; player: number; from: string; to: string }
  | { kind: "callout"; player: number; team: Team; kindTag: CalloutKind; text: string; x: number; z: number; ping?: boolean }
  | { kind: "carrierSprint"; x: number; y: number; z: number; player: number }
  | { kind: "flagToss"; x: number; y: number; z: number; player: number; target: number }
  | { kind: "flagPass"; x: number; y: number; z: number; passer: number; catcher: number; team: Team }
  | { kind: "hotZoneWarn"; x: number; z: number; kindTag: "crate" | "sector"; flagIdx: number; name?: string }
  | { kind: "hotZoneStart"; x: number; z: number; kindTag: "crate" | "sector"; flagIdx: number; name?: string }
  | { kind: "hotZoneClaim"; x: number; y: number; z: number; player: number; team: Team; kindTag: "crate" | "sector"; item?: ItemKind | null }
  | { kind: "clutch"; tag: "intercept" | "save" | "comeback"; x: number; y: number; z: number; player: number; team: Team }
  | { kind: "strykerSpawn"; x: number; y: number; z: number; team: Team }
  | { kind: "strykerDeploy"; x: number; y: number; z: number; team: Team; up: boolean }
  | { kind: "strykerSalvo"; x: number; y: number; z: number; team: Team; n: number }
  | { kind: "strykerMg"; x: number; y: number; z: number; team: Team }
  | { kind: "strykerHit"; x: number; y: number; z: number; hp: number; dmg: number; by: number }
  | { kind: "strykerFlip"; x: number; y: number; z: number; team: Team; by: number; flips: number }
  | { kind: "overtime" }
  | { kind: "end"; winner: Team | -1 };

export type StrykerPhase = "moving" | "deploying" | "scanning" | "firing" | "packing" | "flipping";

/** Cow-Piloted Stryker Juggernaut armored boss vehicle. */
export interface StrykerState {
  active: boolean;
  team: Team;
  /** How many times the Stryker has been defeated and flipped teams. */
  flips: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  hp: number;
  maxHp: number;
  phase: StrykerPhase;
  phaseT: number;
  /** 0 = stowed, 1 = hydraulic outriggers planted on the ground. */
  outriggerK: number;
  /** 0 = recessed in roof bay, 1 = dorsal missile launcher pod deployed & elevated. */
  launcherK: number;
  /** World yaw of the scanning missile pod / radar sweep. */
  scanYaw: number;
  /** World yaw & pitch of the close-range coaxial machine gun turret. */
  mgYaw: number;
  mgPitch: number;
  mgCd: number;
  salvoCd: number;
  /** Up to 3 enemies currently being scanned/locked onto. */
  lockIds: number[];
  /** Lock progress (seconds, 0..strykerLockTime) parallel to lockIds. */
  lockTs: number[];
  /** Queued target player IDs receiving staggered homing missiles during "firing". */
  fireQueue: number[];
  fireGapT: number;
  /** Target Conquest controlFlag id (-1 when roaming or in Horde). */
  goalFlag: number;
  /** Recent hit flash timer (seconds). */
  hitT: number;
  /** Time with no enemies in keep range before packing up. */
  noEnemyT: number;
  stuckT: number;
  lastX: number;
  lastZ: number;
}

/** Mid-match Hot-Zone Supply Drop (Capture Golden Crate or Conquest 2x Hot-Zone sector). */
export interface HotZoneState {
  active: boolean;
  /** Countdown seconds before drop/activation (4s warning). */
  warnT: number;
  /** Seconds remaining while active. */
  timer: number;
  /** Next match time (seconds) when a Hot-Zone triggers. */
  nextAt: number;
  kind: "crate" | "sector";
  x: number;
  z: number;
  /** Conquest controlFlag id when kind === "sector", else -1. */
  flagIdx: number;
}

export type QuickChatKind = "push" | "medic" | "defend" | "nice";

export interface SkirmishPocket {
  id: number;
  x: number;
  z: number;
  r: number;
}

export interface HumanPing {
  kind: QuickChatKind;
  x: number;
  z: number;
  t: number;
  team: Team;
  by: number;
}

export interface Base {
  id: number;
  team: Team;
  x: number;
  z: number;
  /** Each team's home base; gigantic maps add smaller outposts. */
  main: boolean;
}

/**
 * Capture: most flags stolen and brought home when the clock runs out.
 * Hoard: every flag sitting in your base earns points over time, and the
 * first team to HOARD_TARGET wins; stealing shifts who earns faster.
 */
export type Mode = "capture" | "hoard" | "playful" | "deathmatch" | "horde" | "conquest";
/** Every mode, in the order the match settings list them. */
export const MODES: readonly Mode[] = ["capture", "hoard", "playful", "deathmatch", "horde", "conquest"];
export const isMode = (v: unknown): v is Mode => MODES.includes(v as Mode);
export const HOARD_TARGET = 1000;
export const CONQUEST_TARGET = 1000;
/**
 * Team Deathmatch: no flags. Each rival your team knocks out is a point, and the team with more when the 10 minute
 * clock runs out wins (a tie goes to overtime, where the next knockout wins).
 */
export const DEATHMATCH_TIME = 600;
/**
 * Points per second each flag in your base earns in Hoard, for a match with
 * five flags a side. Maps with more flags pay less per flag, so the race to
 * 1000 takes about as long whatever the team size.
 */
export const HOARD_RATE = 1;

/** Lightning about to land. */
export interface Strike {
  x: number;
  z: number;
  /** Seconds until it lands. */
  t: number;
}

export interface HordeOptions {
  /** Total waves to survive (1–50). */
  maxWaves?: number;
  /** Defenders on Team 0 (4–32). */
  teamSize?: number;
  /** Max active enemies on the map (1–500). */
  enemyCap?: number;
}

export interface Match {
  mode: Mode;
  map: MapDef;
  world: WorldDef;
  /** Immutable baked heightfield + bridge overlay + unified swimmable-water grid. */
  field: TerrainField;
  /** Zero-allocation flat linked-list spatial grid for fast radius queries. */
  spatial: SpatialGrid;
  /** Canonical player id of the local human controlling this client (0 for solo/host). */
  localPlayerId: number;
  /** Active match weather (30% rain roll, storm, snow, etc.). */
  weather: WeatherState;
  /** Storm Spire's wind, in meters per second. */
  wind: [number, number];
  strikes: Strike[];
  nextStrike: number;
  strikeTeam: Team;
  /** Persistent lightning craters that can reveal power-ups. */
  craters: Crater[];
  /** Lines the Stealth Eagles' lasers have set burning on the ground. */
  burns: BurnLine[];
  /** The Sled Penguins' patches of ice, and the healing snowflakes lying about (see sled.ts). */
  ices: IcePatch[];
  flakes: Flake[];
  /** The Patrol Pythons' spike strips (see patrol.ts). They're numbered along with the snow. */
  spikes: SpikeStrip[];
  nextSnowId: number;
  nextCraterId: number;
  /** Carry a flag within this of your base center to bank it. */
  baseRadius: number;
  hoardRate: number;
  /** How keen CPUs are to throw; lower in big crowds. */
  aggro: number;
  /** CPU skill per team: your teammates, then the rivals. */
  skill: [Skill, Skill];
  difficulty: Difficulty;
  stations: Station[];
  /** Hoard & Conquest points with fractions; `scores` shows them rounded down. */
  points: [number, number];
  rng: RNG;
  /** Original seed used to create this match (for compact deterministic BotMind checkpointing). */
  seed: number;
  time: number;
  timeLeft: number;
  over: boolean;
  players: Player[];
  flags: Flag[];
  /** One flag a side means one big flag each, standing in the middle of its base. */
  flagsPerTeam: number;
  fires: Firecracker[];
  /** Main bases first (index = team), then any outposts. */
  bases: Base[];
  respawns: RespawnFlag[];
  nextRespawnId: number;
  /** Conquest Control capture points (5 since v1.1). */
  controlFlags: ControlFlag[];
  /** Conquest Control Mini Rocket Towers. */
  towers: RocketTower[];
  nextTowerId: number;
  /** Glide Fish orbiting mini-fish escorts. */
  miniFish: MiniFish[];
  nextMiniFishId: number;
  /** Axolotl special 16-unit Healing Flags. */
  healFlags: HealFlag[];
  nextHealFlagId: number;
  /** Axolotl Heal Cluster Bomb gift-box-with-wrench pickups. */
  healPickups: HealPickup[];
  nextHealPickupId: number;
  /** Destructible buildings (persists destroyed state until match ends). */
  buildings: Building[];
  /** Conquest Dominance timer state. */
  dominance: DominanceState;
  /** Mid-match Hot-Zone Supply Drop / 2x Conquest Hot-Zone sector state. */
  hotZone: HotZoneState;
  /** Horde wave state (only in Horde mode). */
  horde: HordeState | null;
  /** Cow-Piloted Stryker Juggernaut Boss (Conquest winning team / Horde boss waves). */
  stryker: StrykerState | null;
  /** Current kill leader wearing the floating 3D crown (-1 for none). */
  crownHolder: number;
  /** Private per-player Rival Nemesis tracker (cleared on Revenge Pop or match end/reset). */
  nemesis: NemesisState;
  /** True while an enemy homing missile is locked onto player 0. */
  missileLock: boolean;
  /** This step's smoke screens, as x, z pairs (rebuilt each step from the players' smokeT/smokeX/smokeZ). */
  smokes: number[];
  /** World-space angle toward the closest locked missile chasing player 0. */
  missileLockAngle: number;
  /** A sticky bomb and the local player: 0 none, 1 a rival's motorcycle is getting one onto them, 2 it's on. Or 3: a Patrol Python's grapple is coming for them. */
  bombLock: 0 | 1 | 2 | 3;
  /** Which way (radians in world space) that motorcycle, or that python, is. */
  bombLockAngle: number;
  /** Players in this step's order, and the reversed list it alternates with. */
  turn: Player[];
  turnBack: Player[];
  scores: [number, number];
  events: SimEvent[];
  nextFireId: number;
  /** Seconds until each team's CPUs share out jobs again. */
  planCd: [number, number];
  /** Pre-baked tiered bot skill profiles per team (zero per-step allocations). */
  tierSkills: [Record<BotSkillTier, Skill>, Record<BotSkillTier, Skill>];
  /** Dynamically generated map skirmish pockets so squads roam & clash sporadically across sectors. */
  pockets: SkirmishPocket[];
  /** Global cooldown between bot quick-chat callouts so comms feel lively, never spammy. */
  calloutCd: number;
  /** Active quick-chat tactical ping sent by the human player that nearby AI teammates react to. */
  humanPing: HumanPing | null;
  /** Tied at the buzzer: play on until the next capture, or until overtime runs out. */
  overtime: boolean;
  /** Each team's game plan and way of moving this match. */
  brains: [TeamBrain, TeamBrain];
}

export interface MatchOptions {
  seed: number;
  humanAnimal: string;
  perTeam: number;
  duration: number;
  flagsPerTeam: number;
  mode?: Mode;
  /** Defaults to the map made for this many animals a side. */
  map?: MapDef;
  /** The human plays a medic. */
  humanMedic?: boolean;
  /** Sets the rival team's CPUs; teammates play Medium. Defaults to Medium. */
  difficulty?: Difficulty;
  /** Which world; defaults to Home Isle. */
  world?: string;
  /** Plans the teams opened with last match; neither team opens with them again. */
  avoidPlans?: readonly string[];
  /**
   * Online: more real players besides player 0, each in its team's slot (slot 0 of team 0 is player 0). They are not
   * CPUs; `step` asks for their input. Their rivals in the same slot still get a CPU animal.
   */
  seats?: ReadonlyArray<{ team: Team; slot: number; animal: string; medic?: boolean }>;
  /** Online: both teams' CPUs play at the chosen difficulty, since real players are on both sides. */
  evenBots?: boolean;
  /** Kill-leader crown carried over from the previous round. */
  initialCrownHolder?: number;
  /** Horde mode configuration (1–50 waves, 4–32 defenders, 1–500 enemy cap). */
  horde?: HordeOptions;
  /** Canonical player id controlled locally (defaults to 0). */
  localPlayerId?: number;
}

/** The match's ground, or its sea where that's higher: where an animal rests at (x, z). */
function surfaceHeight(m: Pick<Match, "field">, x: number, z: number): number {
  return Math.max(groundHeight(x, z), m.field.level);
}

/** Whether the match's sea (or its lava) covers (x, z) now. */
function isWater(m: Pick<Match, "field">, x: number, z: number): boolean {
  return groundHeight(x, z) <= m.field.level;
}

/** Whether (x, z) is dry now and at every tide to come. */
function staysDry(m: Pick<Match, "field">, x: number, z: number): boolean {
  return groundHeight(x, z) > (m.field.tide ? m.field.tide.high : m.field.level);
}

function isLava(m: Pick<Match, "field">, x: number, z: number): boolean {
  return m.field.lava && isWater(m, x, z);
}

/**
 * The number a CPU goes by where teammates have to choose differently: its own, or with a tide its place in its team, so
 * that riders in the same place on both teams choose alike. (By their own numbers the teams differ a little: the north's
 * start in the middle of the count.)
 */
function placeOf(m: Match, p: Player): number {
  return m.field.tide ? p.id % (m.players.length / 2) : p.id;
}

function waveTargetSize(wave: number, teamSize: number, cap: number): number {
  const raw = Math.round(teamSize * 1.4 + wave * (1.8 + teamSize * 0.22));
  return clamp(raw, Math.max(4, Math.min(cap, teamSize)), Math.min(cap * 2, 500));
}

function updateCrownHolder(m: Match): void {
  let bestId = -1;
  let bestKos = 0;
  for (const p of m.players) {
    if (p.kos > bestKos) {
      bestKos = p.kos;
      bestId = p.id;
    }
  }
  if (bestId >= 0) m.crownHolder = bestId;
}

export function createMatch(opts: MatchOptions): Match {
  const rng = mulberry32(opts.seed);
  const mode: Mode = opts.mode ?? "capture";
  const world = worldById(opts.world ?? (mode === "conquest" ? "timberlands" : "home"));
  const hordeTeamSize = mode === "horde" ? clamp(Math.round(opts.horde?.teamSize ?? opts.perTeam), 4, 32) : opts.perTeam;
  const hordeEnemyCap = mode === "horde" ? clamp(Math.round(opts.horde?.enemyCap ?? 40), 1, 500) : 0;
  const hordeMaxWaves = mode === "horde" ? clamp(Math.round(opts.horde?.maxWaves ?? 10), 1, 50) : 0;
  // Horde is sized by its defenders only (v1.1); the enemy cap no longer picks a bigger island.
  const map = opts.map ?? presetFor(mode, mode === "horde" ? hordeTeamSize : opts.perTeam);
  setWorld(world);
  setMap(map);
  // The match's own sea, on a map with a tide: where its clock puts it (see tide.ts). It starts at low tide.
  let made: Match | null = null;
  const field = matchField(getTerrainField(world, map), world.tide, () => (made ? made.time : 0));
  const weather = getWeatherForMatch(world, mulberry32((opts.seed ^ 0x9e3779b9) >>> 0));
  // Playful mode plays for one flag a side; Team Deathmatch and Conquest use none (Conquest uses 5 control points).
  // Horde mode uses 1 defended flag for Team 0 only.
  const flagsPerTeam =
    mode === "deathmatch" || mode === "conquest"
      ? 0
      : mode === "playful" || mode === "horde"
        ? 1
        : opts.flagsPerTeam;
  // Horde (v1.1): the defenders' base and flag stand in the middle of the island so the waves can
  // close in from a ring all around it; the horde banks a stolen flag at the north base. No outposts.
  const bases: Base[] =
    mode === "horde"
      ? [
          { id: 0, team: 0, x: 0, z: 0, main: true },
          { id: 1, team: 1, x: 0, z: -BASE_Z, main: true },
        ]
      : [
          { id: 0, team: 0, x: 0, z: BASE_Z, main: true },
          { id: 1, team: 1, x: 0, z: -BASE_Z, main: true },
          ...outposts().map(([x, z, team], i) => ({ id: 2 + i, team, x, z, main: false })),
        ];
  const controlFlags: ControlFlag[] =
    mode === "conquest"
      ? conquestFlagSpots().map((sp, i) => ({
          id: i,
          name: sp.name,
          x: sp.x,
          z: sp.z,
          owner: i === 0 ? 0 : i === 2 ? 1 : -1,
          progress: i === 0 ? 1 : i === 2 ? -1 : 0,
          contested: false,
          homeOf: i === 0 ? 0 : i === 2 ? 1 : -1,
          capRadius: CONQUEST_CAP_RADIUS,
          capCount: [0, 0],
        }))
      : [];
  const buildings: Building[] = worldBuildingSpots().map((b, id) => ({
    id,
    x: b.x,
    y: surfaceHeight({ field }, b.x, b.z),
    z: b.z,
    w: b.w,
    d: b.d,
    h: b.h,
    rot: b.rot,
    hp: b.maxHp,
    maxHp: b.maxHp,
    state: "intact",
  }));

  const players: Player[] = [];
  const humanAnimal = allowedPick(opts.humanAnimal, world.id);
  const count0 = mode === "horde" ? hordeTeamSize : opts.perTeam;
  const count1 = mode === "horde" ? hordeEnemyCap : opts.perTeam;
  // Slots people picked: yours in slot 0 (your rival rides it too, except against the Horde), then online seats.
  const fixed0 = new Map<number, string>([[0, humanAnimal]]);
  const fixed1 = new Map<number, string>(mode === "horde" ? [] : [[0, humanAnimal]]);
  for (const s of opts.seats ?? []) if (!(s.team === 0 && s.slot === 0)) (s.team === 0 ? fixed0 : fixed1).set(s.slot, allowedPick(s.animal, world.id));
  const sameSeats = fixed0.size === fixed1.size && [...fixed0].every(([k, v]) => fixed1.get(k) === v);
  const every = healerEvery(mode);
  const picks0 = teamLineup(rng, world.id, count0, fixed0, every);
  const picks1 =
    mode === "horde" ? teamLineup(rng, world.id, count1, fixed1, 0) : sameSeats && count1 === count0 ? picks0 : teamLineup(rng, world.id, count1, fixed1, every);

  for (let team = 0 as Team; team <= 1; team = (team + 1) as Team) {
    const count = team === 0 ? count0 : count1;
    const picks = team === 0 ? picks0 : picks1;
    /** The next turn of this team's starting spiral (skipping turns that land in water). */
    let turn = 0;
    for (let i = 0; i < count; i++) {
      const seat = opts.seats?.find((s) => s.team === team && s.slot === i && !(team === 0 && i === 0));
      const human = (team === 0 && i === 0) || !!seat;
      const def = ANIMALS[picks[i]] ?? ANIMALS.lion;
      // Teams start spread out round their base (see startSpot), not bunched on the pad.
      // In Conquest, spread starting squads across home flag, center base, and opposite flank.
      const b = bases[team];
      const a = i * 2.39996;
      const r = tune.startRing + tune.startGap * Math.sqrt(Math.min(i, 64));
      const flip = team === 0 ? 1 : -1;
      let [x, z] = startSpot(b, i, map.baseRadius, flip);
      if (mode !== "conquest") {
        for (let tries = 0; tries < 48; tries++, turn++) {
          const [tx, tz] = startSpot(b, turn, map.baseRadius, flip);
          if (isWater({ field }, tx, tz) || Math.abs(tx) > WORLD_HALF_X - 6 || Math.abs(tz) > WORLD_HALF_Z - 6) continue;
          // Stay in your own homeland (Horde's base stands in the middle, on no homeland).
          if (mode !== "horde" && landOf(tz) !== team) continue;
          x = tx;
          z = tz;
          turn++;
          break;
        }
      }
      const isMedicBot = isMedicAnimal(def.id) && !(mode === "horde" && team === 1);
      const mod10 = i % 10;
      const cRole: Player["conquestRole"] = isMedicBot
        ? "medic"
        : mod10 < 3
          ? "defender"
          : mod10 < 8
            ? "pusher"
            : "flanker";
      if (mode === "conquest" && controlFlags.length >= 3) {
        const nearFlag = team === 0 ? controlFlags[0] : controlFlags[2];
        // (With a tide the two teams start as each other's exact mirror image.)
        const turned = world.tide ? flip : 1;
        if (i === 0) {
          // Player 0 starts right beside Flag One (and mirrored rival beside North Flag)
          x = nearFlag.x + 10 * flip;
          z = nearFlag.z + 18 * flip;
        } else if (cRole === "defender") {
          const ang = (i * 2.39996) % (Math.PI * 2);
          const rad = 12 + (i % 5) * 5.5;
          x = nearFlag.x + Math.cos(ang) * rad * turned;
          z = nearFlag.z + Math.sin(ang) * rad * turned;
        } else if (cRole === "flanker") {
          // Flankers stage on the opposite wing so battles open wide immediately
          const flankX = -nearFlag.x * (0.65 + (i % 3) * 0.14);
          const flankZ = b.z * 0.45 + nearFlag.z * 0.55 + Math.sin(a) * 16 * turned;
          x = flankX + Math.cos(a) * 22 * turned;
          z = flankZ + Math.sin(a * 0.5) * 8 * turned;
        } else {
          // Pushers & medics fan out from Flag One across Home Base toward the center & east roads
          const t = ((i % 9) / 8) * 1.15 - 0.15;
          const bx = nearFlag.x * (1 - t) + (-nearFlag.x * 0.45) * t;
          const bz = nearFlag.z * 0.55 + b.z * 0.45;
          x = bx + Math.cos(a) * Math.min(r, 30) * flip;
          z = bz + Math.sin(a) * Math.min(r, 22) * flip;
        }
        // Keep dry if an outer flank jitter landed on a pond
        if (isWater({ field }, x, z)) {
          x = nearFlag.x + Math.cos(a) * 12 * turned;
          z = nearFlag.z + Math.sin(a) * 12 * turned;
        }
      }
      x = clamp(x, 4 - WORLD_HALF_X, WORLD_HALF_X - 4);
      z = clamp(z, 4 - WORLD_HALF_Z, WORLD_HALF_Z - 4);
      const heading = mode === "conquest" ? Math.atan2(-x, -z) : Math.atan2(-b.x, -b.z);
      const p = makePlayer(field, players.length, team, def, !human, x, z, heading);
      p.mind = createBotMind(opts.seed, p.id, def.style, i, team);
      // v1.0 rule: Axolotl is the ONLY medic in the game.
      p.medic = isMedicAnimal(def.id) && !(mode === "horde" && team === 1);
      p.role = p.medic ? "medic" : def.style === "guardian" ? "defend" : "attack";
      if (mode === "conquest") {
        p.conquestRole = p.medic ? "medic" : cRole;
        p.lane = (Math.floor(i / 3) % 3) - 1;
      }
      if (mode === "horde") {
        if (team === 0) {
          p.maxHp = heartsFor(def, tune.hordePlayerHp);
          p.hp = p.maxHp;
        } else {
          // Horde enemies start parked until spawned by the wave director.
          p.out = 99999;
          p.stun = 99999;
          p.medic = false;
        }
      }
      players.push(p);
    }
    if (team === 1) break;
  }

  const flags: Flag[] = [];
  const flagTeams: Team[] = mode === "horde" ? [0] : [0, 1];
  for (const team of flagTeams) {
    const own = bases.filter((b) => b.team === team);
    const atMain = own.length > 1 ? Math.ceil(flagsPerTeam / 2) : flagsPerTeam;
    const used = new Map<number, number>();
    for (let i = 0; i < flagsPerTeam; i++) {
      const b = i < atMain ? own[0] : own[1 + ((i - atMain) % (own.length - 1))];
      const slot = used.get(b.id) ?? 0;
      used.set(b.id, slot + 1);
      const [x, z] = homeSpot(b, slot, map.baseRadius, flagsPerTeam);
      flags.push({ id: flags.length, owner: team, team, state: "home", x, y: surfaceHeight({ field }, x, z), z, carrier: -1, slot, base: b.id, timer: 0 });
    }
  }
  for (const p of players) p.weave = rng() * Math.PI * 2;
  const avoid = opts.avoidPlans ?? [];
  const level = { behind: 0, late: 0, tactics: 0 };
  const plan0 = pickPlan(rng, level, avoid);
  const plan1 = pickPlan(rng, level, [...avoid, plan0]);
  const brains: [TeamBrain, TeamBrain] = [newBrain(rng, plan0, 0), newBrain(rng, plan1, 0)];
  const allSpots = map.gigantic ? [...STATION_SPOTS, ...GIGANTIC_STATION_SPOTS] : STATION_SPOTS;
  // Horde's defended base sits on the center station spot, so that one station moves out of the way.
  const spots = mode === "horde" ? allSpots.filter(([u, v]) => u !== 0 || v !== 0) : allSpots;
  const stations: Station[] = spots.map(([u, v], id) => {
    const [x, z] = fromLayout(u, v);
    return { id, x, z, cd: 0 };
  });

  const horde: HordeState | null =
    mode === "horde"
      ? (() => {
          const wt = waveTargetSize(1, hordeTeamSize, hordeEnemyCap);
          return {
            wave: 1,
            maxWaves: hordeMaxWaves,
            teamSize: hordeTeamSize,
            enemyCap: hordeEnemyCap,
            waveTotal: wt,
            toSpawn: wt,
            waveDefeated: 0,
            active: 0,
            spawnCd: 0.4 + tune.hordeFirstDelay,
            breakT: 0,
          };
        })()
      : null;

  const initialCrown =
    opts.initialCrownHolder !== undefined && opts.initialCrownHolder >= 0 && opts.initialCrownHolder < players.length
      ? opts.initialCrownHolder
      : -1;

  assignUniqueHandles(opts.seed, players);
  const spatial = new SpatialGrid(field.halfX, field.halfZ, Math.max(64, players.length));
  const teamSkill: [Skill, Skill] = opts.evenBots
    ? [rivalSkill(opts.difficulty ?? "medium", opts.perTeam), rivalSkill(opts.difficulty ?? "medium", opts.perTeam)]
    : [TEAMMATE, rivalSkill(opts.difficulty ?? "medium", opts.perTeam)];
  const makeTierMap = (base: Skill): Record<BotSkillTier, Skill> => ({
    ace: applyTierToSkill(base, "ace"),
    veteran: applyTierToSkill(base, "veteran"),
    casual: applyTierToSkill(base, "casual"),
    rookie: applyTierToSkill(base, "rookie"),
  });
  const tierSkills: [Record<BotSkillTier, Skill>, Record<BotSkillTier, Skill>] = [
    makeTierMap(teamSkill[0]),
    makeTierMap(teamSkill[1]),
  ];
  const pockets = buildSkirmishPockets(field, stations, buildings, mode);

  const match: Match = {
    rng,
    seed: opts.seed,
    map,
    world,
    field,
    spatial,
    localPlayerId: opts.localPlayerId ?? 0,
    weather,
    wind: [0, 0],
    strikes: [],
    nextStrike: 7,
    strikeTeam: 0,
    craters: [],
    burns: [],
    ices: [],
    flakes: [],
    spikes: [],
    nextSnowId: 0,
    nextCraterId: 0,
    baseRadius: map.baseRadius,
    hoardRate: (HOARD_RATE * 5) / Math.max(1, flagsPerTeam),
    aggro: Math.min(1, Math.sqrt(8 / Math.max(1, opts.perTeam))),
    skill: teamSkill,
    tierSkills,
    pockets,
    calloutCd: 3.5,
    humanPing: null,
    difficulty: opts.difficulty ?? "medium",
    stations,
    time: 0,
    mode,
    points: [0, 0],
    timeLeft: mode === "horde" ? Math.max(opts.duration, 1800) : mode === "conquest" ? Math.max(opts.duration, 900) : opts.duration,
    over: false,
    players,
    flags,
    flagsPerTeam,
    controlFlags,
    towers: [],
    nextTowerId: 0,
    miniFish: [],
    nextMiniFishId: 0,
    healFlags: [],
    nextHealFlagId: 0,
    healPickups: [],
    nextHealPickupId: 0,
    buildings,
    dominance: { team: -1, timer: 0, peakLead: 0 },
    hotZone: {
      active: false,
      warnT: 0,
      timer: 0,
      nextAt: 25,
      kind: mode === "conquest" ? "sector" : "crate",
      x: 0,
      z: 0,
      flagIdx: -1,
    },
    horde,
    stryker: null,
    crownHolder: initialCrown,
    nemesis: createNemesisState(),
    missileLock: false,
    smokes: [],
    missileLockAngle: 0,
    bombLock: 0,
    bombLockAngle: 0,
    fires: [],
    bases,
    respawns: [],
    nextRespawnId: 0,
    turn: [],
    turnBack: [...players].reverse(),
    scores: [0, 0],
    events: [],
    nextFireId: 0,
    planCd: [0, 0],
    overtime: false,
    brains,
  };
  made = match;
  // A carrier starts out at sea, off a flank of its own half (yours and your rival's across from each other).
  const ships: [number, number] = [0, 0];
  for (const p of players) {
    if (!p.def.ship || p.out > 0) continue;
    const [sx, sz] = homeWaters(match, p.team, ships[p.team]++ % 2 === 0 ? 1 : -1);
    floatShip(match, p, sx, sz);
  }
  return match;
}

/** Build spread-out battlefield skirmish pockets across flanks, ridges, bridges, stations, and buildings. */
function buildSkirmishPockets(
  field: TerrainField,
  stations: readonly Station[],
  buildings: readonly Building[],
  mode: Mode,
): SkirmishPocket[] {
  const out: SkirmishPocket[] = [];
  const hx = field.halfX;
  const hz = field.halfZ;
  const addPocket = (x: number, z: number, r: number) => {
    const cx = clamp(x, 12 - hx, hx - 12);
    const cz = clamp(z, 12 - hz, hz - 12);
    // Keep roaming skirmish pockets out in the battlefield & outer flanks, not back inside home spawn zones
    if (Math.abs(cz) > hz * 0.56) return;
    if (field.lava && field.isWater(cx, cz)) return;
    if (out.some((p) => Math.hypot(p.x - cx, p.z - cz) < Math.min(hx, hz) * 0.24)) return;
    out.push({ id: out.length, x: cx, z: cz, r });
  };
  // Outer wings, mid-flanks, and back-sector corners so fights erupt across the whole island
  const rx = hx * 0.66;
  const rz = hz * 0.44;
  const ring: Array<[number, number]> = [
    [-rx, 0],
    [rx, 0],
    [-rx * 0.92, -rz],
    [rx * 0.92, -rz],
    [-rx * 0.92, rz],
    [rx * 0.92, rz],
    [-hx * 0.34, -hz * 0.22],
    [hx * 0.34, hz * 0.22],
    [hx * 0.34, -hz * 0.22],
    [-hx * 0.34, hz * 0.22],
  ];
  for (const [x, z] of ring) addPocket(x, z, mode === "conquest" ? 18 : 11);
  // Add distinct station & hamlet outskirts as additional roaming pockets
  for (let i = 0; i < stations.length && out.length < 14; i += 2) {
    addPocket(stations[i].x, stations[i].z, 10);
  }
  for (let i = 0; i < buildings.length && out.length < 16; i += 3) {
    addPocket(buildings[i].x, buildings[i].z, 14);
  }
  if (!out.length) out.push({ id: 0, x: 0, z: 0, r: 12 });
  return out;
}

/** Rate-limited contextual bot callout emitter (uses private bot PRNG so match RNG stays untouched). */
function tryBotCallout(
  m: Match,
  p: Player,
  kind: CalloutKind,
  detail?: string,
  ping = false,
  priority = 1,
): boolean {
  if (!p.cpu || m.calloutCd > 0 || p.mind.calloutCd > 0) return false;
  if (m.mode === "horde" && p.team === 1) return false;
  const me = m.players[m.localPlayerId];
  const sameTeam = !me || p.team === me.team;
  // Prioritize teammates and nearby fighters so comms feel relevant to the player's match
  const dist = me ? Math.hypot(p.x - me.x, p.z - me.z) : 0;
  const relevance = (sameTeam ? 1 : 0.32) * (dist < 60 ? 1.2 : 0.65) * priority;
  const chance = clamp(0.18 * p.mind.chattiness * relevance, 0.04, 0.92);
  if (mindRand(p.mind) > chance) return false;
  const text = pickBotCallout(p.mind, kind, detail);
  m.events.push({ kind: "callout", player: p.id, team: p.team, kindTag: kind, text, x: p.x, z: p.z, ping: ping && sameTeam });
  p.mind.calloutCd = 18 + mindRand(p.mind) * 16;
  m.calloutCd = 5.2 + mindRand(p.mind) * 4.2;
  return true;
}

/**
 * Send a quick-chat ping from the local human player (`Push!`, `Need Medic!`, `Defend!`, `Nice!`).
 * Emits the player's callout and triggers nearby AI teammates to react and confirm.
 */
export function sendHumanQuickChat(m: Match, kind: QuickChatKind): void {
  const me = m.players[m.localPlayerId];
  if (!me || m.over) return;
  const labels: Record<QuickChatKind, string> = {
    push: "Push up!",
    medic: "Need a medic!",
    defend: "Defend here!",
    nice: "Nice play!",
  };
  const tagMap: Record<QuickChatKind, CalloutKind> = {
    push: "push",
    medic: "medic_need",
    defend: "defend",
    nice: "nice",
  };
  m.events.push({
    kind: "callout",
    player: me.id,
    team: me.team,
    kindTag: tagMap[kind],
    text: labels[kind],
    x: me.x,
    z: me.z,
    ping: kind !== "nice",
  });
  if (kind !== "nice") {
    m.humanPing = { kind, x: me.x, z: me.z, t: 9.0, team: me.team, by: me.id };
  }
  // Pick 1 nearby living teammate to acknowledge and respond cleanly
  let responder: Player | undefined;
  let bestD = kind === "medic" ? 90 : 62;
  for (const ally of m.players) {
    if (!ally.cpu || ally.team !== me.team || ally.id === me.id || ally.out > 0) continue;
    if (kind === "medic" && !ally.medic) continue;
    const d = Math.hypot(ally.x - me.x, ally.z - me.z);
    if (d < bestD) {
      bestD = d;
      responder = ally;
    }
  }
  if (responder) {
    const replyKind: CalloutKind = kind === "medic" ? "medic_omw" : kind === "nice" ? "nice" : "ack";
    const text = pickBotCallout(responder.mind, replyKind);
    m.events.push({
      kind: "callout",
      player: responder.id,
      team: responder.team,
      kindTag: replyKind,
      text,
      x: responder.x,
      z: responder.z,
      ping: kind === "medic",
    });
    responder.mind.calloutCd = 12;
    m.calloutCd = Math.max(m.calloutCd, 4.5);
    responder.thinkCd = 0;
  }
}

function makePlayer(field: TerrainField, id: number, team: Team, def: AnimalDef, cpu: boolean, x: number, z: number, heading: number): Player {
  return {
    id,
    team,
    def,
    cpu,
    x,
    y: surfaceHeight({ field }, x, z),
    z,
    heading,
    speed: 0,
    vy: 0,
    kx: 0,
    kz: 0,
    onSurface: true,
    medium: isWater({ field }, x, z) ? "water" : "land",
    floatLeft: def.floatTime,
    jumpWasHeld: false,
    stun: 0,
    netT: 0,
    tipT: 0,
    throwCd: 0,
    grabCd: 0,
    carrying: -1,
    score: 0,
    diving: false,
    breath: tune.diveBreath,
    diveCd: 0,
    item: null,
    shieldT: 0,
    starT: 0,
    turboT: 0,
    itemHeld: 0,
    hp: heartsFor(def, tune.maxHits),
    maxHp: heartsFor(def, tune.maxHits),
    healCd: 0,
    out: 0,
    medic: false,
    medicCd: 0,
    role: "attack",
    job: "raid",
    jobTarget: -1,
    lane: 0,
    stuckT: 0,
    lastX: x,
    lastZ: z,
    unstickT: 0,
    unstickX: 0,
    unstickZ: 0,
    goalTag: "",
    dodgeT: 0,
    dodgeX: 0,
    dodgeZ: 0,
    dodgeJump: 0,
    dodgeCd: 0,
    thinkCd: 0,
    goalX: x,
    goalZ: z,
    sx: 0,
    sz: 0,
    burnCd: 0,
    evadeAt: -99,
    climbWay: 0,
    laserPlan: 0,
    quietT: 0,
    showT: 0,
    cloakWant: 0,
    liftBy: -1,
    liftSeat: 0,
    liftT: 0,
    liftCd: 0,
    liftAsk: 0,
    rushT: 0,
    chillT: 0,
    slipT: 0,
    icy: 0,
    gunsT: 0,
    gunsTap: false,
    flakeT: 0,
    pursuit: false,
    cruiseOn: false,
    stillT: 0,
    spikeCd: 0,
    scanCd: 0,
    hookOn: -1,
    beatT: 0,
    draftT: 0,
    hookBy: -1,
    hookT: 0,
    spunT: -COP.spinRest,
    markT: 0,
    wits: 0,
    bombCd: 0,
    streak: 0,
    bestStreak: 0,
    multi: 0,
    kos: 0,
    assists: 0,
    outs: 0,
    multiT: -99,
    heat: 0,
    overheat: 0,
    gunCd: 0,
    firing: false,
    stings: 0,
    stingT: 0,
    runFor: "",
    runOn: false,
    runX: x,
    runZ: z,
    run2X: x,
    run2Z: z,
    runStage: 0,
    approach: 0,
    decoy: false,
    weave: 0,
    pressed: false,
    foe: -1,
    sepX: 0,
    sepZ: 0,
    damageLog: [],
    hopWindowT: 0,
    hopChain: 0,
    hopBoostT: 0,
    specialCd: 0,
    hornCd: 0,
    buffT: 0,
    bashT: 0,
    leaping: false,
    morphT: 0,
    swings: 0,
    swingT: 0,
    smashT: 0,
    clipA: MOTO.clip,
    clipB: MOTO.clip,
    reloadT: 0,
    gunIdle: 0,
    stickyT: 0,
    stickyBy: -1,
    smgBurst: 0,
    smgTick: 0,
    celebrateT: 0,
    towerCd: 0,
    downed: false,
    reviveT: 0,
    reviver: -1,
    killedBy: -1,
    conquestRole: "pusher",
    spawnTarget: -1,
    nextAnimal: "",
    coyoteT: 0,
    combo: 0,
    comboT: 0,
    carrierSprintT: 0,
    carrierSprintCd: 0,
    glideDiveT: 0,
    alt: cruiseOf(def, tune.flyHeight),
    swoopT: 0,
    rollT: 0,
    rollDir: 1,
    rollCd: 0,
    offId: -1,
    offT: 0,
    chaseT: 0,
    engageT: 0,
    engageId: -1,
    tailAlt: tune.flyHeight,
    loopT: 0,
    loopCd: 0,
    boostFuel: tune.boostTime,
    boostOn: false,
    boostDry: false,
    bladeHp: wallHp(def),
    bladeOn: false,
    guardOn: false,
    bladeBroken: false,
    bladeMendT: 0,
    coverBy: -1,
    coverStay: 0,
    coverRest: 0,
    coverGoT: 0,
    coverGoId: -1,
    coverSafeT: 0,
    coverSafeCd: 0,
    coverAskT: 0,
    tankT: 0,
    tankFor: 0,
    tankRest: 0,
    tankCall: -1,
    grenadeHitBy: -1,
    grenadeMag: -1,
    reversing: false,
    crownBuffT: 0,
    revengeBuffT: 0,
    healTarget: -1,
    healTick: 0,
    diveWasHeld: false,
    lockTarget: -1,
    lockT: 0,
    lockHoldT: 0,
    scopeT: 0,
    snipeQueued: false,
    aimPitch: 0,
    smokeT: 0,
    smokeX: 0,
    smokeZ: 0,
    flareT: 0,
    rocketShots: def.special === "groundmissile" ? tune.groundMissileShots : 0,
    gunMode: 0,
    snipeN: 0,
    tiltT: 0,
    nukeKills: 0,
    nukeT: 0,
    aaShots: 0,
    aaUp: 0,
    aaGap: 0,
    closeYaw: 0,
    closePitch: 0,
    closeCd: 0,
    closeTarget: -1,
    craft: 0,
    launchT: 0,
    recallT: 0,
    shipX: x,
    shipZ: z,
    shipH: heading,
    shipHp: 0,
    shipMax: 0,
    helmT: 0,
    spotT: -1e9,
    spotX: 0,
    spotZ: 0,
    helpT: -1e9,
    helpX: 0,
    helpZ: 0,
    leadT: 0,
    leadX: 0,
    leadZ: 0,
    // Set here, not later, so every player keeps one shape: an object that grows a field
    // mid-match makes the hot loops that read it throw away their fast compiled code.
    jumpArc: false,
    jumpCut: false,
    aimAssist: false,
    mind: createBotMind(1, id, def.style),
  };
}

/** Set a player's preferred Conquest respawn target (-1 = Auto Frontline, -2 = Home Base, 0..2 = flag index). */
export function setSpawnTarget(m: Match, playerId: number, target: number): void {
  const p = m.players[playerId];
  if (!p) return;
  p.spawnTarget = target;
}

/**
 * "Change character": the player picks a ride mid-match and gets it the next time they respawn. Passing the ride
 * they already have (or "") cancels the change. Returns false for a ride that may not play this map.
 */
export function queueCharacter(m: Match, playerId: number, animalId: string): boolean {
  const p = m.players[playerId];
  if (!p) return false;
  if (!animalId || animalId === p.def.id) {
    p.nextAnimal = "";
    return true;
  }
  if (!ANIMALS[animalId] || !allowedOn(animalId, m.world.id)) return false;
  p.nextAnimal = animalId;
  return true;
}

/**
 * `p`'s team as roles go: how many of its other riders hold each role (roleOf), on the ride they're on or the one
 * they've queued for their next life, and how big the team is.
 */
function teamRoles(m: Match, p: Player): { roles: Map<string, number>; size: number } {
  const roles = new Map<string, number>();
  let size = 0;
  for (const o of m.players) {
    if (o.team !== p.team) continue;
    size++;
    if (o === p) continue;
    const now = roleOf(o.def);
    const next = o.nextAnimal ? roleOf(ANIMALS[o.nextAnimal]) : null;
    if (now) roles.set(now, (roles.get(now) ?? 0) + 1);
    if (next && next !== now) roles.set(next, (roles.get(next) ?? 0) + 1);
  }
  return { roles, size };
}

/**
 * True when `animalId`'s role (a healer, or a special ability) is full on the player's team: the team already has
 * its set number of healers, or its share of that ability (lineup.ts roleCap). The ride they're on never is. Only
 * bots are held to it; people pick any ride they like, and the bots fit around them.
 */
export function rideFull(m: Match, playerId: number, animalId: string): boolean {
  const p = m.players[playerId];
  if (!p || !ANIMALS[animalId] || animalId === p.def.id) return false;
  const { roles, size } = teamRoles(m, p);
  return roleFull(animalId, roles, size, healerEvery(m.mode));
}

/** Swap a player's animal in place (prototype animal picker). */
export function setAnimal(p: Player, animalId: string): void {
  const def = ANIMALS[animalId];
  if (def) {
    stowCraft(p);
    // Hearts follow the ride (the Mammoth and Tank Turtle carry an extra one), on whatever the mode gives everyone.
    const base = p.maxHp - heartsFor(p.def, 0);
    p.maxHp = heartsFor(def, base);
    p.hp = Math.min(p.hp, p.maxHp);
    p.def = def;
    p.floatLeft = def.floatTime;
    p.medic = isMedicAnimal(def.id);
    p.healTarget = -1;
    p.healTick = 0;
    p.rocketShots = def.special === "groundmissile" ? tune.groundMissileShots : 0;
    p.gunMode = 0;
    p.snipeN = 0;
    p.tiltT = 0;
    p.nukeT = 0;
    p.quietT = p.showT = p.cloakWant = 0;
    p.alt = Math.max(p.alt, cruiseOf(def, 0));
    p.lockTarget = -1;
    p.lockT = 0;
    p.lockHoldT = 0;
    p.scopeT = 0;
    p.snipeQueued = false;
    p.aimPitch = 0;
    p.aaShots = 0;
    p.aaUp = 0;
    p.aaGap = 0;
    p.flareT = 0;
    p.smokeT = 0;
    p.smgBurst = 0;
    p.smgTick = 0;
    p.glideDiveT = 0;
    p.bashT = 0;
    p.leaping = false;
    p.morphT = 0;
    p.swings = p.swingT = p.smashT = 0;
    p.hornCd = 0;
    freshMoto(p);
    freshSnow(p);
    freshPatrol(p);
    p.heat = 0;
    p.overheat = 0;
    p.bladeOn = p.guardOn = false;
    p.bladeBroken = false;
    p.bladeHp = wallHp(p.def);
    p.bladeMendT = 0;
  }
}

/** What changes as a match plays, as plain data. A match made with the same options takes it back with `restoreMatch`. */
export interface MatchState {
  v: 1;
  rng: number;
  /** The match's seed, which its events (what a sleigh brings, where a storm goes) are drawn from. */
  seed?: number;
  players: Array<Omit<Player, "def"> & { def: string }>;
  match: Pick<
    Match,
    | "wind"
    | "strikes"
    | "nextStrike"
    | "strikeTeam"
    | "stations"
    | "points"
    | "time"
    | "timeLeft"
    | "over"
    | "flags"
    | "fires"
    | "respawns"
    | "nextRespawnId"
    | "scores"
    | "nextFireId"
    | "planCd"
    | "overtime"
    | "brains"
  > & {
    weather?: WeatherState;
    craters?: Crater[];
    burns?: BurnLine[];
    ices?: IcePatch[];
    flakes?: Flake[];
    spikes?: SpikeStrip[];
    nextSnowId?: number;
    nextCraterId?: number;
    controlFlags?: ControlFlag[];
    towers?: RocketTower[];
    nextTowerId?: number;
    miniFish?: MiniFish[];
    nextMiniFishId?: number;
    healFlags?: HealFlag[];
    nextHealFlagId?: number;
    healPickups?: HealPickup[];
    nextHealPickupId?: number;
    buildings?: Building[];
    dominance?: DominanceState;
    hotZone?: HotZoneState;
    horde?: HordeState | null;
    crownHolder?: number;
    pockets?: SkirmishPocket[];
    calloutCd?: number;
    humanPing?: HumanPing | null;
  };
}

export function matchState(m: Match): MatchState {
  return JSON.parse(JSON.stringify(liveMatchState(m))) as MatchState;
}

export function liveMatchState(m: Match): MatchState {
  const {
    wind,
    strikes,
    nextStrike,
    strikeTeam,
    stations,
    points,
    time,
    timeLeft,
    over,
    flags,
    fires,
    respawns,
    nextRespawnId,
    scores,
    nextFireId,
    planCd,
    overtime,
    brains,
    weather,
    craters,
    burns,
    ices,
    flakes,
    spikes,
    nextSnowId,
    nextCraterId,
    controlFlags,
    towers,
    nextTowerId,
    miniFish,
    nextMiniFishId,
    healFlags,
    nextHealFlagId,
    healPickups,
    nextHealPickupId,
    buildings,
    dominance,
    hotZone,
    horde,
    crownHolder,
    pockets,
    calloutCd,
    humanPing,
  } = m;
  const state: MatchState = {
    v: 1,
    rng: m.rng.state?.a ?? 1,
    seed: m.seed,
    players: m.players.map((p) => ({ ...p, def: p.def.id, mind: cloneBotMind(p.mind) })),
    match: {
      wind,
      strikes,
      nextStrike,
      strikeTeam,
      stations,
      points,
      time,
      timeLeft,
      over,
      flags,
      fires,
      respawns,
      nextRespawnId,
      scores,
      nextFireId,
      planCd,
      overtime,
      brains,
      weather,
      craters,
      burns,
      ices,
      flakes,
      spikes,
      nextSnowId,
      nextCraterId,
      controlFlags,
      towers,
      nextTowerId,
      miniFish,
      nextMiniFishId,
      healFlags,
      nextHealFlagId,
      healPickups,
      nextHealPickupId,
      buildings,
      dominance,
      hotZone,
      horde,
      crownHolder,
      pockets,
      calloutCd,
      humanPing,
    },
  };
  return state;
}

export function restoreMatch(m: Match, raw: unknown): boolean {
  const s = raw as Partial<MatchState> | null;
  if (!s || s.v !== 1 || typeof s.rng !== "number" || !Array.isArray(s.players) || typeof s.match !== "object" || s.match === null) return false;
  const ms = s.match;
  if (s.players.length !== m.players.length || !Array.isArray(ms.flags) || ms.flags.length !== m.flags.length) return false;
  if (!Array.isArray(ms.stations) || ms.stations.length !== m.stations.length) return false;
  if (typeof ms.timeLeft !== "number" || !Number.isFinite(ms.timeLeft) || ms.over) return false;
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i];
    if (!p || p.id !== i || p.team !== m.players[i].team || !ANIMALS[p.def]) return false;
  }
  m.players.forEach((p, i) => {
    const fresh = { ...p };
    const saved = s.players![i];
    Object.assign(p, saved, { def: ANIMALS[saved.def] });
    if (p.def.ship && p.craft > 0) p.def = craftDef(p.craft);
    // v1.0 rule: enforce Axolotl-only medic even when restoring older checkpoints.
    p.medic = isMedicAnimal(p.def.id);
    if (saved.mind && typeof saved.mind === "object" && typeof saved.mind.seed === "number") {
      // Anything a save from an older version lacks starts out as it does in a new match.
      p.mind = cloneBotMind({ ...fresh.mind, ...saved.mind });
    } else {
      p.mind = createBotMind(1, p.id, p.def.style);
    }
    for (const k of Object.keys(fresh) as Array<keyof Player>) {
      if (typeof fresh[k] === "number" && !Number.isFinite(p[k] as number)) (p as unknown as Record<string, unknown>)[k] = fresh[k];
      if (typeof fresh[k] === "boolean" && typeof p[k] !== "boolean") (p as unknown as Record<string, unknown>)[k] = fresh[k];
      if (Array.isArray(fresh[k]) && !Array.isArray(p[k])) (p as unknown as Record<string, unknown>)[k] = fresh[k];
    }
  });
  const {
    brains,
    weather,
    craters,
    burns,
    ices,
    flakes,
    spikes,
    nextSnowId,
    nextCraterId,
    controlFlags,
    towers,
    nextTowerId,
    miniFish,
    nextMiniFishId,
    healFlags,
    nextHealFlagId,
    healPickups,
    nextHealPickupId,
    buildings,
    dominance,
    hotZone,
    horde,
    crownHolder,
    pockets,
    calloutCd,
    humanPing,
    ...rest
  } = ms;
  Object.assign(m, rest);
  const known = (b: TeamBrain | undefined) => !!b && b.plan in PLANS && Array.isArray(b.history) && Number.isFinite(b.until);
  if (Array.isArray(brains) && brains.length === 2 && known(brains[0]) && known(brains[1])) m.brains = brains;
  if (weather) m.weather = weather;
  if (Array.isArray(craters)) m.craters = craters;
  if (Array.isArray(burns)) m.burns = burns;
  m.ices = Array.isArray(ices) ? ices : [];
  m.flakes = Array.isArray(flakes) ? flakes : [];
  m.spikes = Array.isArray(spikes) ? spikes : [];
  if (typeof nextSnowId === "number") m.nextSnowId = nextSnowId;
  if (typeof nextCraterId === "number") m.nextCraterId = nextCraterId;
  if (Array.isArray(controlFlags) && controlFlags.length === m.controlFlags.length) m.controlFlags = controlFlags;
  if (Array.isArray(towers)) m.towers = towers;
  if (typeof nextTowerId === "number") m.nextTowerId = nextTowerId;
  m.miniFish = Array.isArray(miniFish) ? miniFish : [];
  if (typeof nextMiniFishId === "number") m.nextMiniFishId = nextMiniFishId;
  m.healFlags = Array.isArray(healFlags) ? healFlags : [];
  if (typeof nextHealFlagId === "number") m.nextHealFlagId = nextHealFlagId;
  m.healPickups = Array.isArray(healPickups) ? healPickups : [];
  if (typeof nextHealPickupId === "number") m.nextHealPickupId = nextHealPickupId;
  if (Array.isArray(buildings) && buildings.length === m.buildings.length) m.buildings = buildings;
  if (dominance) m.dominance = dominance;
  if (hotZone) m.hotZone = { ...hotZone };
  if (horde !== undefined) m.horde = horde;
  if (typeof crownHolder === "number") m.crownHolder = crownHolder;
  if (Array.isArray(pockets)) m.pockets = pockets;
  if (typeof calloutCd === "number") m.calloutCd = calloutCd;
  if (humanPing !== undefined) m.humanPing = humanPing;
  if (m.rng.state) m.rng.state.a = s.rng | 0;
  if (typeof s.seed === "number" && Number.isFinite(s.seed)) m.seed = s.seed;
  m.turn = [];
  m.turnBack = [...m.players].reverse();
  m.events = [];
  return true;
}

// Flat zero-allocation linked-list spatial grid (replaces allocating Map<number, Player[]>).
function buildSpatialGrid(m: Match): void {
  m.spatial.rebuild(m.players);
}

export function queryPlayers(m: Match, x: number, z: number, radius: number): Player[] {
  if (!m.spatial.active) return m.players;
  return m.spatial.query(m.players, x, z, radius);
}

/**
 * Builds now what the match's first step would otherwise build: the map of water the CPUs plan around, and the
 * height grid it's made from (see field.ts; kept per island, so each is built once a visit). In Conquest that's
 * 100-150 ms, so the game does it behind the loading screen rather than as the match starts. Changes nothing the
 * match does: the same grids get built either way.
 */
export function warmMatch(m: Match): void {
  if (m.field.hasWater) void m.field.wetCells;
  else void m.field.heights;
  if (m.players.some(isCarrier) || allowedOn("shark", m.world.id)) seaRoom(m.field);
}

/**
 * Advance one fixed step. `human` drives player 0; CPUs think for themselves. Online, `others` gives the input of each
 * other real player (see MatchOptions.seats).
 */
export function step(m: Match, human: Input, others?: (p: Player) => Input): void {
  stepTick++;
  m.events.length = 0;
  if (m.over) return;
  m.time += STEP;
  m.timeLeft -= STEP;
  if (m.calloutCd > 0) m.calloutCd = Math.max(0, m.calloutCd - STEP);
  if (m.humanPing) {
    m.humanPing.t -= STEP;
    if (m.humanPing.t <= 0) m.humanPing = null;
  }

  if (m.turn.length !== m.players.length) m.turnBack = [...m.players].reverse();
  m.turn = Math.round(m.time / STEP) % 2 === 1 ? m.turnBack : m.players;
  buildSpatialGrid(m);
  m.smokes.length = 0;
  for (const p of m.players) if (p.smokeT > 0) m.smokes.push(p.smokeX, p.smokeZ);
  walls = m.players.filter((p) => p.bladeOn);
  trucks = m.players.filter(streaming);
  gatherLasers(m);
  muster(m);

  for (const team of [0, 1] as const) {
    m.planCd[team] -= STEP;
    if (m.planCd[team] <= 0) {
      m.planCd[team] = m.players.length > 64 ? Math.max(1.2, planEvery(m.skill[team])) : planEvery(m.skill[team]);
      planTeam(m, team);
    }
  }
  people.length = 0;
  for (const p of m.players) if (!p.cpu) people.push(p);
  for (const p of m.turn) {
    if (p.out > 9000) continue; // Parked Horde wave enemy
    if (p.cpu) stepBotMind(p.mind, STEP);
    const input = p.cpu ? cpuInput(m, p) : p.id === 0 || !others ? human : others(p);
    movePlayer(m, p, input);
    if (!p.cpu) trackLead(p);
  }
  stepLifts(m);
  stepDogfights(m, people, STEP);
  stepFires(m);
  stepBurns(m);
  stepIces(m);
  stepFlakes(m);
  stepSpikes(m);
  stepMiniFish(m);
  stepHealFlags(m);
  stepHealPickups(m);
  if (m.world.storm || m.weather.lightning) stepStorm(m);
  stepCraters(m);
  stepStars(m);
  stepStations(m);
  stepRespawns(m);
  stepFlags(m);
  stepHotZone(m);
  if (m.mode === "conquest") {
    stepConquest(m);
    stepRevives(m);
    stepTowers(m);
  }
  if (m.mode === "horde") {
    stepHorde(m);
  }
  if (m.mode === "conquest" || m.mode === "horde" || m.stryker) {
    stepStryker(m);
  }
  updateMissileLock(m);

  if (m.mode === "hoard") {
    for (const team of [0, 1] as const) {
      const held = m.flags.filter((f) => f.team === team && f.state === "home").length;
      m.points[team] += held * m.hoardRate * STEP;
      m.scores[team] = Math.min(HOARD_TARGET, Math.floor(m.points[team]));
    }
    if (m.scores[0] >= HOARD_TARGET || m.scores[1] >= HOARD_TARGET) m.timeLeft = 0;
  }

  // Overtime: the first capture wins it (Capture / Playful / Deathmatch).
  if (m.overtime && m.scores[0] !== m.scores[1]) m.timeLeft = 0;
  if (
    m.timeLeft <= 0 &&
    !m.overtime &&
    m.mode !== "hoard" &&
    m.mode !== "horde" &&
    m.mode !== "conquest" &&
    m.scores[0] === m.scores[1] &&
    tune.overtime > 0
  ) {
    m.overtime = true;
    m.timeLeft = tune.overtime;
    m.events.push({ kind: "overtime" });
  }
  if (m.timeLeft <= 0 && !m.over) {
    m.timeLeft = 0;
    m.over = true;
    resetNemesisState(m.nemesis);
    const [a, b] = m.scores;
    const winner: Team | -1 = m.mode === "horde" ? (m.scores[1] > 0 ? 1 : 0) : a === b ? -1 : a > b ? 0 : 1;
    m.events.push({ kind: "end", winner });
  }
}

export function updateMissileLock(m: Match): void {
  const lid = m.localPlayerId;
  const me = m.players[lid];
  m.bombLock = 0;
  if (!me || me.out > 0) {
    m.missileLock = false;
    return;
  }
  if (me.stickyT > 0) m.bombLock = 2;
  let closestD = Infinity;
  let lockAngle = 0;
  for (const f of m.fires) {
    if (f.team === me.team || f.homing !== lid) continue;
    const dx = f.x - me.x;
    const dz = f.z - me.z;
    const d = Math.hypot(dx, dz);
    if (d < closestD && d < 55) {
      closestD = d;
      lockAngle = Math.atan2(dx, dz);
    }
  }
  // A Jet Raven locking on counts too: you hear it before the missile's away.
  if (closestD === Infinity) {
    for (const o of m.players) {
      if (o.lockTarget !== lid || o.lockT <= 0 || o.team === me.team || o.out > 0) continue;
      const dx = o.x - me.x;
      const dz = o.z - me.z;
      // (Nobody's told that a hidden Patrol Python is scanning them; its grapple coming for them they can see.)
      if (isPatrol(o)) {
        if (m.bombLock === 0 && o.pursuit) {
          m.bombLock = 3;
          m.bombLockAngle = Math.atan2(dx, dz);
        }
        continue;
      }
      // (A motorcycle alongside with a sticky bomb has a warning of its own.)
      if (isMoto(o)) {
        if (m.bombLock === 0) {
          m.bombLock = 1;
          m.bombLockAngle = Math.atan2(dx, dz);
        }
        continue;
      }
      const d = Math.hypot(dx, dz);
      if (d < closestD) {
        closestD = d;
        lockAngle = Math.atan2(dx, dz);
      }
    }
  }
  // A hostile Stryker scanning & locking onto the local player triggers the lock-on warning too.
  if (m.stryker && m.stryker.active && m.stryker.team !== me.team && m.stryker.phase !== "flipping") {
    const idx = m.stryker.lockIds.indexOf(lid);
    if (idx >= 0 && (m.stryker.lockTs[idx] ?? 0) > 0) {
      const dx = m.stryker.x - me.x;
      const dz = m.stryker.z - me.z;
      const d = Math.hypot(dx, dz);
      if (d < closestD) {
        closestD = d;
        lockAngle = Math.atan2(dx, dz);
      }
    }
  }
  m.missileLock = closestD < Infinity;
  if (m.missileLock) m.missileLockAngle = lockAngle;
}

/** Water speed multiplier by depth: 5% slower (0.95x) close to land, ramping smoothly to 20% slower (0.80x) out toward open sea. */
export function waterDepthFactor(depth: number): number {
  const t = clamp((depth - 0.12) / 1.0, 0, 1);
  return 0.95 - 0.15 * t;
}

function speedFor(m: Match, p: Player): number {
  const hop = p.medium === "land" && p.hopBoostT > 0 ? (p.hopChain >= 2 ? tune.hopBoost2 : tune.hopBoost1) : 1;
  // Glide Fish over-water Dive boost: starts at 2.0x and winds down smoothly (2.0x, 1.9x, 1.8x...) to 1.0x over 7s.
  const glideDive =
    p.def.special === "glidedive" && p.glideDiveT > 0 && m.field.isWater(p.x, p.z) && !m.field.lava
      ? 1 + p.glideDiveT / tune.glideDiveDuration
      : 1;
  const crown = p.crownBuffT > 0 ? tune.crownSpeedBoost : 1;
  const revenge = p.revengeBuffT > 0 ? REVENGE_BURST_MULT : 1;
  const carrierSprint = p.carrierSprintT > 0 ? 1.42 : 1;
  const horde = m.mode === "horde" && p.team === 1 ? tune.hordeEnemySpeed : 1;
  const quiet = (cloaked(p) && !isPatrol(p) ? STEALTH.cloakPace : 1) * (lifting(m, p) ? LIFT.pace : 1) * snowPace(p) * patrolPace(p);
  const boost = (p.turboT > 0 ? tune.turboBoost : 1) * (p.starT > 0 ? tune.starBoost : 1) * hop * glideDive * crown * revenge * carrierSprint * horde * quiet;
  if (p.leaping && p.medium !== "water") return tune.leapSpeed * boost;
  if (p.medium === "air" || flies(p.def)) return p.def.airSpeed * boost;
  if (p.medium === "water") {
    const depth = Math.max(0, m.field.level - m.field.heightAt(p.x, p.z));
    return p.def.waterSpeed * waterDepthFactor(depth) * (p.diving ? tune.diveSpeed : 1) * boost;
  }
  return p.def.landSpeed * boost;
}

export function predict(m: Match, p: Player, input: Input): boolean {
  if (p.out > 0) return false;
  // A guest's own guess (step never runs there): the walls standing now, for the cover's pull.
  walls = m.players.filter((o) => o.bladeOn);
  trucks = m.players.filter(streaming);
  muster(m);
  const kept = m.events.length;
  const fires = m.fires.length;
  // A Tank Turtle's FIRE stays in: held, it brakes and turns slowly to aim, and the guess has to know. (So does a
  // Sled Penguin's: held, it sits up from its tuck and slows.) So does a
  // flyer's: held on a rival flyer, it stays on them. And a ship's: held, it coasts to a stop while its gun aims.
  const fire = p.def.weapon === "sniper" || p.def.ship || isSled(p) || flies(p.def) ? input.fire : false;
  // (A Patrol Python's FIRE in cruiser mode turns its cruise on and off, so that one stays in as well.)
  movePlayer(m, p, { ...input, throwPressed: isPatrol(p) && !p.pursuit && input.throwPressed, useItem: false, plant: false, fire, special: false, tower: false, bomb: false }, false);
  let jumped = false;
  for (let i = kept; i < m.events.length; i++) if (m.events[i].kind === "jump") jumped = true;
  m.events.length = kept;
  m.fires.length = fires;
  return jumped;
}

function movePlayer(m: Match, p: Player, input: Input, act = true): void {
  // A smoke screen hangs where it was laid, knocked out or not.
  if (p.smokeT > 0) p.smokeT = Math.max(0, p.smokeT - STEP);
  if (p.out > 0) {
    p.healTarget = -1;
    p.healTick = 0;
    if (p.out > 9000) return; // Parked Horde wave enemy
    // In Conquest, pause bleed-out while a friendly medic is actively repairing the broken-down ride.
    if (!(p.downed && p.reviver >= 0)) p.out -= STEP;
    if (p.out <= 0) respawn(m, p);
    return;
  }
  p.medicCd = Math.max(0, p.medicCd - STEP);
  // An aircraft doesn't mend in the air; the ship it left at anchor does.
  if (p.craft > 0) {
    mendShip(m, p);
    lieAtAnchor(m, p);
  } else if (p.hp < p.maxHp) {
    p.healCd -= STEP;
    if (p.healCd <= 0) {
      p.hp = Math.min(p.maxHp, p.hp + 1);
      p.healCd = m.mode === "horde" && p.team === 0 ? tune.healTime * tune.hordeHealSlow : tune.healTime;
    }
  }
  p.throwCd = Math.max(0, p.throwCd - STEP);
  p.grabCd = Math.max(0, p.grabCd - STEP);
  p.diveCd = Math.max(0, p.diveCd - STEP);
  p.shieldT = Math.max(0, p.shieldT - STEP);
  p.starT = Math.max(0, p.starT - STEP);
  p.turboT = Math.max(0, p.turboT - STEP);
  p.specialCd = Math.max(0, p.specialCd - STEP);
  p.buffT = Math.max(0, p.buffT - STEP);
  stepSnowClocks(p);
  stepPatrolClocks(p);
  p.bashT = Math.max(0, p.bashT - STEP);
  p.morphT = Math.max(0, p.morphT - STEP);
  p.swingT = Math.max(0, p.swingT - STEP);
  p.celebrateT = Math.max(0, p.celebrateT - STEP);
  p.towerCd = Math.max(0, p.towerCd - STEP);
  p.hopBoostT = Math.max(0, p.hopBoostT - STEP);
  p.glideDiveT = Math.max(0, p.glideDiveT - STEP);
  p.rollT = Math.max(0, p.rollT - STEP);
  p.rollCd = Math.max(0, p.rollCd - STEP);
  p.loopT = Math.max(0, p.loopT - STEP);
  p.offT = Math.max(0, p.offT - STEP);
  p.chaseT = Math.max(0, p.chaseT - STEP);
  p.loopCd = Math.max(0, p.loopCd - STEP);
  p.flareT = Math.max(0, p.flareT - STEP);
  p.nukeT = Math.max(0, p.nukeT - STEP);
  p.crownBuffT = Math.max(0, p.crownBuffT - STEP);
  p.revengeBuffT = Math.max(0, p.revengeBuffT - STEP);
  p.carrierSprintT = Math.max(0, p.carrierSprintT - STEP);
  p.carrierSprintCd = Math.max(0, p.carrierSprintCd - STEP);
  if (p.comboT > 0) {
    p.comboT = Math.max(0, p.comboT - STEP);
    if (p.comboT <= 0) p.combo = 0;
  }
  if (p.hopWindowT > 0) {
    p.hopWindowT = Math.max(0, p.hopWindowT - STEP);
    if (p.hopWindowT <= 0 && p.onSurface) p.hopChain = 0;
  } else if (p.hopBoostT <= 0 && p.onSurface) {
    p.hopChain = 0;
  }
  if (p.item) p.itemHeld += STEP;
  if (p.stings > 0) {
    p.stingT -= STEP;
    if (p.stingT <= 0) p.stings = 0;
  }
  if (act && p.stickyT > 0) {
    stepStuck(m, p);
    if (p.out > 0) return;
  }
  // Spun out on a strip of spikes it has no more say than stunned, but it's there to be hit all the while.
  const stunned = p.stun > 0 || p.spunT > 0;
  if (p.stun > 0) p.stun = Math.max(0, p.stun - STEP);
  p.netT = p.stun > 0 ? Math.max(0, Math.min(p.stun, p.netT - STEP)) : 0;
  p.tipT = p.stun > 0 ? Math.max(0, Math.min(p.stun, p.tipT - STEP)) : 0;
  p.aimAssist = !!input.aim;
  p.liftCd = Math.max(0, p.liftCd - STEP);
  // Up in a Stealth Eagle's talons: it goes where the plane goes (see stepLifts).
  if (p.liftBy >= 0) {
    rideTalons(m, p, input, act, stunned);
    return;
  }
  if (p.def.weapon === "gatling") {
    stepCloak(m, p, input, stunned);
    if (act) stepTalons(m, p, input, stunned);
  }
  // The Stealth Eagle on its bombing run flies dead straight by itself till the last bomb is away.
  const onRun = raining(p);
  if (onRun) input = { ...input, dirX: Math.sin(p.heading), dirZ: Math.cos(p.heading), climb: 0, back: false, boost: false, roll: 0, loop: false };
  // The Shark Carrier: a ship under way, or its aircraft on their run off the deck.
  if (stepLaunch(m, p)) return;
  if (p.def.ship) {
    sailShip(m, p, input, act, stunned);
    if (act && !stunned && p.craft === 0 && input.useItem && p.item) useItem(m, p);
    return;
  }
  // On the ground, the ROLL slot is COVER: round behind a teammate's raised blade by itself.
  if (!flies(p.def)) {
    p.coverSafeCd = Math.max(0, p.coverSafeCd - STEP);
    p.coverSafeT = Math.max(0, p.coverSafeT - STEP);
    p.coverAskT = input.roll ? tune.coverAsk : Math.max(0, p.coverAskT - STEP);
    if (p.coverAskT > 0 && !stunned) {
      p.coverAskT = 0;
      callCover(m, p);
    }
    if (p.coverGoT > 0) input = goToCover(m, p, input, stunned);
    if (p.coverGoT <= 0) p.coverSafeT = 0;
  }
  // COVER's slide: straight there, whichever way it was going, and quick.
  const slide = p.coverGoT > 0 && !stunned && !flies(p.def) ? Math.min(tune.coverSlide, speedFor(m, p) * tune.coverSlideMost) : 0;
  if (p.def.leapForm) {
    stepGuard(m, p, !stunned && !!input.guard);
    if (p.guardOn) input = guardWalk(m, p, input);
  }
  if (isSled(p)) stepCruise(m, p, input, stunned);
  if (isPatrol(p)) stepBeat(m, p, input, stunned);
  stepDraft(m, p, trucks);
  stepHeld(m, p, input, stunned, act);
  stepOnIce(m, p);

  // Steering: turn toward the pointed direction, throttle by how far you point. Backing up, the animal turns to face
  // away from the pointed direction and moves that way tail first; with nothing pointed it backs straight up.
  // Tank Turtle aiming its sniper cannon (FIRE held, or a shot waiting to go): it stops still and turns slowly.
  const scoping = p.def.weapon === "sniper" && !stunned && !p.diving && (!!input.fire || p.snipeQueued);
  if (p.def.weapon === "sniper") aimBarrel(p, input, scoping);
  const back = !stunned && !!input.back && !scoping;
  // The Night Bat in its sniping position (FIRE held on that gun): it flies straight on and the stick aims its side gun.
  const sniping = p.def.weapon === "belly" && p.gunMode === 1 && !stunned && !!input.fire && !input.boost && p.rollT <= 0 && p.loopT <= 0;
  if (p.def.weapon === "belly" && p.gunMode === 1) aimSideGun(p, input, sniping);
  p.reversing = back;
  const mag = stunned ? 0 : Math.min(1, Math.hypot(input.dirX, input.dirZ));
  const flip = back ? Math.PI : 0;
  const coverRush = !stunned && !flies(p.def) && (p.coverGoT > 0 || (p.cpu && p.coverBy >= 0 && !coverIn(walls, p)));
  const coverBoost = coverRush ? tune.coverSpeed : 1;
  const heli = isHeli(p.def);
  // A person holding Fire on a rival flyer ahead stays on them: helped round after them, up or down to their height,
  // and held back from sailing past (the stick still wins).
  const hunted = !p.cpu && flies(p.def) && !stunned && !back && !sniping && (!!input.fire || input.throwPressed) && p.loopT <= 0 && p.rollT <= 0 ? prey(m, p) : undefined;
  if (hunted) {
    p.engageT = DOGFIGHT.engageTime;
    p.engageId = hunted.id;
  }
  // The Stealth Eagle's mini gun marks them but doesn't fly for you: no help onto them, up to them or slowing for them.
  const helped = p.def.weapon === "gatling" ? undefined : hunted;
  const headed = p.heading;
  if (heli) steerHeli(m, p, input, mag, back);
  else if (sniping) roundFromEdge(p);
  else if (mag > 0.05) {
    const want = wrapAngle(Math.atan2(input.dirX, input.dirZ) + flip);
    const diff = wrapAngle(want - p.heading);
    const control = p.onSurface || p.def.cls === "air" || p.leaping ? 1 : 0.6;
    // Interactive roll & loop steering: agile aerobatic turn rate lets you carve out in any direction.
    const stuntTurn = p.rollT > 0 ? 1.8 : p.loopT > 0 ? 1.65 : 1;
    // The Mech Frog, on its feet, plants one and swings round on it when it's to go back the way it came.
    const pivot = p.def.leapForm && !p.leaping && p.onSurface && p.medium !== "water" ? 1 + tune.pivotBoost * clamp((Math.abs(diff) - 1.1) / 0.9, 0, 1) : 1;
    const maxTurn = p.def.turnRate * control * pivot * stuntTurn * (slide > 0 ? 3 : p.tankT > 0 ? 1.7 : coverBoost) * STEP * (flies(p.def) ? 1 : 0.5 + 0.5 * mag) * (scoping ? tune.sniperAimTurn : 1) * (p.icy === 2 && slide <= 0 ? SLED.slipTurn : 1);
    p.heading = wrapAngle(p.heading + clamp(diff, -maxTurn, maxTurn));
  }
  if (helped) {
    const turned = wrapAngle(p.heading - headed);
    const off = wrapAngle(Math.atan2(helped.x - p.x, helped.z - p.z) - p.heading);
    if (Math.abs(turned) < 0.004 || turned * off > 0) {
      const help = p.def.turnRate * DOGFIGHT.preySteer * STEP;
      p.heading = wrapAngle(p.heading + clamp(off, -help, help));
    }
  }
  const facing = mag > 0.05 ? Math.cos(wrapAngle(Math.atan2(input.dirX, input.dirZ) + flip - p.heading)) : 0;
  const push = back ? (mag > 0.05 ? mag * Math.max(0.35, facing) : 1) : mag * Math.max(0.35, facing);
  const boost = p.cpu ? Math.max(1, (p.skill ?? m.tierSkills[p.team][p.mind.tier]).pace) : 1;
  // Boost: held, it burns the meter and flies flat out; let go (or run dry) and the meter fills back up.
  if (!input.boost) p.boostDry = false;
  p.boostOn = !stunned && !!input.boost && !p.boostDry && p.boostFuel > 0 && p.loopT <= tune.loopTime * 0.45 && canBoost(p.def);
  if (p.boostOn) {
    p.boostFuel = Math.max(0, p.boostFuel - STEP);
    if (p.boostFuel <= 0) p.boostDry = true;
  } else {
    p.boostFuel = Math.min(tune.boostTime, p.boostFuel + (STEP * tune.boostTime) / tune.boostRecharge);
  }
  stepBlade(p, !stunned && !!input.dive && p.out <= 0);
  const swoop = (p.boostOn ? 1 + tune.boostSpeed : p.swoopT > 0 ? 1 + tune.swoopBoost : 1) * (p.bladeOn ? tune.bladeCrawl : p.guardOn ? tune.guardPace : 1) * coverBoost;
  let target = heli
    ? p.speed
    : scoping
    ? 0
    : sniping
    ? speedFor(m, p) * tune.snipePace
    : back
    ? -speedFor(m, p) * boost * push * (flies(p.def) ? tune.flyReverse : tune.reverseSpeed)
    : speedFor(m, p) * boost * swoop * (p.boostOn ? 1 : flies(p.def) ? tune.flyMinSpeed + (1 - tune.flyMinSpeed) * push : push);
  if (helped && !heli && !p.boostOn && Math.cos(wrapAngle(helped.heading - p.heading)) > 0.5) {
    const gap = Math.hypot(helped.x - p.x, helped.z - p.z) - DOGFIGHT.preyGap;
    // Their wake pulls you in until they boost out of it, though never to help a flag along, or catch one.
    const wake = tucksUnder(p, helped) && !helped.boostOn && p.carrying < 0 && helped.carrying < 0 ? 1 + DOGFIGHT.slip : 1;
    target = Math.min(target * wake, Math.max(p.def.airSpeed * tune.flyMinSpeed, helped.speed + gap * 1.5));
  }
  if (onRun) target *= STEALTH.rainPace;
  if (slide > 0) target = slide * mag;

  // v0.5 Full stop: crisp quick stop on land, preserving Frost Floe ice slide, flyers' air cruise, and smooth water glide.
  const onIce = m.world.ice && p.medium === "land" && p.onSurface;
  const fullStopping = !flies(p.def) && p.medium === "land" && (mag <= 0.05 || scoping) && !back && (!onIce || scoping);
  if (!heli) {
    const rate = fullStopping || slide > 0 ? tune.accel * 6 : (target > p.speed ? tune.accel : tune.accel * 1.4) * coverBoost;
    p.speed += clamp(target - p.speed, -rate * STEP, rate * STEP);
    if (fullStopping && Math.abs(p.speed) < 0.6) p.speed = 0;
  }

  // Knockback decays fast so a pop reads as a burst, not a slide.
  const kDecay = Math.exp(-3.2 * STEP);
  p.kx *= kDecay;
  p.kz *= kDecay;

  const wantX = slide > 0 && mag > 0.05 ? (input.dirX / mag) * p.speed : Math.sin(p.heading) * p.speed;
  const wantZ = slide > 0 && mag > 0.05 ? (input.dirZ / mag) * p.speed : Math.cos(p.heading) * p.speed;
  // (Spun out, it slides on the way it was going.)
  const slips = p.spunT > 0 && p.onSurface ? COP.spinGrip : slipGrip(p);
  if (heli) {
    // A helicopter's path swings round after its nose: attack helicopters grip noticeably tighter.
    const agile = p.def.weapon === "dualmg" ? tune.apacheAgile : 1;
    const grip = 1 - Math.exp(-tune.heliGrip * agile * STEP);
    p.sx += (wantX - p.sx) * grip;
    p.sz += (wantZ - p.sz) * grip;
  } else if (slide > 0) {
    // Swept round onto its line over a few steps, rather than snapped onto it. No ice carries it past, the map's or
    // a rival Sled Penguin's.
    p.sx += (wantX - p.sx) * 0.35;
    p.sz += (wantZ - p.sz) * 0.35;
  } else if (onIce || slips !== null) {
    const hold = onIce ? (p.def.iceGrip ?? tune.iceGrip) : Infinity;
    const grip = 1 - Math.exp(-Math.min(hold, slips ?? Infinity) * STEP);
    p.sx += (wantX - p.sx) * grip;
    p.sz += (wantZ - p.sz) * grip;
  } else {
    p.sx = wantX;
    p.sz = wantZ;
  }
  let vx = p.sx + p.kx;
  let vz = p.sz + p.kz;
  if (p.loopT > 0) {
    // Over the top of a loop it's flying back the way it came, so along the ground it hangs back and then pulls
    // backward: it comes out loopBack metres behind where it started, and a chaser overshoots it.
    const u = 1 - p.loopT / tune.loopTime;
    const along = Math.cos(Math.PI * 2 * u);
    // Zero at the start and end, fastest over the top; it adds up to exactly loopBack over the whole loop.
    const pull = (tune.loopBack / tune.loopTime) * (1 - along);
    vx = p.sx * along - Math.sin(p.heading) * pull + p.kx;
    vz = p.sz * along - Math.cos(p.heading) * pull + p.kz;
  }
  if (p.rollT > 0) {
    // A barrel roll flicks it sideways (to its right is (-cos, sin) of its heading).
    const u = 1 - p.rollT / tune.rollTime;
    const side = p.rollDir * Math.sin(Math.PI * u) * ((tune.rollShift * Math.PI) / (2 * tune.rollTime));
    vx += -Math.cos(p.heading) * side;
    vz += Math.sin(p.heading) * side;
  }
  if (m.world.storm) {
    const w = p.medium === "air" ? 1 : 0.3;
    vx += m.wind[0] * w;
    vz += m.wind[1] * w;
  }
  // Behind a teammate's raised blade (or nearly): drawn in, and carried along tucked in behind it.
  if (walls.length && !stunned && !back && slide <= 0) {
    const [cx, cz] = coverDrift(m, p, input.dirX, input.dirZ, mag);
    vx += cx;
    vz += cz;
  }
  let nx = p.x + vx * STEP;
  let nz = p.z + vz * STEP;
  if (!inWorld(nx, nz)) {
    nx = clamp(nx, -WORLD_HALF_X, WORLD_HALF_X);
    nz = clamp(nz, -WORLD_HALF_Z, WORLD_HALF_Z);
    p.speed *= 0.5;
  }
  // Collide ground animals with intact/damaged Conquest buildings.
  if (!flies(p.def) && m.buildings.length > 0) {
    for (const b of m.buildings) {
      if (b.state === "destroyed") continue;
      const rad = Math.max(b.w, b.d) * 0.5 + 1.0;
      const bx = nx - b.x;
      const bz = nz - b.z;
      const d2 = bx * bx + bz * bz;
      if (d2 < rad * rad && d2 > 1e-4) {
        const d = Math.sqrt(d2);
        nx = b.x + (bx / d) * rad;
        nz = b.z + (bz / d) * rad;
      }
    }
  }
  // Soft chassis collision with the Cow-Piloted Stryker armored hull.
  if (!flies(p.def) && m.stryker && m.stryker.active) {
    const s = m.stryker;
    const rad = tune.strykerRadius + 0.9;
    const sx = nx - s.x;
    const sz = nz - s.z;
    const d2 = sx * sx + sz * sz;
    if (d2 < rad * rad && d2 > 1e-4 && Math.abs(p.y - s.y) < 3.6) {
      const d = Math.sqrt(d2);
      nx = s.x + (sx / d) * rad;
      nz = s.z + (sz / d) * rad;
    }
  }
  // Round a ship's hull, not through it.
  if (!flies(p.def)) [nx, nz] = clearHulls(p, nx, nz);
  p.x = nx;
  p.z = nz;
  if (p.hookBy >= 0) tether(m, p);

  const jumpDown = !stunned && input.jump;
  const jumpEdge = jumpDown && !p.jumpWasHeld;
  const diveDown = !stunned && !!input.dive;
  const bombEdge = !stunned && (!!input.bomb || (diveDown && !p.diveWasHeld));
  const flyer = flies(p.def);
  if (flyer) {
    if (act && !stunned && !heli && !onRun && p.loopT <= 0 && p.rollT <= 0) {
      if (input.roll && p.rollCd <= 0) {
        p.rollT = tune.rollTime;
        p.rollDir = input.roll < 0 ? -1 : 1;
        p.rollCd = tune.rollCooldown;
        m.events.push({ kind: "stunt", x: p.x, y: p.y, z: p.z, player: p.id, move: "roll", dir: p.rollDir });
        markEvade(m, p);
        shakeOff(m, p);
      } else if (input.loop && p.loopCd <= 0) {
        p.loopT = tune.loopTime;
        p.loopCd = tune.loopCooldown;
        m.events.push({ kind: "stunt", x: p.x, y: p.y, z: p.z, player: p.id, move: "loop", dir: 1 });
        markEvade(m, p);
        shakeOff(m, p);
      }
    }
    let climb = stunned || sniping ? 0 : clamp(input.climb ?? 0, -1, 1);
    // A helicopter set down (or flying under its cruising height) lifts back up to it when the stick is pushed.
    if (heli && !stunned && mag > 0.06 && p.alt < tune.flyHeight && climb <= 0) climb = 1;
    // The bomber's turret hangs underneath, so it stays a little above whoever it's on. A plane after a plane tucks in under them.
    const over = p.def.highFlyer ? 2.4 : 0.3;
    if (helped && Math.abs(climb) < 0.25) climb = clamp((helped.y + (tucksUnder(p, helped) ? -DOGFIGHT.preyUnder : over) - p.y) / 1.5, -0.5, 0.8);
    if (heli) heliEvades(m, p, climb);
    fly(m, p, climb);
    if (act) {
      if (p.def.special === "glidedive") {
        // Glide Fish: over water only, Jump becomes Dive (2x speed boost winding down over 7s).
        if (jumpEdge && m.field.isWater(p.x, p.z) && !m.field.lava) {
          p.glideDiveT = tune.glideDiveDuration;
          m.events.push({ kind: "dive", x: p.x, z: p.z, player: p.id });
        }
      } else if (p.def.special === "healbeam") {
        // Axolotl: hold Jump to keep the heal beam on the nearest teammate; Dive slot drops Heal Cluster Bomb.
        stepHealBeam(m, p, jumpDown);
        if (bombEdge) dropHealClusterBomb(m, p);
      } else if (p.def.special === "jetmissile") {
        // Jet Raven: hold Jump to lock on, let go to fire. A hit that stuns it doesn't let go for it.
        if (!stunned) stepJetLock(m, p, !!input.jump, clamp(input.climb ?? 0, -1, 1));
      } else if (p.def.special === "groundmissile") {
        // Apache Parrot: shoot explosive ground-attack missiles downward toward the ground ahead.
        if (jumpEdge) fireGroundMissile(m, p, clamp(input.climb ?? 0, -1, 1));
      } else if (p.def.special === "recall") {
        // The Shark Carrier's aircraft: held, it flies them home.
        stepRecall(m, p, jumpDown);
        if (p.craft === 0) return;
      } else if (jumpEdge && p.def.special !== "rain") {
        // Any other flyer has a plain bomb; the Bat's is a nuke once it has earned one. (The Eagle's: see stepArms.)
        if (nukeReady(m, p)) startNuke(m, p);
        else dropBomb(m, p);
      }
    }
    p.jumpWasHeld = jumpDown;
    p.diveWasHeld = diveDown;
    if (act) {
      if (p.def.weapon === "net") stepNet(m, p, !stunned && !!input.fire, !stunned && input.throwPressed, stunned);
      else if (p.def.weapon === "gatling") stepArms(m, p, input, stunned, jumpEdge);
      else if (p.def.weapon === "minigun") stepMinigun(m, p, !stunned && (!!input.fire || input.throwPressed), clamp(input.climb ?? 0, -1, 1));
      else if (p.def.weapon === "dualmg") stepDualMg(m, p, !stunned && (!!input.fire || input.throwPressed), clamp(input.climb ?? 0, -1, 1));
      else if (p.def.weapon === "rockets") stepRockets(m, p, !stunned && (!!input.fire || input.throwPressed), clamp(input.climb ?? 0, -1, 1));
      else if (p.def.weapon === "belly") stepBomber(m, p, !stunned && !!input.fire, !stunned && input.throwPressed, sniping);
      else stepGun(m, p, !stunned && (!!input.fire || input.throwPressed));
    }
  } else {
    // The Mech Frog's Dive button dives in the water and changes its form on land.
    if (p.def.leapForm && diveDown && !p.diveWasHeld && !p.diving && !input.guard && p.morphT <= 0 && (m.field.lava || !m.field.isWater(p.x, p.z))) morph(m, p, !p.leaping);
    if (p.def.beat && diveDown && !p.diveWasHeld && p.morphT <= 0) shiftMode(m, p);
    if (p.leaping && !stunned && !jumpEdge) bound(m, p);
    landJump(m, p, jumpDown, input.coyoteTime ?? 0, stunned ? false : input.jumpHeld);
    p.diveWasHeld = diveDown;
  }
  const gh = m.field.heightAt(p.x, p.z);
  const sea = m.field.level;
  const surf = gh > sea ? gh : sea;
  const water = gh <= sea;
  if (!flyer) settle(m, p, surf, water);
  p.medium = !p.onSurface && p.y - surf > 1.2 ? "air" : water ? "water" : "land";
  const lava = p.medium === "water" && p.onSurface && m.field.lava && water;
  if (!act) {
    stepDive(m, p, !stunned && !!input.dive && water && !lava && p.onSurface);
    return;
  }
  p.burnCd = Math.max(0, p.burnCd - STEP);
  if (lava && p.burnCd <= 0) burn(m, p);
  stepDive(m, p, !stunned && !!input.dive && water && !lava && p.onSurface);

  // Wolf Confetti SMG follow-up burst rounds
  if (p.def.weapon === "sword") stepMech(m, p, stunned);
  else if (p.smgBurst > 0) stepSmgBurst(m, p);

  if (p.def.weapon === "sniper") stepTurtle(m, p, input, stunned);
  if (isMoto(p)) stepMoto(m, p, !!input.fire || input.throwPressed, !!input.guard, stunned, p.cpu ? (p.skill ?? m.tierSkills[p.team][p.mind.tier]) : undefined);
  if (p.def.closeGun) stepCloseGun(m, p, stunned);
  if (p.def.bigRig) stepRig(m, p, input, stunned);
  if (isSled(p)) stepSled(m, p, input, stunned);
  if (isPatrol(p)) stepPatrol(m, p, input, stunned, p.cpu ? (p.skill ?? m.tierSkills[p.team][p.mind.tier]) : undefined);
  // Primary weapon routing
  if (!flyer && !stunned && !p.diving && p.def.weapon !== "sniper" && p.def.weapon !== "rigguns" && !isMoto(p) && !isSled(p) && !isPatrol(p) && (input.throwPressed || (p.def.weapon === "smg" && input.fire)) && p.throwCd <= 0) {
    if (p.def.weapon === "bash") doMammothBash(m, p);
    else if (p.def.weapon === "sword") swingSword(m, p);
    else if (p.def.weapon === "shotgun") doLionShotgun(m, p);
    else if (p.def.weapon === "smg") startSmgBurst(m, p);
    else throwFire(m, p);
  }
  // Character special ability (Grenade launcher / Lion Roar / Glide Fish Escort / Axolotl Healing Flag / AA Turret / Flares & Chaff)
  if (!stunned && !p.diving && input.special && specialReady(p)) {
    if (p.def.ability === "grenade") fireGrenade(m, p, input.specialOne ? 1 : grenadesLeft(p));
    else if (p.def.ability === "shieldbash") startShieldBash(m, p);
    else if (p.def.ability === "ram") startRigBash(m, p);
    else if (p.def.ability === "roar") doLionRoar(m, p);
    else if (p.def.ability === "escort") doGlideEscort(m, p);
    else if (p.def.ability === "healflag") doHealFlag(m, p);
    else if (p.def.ability === "aaturret") turretButton(m, p);
    else if (p.def.ability === "flares") deployFlares(m, p);
    else if (p.def.ability === "gunswap") swapGun(m, p);
    else if (p.def.ability === "snowball") throwSnowball(m, p, input.specialOne);
  }
  // Apache Parrot auto-countermeasure: automatically fires flares & chaff when a missile tries to lock on or chase it.
  if (!stunned && p.def.ability === "flares" && p.specialCd <= 0 && p.flareT <= 0 && threatenedByMissile(m, p)) {
    deployFlares(m, p);
  }
  if (!stunned && input.useItem && p.item && !itemWaits(p)) useItem(m, p);
  if (!stunned && input.plant && p.medic) plantRespawn(m, p);
  if (!stunned && input.tower && m.mode === "conquest") deployTower(m, p);
  if (!stunned && input.carrierSprint && p.carrying >= 0 && p.carrierSprintCd <= 0) {
    p.carrierSprintT = 1.6;
    p.carrierSprintCd = 7.0;
    m.events.push({ kind: "carrierSprint", x: p.x, y: p.y + 0.5, z: p.z, player: p.id });
  }
  if (!stunned && input.flagToss && p.carrying >= 0) {
    tossFlag(m, p);
  }
}

/** Advance a player's live combat & objective Combo chain. */
export function bumpCombo(p: Player | undefined): void {
  if (!p || p.out > 0) return;
  p.combo = Math.min(99, p.combo + 1);
  p.comboT = 5.5;
}

/**
 * Jump, hold to float, ledge coyote grace, and chain timed hop-taps for water animals on land.
 * `held` is whether a person is holding Jump (undefined for CPUs): letting go while rising cuts the jump short.
 */
function landJump(m: Match, p: Player, jumpDown: boolean, coyoteMax = 0, held?: boolean): void {
  if (p.onSurface) p.coyoteT = coyoteMax;
  else p.coyoteT = Math.max(0, p.coyoteT - STEP);
  if (jumpDown && !p.jumpWasHeld && (p.onSurface || p.coyoteT > 0)) {
    p.coyoteT = 0;
    if (p.diving) {
      p.diving = false;
      p.y = m.field.surfaceAt(p.x, p.z);
    }
    if (p.def.cls === "water" && !m.field.isWater(p.x, p.z) && p.hopWindowT > 0) {
      p.hopChain = Math.min(2, p.hopChain + 1);
      p.hopBoostT = p.hopChain >= 2 ? 1.25 : 0.9;
      p.hopWindowT = 0;
      const boostSpeed = p.def.landSpeed * (p.hopChain >= 2 ? tune.hopBoost2 : tune.hopBoost1);
      p.speed = Math.max(p.speed, boostSpeed);
      m.events.push({ kind: "hopBoost", x: p.x, y: p.y, z: p.z, player: p.id, chain: p.hopChain });
    }
    p.vy = jumpSpeedOf(p);
    p.onSurface = false;
    markEvade(m, p);
    // People get the shaped arc; CPUs keep the plain one their jumping is tuned for.
    p.jumpArc = held !== undefined;
    p.jumpCut = held === true;
    m.events.push({ kind: "jump", player: p.id });
  }
  if (p.jumpCut) {
    if (p.vy <= 0 || !p.jumpArc) p.jumpCut = false;
    else if (held === false) {
      p.vy = Math.min(p.vy, jumpSpeedOf(p) * tune.jumpCut);
      p.jumpCut = false;
    }
  }
  let g = tune.gravity;
  if (!p.onSurface && jumpDown && p.floatLeft > 0) {
    p.floatLeft -= STEP;
    if (p.vy < 2) g *= 0.3;
    else if (p.jumpArc && p.vy <= 0) g *= tune.apexGravity;
  } else if (p.jumpArc && !p.onSurface && p.vy <= 0) {
    // Hang a moment at the top, then come down with weight.
    g *= p.vy > -tune.apexBand ? tune.apexGravity : tune.fallGravity;
  }
  p.jumpWasHeld = jumpDown;
  p.vy -= g * STEP;
  p.y += p.vy * STEP;
}

/** How fast it leaves the ground on Jump: the Mech Frog's frog form leaps far higher than the fighter hops. */
function jumpSpeedOf(p: Player): number {
  return p.leaping ? tune.leapJump : p.def.jumpSpeed;
}

/**
 * The Mech Frog's frog form gets along by bounding: on the move on land it leaves the ground again each time it comes
 * down. The bound leaves Jump open the whole way (coyoteT), so a press mid-bound kicks off into the big leap at once.
 */
function bound(m: Match, p: Player): void {
  if (!p.onSurface || Math.abs(p.speed) < 2 || (!m.field.lava && m.field.isWater(p.x, p.z))) return;
  p.vy = tune.leapHop;
  p.onSurface = false;
  p.jumpArc = true;
  p.jumpCut = false;
  p.coyoteT = 1;
}

/** Land on the ground or the water, opening a timed hop-tap window for water animals on land. */
function settle(m: Match, p: Player, surf: number, water: boolean): void {
  if (p.y <= surf) {
    if (!p.onSurface) {
      if (water && p.vy < -4) m.events.push({ kind: "splash", x: p.x, z: p.z, player: p.id });
      // The Mech Frog has its own way over land.
      if (!water && p.def.cls === "water" && !p.def.leapForm) p.hopWindowT = tune.hopWindow;
    }
    p.y = surf;
    p.vy = 0;
    p.onSurface = true;
    p.jumpArc = false;
    p.jumpCut = false;
    p.floatLeft = p.def.floatTime;
  } else if (p.onSurface && p.y - surf < 0.6 && p.vy <= 0) {
    p.y = surf;
  } else if (p.y - surf > 0.6) {
    p.onSurface = false;
  }
}

/**
 * A flyer holds its chosen height over the ground or water: `climb` raises it (up to 1) or dives (down to -1), and
 * letting go holds the height it's at. A fast dive is a swoop: it gathers speed that lasts a moment after leveling out.
 */
/** A push that turns a helicopter on the spot without moving it (it turns over 0.01 and moves over 0.06). */
const HOVER_TURN = 0.04;

/** How fast a helicopter can yaw now (radians a second): quickest hovering, a bit slower flat out. */
export function heliYawRate(p: Player): number {
  const frac = Math.min(1, Math.abs(p.speed) / Math.max(1, p.def.airSpeed));
  return p.def.turnRate * (tune.heliYaw + (tune.heliYawFast - tune.heliYaw) * frac);
}

/**
 * A helicopter's steering. It yaws toward the pointed direction (any push over 0.01 turns it, so a bare sliver of a
 * push spins it on the spot) and flies by how far it's pushed (over 0.06), forward, or backward slowly while backing
 * up. Asked to go somewhere well off its nose it mostly turns first, as a helicopter pivots. Let go, it eases down
 * to a hover and sits there. Sets the heading and p.speed; movePlayer turns them into motion.
 */
function steerHeli(m: Match, p: Player, input: Input, mag: number, back: boolean): void {
  let facing = 0;
  if (mag > 0.01) {
    const want = wrapAngle(Math.atan2(input.dirX, input.dirZ) + (back ? Math.PI : 0));
    const maxTurn = heliYawRate(p) * STEP;
    p.heading = wrapAngle(p.heading + clamp(wrapAngle(want - p.heading), -maxTurn, maxTurn));
    facing = Math.cos(wrapAngle(want - p.heading));
  }
  // Set down, its skids hold it where it is (it can still swing round on them); it moves once it lifts off.
  const push = mag > 0.06 && !p.onSurface ? mag : 0;
  const boost = p.cpu ? Math.max(1, (p.skill ?? m.tierSkills[p.team][p.mind.tier]).pace) : 1;
  const top = speedFor(m, p) * boost;
  const agile = p.def.weapon === "dualmg" ? tune.apacheAgile : 1;
  const backScale = p.def.weapon === "dualmg" ? tune.heliBack * 1.35 : tune.heliBack;
  const target = back ? -top * push * backScale * Math.max(0, facing) : top * push * Math.max(0.25, facing);
  const rate = (Math.abs(target) > Math.abs(p.speed) && Math.sign(target) !== -Math.sign(p.speed) ? tune.heliAccel : tune.heliBrake) * agile;
  p.speed += clamp(target - p.speed, -rate * STEP, rate * STEP);
}

/** Whether there's a flag to grab (or a fallen one of ours to save) or an item to pick up close by, about where `p` is flying. */
function takesBelow(m: Match, p: Player): boolean {
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  const near = (x: number, z: number): boolean => {
    const dx = x - p.x;
    const dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    // On its way over it (or right on top of it): not one it's passing or has left behind.
    return d2 < 13 * 13 && (d2 < 9 || dx * fx + dz * fz > 0.8 * Math.sqrt(d2));
  };
  for (const f of m.flags) {
    const mine = f.team === p.team ? f.state === "dropped" : f.state !== "carried" && p.carrying < 0 && p.grabCd <= 0;
    if (mine && near(f.x, f.z)) return true;
  }
  if (p.item === null) {
    for (const s of m.stations) if (s.cd <= 0 && near(s.x, s.z)) return true;
    for (const c of m.craters) if (c.item && near(c.x, c.z)) return true;
  }
  return false;
}

function fly(m: Match, p: Player, climb: number): void {
  const surf = m.field.surfaceAt(p.x, p.z);
  const skimming = p.def.special === "glidedive" && p.glideDiveT > 0 && m.field.isWater(p.x, p.z) && !m.field.lava;
  // A nuke run takes the bomber up past its usual ceiling (never with a flag, which has to stay in reach).
  const run = raining(p);
  const nuking = p.nukeT > 0 && p.carrying < 0 && !run;
  // The Stealth Eagle's bombing run: up to where its bombs have room to fall, and level.
  if (run && p.carrying < 0 && p.alt < STEALTH.rainHeight) p.alt = Math.min(STEALTH.rainHeight, p.alt + STEALTH.rainClimb * STEP);
  const top = p.carrying >= 0 ? tune.flyCarryCeiling : nuking ? tune.nukeHeight : ceilingOf(p.def, tune.flyCeiling);
  const climbing = nuking && p.nukeT > tune.nukeRun - tune.nukeDropAt;
  if (climbing) {
    p.alt = Math.min(top, p.alt + tune.nukeClimb * STEP);
    climb = 0;
  }
  const heli = isHeli(p.def);
  const agile = heli && p.def.weapon === "dualmg" ? 1.35 : 1;
  const stuntClimb = !heli && (p.rollT > 0 || p.loopT > 0) ? 1.35 : 1;
  if (climb > 0.05) p.alt += climb * (heli ? tune.heliRise * agile : tune.climbRate * stuntClimb) * STEP;
  else if (climb < -0.05) p.alt += climb * (heli ? tune.heliSink * agile : tune.diveRate * stuntClimb) * STEP;
  // A helicopter that has slowed down over dry ground can sink all the way and land; anything else stops at flyHeight.
  const landable = heli && !m.field.isWater(p.x, p.z) && (p.onSurface || Math.abs(p.speed) < tune.heliLandSpeed);
  p.alt = clamp(skimming ? tune.flyHeight : p.alt, landable ? 0 : flyFloor(m, p), Math.max(tune.flyHeight, top));
  // Up and over in a loop: it rises to loopHeight at the top and comes back down to where it started.
  const rise = p.loopT > 0 ? tune.loopHeight * Math.sin(Math.PI * (1 - p.loopT / tune.loopTime)) : 0;
  // Cruising high, the bomber dips by itself over a flag or an item it can take, and climbs back after.
  const lift = snipeLift(p);
  const dips = !!p.def.highFlyer && !nuking && lift <= 0 && climb <= 0.05 && p.alt > tune.flyHeight && p.alt <= p.def.highFlyer.cruise + 1.5 && takesBelow(m, p);
  const cruise = (skimming ? 0.85 : dips ? tune.flyHeight : p.alt) + rise + lift;
  const gap = surf + cruise - p.y;
  if (p.loopT > 0) {
    // The loop flies its own path; nothing eases it.
    p.vy = clamp(gap / STEP, -20, 20);
    p.y += p.vy * STEP;
    p.onSurface = false;
    p.floatLeft = 0;
    return;
  }
  // A helicopter sinks gently: no plane's dive (or the swoop that comes out of one).
  const diving = climb < -0.05 && !heli;
  const fall = diving ? tune.diveRate * 1.25 : heli ? tune.heliSink : 6;
  if (gap < -0.5 && p.vy > -fall && !diving) p.vy = Math.max(-fall, p.vy - tune.gravity * 0.5 * STEP);
  else p.vy += (clamp(gap * 6, -fall, climbing ? tune.nukeClimb * 1.1 : 9) - p.vy) * Math.min(1, 12 * STEP);
  if (p.vy < -7) p.swoopT = tune.swoopTime;
  else p.swoopT = Math.max(0, p.swoopT - STEP);
  p.y += p.vy * STEP;
  if (landable && p.alt <= 0.01 && p.y <= surf + 0.25) {
    // Down on its skids: it sits there, rotor idling, until told to lift off.
    p.alt = 0;
    p.y = surf;
    p.vy = 0;
    p.swoopT = 0;
    p.onSurface = true;
    p.floatLeft = 0;
    return;
  }
  if (p.y < surf + 0.2) {
    p.y = surf + 0.2;
    p.vy = Math.max(0, p.vy);
  }
  if (p.onSurface) m.events.push({ kind: "jump", player: p.id });
  p.onSurface = false;
  p.floatLeft = 0;
}

function conquestKillPoints(m: Match, team: Team): number {
  let held = 0;
  for (const cf of m.controlFlags) if (cf.owner === team) held++;
  return held >= 3 ? 3 : held === 2 ? 2 : 1;
}

/**
 * Kill streaks, assists, +0.5 kill heal, a glad face, Conquest kill multiplier, and floating crown leadership.
 */
function countStreak(m: Match, p: Player, owner: Player | undefined): void {
  const ended = p.streak;
  p.streak = 0;
  p.multi = 0;
  p.outs++;
  if (!owner || owner.team === p.team) return;
  owner.kos += 1;
  // Toward the Night Bat's next nuke: only what it knocks out from the bomber, and not with a nuke.
  if (owner.def.special === "nuke" && !nukeGoingOff && owner.nukeKills < tune.nukeKills) {
    owner.nukeKills++;
    if (owner.nukeKills >= tune.nukeKills) m.events.push({ kind: "nukeReady", player: owner.id });
  }
  // Kill restores half a heart, and it's glad of it.
  owner.hp = Math.min(owner.maxHp, owner.hp + tune.killHeal);
  owner.celebrateT = 0.85;
  // Credit assists to teammates who damaged victim within assistWindow.
  const credited = new Set<number>();
  for (const entry of p.damageLog) {
    if (entry.by === owner.id || credited.has(entry.by) || m.time - entry.at > tune.assistWindow) continue;
    const ally = m.players[entry.by];
    if (!ally || ally.team !== owner.team) continue;
    credited.add(entry.by);
    ally.assists++;
    ally.score += 4;
    m.events.push({ kind: "assist", x: p.x, y: p.y + 0.8, z: p.z, player: ally.id, victim: p.id });
  }
  p.damageLog.length = 0;

  if (m.mode === "deathmatch") m.scores[owner.team] += 1;
  else if (m.mode === "conquest") {
    const pts = conquestKillPoints(m, owner.team);
    m.points[owner.team] = Math.min(CONQUEST_TARGET, m.points[owner.team] + pts);
    m.scores[owner.team] = Math.min(CONQUEST_TARGET, Math.floor(m.points[owner.team]));
  }

  owner.streak++;
  owner.bestStreak = Math.max(owner.bestStreak, owner.streak);
  owner.multi = m.time - owner.multiT <= tune.multiWindow ? owner.multi + 1 : 1;
  owner.multiT = m.time;
  const shutdown = ended >= 3 ? tune.shutdownBonus : 0;
  const bonus = Math.min(tune.streakBonusMax, tune.streakBonus * (owner.streak - 1)) + shutdown;
  owner.score += bonus;
  if (owner.streak >= 2 || owner.multi >= 2) {
    m.events.push({ kind: "streak", x: p.x, y: p.y + 1.2, z: p.z, player: owner.id, n: owner.streak, multi: owner.multi, bonus });
  }
  if (shutdown) m.events.push({ kind: "shutdown", x: p.x, y: p.y + 0.9, z: p.z, player: p.id, by: owner.id, n: ended });
  // Kill-leader crown payoff: knocking out the crown wearer grants 4s speed + faster firing (stacks with killHeal).
  if (m.crownHolder === p.id) {
    owner.crownBuffT = tune.crownBuffTime;
    m.events.push({ kind: "crownSlay", x: p.x, y: p.y + 1.2, z: p.z, player: owner.id, victim: p.id });
  }
  // Private Rival Nemesis & Revenge Pop: 2 unavenged KOs by the same rival marks them as your private Nemesis.
  // Tracked only for non-CPU players so bot grudge/nemesis AI and bot balance stay untouched.
  const nem = recordNemesisKo(m.nemesis, p.id, owner.id, {
    trackVictim: !p.cpu,
    trackKiller: !owner.cpu,
  });
  if (nem.revenge) {
    owner.revengeBuffT = REVENGE_BURST_TIME;
    m.events.push({ kind: "revengePop", x: p.x, y: p.y + 1.2, z: p.z, player: owner.id, victim: p.id });
  }
  updateCrownHolder(m);
}

/**
 * The Glide Fish's special: a volley of homing paper missiles fanned out ahead, each after a different enemy (flag
 * carriers first), with a long reload.
 */
function fireMissiles(m: Match, p: Player): void {
  if (p.bombCd > 0) return;
  p.bombCd = tune.fishReload;
  const taken: number[] = [];
  const n = tune.fishMissiles;
  for (let i = 0; i < n; i++) {
    const t = missileTarget(m, p.team, p.x, p.z, p.heading, taken) ?? missileTarget(m, p.team, p.x, p.z, p.heading);
    if (t) taken.push(t.id);
    launch(m, p, (i - (n - 1) / 2) * 0.35, t ? t.id : -2);
  }
  m.events.push({ kind: "missiles", x: p.x, y: p.y, z: p.z, player: p.id, n });
}

/** A flyer's bomb, once it's loaded: falls from under it, carrying a little of its speed. */
function dropBomb(m: Match, p: Player): void {
  if (p.def.special === "missiles") return fireMissiles(m, p);
  if (p.bombCd > 0) return;
  p.bombCd = tune.bombReload;
  const bomb: Firecracker = {
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: p.x,
    y: p.y - 0.4,
    z: p.z,
    vx: Math.sin(p.heading) * p.speed * 0.7,
    vy: -3,
    vz: Math.cos(p.heading) * p.speed * 0.7,
    skidding: false,
    life: 5,
    bomb: true,
  };
  m.fires.push(bomb);
  m.events.push({ kind: "throw", x: bomb.x, y: bomb.y, z: bomb.z, player: p.id });
}

/** Axolotl Heal Cluster Bomb: 11s cooldown, falls and deals 0.5 heart blast to enemies + splits into 3 heal pickups. */
function dropHealClusterBomb(m: Match, p: Player): void {
  if (p.bombCd > 0) return;
  p.bombCd = tune.healBombCooldown;
  const bomb: Firecracker = {
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: p.x,
    y: p.y - 0.4,
    z: p.z,
    vx: Math.sin(p.heading) * p.speed * 0.65,
    vy: -3,
    vz: Math.cos(p.heading) * p.speed * 0.65,
    skidding: false,
    life: 5,
    bomb: true,
    healCluster: true,
    style: "healbomb",
  };
  m.fires.push(bomb);
  m.events.push({ kind: "throw", x: bomb.x, y: bomb.y, z: bomb.z, player: p.id });
}

/**
 * The teammate a medic's heal beam grabs when it reaches out: the nearest one
 * up and within grab range (a little inside the break range, so a teammate at
 * the edge doesn't flicker on and off the beam).
 */
export function healBeamPick(m: Match, p: Player): Player | undefined {
  let best: Player | undefined;
  let bestD = tune.healBeamGrab;
  m.spatial.forEachNear(m.players, p.x, p.z, tune.healBeamGrab + 1, (o) => {
    if (o.team !== p.team || o.id === p.id || o.out > 0) return;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d <= bestD) {
      bestD = d;
      best = o;
    }
  });
  return best;
}

/**
 * Axolotl hold-to-heal beam: while the button is held the beam grabs the
 * nearest teammate and stays on them, healing 1 heart / 1.6s (best at 4-8u).
 * Letting go, or either of you getting past 10u, breaks it and it snaps back
 * into the helicopter; still holding, it reaches for whoever is nearest then.
 */
function stepHealBeam(m: Match, p: Player, held: boolean): void {
  let cur = p.healTarget >= 0 ? m.players[p.healTarget] : undefined;
  if (cur && (!held || cur.team !== p.team || cur.id === p.id || cur.out > 0 || Math.hypot(cur.x - p.x, cur.z - p.z) > tune.healBeamMax)) {
    cur = undefined;
  }
  if (!cur && held) {
    cur = healBeamPick(m, p);
    if (cur && cur.id !== p.healTarget) p.healTick = 0;
  }
  if (!cur) {
    p.healTarget = -1;
    p.healTick = 0;
    return;
  }
  p.healTarget = cur.id;
  const dist = Math.hypot(cur.x - p.x, cur.z - p.z);
  if (cur.hp < cur.maxHp) {
    // Full 1 heart / 1.6s rate inside the 4-8u optimal band; slightly gentler (0.85x) outside 4-8u up to 10u.
    const rate = dist >= tune.healBeamSweetMin && dist <= tune.healBeamSweetMax ? 1 : 0.85;
    p.healTick += STEP * rate;
    if (p.healTick >= tune.healBeamInterval) {
      p.healTick -= tune.healBeamInterval;
      cur.hp = Math.min(cur.maxHp, Math.round((cur.hp + 1) * 2) / 2);
      p.score += 2;
      m.events.push({ kind: "healBeam", x: cur.x, y: cur.y + 1.0, z: cur.z, player: p.id, target: cur.id });
    }
  } else {
    p.healTick = 0;
  }
}

/** Axolotl Special: plant a Healing Flag (16u radius, 1 heart/s to teammates, 2s invuln then 3 hits, lasts 10s, 90s cd). */
function doHealFlag(m: Match, p: Player): void {
  p.specialCd = tune.healFlagCooldown;
  // Replace any existing healing flag from this same Axolotl.
  for (let i = m.healFlags.length - 1; i >= 0; i--) {
    if (m.healFlags[i].owner === p.id) m.healFlags.splice(i, 1);
  }
  const fy = m.field.surfaceAt(p.x, p.z);
  const hf: HealFlag = {
    id: m.nextHealFlagId++,
    owner: p.id,
    team: p.team,
    x: p.x,
    y: fy,
    z: p.z,
    radius: tune.healFlagRadius,
    life: tune.healFlagDuration,
    shieldT: tune.healFlagShield,
    hitsLeft: tune.healFlagHits,
    healTick: 0,
  };
  m.healFlags.push(hf);
  p.score += 3;
  m.events.push({ kind: "healFlagPlant", x: hf.x, y: hf.y, z: hf.z, player: p.id, team: p.team, id: hf.id });
  if (p.cpu) tryBotCallout(m, p, "medic_flag", undefined, true, 1.8);
}

/** Glide Fish Special: summon 3 orbiting 1-HP mini fish (30s duration, 90s cd, 0.5-dmg homing mini rocket every 5s). */
function doGlideEscort(m: Match, p: Player): void {
  p.specialCd = tune.escortCooldown;
  // Replace any existing escort owned by this Glide Fish.
  for (let i = m.miniFish.length - 1; i >= 0; i--) {
    if (m.miniFish[i].owner === p.id) m.miniFish.splice(i, 1);
  }
  for (let slot = 0; slot < tune.escortCount; slot++) {
    const angle = (slot / tune.escortCount) * Math.PI * 2;
    const x = p.x + Math.cos(angle) * tune.escortOrbitRadius;
    const z = p.z + Math.sin(angle) * tune.escortOrbitRadius;
    m.miniFish.push({
      id: m.nextMiniFishId++,
      owner: p.id,
      team: p.team,
      slot,
      hp: tune.escortHp,
      life: tune.escortDuration,
      // Prompt opening volley staggered cleanly, then strictly every 5s.
      fireCd: 1.0 + slot * 0.4,
      angle,
      x,
      y: p.y + 0.15,
      z,
    });
  }
  m.events.push({ kind: "escortSpawn", x: p.x, y: p.y + 0.5, z: p.z, player: p.id });
}

/** Update orbiting Glide Fish escorts: circle tightly around owner, fire 1 homing 0.5-dmg mini rocket every 5s. */
function stepMiniFish(m: Match): void {
  for (let i = m.miniFish.length - 1; i >= 0; i--) {
    const mf = m.miniFish[i];
    const owner = m.players[mf.owner];
    mf.life -= STEP;
    if (!owner || owner.out > 0 || mf.life <= 0 || mf.hp <= 0) {
      m.miniFish.splice(i, 1);
      continue;
    }
    mf.angle = (mf.angle + 2.4 * STEP) % (Math.PI * 2);
    const r = tune.escortOrbitRadius;
    mf.x = owner.x + Math.cos(mf.angle) * r;
    mf.z = owner.z + Math.sin(mf.angle) * r;
    mf.y = owner.y + 0.15 + Math.sin(m.time * 4.5 + mf.slot * 2.1) * 0.22;
    mf.fireCd -= STEP;
    if (mf.fireCd <= 0) {
      const target = missileTarget(m, mf.team, mf.x, mf.z, owner.heading, [], tune.escortRange);
      if (target) {
        mf.fireCd = tune.escortFireInterval;
        const a = Math.atan2(target.x - mf.x, target.z - mf.z);
        const sp = tune.missileSpeed * 0.95;
        m.fires.push({
          id: m.nextFireId++,
          owner: mf.owner,
          team: mf.team,
          x: mf.x,
          y: mf.y,
          z: mf.z,
          vx: Math.sin(a) * sp,
          vy: 0,
          vz: Math.cos(a) * sp,
          skidding: false,
          life: 3.2,
          bomb: false,
          homing: target.id,
          damage: tune.escortRocketDamage,
          originX: mf.x,
          originZ: mf.z,
          maxRange: tune.escortRange,
          style: "minirocket",
        });
        m.events.push({ kind: "escortFire", x: mf.x, y: mf.y, z: mf.z, player: mf.owner });
      } else {
        mf.fireCd = 0.25;
      }
    }
  }
}

/** Enemy attack hits an orbiting mini fish: 1 HP each, falling away one by one. */
export function hitMiniFish(m: Match, x: number, y: number, z: number, attackerTeam: Team, radius: number, dmg = 1): boolean {
  for (let i = m.miniFish.length - 1; i >= 0; i--) {
    const mf = m.miniFish[i];
    if (mf.team === attackerTeam) continue;
    const dx = mf.x - x;
    const dz = mf.z - z;
    const dy = mf.y - y;
    if (dx * dx + dz * dz + dy * dy <= radius * radius) {
      mf.hp -= dmg;
      if (mf.hp <= 0) {
        m.miniFish.splice(i, 1);
        m.events.push({ kind: "escortDown", x: mf.x, y: mf.y, z: mf.z, owner: mf.owner, id: mf.id });
      }
      return true;
    }
  }
  return false;
}

/** Step Axolotl Healing Flags: 16u radius, 1 heart/s to teammates inside, 2s invulnerability, 10s duration. */
function stepHealFlags(m: Match): void {
  for (let i = m.healFlags.length - 1; i >= 0; i--) {
    const hf = m.healFlags[i];
    hf.life -= STEP;
    hf.shieldT = Math.max(0, hf.shieldT - STEP);
    if (hf.life <= 0 || hf.hitsLeft <= 0) {
      m.healFlags.splice(i, 1);
      m.events.push({ kind: "healFlagBreak", x: hf.x, y: hf.y, z: hf.z, id: hf.id });
      continue;
    }
    hf.healTick += STEP;
    if (hf.healTick >= 1.0) {
      hf.healTick -= 1.0;
      const nearby = queryPlayers(m, hf.x, hf.z, hf.radius + 1);
      for (const o of nearby) {
        if (o.team !== hf.team || o.out > 0 || o.hp >= o.maxHp) continue;
        if (Math.hypot(o.x - hf.x, o.z - hf.z) <= hf.radius) {
          o.hp = Math.min(o.maxHp, Math.round((o.hp + 1) * 2) / 2);
        }
      }
    }
  }
}

/** Enemy hit on a Healing Flag: ignored during 2s invulnerability, then breaks after 3 hits. */
export function hitHealFlag(m: Match, x: number, z: number, attackerTeam: Team, radius: number): boolean {
  for (let i = m.healFlags.length - 1; i >= 0; i--) {
    const hf = m.healFlags[i];
    if (hf.team === attackerTeam) continue;
    const dx = hf.x - x;
    const dz = hf.z - z;
    if (dx * dx + dz * dz <= (radius + 1.4) ** 2) {
      if (hf.shieldT <= 0) {
        hf.hitsLeft -= 1;
        if (hf.hitsLeft <= 0) {
          m.healFlags.splice(i, 1);
          m.events.push({ kind: "healFlagBreak", x: hf.x, y: hf.y, z: hf.z, id: hf.id });
        }
      }
      return true;
    }
  }
  return false;
}

/** Gift-box-with-wrench heal pickups: heal 1 heart for any damaged teammate OR the Axolotl itself. */
function stepHealPickups(m: Match): void {
  for (let i = m.healPickups.length - 1; i >= 0; i--) {
    const pk = m.healPickups[i];
    pk.life -= STEP;
    if (pk.life <= 0) {
      m.healPickups.splice(i, 1);
      continue;
    }
    const nearby = queryPlayers(m, pk.x, pk.z, 3.2);
    for (const o of nearby) {
      if (o.team !== pk.team || o.out > 0 || o.hp >= o.maxHp) continue;
      if (Math.hypot(o.x - pk.x, o.z - pk.z) <= 2.4 && Math.abs(o.y - pk.y) <= 4.5) {
        o.hp = Math.min(o.maxHp, Math.round((o.hp + tune.healPickupAmount) * 2) / 2);
        m.healPickups.splice(i, 1);
        m.events.push({ kind: "healPickup", x: pk.x, y: pk.y + 0.5, z: pk.z, player: o.id });
        break;
      }
    }
  }
}

/**
 * The confetti gun fires while the trigger is held, tune.confettiRate shots
 * a second with a little spread. Holding it heats the gun; after
 * tune.gunHeat seconds of fire it overheats and won't fire again until it
 * has cooled for tune.gunCool seconds. Let go early and it cools as fast.
 */
function stepGun(m: Match, p: Player, trigger: boolean): void {
  const wasLoading = p.bombCd > 0;
  p.bombCd = Math.max(-60, p.bombCd - STEP);
  if (wasLoading && p.bombCd <= 0) m.events.push({ kind: "bombReady", player: p.id });
  p.gunCd = Math.max(0, p.gunCd - STEP);
  if (p.overheat > 0) {
    p.overheat = Math.max(0, p.overheat - STEP);
    p.heat = p.overheat / tune.gunCool;
    return;
  }
  const firing = trigger && !sheltered(p) && p.out <= 0;
  if (!firing) {
    p.heat = Math.max(0, p.heat - STEP / tune.gunCool);
    return;
  }
  const fireMult = p.crownBuffT > 0 ? tune.crownFireMult : 1;
  p.heat += (STEP / tune.gunHeat) * fireMult;
  if (p.heat >= 1) {
    p.heat = 1;
    p.overheat = tune.gunCool;
    m.events.push({ kind: "overheat", player: p.id });
    return;
  }
  if (p.gunCd > 0) return;
  p.gunCd = (1 / tune.confettiRate) * fireMult;
  const speed = tune.confettiSpeed + Math.max(0, p.speed);
  const x0 = p.x + Math.sin(p.heading) * 1.2;
  const y0 = p.y + 0.3;
  const z0 = p.z + Math.cos(p.heading) * 1.2;
  // The gun locks on to the enemy most nearly ahead and leads them; with
  // nobody ahead it fires along the heading, angled down to chest height.
  const lock = gunTarget(m, p, speed);
  let tx: number;
  let ty: number;
  let tz: number;
  if (lock) {
    [tx, ty, tz] = lock;
  } else {
    tx = p.x + Math.sin(p.heading) * tune.gunAimDist;
    tz = p.z + Math.cos(p.heading) * tune.gunAimDist;
    ty = surfaceHeight(m, tx, tz) + 1;
  }
  const a = Math.atan2(tx - x0, tz - z0) + (m.rng() - 0.5) * 0.05;
  const flat = Math.max(1, Math.hypot(tx - x0, tz - z0));
  const pitch = Math.atan2(ty - y0, flat);
  const shot: Firecracker = {
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: x0,
    y: y0,
    z: z0,
    vx: Math.sin(a) * Math.cos(pitch) * speed,
    vy: Math.sin(pitch) * speed,
    vz: Math.cos(a) * Math.cos(pitch) * speed,
    skidding: false,
    life: tune.confettiLife,
    bomb: false,
    confetti: true,
    seek: lock ? lock[3] : undefined,
  };
  m.fires.push(shot);
  m.events.push({ kind: "spray", x: shot.x, y: shot.y, z: shot.z, player: p.id });
}

/**
 * The helicopter's lock-on capture net. Hold Fire to lock on to an enemy ahead (takes tune.netLockTime,
 * slower than the Jet Raven's missile lock-on); let go once locked to launch a homing net that traps and
 * stuns them for 3 seconds. Tap or release early to toss an unguided net straight ahead.
 */
function stepNet(m: Match, p: Player, held: boolean, tap: boolean, stunned: boolean): void {
  const wasLoading = p.bombCd > 0;
  p.bombCd = Math.max(-60, p.bombCd - STEP);
  if (wasLoading && p.bombCd <= 0) m.events.push({ kind: "bombReady", player: p.id });
  p.heat = 0;
  p.overheat = 0;
  if (stunned || sheltered(p) || p.out > 0) {
    p.lockHoldT = 0;
    p.lockTarget = -1;
    p.lockT = 0;
    return;
  }
  if (held) {
    p.lockHoldT += STEP;
    if (p.throwCd > 0) {
      p.lockTarget = -1;
      p.lockT = 0;
      return;
    }
    const cur = p.lockTarget >= 0 ? m.players[p.lockTarget] : undefined;
    if (cur && lockable(m, p, cur, tune.netLockKeep, tune.netLockRange * 1.15)) {
      if (p.lockT < tune.netLockTime) {
        p.lockT = Math.min(tune.netLockTime, p.lockT + STEP);
        if (p.lockT >= tune.netLockTime) m.events.push({ kind: "lockOn", player: p.id, target: cur.id });
      }
    } else {
      const next = netLockCandidate(m, p);
      p.lockTarget = next ? next.id : -1;
      p.lockT = 0;
    }
    return;
  }
  if (p.lockHoldT > 0 && p.throwCd <= 0) {
    const target = p.lockT >= tune.netLockTime ? p.lockTarget : -1;
    fireCaptureNet(m, p, target);
  } else if (tap && p.throwCd <= 0) {
    fireCaptureNet(m, p, -1);
  }
  p.lockHoldT = 0;
  p.lockTarget = -1;
  p.lockT = 0;
}

/** The enemy the helicopter's capture net locks onto: closest to the nose within netLockRange, prioritizing carriers. */
export function netLockCandidate(m: Match, p: Player): Player | undefined {
  let best: Player | undefined;
  let bestScore = Infinity;
  for (const o of queryPlayers(m, p.x, p.z, tune.netLockRange)) {
    if (!lockable(m, p, o, tune.netLockCone, tune.netLockRange)) continue;
    const off = Math.abs(wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading));
    const score =
      (off / tune.netLockCone + Math.hypot(o.x - p.x, o.z - p.z) / tune.netLockRange) *
      (o.carrying >= 0 ? 0.6 : 1) *
      (o.stun > 0 ? 1.5 : 1);
    if (score < bestScore) {
      bestScore = score;
      best = o;
    }
  }
  return best;
}

function fireCaptureNet(m: Match, p: Player, target: number): void {
  const fireMult = p.crownBuffT > 0 ? tune.crownFireMult : 1;
  p.throwCd = tune.netCooldown * fireMult;
  const speed = tune.netSpeed + Math.max(0, p.speed) * 0.4;
  const x0 = p.x + Math.sin(p.heading) * 1.3;
  const z0 = p.z + Math.cos(p.heading) * 1.3;
  const y0 = Math.max(p.y + 0.65, surfaceHeight(m, x0, z0) + 0.7);
  const locked = target >= 0 ? m.players[target] : undefined;
  let tx: number;
  let ty: number;
  let tz: number;
  if (locked && locked.out <= 0) {
    tx = locked.x;
    ty = locked.y + 0.9;
    tz = locked.z;
  } else {
    tx = p.x + Math.sin(p.heading) * 14;
    tz = p.z + Math.cos(p.heading) * 14;
    ty = surfaceHeight(m, tx, tz) + 0.9;
  }
  const a = Math.atan2(tx - x0, tz - z0);
  const flat = Math.max(1, Math.hypot(tx - x0, tz - z0));
  const flightT = Math.min(tune.netLife, flat / speed);
  const aimY = locked ? ty : ty + 0.5 * (tune.gravity * 0.35) * flightT * flightT;
  const pitch = clamp(Math.atan2(aimY - y0, flat), -1.15, 0.55);
  const shot: Firecracker = {
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: x0,
    y: y0,
    z: z0,
    vx: Math.sin(a) * Math.cos(pitch) * speed,
    vy: Math.sin(pitch) * speed,
    vz: Math.cos(a) * Math.cos(pitch) * speed,
    skidding: false,
    life: tune.netLife,
    bomb: false,
    confetti: false,
    homing: target >= 0 ? target : -2,
    style: "net",
  };
  m.fires.push(shot);
  m.events.push({ kind: "netThrow", x: shot.x, y: shot.y, z: shot.z, player: p.id });
}

/**
 * Where a flyer's confetti should go: the chest of the enemy closest to
 * straight ahead, within tune.gunLockCone of the heading and the shot's
 * reach, led by how far they'll move before the confetti gets there.
 */
function gunTarget(m: Match, p: Player, speed: number): [number, number, number, number] | null {
  const reach = speed * tune.confettiLife;
  let best: [number, number, number, number] | null = null;
  let bestScore = Infinity;
  m.spatial.forEachNear(m.players, p.x, p.z, reach + 2, (o) => {
    // Skip anyone the confetti would only bounce off.
    if (o.team === p.team || o.out > 0 || sheltered(o) || o.stun > 0 || cloaked(o) || protectedFrom(o)) return;
    const ox = o.x - p.x;
    const oz = o.z - p.z;
    const od = Math.hypot(ox, oz);
    // Level or below (down to the ground from part way up; from the very top it has to swoop in first). One flying
    // above is out of the gun's arc, but for the plane a person is chasing from just under it.
    const arc = !p.cpu && o.id === p.engageId && tucksUnder(p, o) ? DOGFIGHT.preyArc : 2;
    if (od > reach || od < 0.5 || o.y > p.y + arc || o.y < p.y - clamp(p.alt + 1, 4, 9)) return;
    const off = Math.abs(wrapAngle(Math.atan2(ox, oz) - p.heading));
    if (off > tune.gunLockCone) return;
    const score = off + od / reach;
    if (score >= bestScore) return;
    bestScore = score;
    const t = od / speed;
    const px = o.x + (o.sx + o.kx) * t;
    const pz = o.z + (o.sz + o.kz) * t;
    // A flyer rides the ground's ups and downs, so aim between where it is and where it's heading.
    const py = flies(o.def) ? (o.y + m.field.surfaceAt(px, pz) + o.alt) / 2 : o.y;
    best = [px, py + 0.9, pz, o.id];
  });
  return best;
}

/**
 * The Jet Raven's confetti minigun: while the trigger is held it pours out rounds from twin barrels under the nose.
 * Each round leaves with the jet's own speed added and then flies straight on like a real bullet, so a stream fired
 * while turning hangs in the air as a curve. It tips the stream down onto an enemy nearly straight ahead (and down
 * at the ground when diving), but never steers a round once it's out. Heat builds as it fires, as for the Eagle's gun.
 */
function stepMinigun(m: Match, p: Player, trigger: boolean, climb: number): void {
  const wasLoading = p.bombCd > 0;
  p.bombCd = Math.max(-60, p.bombCd - STEP);
  if (wasLoading && p.bombCd <= 0) m.events.push({ kind: "bombReady", player: p.id });
  // Kept a step below zero, not at it, so the rounds come at the gun's own rate and not rounded down to whole steps.
  p.gunCd = Math.max(-STEP, p.gunCd - STEP);
  if (p.overheat > 0) {
    p.overheat = Math.max(0, p.overheat - STEP);
    p.heat = p.overheat / tune.minigunCool;
    return;
  }
  if (!trigger || p.out > 0) {
    p.heat = Math.max(0, p.heat - STEP / tune.minigunCool);
    return;
  }
  const fireMult = p.crownBuffT > 0 ? tune.crownFireMult : 1;
  p.heat += (STEP / tune.minigunHeat) * fireMult;
  if (p.heat >= 1) {
    p.heat = 1;
    p.overheat = tune.minigunCool;
    m.events.push({ kind: "overheat", player: p.id });
    return;
  }
  if (p.gunCd > 1e-9) return;
  // The Shark Carrier's flight fires jet by jet, the more of them left the faster.
  const flight = jetsLeft(p);
  p.gunCd += (1 / (flight ? FLEET.jetRate[flight - 1] : tune.minigunRate)) * fireMult;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  // Barrels either side of the nose, taking turns.
  const side = (m.nextFireId & 1) === 0 ? 1 : -1;
  const wing = flight > 1 ? m.nextFireId % flight : 0;
  const ahead = 1.6 - (wing ? FLEET.wingBack : 0);
  const off = side * (flight ? 0.22 : 0.35) + (wing === 1 ? FLEET.wingSide : wing === 2 ? -FLEET.wingSide : 0);
  const x0 = p.x + fx * ahead + fz * off;
  const y0 = p.y + 0.35;
  const z0 = p.z + fz * ahead - fx * off;
  const aim = ravenAim(m, p, tune.minigunSpeed + Math.max(0, p.speed));
  let pitch: number;
  let yaw = p.heading;
  if (aim) {
    const flat = Math.max(1, Math.hypot(aim[0] - x0, aim[2] - z0));
    pitch = Math.atan2(aim[1] - y0, flat);
    yaw += clamp(wrapAngle(Math.atan2(aim[0] - x0, aim[2] - z0) - p.heading), -0.12, 0.12);
  } else if (climb < -0.05 || climb > 0.05) {
    // Nobody in the sights: the stream goes where the nose points, down at the ground in a dive, up in a climb.
    pitch = climb < 0 ? -0.12 + climb * 0.5 : 0.2 * climb;
  } else {
    // Level: flying low it sweeps the ground ahead at chest height; higher up it fires along the nose.
    const ty = m.field.surfaceAt(p.x + fx * 18, p.z + fz * 18) + 1;
    pitch = p.alt < 4 ? clamp(Math.atan2(ty - y0, 18), -0.3, 0.05) : -0.04;
  }
  yaw += (m.rng() - 0.5) * 2 * tune.minigunSpread;
  pitch += (m.rng() - 0.5) * 2 * tune.minigunSpread;
  const speed = tune.minigunSpeed;
  const shot: Firecracker = {
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: x0,
    y: y0,
    z: z0,
    vx: Math.sin(yaw) * Math.cos(pitch) * speed + p.sx,
    vy: Math.sin(pitch) * speed + p.vy * 0.5,
    vz: Math.cos(yaw) * Math.cos(pitch) * speed + p.sz,
    skidding: false,
    life: tune.minigunLife,
    bomb: false,
    confetti: true,
    style: "tracer",
  };
  m.fires.push(shot);
  m.events.push({ kind: "minigun", x: shot.x, y: shot.y, z: shot.z, player: p.id });
}

/** The chest of the enemy the minigun tips its stream onto: nearly straight ahead, in reach, led by its motion. */
function ravenAim(m: Match, p: Player, speed: number): [number, number, number] | null {
  const reach = speed * tune.minigunLife;
  let best: [number, number, number] | null = null;
  let bestScore = Infinity;
  m.spatial.forEachNear(m.players, p.x, p.z, reach + 2, (o) => {
    if (o.team === p.team || o.out > 0 || sheltered(o) || cloaked(o)) return;
    const ox = o.x - p.x;
    const oz = o.z - p.z;
    const od = Math.hypot(ox, oz);
    if (od > reach || od < 1 || o.y > p.y + 4) return;
    const off = Math.abs(wrapAngle(Math.atan2(ox, oz) - p.heading));
    if (off > tune.minigunCone) return;
    const score = off + od / reach;
    if (score >= bestScore) return;
    bestScore = score;
    const t = od / speed;
    best = [o.x + (o.sx + o.kx) * t, o.y + 0.9, o.z + (o.sz + o.kz) * t];
  });
  return best;
}

/**
 * The Apache Parrot's dual side-mounted wing machine guns: fires paired tracer rounds simultaneously from both
 * left and right stub wings, converging onto enemies within dualMgCone (or raking the ground ahead).
 */
function stepDualMg(m: Match, p: Player, trigger: boolean, climb: number): void {
  const wasLoading = p.bombCd > 0;
  p.bombCd = Math.max(-60, p.bombCd - STEP);
  if (wasLoading && p.bombCd <= 0 && p.rocketShots <= 0) {
    p.rocketShots = tune.groundMissileShots;
    m.events.push({ kind: "bombReady", player: p.id });
  }
  p.gunCd = Math.max(-STEP, p.gunCd - STEP);
  if (p.overheat > 0) {
    p.overheat = Math.max(0, p.overheat - STEP);
    p.heat = p.overheat / tune.dualMgCool;
    return;
  }
  if (!trigger || p.out > 0) {
    p.heat = Math.max(0, p.heat - STEP / tune.dualMgCool);
    return;
  }
  const fireMult = p.crownBuffT > 0 ? tune.crownFireMult : 1;
  p.heat += (STEP / tune.dualMgHeat) * fireMult;
  if (p.heat >= 1) {
    p.heat = 1;
    p.overheat = tune.dualMgCool;
    m.events.push({ kind: "overheat", player: p.id });
    return;
  }
  if (p.gunCd > 1e-9) return;
  p.gunCd += (1 / tune.dualMgRate) * fireMult;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  const speed = tune.dualMgSpeed;
  const aim = dualMgAim(m, p, speed + Math.max(0, p.speed) * 0.5);
  const y0 = p.y + 0.55;
  for (const side of [-1, 1] as const) {
    // Wing-mounted machine guns on both left and right stub wings.
    const x0 = p.x + fx * 0.85 + fz * side * tune.dualMgOffset;
    const z0 = p.z + fz * 0.85 - fx * side * tune.dualMgOffset;
    let pitch: number;
    let yaw = p.heading;
    if (aim) {
      const flat = Math.max(1, Math.hypot(aim[0] - x0, aim[2] - z0));
      pitch = Math.atan2(aim[1] - y0, flat);
      yaw += clamp(wrapAngle(Math.atan2(aim[0] - x0, aim[2] - z0) - p.heading), -0.22, 0.22);
    } else if (climb < -0.05 || climb > 0.05) {
      pitch = climb < 0 ? -0.16 + climb * 0.4 : 0.14 * climb;
    } else {
      const look = 15;
      const ty = m.field.surfaceAt(p.x + fx * look, p.z + fz * look) + 0.9;
      pitch = clamp(Math.atan2(ty - y0, look), -0.45, 0.05);
    }
    yaw += (m.rng() - 0.5) * 2 * tune.dualMgSpread;
    pitch += (m.rng() - 0.5) * 2 * tune.dualMgSpread;
    m.fires.push({
      id: m.nextFireId++,
      owner: p.id,
      team: p.team,
      x: x0,
      y: y0,
      z: z0,
      vx: Math.sin(yaw) * Math.cos(pitch) * speed + p.sx * 0.5,
      vy: Math.sin(pitch) * speed + p.vy * 0.35,
      vz: Math.cos(yaw) * Math.cos(pitch) * speed + p.sz * 0.5,
      skidding: false,
      life: tune.dualMgLife,
      bomb: false,
      confetti: true,
      style: "tracer",
    });
  }
  m.events.push({ kind: "dualMg", x: p.x + fx * 0.9, y: y0, z: p.z + fz * 0.9, player: p.id });
}

/** Enemy chest (or hostile Stryker) within the Apache Parrot's dual MG cone, led by target motion. */
function dualMgAim(m: Match, p: Player, speed: number): [number, number, number] | null {
  const reach = speed * tune.dualMgLife;
  let best: [number, number, number] | null = null;
  let bestScore = Infinity;
  m.spatial.forEachNear(m.players, p.x, p.z, reach + 2, (o) => {
    if (o.team === p.team || o.out > 0 || sheltered(o) || cloaked(o)) return;
    const ox = o.x - p.x;
    const oz = o.z - p.z;
    const od = Math.hypot(ox, oz);
    if (od > reach || od < 1 || o.y > p.y + 6) return;
    const off = Math.abs(wrapAngle(Math.atan2(ox, oz) - p.heading));
    if (off > tune.dualMgCone) return;
    const score = off + od / reach;
    if (score >= bestScore) return;
    bestScore = score;
    const t = od / speed;
    best = [o.x + (o.sx + o.kx) * t, o.y + 0.9, o.z + (o.sz + o.kz) * t];
  });
  if (!best && m.stryker && m.stryker.active && m.stryker.team !== p.team) {
    const s = m.stryker;
    const od = Math.hypot(s.x - p.x, s.z - p.z);
    if (od <= reach && od >= 1.5) {
      const off = Math.abs(wrapAngle(Math.atan2(s.x - p.x, s.z - p.z) - p.heading));
      if (off <= tune.dualMgCone) best = [s.x, s.y + 1.8, s.z];
    }
  }
  return best;
}

/**
 * The Apache Parrot's air-to-ground missile: launches from alternating under-wing rocket pods aimed downward at
 * the ground (or a ground enemy / Stryker in front), detonating with splash damage slightly smaller than a bomb.
 */
function fireGroundMissile(m: Match, p: Player, climb: number): void {
  if (p.bombCd > 0 || p.rocketShots <= 0) return;
  const side = p.rocketShots % 2 === 0 ? 1 : -1;
  p.rocketShots--;
  p.bombCd = p.rocketShots > 0 ? tune.groundMissileGap : tune.groundMissileCooldown;
  shootRocket(m, p, climb, side);
}

/**
 * The Shark Carrier's mini helicopter: FIRE held ripples its rockets off, left side, right side, left, right, till the
 * load is spent, then they're loaded again FLEET.rocketReload seconds later (or after that long without firing).
 */
function stepRockets(m: Match, p: Player, trigger: boolean, climb: number): void {
  p.gunCd = Math.max(0, p.gunCd - STEP);
  if (p.bombCd > 0) {
    p.bombCd = Math.max(0, p.bombCd - STEP);
    if (p.bombCd <= 0 && p.rocketShots < FLEET.rockets) {
      p.rocketShots = FLEET.rockets;
      m.events.push({ kind: "bombReady", player: p.id });
    }
  }
  if (!trigger || p.rocketShots <= 0 || p.gunCd > 0 || p.out > 0) return;
  const side = p.rocketShots % 2 === 0 ? 1 : -1;
  p.rocketShots--;
  p.gunCd = FLEET.rocketGap * (p.crownBuffT > 0 ? tune.crownFireMult : 1);
  p.bombCd = FLEET.rocketReload;
  shootRocket(m, p, climb, side);
}

/** A rocket off the left pod (`side` 1) or the right (-1), down at the rival ahead or the ground out in front. */
function shootRocket(m: Match, p: Player, climb: number, side: number): void {
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  const pod = p.craft === HELI ? 0.85 : 1.35;
  const x0 = p.x + fx * 0.9 + fz * side * pod;
  const z0 = p.z + fz * 0.9 - fx * side * pod;
  const y0 = Math.max(p.y + 0.3, m.field.surfaceAt(x0, z0) + 0.6);
  const speed = tune.groundMissileSpeed;
  // Look for a ground foe or hostile Stryker ahead to angle the ground rocket right onto their spot.
  let tx = p.x + fx * clamp(12 + p.alt * 1.35, 10, 26);
  let tz = p.z + fz * clamp(12 + p.alt * 1.35, 10, 26);
  let ty = m.field.surfaceAt(tx, tz) + 0.2;
  let bestScore = Infinity;
  const reach = 38;
  for (const o of queryPlayers(m, p.x, p.z, reach)) {
    if (o.team === p.team || o.out > 0 || sheltered(o) || cloaked(o)) continue;
    const ox = o.x - p.x;
    const oz = o.z - p.z;
    const od = Math.hypot(ox, oz);
    if (od < 3 || od > reach || o.y > p.y + 1.5) continue;
    const off = Math.abs(wrapAngle(Math.atan2(ox, oz) - p.heading));
    if (off > 0.42) continue;
    const score = off * 1.6 + od / reach;
    if (score < bestScore) {
      bestScore = score;
      const lead = (od / speed) * 0.7;
      tx = o.x + (o.sx + o.kx) * lead;
      tz = o.z + (o.sz + o.kz) * lead;
      ty = Math.min(o.y + 0.5, m.field.surfaceAt(tx, tz) + 1.2);
    }
  }
  if (bestScore === Infinity && m.stryker && m.stryker.active && m.stryker.team !== p.team) {
    const s = m.stryker;
    const od = Math.hypot(s.x - p.x, s.z - p.z);
    if (od >= 3 && od <= reach && Math.abs(wrapAngle(Math.atan2(s.x - p.x, s.z - p.z) - p.heading)) <= 0.42) {
      tx = s.x;
      ty = s.y + 1.2;
      tz = s.z;
      bestScore = 0;
    }
  }
  let dx = tx - x0;
  let dy = ty - y0;
  let dz = tz - z0;
  if (bestScore === Infinity && climb < -0.1) dy -= Math.abs(climb) * 3.5;
  const d = Math.hypot(dx, dy, dz) || 1;
  dx /= d;
  dy /= d;
  dz /= d;
  // Ensure the ground missile always pitches at least slightly downward toward the terrain.
  if (dy > -0.1) {
    dy = -0.18;
    const n = Math.hypot(dx, dy, dz) || 1;
    dx /= n;
    dy /= n;
    dz /= n;
  }
  m.fires.push({
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: x0,
    y: y0,
    z: z0,
    vx: dx * speed,
    vy: dy * speed,
    vz: dz * speed,
    skidding: false,
    life: tune.groundMissileLife,
    bomb: false,
    confetti: false,
    homing: -2,
    style: "groundmissile",
  });
  m.events.push({ kind: "groundMissile", x: x0, y: y0, z: z0, player: p.id });
}

/** Step an Apache Parrot ground-attack missile: flies fast toward the ground and bursts with splash smaller than a bomb. */
function stepGroundMissile(m: Match, f: Firecracker): boolean {
  f.vy -= tune.gravity * 0.22 * STEP;
  f.x += f.vx * STEP;
  f.y += f.vy * STEP;
  f.z += f.vz * STEP;
  if (!inWorld(f.x, f.z)) {
    m.events.push({ kind: "fizzle", x: f.x, y: f.y, z: f.z });
    return false;
  }
  const surf = surfaceHeight(m, f.x, f.z);
  if (f.y <= surf + 0.2) {
    groundMissileBlast(m, f, f.x, surf, f.z);
    return false;
  }
  if (hitBuilding(m, f.x, f.z, f.y, 0) || f.life <= 0) {
    groundMissileBlast(m, f, f.x, Math.max(surf, f.y), f.z);
    return false;
  }
  if (m.stryker && m.stryker.active && m.stryker.team !== f.team) {
    const sdx = m.stryker.x - f.x;
    const sdz = m.stryker.z - f.z;
    const r = tune.strykerRadius + 0.6;
    if (sdx * sdx + sdz * sdz < r * r && f.y >= m.stryker.y - 0.5 && f.y <= m.stryker.y + 4.3) {
      groundMissileBlast(m, f, f.x, f.y, f.z);
      return false;
    }
  }
  for (const o of queryPlayers(m, f.x, f.z, 2.5)) {
    if (o.team === f.team || o.out > 0 || sheltered(o)) continue;
    const dx = o.x - f.x;
    const dy = o.y + 0.8 - f.y;
    const dz = o.z - f.z;
    if (dx * dx + dy * dy + dz * dz < 1.6 * 1.6) {
      groundMissileBlast(m, f, f.x, f.y, f.z);
      return false;
    }
  }
  return true;
}

/** Apache Parrot ground missile splash detonation: slightly smaller blast radius than a flyer bomb. */
function groundMissileBlast(m: Match, f: Firecracker, x: number, y: number, z: number): void {
  m.events.push({ kind: "boom", x, y, z, player: f.owner, small: true });
  const r = tune.groundMissileRadius;
  const r2 = r * r;
  const core2 = tune.groundMissileCore * tune.groundMissileCore;
  for (const p of queryPlayers(m, x, z, r + 2)) {
    if (p.team === f.team || p.out > 0 || p.stun > 0 || sheltered(p)) continue;
    const dx = p.x - x;
    const dz = p.z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < r2 && Math.abs(p.y + 0.6 - y) < 3.4) {
      const core = d2 < core2;
      pop(m, p, f.owner, dx || 1, dz, core ? 1.5 : 1, core ? tune.groundMissileCoreDamage : tune.groundMissileDamage);
    }
  }
  hitMiniFish(m, x, y + 1, z, f.team, r, tune.groundMissileDamage);
  hitHull(m, x, y, z, r, f.team, tune.groundMissileDamage, f.owner, "blast");
  hitHealFlag(m, x, z, f.team, r);
  damageBuildingsAt(m, x, z, r + 1.5, 2);
  damageTowersAt(m, x, z, r + 0.8, f.team, 2);
  damageStrykerAt(m, x, z, r + 0.8, f.team, 2.2, f.owner);
}

/** True when a hostile homing missile is chasing `p` or an enemy launcher/Stryker is actively locking onto `p`. */
function threatenedByMissile(m: Match, p: Player): boolean {
  for (const f of m.fires) {
    if (f.team === p.team || f.homing !== p.id) continue;
    if (Math.hypot(f.x - p.x, f.z - p.z) < 48) return true;
  }
  for (const o of m.players) {
    if (o.team === p.team || o.out > 0) continue;
    // Not a laser's: flares only beat that at the right moment, and choosing it is up to whoever flies.
    if (o.lockTarget === p.id && o.lockT >= 0.25 && o.def.ability !== "laser") return true;
  }
  if (m.stryker && m.stryker.active && m.stryker.team !== p.team && m.stryker.phase !== "flipping") {
    const idx = m.stryker.lockIds.indexOf(p.id);
    if (idx >= 0 && (m.stryker.lockTs[idx] ?? 0) >= 0.35) return true;
  }
  return false;
}

/**
 * Apache Parrot Flares & Chaff countermeasures: dumps burning magnesium flares and shimmering chaff ribbons,
 * immediately breaking all incoming missile locks/chasers and blocking new locks for tune.flareTime seconds.
 */
function deployFlares(m: Match, p: Player): void {
  p.flareT = tune.flareTime;
  markEvade(m, p);
  shakeOff(m, p);
  p.specialCd = tune.flareCooldown;
  // Shake off every hostile homing missile / net currently chasing this helicopter and decoy it off-axis.
  for (const f of m.fires) {
    if (f.team === p.team || f.homing !== p.id) continue;
    f.dodged = p.id;
    f.homing = -2;
    const speed = Math.hypot(f.vx, f.vz) || 1;
    const ang = Math.atan2(f.vx, f.vz) + (m.rng() < 0.5 ? 0.45 : -0.45);
    f.vx = Math.sin(ang) * speed;
    f.vz = Math.cos(ang) * speed;
    f.vy = Math.min(f.vy, -3);
  }
  // Break active locks held by enemy Ravens, Tank Turtle AA turrets, or Heli Axolotls.
  for (const o of m.players) {
    if (o.team !== p.team && o.lockTarget === p.id && o.def.ability !== "laser") {
      o.lockTarget = -1;
      o.lockT = 0;
    }
  }
  // Strip lock from hostile Cow-Piloted Stryker scanner too.
  if (m.stryker && m.stryker.active && m.stryker.team !== p.team) {
    const idx = m.stryker.lockIds.indexOf(p.id);
    if (idx >= 0) {
      m.stryker.lockIds.splice(idx, 1);
      m.stryker.lockTs.splice(idx, 1);
    }
  }
  m.events.push({ kind: "flares", x: p.x, y: p.y + 0.5, z: p.z, player: p.id });
}

/**
 * The Night Bat's bomber: its bomb loading, and whichever gun it's on. `fire` is FIRE held, `tap` a press of it, and
 * `sniping` whether it's in its sniping position. Everything here is what it does each step it can act.
 */
function stepBomber(m: Match, p: Player, fire: boolean, tap: boolean, sniping: boolean): void {
  const wasLoading = p.bombCd > 0;
  p.bombCd = Math.max(-60, p.bombCd - STEP);
  if (wasLoading && p.bombCd <= 0) m.events.push({ kind: "bombReady", player: p.id });
  p.gunCd = Math.max(-STEP, p.gunCd - STEP);
  p.tiltT = Math.max(0, p.tiltT - STEP);
  // Up at the top of its climb, it lets the nuke go.
  const drop = tune.nukeRun - tune.nukeDropAt;
  if (p.nukeT > 0 && p.nukeT <= drop && p.nukeT + STEP > drop) dropNuke(m, p);
  if (p.gunMode === 1) {
    p.heat = p.overheat > 0 ? (p.overheat = Math.max(0, p.overheat - STEP)) / tune.bellyCool : Math.max(0, p.heat - STEP / tune.bellyCool);
    stepSnipe(m, p, sniping);
  } else stepBelly(m, p, fire || tap);
}

/** SPECIAL: from the belly turret to the sniping position, or back. */
function swapGun(m: Match, p: Player): void {
  p.gunMode = p.gunMode === 1 ? 0 : 1;
  p.specialCd = tune.gunSwapTime;
  p.snipeN = 0;
  p.tiltT = 0;
  p.scopeT = 0;
  p.closeYaw = 0;
  p.aimPitch = 0;
  m.events.push({ kind: "gunSwap", x: p.x, y: p.y, z: p.z, player: p.id, n: p.gunMode });
}

/** Where the belly turret turns, under the bomber's nose. */
export function bellyMount(p: { x: number; y: number; z: number; heading: number }): [number, number, number] {
  return [p.x + Math.sin(p.heading) * 0.55, p.y + 0.3, p.z + Math.cos(p.heading) * 0.55];
}

/**
 * The belly turret, each step: it swings onto its target (see bellyTarget) while FIRE is held and fires down its
 * barrels, wherever they point by then; with nobody there it rakes the ground ahead. Let go and it swings back.
 */
function stepBelly(m: Match, p: Player, trigger: boolean): void {
  if (p.scopeT > 0) p.scopeT = 0;
  if (p.aimPitch !== 0) p.aimPitch = 0;
  const [x0, y0, z0] = bellyMount(p);
  const live = trigger && p.out <= 0;
  const aim = live ? bellyTarget(m, p) : null;
  let yaw = 0;
  let pitch = -0.35;
  if (aim) {
    const dx = aim[0] - x0;
    const dz = aim[2] - z0;
    const flat = Math.hypot(dx, dz);
    // Right underneath, which way it faces hardly matters: it keeps the turn it has.
    yaw = flat < 1 ? p.closeYaw : wrapAngle(Math.atan2(dx, dz) - p.heading);
    pitch = clamp(Math.atan2(aim[1] - y0, flat), -1.5, 0.12);
  } else if (live) {
    const ahead = clamp(6 + p.alt, 9, 22);
    const tx = p.x + Math.sin(p.heading) * ahead;
    const tz = p.z + Math.cos(p.heading) * ahead;
    pitch = clamp(Math.atan2(m.field.surfaceAt(tx, tz) + 0.6 - y0, ahead - 0.55), -1.2, 0);
  }
  const most = tune.bellyTurn * STEP;
  p.closeYaw = wrapAngle(p.closeYaw + clamp(wrapAngle(yaw - p.closeYaw), -most, most));
  p.closePitch += clamp(pitch - p.closePitch, -most, most);
  if (p.overheat > 0) {
    p.overheat = Math.max(0, p.overheat - STEP);
    p.heat = p.overheat / tune.bellyCool;
    return;
  }
  if (!live) {
    p.heat = Math.max(0, p.heat - STEP / tune.bellyCool);
    return;
  }
  const fireMult = p.crownBuffT > 0 ? tune.crownFireMult : 1;
  p.tiltT = tune.bellyTilt;
  p.heat += (STEP / tune.bellyHeat) * fireMult;
  if (p.heat >= 1) {
    p.heat = 1;
    p.overheat = tune.bellyCool;
    m.events.push({ kind: "overheat", player: p.id });
    return;
  }
  if (p.gunCd > 1e-9) return;
  p.gunCd += (1 / tune.bellyRate) * fireMult;
  const a = p.heading + p.closeYaw + (m.rng() - 0.5) * 2 * tune.bellySpread;
  const b = p.closePitch + (m.rng() - 0.5) * 2 * tune.bellySpread;
  const ux = Math.sin(a) * Math.cos(b);
  const uy = Math.sin(b);
  const uz = Math.cos(a) * Math.cos(b);
  const shot: Firecracker = {
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: x0 + ux * 0.8,
    y: y0 + uy * 0.8,
    z: z0 + uz * 0.8,
    vx: ux * tune.bellySpeed,
    vy: uy * tune.bellySpeed,
    vz: uz * tune.bellySpeed,
    skidding: false,
    life: tune.bellyLife,
    bomb: false,
    confetti: true,
    style: "tracer",
  };
  m.fires.push(shot);
  m.events.push({ kind: "belly", x: shot.x, y: shot.y, z: shot.z, player: p.id });
}

/**
 * Where the belly turret aims: the chest of the rival (or hostile Stryker) most nearly in front of the bomber and
 * closest, led by its motion. It reaches as far as its rounds fly, round to tune.bellyArc either side of the nose (and
 * all the way round straight below), down to the ground and up to level, never above.
 */
export function bellyTarget(m: Match, p: Player): [number, number, number] | null {
  const [x0, y0, z0] = bellyMount(p);
  const reach = tune.bellySpeed * tune.bellyLife * 0.95;
  // A CPU's eye is on what's in front of it.
  const arc = tune.bellyArc * (p.cpu ? 0.55 : 1);
  let best: [number, number, number] | null = null;
  let bestScore = Infinity;
  const look = (x: number, y: number, z: number, vx: number, vz: number, bias: number) => {
    const dx = x - x0;
    const dy = y - y0;
    const dz = z - z0;
    const flat = Math.hypot(dx, dz);
    const d = Math.hypot(flat, dy);
    if (d > reach || !bellyBears(dy, flat)) return;
    const off = flat < 4 ? 0 : Math.abs(wrapAngle(Math.atan2(dx, dz) - p.heading));
    if (off > arc) return;
    const score = (off + d / reach) * bias;
    if (score >= bestScore) return;
    bestScore = score;
    const t = d / tune.bellySpeed;
    best = [x + vx * t, y, z + vz * t];
  };
  m.spatial.forEachNear(m.players, p.x, p.z, reach + 2, (o) => {
    if (o.team === p.team || o.out > 0 || sheltered(o) || cloaked(o) || protectedFrom(o)) return;
    look(o.x, o.y + 0.9, o.z, o.sx + o.kx, o.sz + o.kz, o.carrying >= 0 ? 0.6 : 1);
  });
  if (m.stryker && m.stryker.active && m.stryker.team !== p.team) look(m.stryker.x, m.stryker.y + 1.6, m.stryker.z, 0, 0, 1.3);
  return best;
}

/** Whether the belly turret of a person's bomber `o` could be on `p` now: out and cool, with `p` in its reach and its arc. */
function bellyCovers(o: Player, p: Player): boolean {
  if (o.gunMode !== 0 || o.overheat > 0 || o.stun > 0) return false;
  const [x0, y0, z0] = bellyMount(o);
  const dx = p.x - x0;
  const dy = p.y + 0.9 - y0;
  const dz = p.z - z0;
  const flat = Math.hypot(dx, dz);
  if (Math.hypot(flat, dy) > tune.bellySpeed * tune.bellyLife || !bellyBears(dy, flat)) return false;
  return flat < 4 || Math.abs(wrapAngle(Math.atan2(dx, dz) - o.heading)) < tune.bellyArc * 1.1;
}

/** Which side the sniping gun is out of: 1 the left, -1 the right (see closeYaw). */
export function snipeSide(p: { closeYaw: number }): 1 | -1 {
  return p.closeYaw < 0 ? -1 : 1;
}

/** Where the sniping gun turns, in the bomber's side behind its wing: its line passes through here wherever it points. */
export function snipeMount(p: { x: number; y: number; z: number }, heading: number, side: number): [number, number, number] {
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  // (Its left is (cos, -sin) of its heading.)
  return [p.x + fz * side * 0.3 - fx * 1.08, p.y + 0.9, p.z - fx * side * 0.3 - fz * 1.08];
}

/** The sniping gun's muzzle: out of the side of a bomber flying along `heading`, `yaw` round from its nose, tipped `pitch`. */
export function snipeMuzzle(p: { x: number; y: number; z: number }, heading: number, yaw: number, pitch: number): [number, number, number] {
  const [ux, uy, uz] = barrelDir(heading + yaw, pitch);
  const [x, y, z] = snipeMount(p, heading, snipeSide({ closeYaw: yaw }));
  return [x + ux * 1.1, y + uy * 1.1, z + uz * 1.1];
}

/** Which way its sniping gun can point, `yaw` round from the nose out of `side`: snipeArc either way from straight out. */
export function snipeYaw(yaw: number, side: number): number {
  const out = (side * Math.PI) / 2;
  return out + clamp(wrapAngle(yaw - out), -tune.snipeArc, tune.snipeArc);
}

/** How far down it can point: always below level. */
export function snipePitch(pitch: number): number {
  return clamp(pitch, -tune.snipeSteep, -tune.snipeShallow);
}

/** How far a bomber in its sniping position has climbed over the height it was flying at. (Not with a flag, which has to stay in reach.) */
function snipeLift(p: Player): number {
  if (p.def.weapon !== "belly" || p.scopeT <= 0 || p.carrying >= 0) return 0;
  const u = Math.min(1, p.scopeT / 0.9);
  return tune.snipeRise * u * u * (3 - 2 * u);
}

/**
 * The sniping gun, each step (people's phones predict it too): the stick points it (dirX, dirZ out over the ground, and
 * aimPitch down), out of whichever side of the bomber it was pointed to as FIRE went down.
 */
function aimSideGun(p: Player, input: Input, sniping: boolean): void {
  if (!sniping) {
    p.scopeT = 0;
    return;
  }
  const aimed = Math.hypot(input.dirX, input.dirZ) > 0.05;
  const yaw = aimed ? wrapAngle(Math.atan2(input.dirX, input.dirZ) - p.heading) : p.closeYaw;
  const pitch = snipePitch(input.aimPitch ?? (p.scopeT > 0 ? p.aimPitch : -tune.snipeDown));
  if (p.scopeT <= 0) {
    p.closeYaw = snipeYaw(yaw, yaw < 0 ? -1 : 1);
    p.aimPitch = pitch;
  } else {
    const most = tune.snipeSwing * STEP;
    p.closeYaw += clamp(snipeYaw(yaw, snipeSide(p)) - p.closeYaw, -most, most);
    p.aimPitch += clamp(pitch - p.aimPitch, -most, most);
  }
  p.closePitch = 0;
  p.scopeT += STEP;
}

/** Sniping, it flies straight on; with the edge of the map coming up it comes round, back toward the middle. */
function roundFromEdge(p: Player): void {
  const at = (off: number) => inWorld(p.x + Math.sin(p.heading + off) * tune.snipeEdge, p.z + Math.cos(p.heading + off) * tune.snipeEdge);
  if (at(0)) return;
  const home = wrapAngle(Math.atan2(-p.x, -p.z) - p.heading);
  // Flying straight out, either way will do: round the side its gun is on, so it keeps what it's aiming at in view.
  const way = Math.abs(home) > 2.4 ? snipeSide(p) : Math.sign(home);
  p.heading = wrapAngle(p.heading + way * tune.snipeRound * STEP);
}

/**
 * The rivals a Night Bat could reach with its sniping gun out of `side` (0 for either), nearest first: not one in smoke,
 * under water, or over a hill. Only for marking them and for CPUs to pick from: the gun itself finds nobody.
 */
export function snipeSights(m: Match, p: Player, side: number): Player[] {
  const seen: Array<{ o: Player; d: number }> = [];
  const y = p.y + 0.9 + (p.scopeT > 0 ? 0 : tune.snipeRise);
  for (const o of queryPlayers(m, p.x, p.z, tune.snipeRange)) {
    if (o.team === p.team || o.out > 0 || sheltered(o)) continue;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d < 3 || d > tune.snipeRange) continue;
    const yaw = wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading);
    const s = side || (yaw < 0 ? -1 : 1);
    const pitch = Math.atan2(o.y + 0.9 - y, d);
    if (Math.abs(wrapAngle(yaw - (s * Math.PI) / 2)) > tune.snipeArc || pitch < -tune.snipeSteep || pitch > -tune.snipeShallow) continue;
    if (hidden(m, o) || hillBetween(p, o)) continue;
    seen.push({ o, d });
  }
  return seen.sort((a, b) => a.d - b.d || a.o.id - b.o.id).map((s) => s.o);
}

/** The sniping position, each step: once it has had time to aim it goes 1, 2, 3, a longer wait, and the big one. */
function stepSnipe(m: Match, p: Player, sniping: boolean): void {
  if (!sniping || p.out > 0) {
    if (p.tiltT <= 0) p.snipeN = 0;
    return;
  }
  p.tiltT = tune.snipeKeep;
  if (p.throwCd > 0 || p.scopeT < tune.snipeSet + tune.snipeAim) return;
  const fireMult = p.crownBuffT > 0 ? tune.crownFireMult : 1;
  const big = p.snipeN >= 3;
  const [mx, my, mz] = snipeMuzzle(p, p.heading, p.closeYaw, p.aimPitch);
  // Straight down the barrel, whoever is or isn't there.
  const [dx, dy, dz] = barrelDir(p.heading + p.closeYaw, p.aimPitch);
  m.fires.push({
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: mx,
    y: my,
    z: mz,
    vx: dx * tune.snipeSpeed,
    vy: dy * tune.snipeSpeed,
    vz: dz * tune.snipeSpeed,
    skidding: false,
    life: tune.snipeLife,
    bomb: false,
    confetti: true,
    damage: big ? tune.bigShotDamage : tune.snipeDamage,
    style: big ? "bigshot" : "sniper",
  });
  p.snipeN = big ? 0 : p.snipeN + 1;
  p.throwCd = (big ? tune.snipeRest : p.snipeN >= 3 ? tune.snipeCharge : tune.snipeGap) * fireMult;
  m.events.push({ kind: "snipe", x: mx, y: my, z: mz, player: p.id, n: big ? 4 : p.snipeN });
}

/** Whether `f` is one of the Night Bat's side gun's shells, which burst where they land (the Tank Turtle's round doesn't). */
export function isShell(m: Match, f: Firecracker): boolean {
  return f.style === "bigshot" || (f.style === "sniper" && m.players[f.owner]?.def.weapon === "belly");
}

/** Fly a side gun's shell one step: it goes off on a rival, the ground, a building, a blade wall, or at the end of its flight. */
function stepShell(m: Match, f: Firecracker): boolean {
  const big = f.style === "bigshot";
  const ox = f.x;
  const oy = f.y;
  const oz = f.z;
  // In two halves: it covers more ground in a step than its burst is wide.
  for (let i = 1; i <= 2; i++) {
    f.x = ox + (f.vx * STEP * i) / 2;
    f.y = oy + (f.vy * STEP * i) / 2;
    f.z = oz + (f.vz * STEP * i) / 2;
    if (!inWorld(f.x, f.z)) {
      m.events.push({ kind: "fizzle", x: f.x, y: f.y, z: f.z });
      return false;
    }
    if (walls.length) {
      const hit = wallAcross(f.team === 0 ? 1 : 0, ox, oy, oz, f.x, f.y, f.z);
      if (hit) {
        const x = ox + (f.x - ox) * hit.t;
        const z = oz + (f.z - oz) * hit.t;
        wallTakes(m, hit.w, big ? tune.bigShotDamage : tune.snipeDamage, x, f.y, z, f.owner);
        m.events.push({ kind: "boom", x, y: f.y, z, player: f.owner, small: true, reach: big ? tune.bigShotRadius : tune.snipeRadius });
        return false;
      }
    }
    const surf = surfaceHeight(m, f.x, f.z);
    let burst = f.y <= surf + 0.15 || (f.life <= 0 && i === 2) || hitBuilding(m, f.x, f.z, f.y, 0);
    if (!burst && m.stryker && m.stryker.active && m.stryker.team !== f.team) {
      const s = m.stryker;
      burst = Math.hypot(s.x - f.x, s.z - f.z) < tune.strykerRadius + 0.5 && f.y >= s.y - 0.5 && f.y <= s.y + 4.3;
    }
    if (!burst) {
      for (const o of queryPlayers(m, f.x, f.z, 3)) {
        if (o.team === f.team || o.out > 0 || sheltered(o)) continue;
        if ((o.x - f.x) ** 2 + (o.y + 0.8 - f.y) ** 2 + (o.z - f.z) ** 2 < 1.5 * 1.5) {
          burst = true;
          break;
        }
      }
    }
    if (burst) {
      shellBurst(m, f, f.x, Math.max(surf, f.y), f.z);
      return false;
    }
  }
  return true;
}

/** A side gun's shell bursts, on every rival within its reach: the big one wider and harder than the three before it. */
function shellBurst(m: Match, f: Firecracker, x: number, y: number, z: number): void {
  const big = f.style === "bigshot";
  const r = big ? tune.bigShotRadius : tune.snipeRadius;
  const hearts = big ? tune.bigShotDamage : tune.snipeDamage;
  m.events.push({ kind: "boom", x, y, z, player: f.owner, small: true, reach: r });
  for (const p of queryPlayers(m, x, z, r + 2)) {
    if (p.team === f.team || p.out > 0 || sheltered(p)) continue;
    const dx = p.x - x;
    const dz = p.z - z;
    if (dx * dx + dz * dz < r * r && Math.abs(p.y + 0.8 - y) < r + 0.8) pop(m, p, f.owner, dx || f.vx, dz || f.vz, big ? 1.5 : 1, hearts);
  }
  hitMiniFish(m, x, y, z, f.team, r, hearts);
  hitHull(m, x, y, z, r, f.team, hearts, f.owner, "blast");
  hitHealFlag(m, x, z, f.team, r);
  damageBuildingsAt(m, x, z, r + 1, hearts);
  damageTowersAt(m, x, z, r + 0.5, f.team, hearts);
  damageStrykerAt(m, x, z, r + 0.5, f.team, hearts, f.owner);
}

/** Whether `p`'s BOMB button would drop a nuke: earned, not already on a run, and not in the blink after the last KO. */
export function nukeReady(m: Match, p: Player): boolean {
  if (p.def.special !== "nuke" || p.nukeKills < tune.nukeKills || p.nukeT > 0 || p.out > 0) return false;
  // Someone tapping BOMB as the last knockout lands shouldn't spend it by mistake.
  return m.time - p.multiT > 0.8;
}

/** The nuke run: up it goes (see fly), and stepBomber lets the nuke go near the top. */
function startNuke(m: Match, p: Player): void {
  p.nukeKills = 0;
  p.nukeT = tune.nukeRun;
  m.events.push({ kind: "nukeRun", x: p.x, y: p.y, z: p.z, player: p.id });
}

function dropNuke(m: Match, p: Player): void {
  m.fires.push({
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: p.x,
    y: p.y - 0.6,
    z: p.z,
    vx: Math.sin(p.heading) * Math.max(0, p.speed) * 0.35,
    vy: -2,
    vz: Math.cos(p.heading) * Math.max(0, p.speed) * 0.35,
    skidding: false,
    life: 12,
    bomb: true,
    style: "nuke",
  });
}

/** The nuke falls, slow and heavy, and always goes off: on the ground, or over the edge of the world where it left it. */
function stepNuke(m: Match, f: Firecracker): boolean {
  f.vy -= tune.gravity * tune.nukeFall * STEP;
  f.x = clamp(f.x + f.vx * STEP, 1 - WORLD_HALF_X, WORLD_HALF_X - 1);
  f.y += f.vy * STEP;
  f.z = clamp(f.z + f.vz * STEP, 1 - WORLD_HALF_Z, WORLD_HALF_Z - 1);
  const surf = surfaceHeight(m, f.x, f.z);
  if (f.y > surf + 0.4 && f.life > 0) return true;
  nukeBlast(m, f, surf);
  return false;
}

/** A nuke is going off: what it knocks out doesn't count toward the next one. */
let nukeGoingOff = false;

function nukeBlast(m: Match, f: Firecracker, surf: number): void {
  m.events.push({ kind: "nuke", x: f.x, y: surf, z: f.z, player: f.owner });
  const r = tune.nukeRadius;
  nukeGoingOff = true;
  // A copy: a knockout can change who's where.
  for (const p of [...queryPlayers(m, f.x, f.z, r + 2)]) {
    if (p.team === f.team || p.out > 0 || sheltered(p)) continue;
    const dx = p.x - f.x;
    const dz = p.z - f.z;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r || p.y - surf > tune.nukeTall) continue;
    const core = d2 < tune.nukeCore * tune.nukeCore;
    pop(m, p, f.owner, dx || 1, dz, 2, core ? tune.nukeCoreDamage : tune.nukeDamage);
  }
  nukeGoingOff = false;
  hitMiniFish(m, f.x, surf + 2, f.z, f.team, r, 3);
  hitHull(m, f.x, surf, f.z, r, f.team, tune.nukeDamage, f.owner, "blast");
  hitHealFlag(m, f.x, f.z, f.team, r);
  damageBuildingsAt(m, f.x, f.z, tune.nukeCore, 8);
  damageTowersAt(m, f.x, f.z, r, f.team, 5);
  damageStrykerAt(m, f.x, f.z, r, f.team, 12, f.owner);
}

/** Is `o` inside a smoke screen (see tune.smokeTime)? Nothing can lock on to it there. */
export function inSmoke(m: Match, o: { x: number; z: number }): boolean {
  const s = m.smokes;
  const r2 = tune.smokeRadius * tune.smokeRadius;
  for (let i = 0; i < s.length; i += 2) {
    const dx = o.x - s[i];
    const dz = o.z - s[i + 1];
    if (dx * dx + dz * dz < r2) return true;
  }
  return false;
}

/**
 * The Tank Turtle's controls, each step it can act: the sniper cannon (hold FIRE to stop and aim, let go to shoot),
 * the smoke screen (Dive button), and the anti-air turret once it's up.
 */
function stepTurtle(m: Match, p: Player, input: Input, stunned: boolean): void {
  const wasLoading = p.bombCd > 0;
  p.bombCd = Math.max(0, p.bombCd - STEP);
  if (wasLoading && p.bombCd <= 0) m.events.push({ kind: "bombReady", player: p.id });
  if (stunned || p.diving) {
    p.scopeT = 0;
    p.snipeQueued = false;
  } else if (input.fire) {
    p.scopeT += STEP;
  } else if (p.scopeT > 0 && !p.snipeQueued) {
    // Let go: the shot goes as soon as the tank is still (at once, if it already is), if the cannon is loaded. How
    // long it was held stays in scopeT till then: a steady aim finds its mark better than a snap shot.
    if (p.throwCd <= 0) p.snipeQueued = true;
    else p.scopeT = 0;
  }
  if (p.snipeQueued && Math.abs(p.speed) < tune.sniperStill && p.throwCd <= 0) {
    p.snipeQueued = false;
    fireSniper(m, p);
    p.scopeT = 0;
  }
  if (!stunned && input.bomb && p.bombCd <= 0) {
    p.bombCd = tune.smokeReload;
    markEvade(m, p);
    p.smokeT = tune.smokeTime;
    p.smokeX = p.x;
    p.smokeZ = p.z;
    // It counts from now, not from next step.
    m.smokes.push(p.x, p.z);
    m.events.push({ kind: "smoke", x: p.x, y: p.y, z: p.z, player: p.id });
  }
  stepTurret(m, p);
}

/**
 * The sniper barrel's tilt, each step (people's phones predict it too): while aiming it goes where the stick has put
 * it (no faster than tune.sniperPitchRate, with a little room so a person's own stick is never held back); driving
 * off, it settles back level.
 */
function aimBarrel(p: Player, input: Input, scoping: boolean): void {
  if (scoping && input.aimPitch !== undefined) {
    const want = clamp(input.aimPitch, -tune.sniperPitchDown, tune.sniperPitchUp);
    const most = tune.sniperPitchRate * 1.25 * STEP;
    p.aimPitch += clamp(want - p.aimPitch, -most, most);
  } else if (!scoping && Math.abs(p.speed) > tune.sniperStill && p.aimPitch !== 0) {
    const most = tune.sniperPitchRate * STEP;
    p.aimPitch = Math.abs(p.aimPitch) <= most ? 0 : p.aimPitch - Math.sign(p.aimPitch) * most;
  }
}

/** Which way the sniper barrel points: along the heading, tilted up or down by aimPitch. */
export function barrelDir(heading: number, pitch: number): [number, number, number] {
  const c = Math.cos(pitch);
  return [Math.sin(heading) * c, Math.sin(pitch), Math.cos(heading) * c];
}

/**
 * Where the sniper cannon's muzzle is: out along the barrel, over the hull. The barrel turns up and down about its
 * root at the front of the shell.
 */
export function muzzle(p: { x: number; y: number; z: number }, heading: number, pitch: number): [number, number, number] {
  const [ux, uy, uz] = barrelDir(heading, pitch);
  return [p.x + Math.sin(heading) * 0.6 + ux * 1.7, p.y + 1.3 + uy * 1.7, p.z + Math.cos(heading) * 0.6 + uz * 1.7];
}

/** How far the barrel would have to turn to point at (x, y, z) from the muzzle: off to the side and up or down. */
function sniperOff(p: Player, mx: number, my: number, mz: number, x: number, y: number, z: number): number {
  const dx = x - mx;
  const dz = z - mz;
  const flat = Math.hypot(dx, dz);
  const side = Math.abs(wrapAngle(Math.atan2(dx, dz) - p.heading)) * Math.cos(p.aimPitch);
  const tilt = (Math.atan2(y - my, flat) - p.aimPitch) * tune.sniperPitchSlack;
  return Math.hypot(side, tilt);
}

/**
 * The enemy the sniper cannon would hit, and where to aim to: the one most nearly along the barrel (side to side
 * and up and down) within tune.sniperCone and tune.sniperRange, on the ground or in the air, led by its motion. Not
 * one hidden in smoke.
 */
export function sniperTarget(m: Match, p: Player): { target: Player; x: number; y: number; z: number } | undefined {
  const [mx, my, mz] = muzzle(p, p.heading, p.aimPitch);
  let best: { target: Player; x: number; y: number; z: number } | undefined;
  // It finds its mark best after a steady aim (tune.sniperSteady), and a CPU's own aim does more of the work.
  let bestOff = sniperCone(p);
  for (const o of queryPlayers(m, p.x, p.z, tune.sniperRange)) {
    if (o.team === p.team || o.out > 0 || sheltered(o)) continue;
    const ox = o.x - p.x;
    const oz = o.z - p.z;
    const od = Math.hypot(ox, oz);
    if (od > tune.sniperRange || od < 1) continue;
    const off = sniperOff(p, mx, my, mz, o.x, o.y + 0.9, o.z);
    if (off >= bestOff || hidden(m, o)) continue;
    bestOff = off;
    const t = Math.hypot(o.x - mx, o.y + 0.9 - my, o.z - mz) / tune.sniperSpeed;
    best = { target: o, x: o.x + (o.sx + o.kx) * t, y: o.y + 0.9 + (o.onSurface ? 0 : o.vy * t), z: o.z + (o.sz + o.kz) * t };
  }
  return best;
}

/** How far off the barrel a shot still finds its mark: wider the longer it has been aimed. */
export function sniperCone(p: Player): number {
  return tune.sniperCone * (0.35 + 0.65 * Math.min(1, p.scopeT / tune.sniperSteady)) * (p.cpu ? 0.5 : 1);
}

/** The sniper cannon goes off: one fast, straight round, then tune.sniperReload to load the next. */
function fireSniper(m: Match, p: Player): void {
  p.throwCd = tune.sniperReload;
  const [mx, my, mz] = muzzle(p, p.heading, p.aimPitch);
  const aim = sniperTarget(m, p);
  let [dx, dy, dz] = barrelDir(p.heading, p.aimPitch);
  if (aim) {
    dx = aim.x - mx;
    dy = aim.y - my;
    dz = aim.z - mz;
    const d = Math.hypot(dx, dy, dz) || 1;
    dx /= d;
    dy /= d;
    dz /= d;
  }
  const f: Firecracker = {
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: mx,
    y: my,
    z: mz,
    vx: dx * tune.sniperSpeed,
    vy: dy * tune.sniperSpeed,
    vz: dz * tune.sniperSpeed,
    skidding: false,
    life: tune.sniperLife,
    bomb: false,
    confetti: true,
    damage: tune.sniperDamage,
    style: "sniper",
  };
  m.fires.push(f);
  m.events.push({ kind: "sniper", x: mx, y: my, z: mz, player: p.id });
  // The cannon kicks the tank back a little.
  p.kx -= dx * 1.5;
  p.kz -= dz * 1.5;
}

/**
 * The Tank Turtle's close-in gun, each step it can act (it needs no button): it swings onto the nearest rival close
 * by and, once its barrel is on them, fires a heavy round every tune.closeGunGap seconds; with nobody close it swings
 * back to the front. Stunned, it holds still.
 */
function stepCloseGun(m: Match, p: Player, stunned: boolean): void {
  p.closeCd = Math.max(-STEP, p.closeCd - STEP);
  if (stunned || p.out > 0) {
    p.closeTarget = -1;
    return;
  }
  const t = closeGunTarget(m, p);
  p.closeTarget = t ? t.id : -1;
  let wantYaw = 0;
  let wantPitch = 0;
  let ax = 0;
  let ay = 0;
  let az = 0;
  const [gx, gy, gz] = closeGunMount(p);
  if (t) {
    // A little ahead of where they're going, at the chest.
    const lead = (Math.hypot(t.x - gx, t.z - gz) / tune.closeGunSpeed) * tune.closeGunLead;
    ax = t.x + (t.sx + t.kx) * lead;
    ay = t.y + 0.8;
    az = t.z + (t.sz + t.kz) * lead;
    wantYaw = clamp(wrapAngle(Math.atan2(ax - gx, az - gz) - p.heading), -tune.closeGunArc, tune.closeGunArc);
    wantPitch = clamp(Math.atan2(ay - gy, Math.hypot(ax - gx, az - gz)), -0.4, 0.9);
  }
  const most = tune.closeGunTurn * STEP;
  p.closeYaw = wrapAngle(p.closeYaw + clamp(wrapAngle(wantYaw - p.closeYaw), -most, most));
  p.closePitch += clamp(wantPitch - p.closePitch, -most, most);
  if (!t || p.closeCd > 1e-9 || Math.abs(wrapAngle(wantYaw - p.closeYaw)) > tune.closeGunCone) return;
  p.closeCd += tune.closeGunGap * (p.crownBuffT > 0 ? tune.crownFireMult : 1);
  const yaw = p.heading + p.closeYaw + (m.rng() - 0.5) * 2 * tune.closeGunSpread;
  const pitch = Math.atan2(ay - gy, Math.hypot(ax - gx, az - gz)) + (m.rng() - 0.5) * 2 * tune.closeGunSpread;
  const dx = Math.sin(yaw) * Math.cos(pitch);
  const dy = Math.sin(pitch);
  const dz = Math.cos(yaw) * Math.cos(pitch);
  // Out of the end of its short barrel.
  const mx = gx + dx * 0.55;
  const my = gy + dy * 0.55;
  const mz = gz + dz * 0.55;
  m.fires.push({
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: mx,
    y: my,
    z: mz,
    vx: dx * tune.closeGunSpeed,
    vy: dy * tune.closeGunSpeed,
    vz: dz * tune.closeGunSpeed,
    skidding: false,
    life: tune.closeGunRange / tune.closeGunSpeed + 0.08,
    bomb: false,
    confetti: true,
    damage: tune.closeGunDamage,
    style: "heavy",
  });
  m.events.push({ kind: "closeGun", x: mx, y: my, z: mz, player: p.id, target: t.id });
}

/** Where the Tank Turtle's close-in gun's barrel turns about: at the front left corner of the hull, ahead of the shell. */
export function closeGunMount(p: { x: number; y: number; z: number; heading: number }): [number, number, number] {
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  // The rig's +x is the tank's left.
  return [p.x + fx * 0.85 + fz * 0.5, p.y + 1.29, p.z + fz * 0.85 - fx * 0.5];
}

/**
 * The rival the Tank Turtle's close-in gun goes for: the nearest within tune.closeGunRange and not hidden in smoke,
 * a flag carrier first, staying on the one it's already on unless another is clearly nearer. Phones that watch use it
 * too, to point the gun.
 */
export function closeGunTarget(m: Match, p: Player): Player | undefined {
  const range = tune.closeGunRange;
  let best: Player | undefined;
  let bestScore = Infinity;
  for (const o of queryPlayers(m, p.x, p.z, range + 2)) {
    if (o.team === p.team || o.out > 0 || sheltered(o)) continue;
    const dy = o.y - p.y;
    if (dy < -tune.closeGunDown || dy > tune.closeGunUp) continue;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d > range || hidden(m, o)) continue;
    if (tune.closeGunArc < Math.PI && Math.abs(wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading)) > tune.closeGunArc) continue;
    const score = d * (o.carrying >= 0 ? 0.5 : 1) * (o.id === p.closeTarget ? 0.7 : 1);
    if (score < bestScore) {
      bestScore = score;
      best = o;
    }
  }
  return best;
}

/**
 * Special: the anti-air turret rises out of the hull with its missiles. Pressed again while it's up and LOCKED on,
 * it's a SALVO: every missile left at once, and the turret folds away to reload.
 */
function turretButton(m: Match, p: Player): void {
  if (p.aaShots <= 0) raiseTurret(m, p);
  else if (turretLocked(p)) salvo(m, p);
}

/** Is the Tank Turtle's anti-air turret up and LOCKED on to a flyer (so a SALVO would go)? */
export function turretLocked(p: Player): boolean {
  return p.def.ability === "aaturret" && p.aaShots > 0 && p.lockTarget >= 0 && p.lockT >= tune.jetLockTime;
}

/** The anti-air turret rises out of the hull with its missiles. */
function raiseTurret(m: Match, p: Player): void {
  p.aaShots = tune.aaShots;
  p.aaUp = 0;
  p.aaGap = 0;
  p.lockTarget = -1;
  p.lockT = 0;
  p.lockHoldT = 0;
  m.events.push({ kind: "turret", x: p.x, y: p.y, z: p.z, player: p.id, up: true });
}

/** Can the anti-air turret on `p` see `o` to lock on to it: an enemy in the air, in reach and not in smoke? */
function airTarget(m: Match, p: Player, o: Player, range: number): boolean {
  if (o.team === p.team || o.out > 0 || sheltered(o) || evading(o)) return false;
  if (o.medium !== "air" && !flies(o.def)) return false;
  const dx = o.x - p.x;
  const dz = o.z - p.z;
  return dx * dx + dz * dz <= range * range && !hidden(m, o);
}

/**
 * The anti-air turret, while it's up: it looks about for enemies in the air, holds the nearest in its sights until
 * it's locked on (tune.jetLockTime), and fires a homing missile; after its last one it folds away and reloads.
 */
function stepTurret(m: Match, p: Player): void {
  if (p.aaShots <= 0) {
    p.aaUp = Math.max(0, p.aaUp - STEP / tune.aaRaise);
    return;
  }
  p.aaUp = Math.min(1, p.aaUp + STEP / tune.aaRaise);
  p.aaGap = Math.max(0, p.aaGap - STEP);
  if (p.aaUp < 1) return;
  const cur = p.lockTarget >= 0 ? m.players[p.lockTarget] : undefined;
  if (cur && airTarget(m, p, cur, tune.aaRange * 1.15)) {
    if (p.lockT < tune.jetLockTime) {
      p.lockT = Math.min(tune.jetLockTime, p.lockT + STEP);
      if (p.lockT >= tune.jetLockTime) {
        m.events.push({ kind: "lockOn", player: p.id, target: cur.id });
        // LOCKED: a moment to call a SALVO before the first missile goes.
        p.aaGap = Math.max(p.aaGap, tune.aaHold);
      }
    }
  } else {
    let best: Player | undefined;
    let bestD = Infinity;
    for (const o of queryPlayers(m, p.x, p.z, tune.aaRange)) {
      if (!airTarget(m, p, o, tune.aaRange)) continue;
      const d = Math.hypot(o.x - p.x, o.z - p.z) * (o.carrying >= 0 ? 0.6 : 1);
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
    p.lockTarget = best ? best.id : -1;
    p.lockT = 0;
  }
  // lockHoldT shows the sights while the turret has someone in them.
  p.lockHoldT = p.lockTarget >= 0 ? Math.max(STEP, p.lockT) : 0;
  // Locked on, it fires its missiles one by one, keeping the lock between them.
  if (p.lockTarget >= 0 && p.lockT >= tune.jetLockTime && p.aaGap <= 0) {
    fireTurretMissile(m, p, m.players[p.lockTarget]);
    p.aaShots--;
    p.aaGap = tune.aaGap;
    if (p.aaShots <= 0) foldTurret(m, p, false);
  }
}

/** SALVO: every missile the turret has left goes at once at the flyer it's locked on to, and it folds away. */
function salvo(m: Match, p: Player): void {
  const t = m.players[p.lockTarget];
  const n = p.aaShots;
  // Out of all three tubes, fanned a little, each turning in on the target.
  for (let k = 0; k < n; k++) fireTurretMissile(m, p, t, n > 1 ? (k / (n - 1)) * 2 - 1 : 0, true);
  p.aaShots = 0;
  foldTurret(m, p, true);
}

/** The turret's out of missiles: it folds away and reloads for tune.aaReload. */
function foldTurret(m: Match, p: Player, salvo: boolean): void {
  p.aaShots = 0;
  p.aaGap = 0;
  p.lockTarget = -1;
  p.lockT = 0;
  p.lockHoldT = 0;
  p.specialCd = tune.aaReload;
  m.events.push({ kind: "turret", x: p.x, y: p.y, z: p.z, player: p.id, up: false, salvo });
}

/**
 * One homing missile off the anti-air turret, pointed up at its target. A SALVO's missiles come out of the side
 * tubes too (`fan` -1 to 1, left to right) and every one of them hits: a hit's flinch doesn't let the next slip by.
 */
function fireTurretMissile(m: Match, p: Player, t: Player, fan = 0, inSalvo = false): void {
  const sideX = Math.cos(p.heading) * fan;
  const sideZ = -Math.sin(p.heading) * fan;
  const x = p.x + sideX * 0.17;
  const y = p.y + 2.1;
  const z = p.z + sideZ * 0.17;
  let dx = t.x - x;
  let dy = t.y + 0.8 - y;
  let dz = t.z - z;
  let d = Math.hypot(dx, dy, dz) || 1;
  dx /= d;
  dy /= d;
  dz /= d;
  if (fan) {
    // Fanned out sideways (and a touch more up) at first; the missile turns in on its own.
    dx += sideX * 0.35;
    dz += sideZ * 0.35;
    dy += Math.abs(fan) * 0.15;
    d = Math.hypot(dx, dy, dz) || 1;
    dx /= d;
    dy /= d;
    dz /= d;
  }
  const f: Firecracker = {
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: x + dx * 0.8,
    y: y + dy * 0.8,
    z: z + dz * 0.8,
    vx: dx * tune.aaMissileSpeed,
    vy: dy * tune.aaMissileSpeed,
    vz: dz * tune.aaMissileSpeed,
    skidding: false,
    life: tune.jetMissileLife,
    bomb: false,
    homing: t.id,
    style: "jetmissile",
  };
  if (inSalvo) f.salvo = true;
  m.fires.push(f);
  m.events.push({ kind: "jetMissile", x: f.x, y: f.y, z: f.z, player: p.id, target: t.id, ...(inSalvo ? { salvo: true } : {}) });
}

/**
 * Mid barrel roll, loop, or flares & chaff, a flyer shakes off missiles: one chasing it loses it for good and flies
 * on (a paper missile goes after someone else), and no lock can be taken or kept on it meanwhile.
 */
export function evading(p: Player): boolean {
  return p.rollT > 0 || p.loopT > 0 || p.flareT > 0;
}

/** Can the Jet Raven `p` keep (or take) a lock on `o`, within `cone` radians of its nose? */
function lockable(m: Match, p: Player, o: Player, cone: number, range: number): boolean {
  if (o.team === p.team || o.out > 0 || sheltered(o) || hidden(m, o) || evading(o) || unseen(p, o)) return false;
  const ox = o.x - p.x;
  const oz = o.z - p.z;
  if (ox * ox + oz * oz > range * range) return false;
  return Math.abs(wrapAngle(Math.atan2(ox, oz) - p.heading)) <= cone;
}

/** The enemy the Jet Raven's missile would start locking on to: the one most nearly ahead, flag carriers first. */
export function lockCandidate(m: Match, p: Player): Player | undefined {
  let best: Player | undefined;
  let bestScore = Infinity;
  for (const o of queryPlayers(m, p.x, p.z, tune.jetLockRange)) {
    if (!lockable(m, p, o, tune.jetLockCone, tune.jetLockRange)) continue;
    const off = Math.abs(wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading));
    const score = (off / tune.jetLockCone + Math.hypot(o.x - p.x, o.z - p.z) / tune.jetLockRange) * (o.carrying >= 0 ? 0.6 : 1);
    if (score < bestScore) {
      bestScore = score;
      best = o;
    }
  }
  return best;
}

/**
 * The Jet Raven's missile button. Held, it locks on: it picks the enemy most nearly ahead and, kept in its sights for
 * tune.jetLockTime, is LOCKED on them. Let go and the missile fires: homing in on them if locked, or else straight
 * along the nose (down at the ground while diving). It only locks and fires once loaded.
 */
function stepJetLock(m: Match, p: Player, held: boolean, climb: number): void {
  if (held) {
    p.lockHoldT += STEP;
    if (p.bombCd > 0) {
      p.lockTarget = -1;
      p.lockT = 0;
      return;
    }
    const cur = p.lockTarget >= 0 ? m.players[p.lockTarget] : undefined;
    if (cur && lockable(m, p, cur, tune.jetLockKeep, tune.jetLockRange * 1.15)) {
      if (p.lockT < tune.jetLockTime) {
        p.lockT = Math.min(tune.jetLockTime, p.lockT + STEP);
        if (p.lockT >= tune.jetLockTime) m.events.push({ kind: "lockOn", player: p.id, target: cur.id });
      }
    } else {
      const next = lockCandidate(m, p);
      p.lockTarget = next ? next.id : -1;
      p.lockT = 0;
    }
    return;
  }
  if (p.lockHoldT > 0 && p.bombCd <= 0) {
    const t = p.lockT >= tune.jetLockTime ? p.lockTarget : -1;
    // Straight shots go where the nose points: a little down in level flight, steeply down in a dive.
    const pitch = t >= 0 ? 0 : climb < -0.05 ? -0.12 + climb * 0.6 : climb > 0.05 ? 0.2 * climb : -0.07;
    fireJetMissile(m, p, t, pitch);
  }
  p.lockHoldT = 0;
  p.lockTarget = -1;
  p.lockT = 0;
}

function fireJetMissile(m: Match, p: Player, target: number, pitch: number): void {
  p.bombCd = tune.jetMissileReload;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  const speed = tune.jetMissileSpeed + Math.max(0, p.speed) * 0.5;
  const f: Firecracker = {
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: p.x + fx * 1.2,
    y: p.y - 0.1,
    z: p.z + fz * 1.2,
    vx: fx * Math.cos(pitch) * speed,
    vy: Math.sin(pitch) * speed,
    vz: fz * Math.cos(pitch) * speed,
    skidding: false,
    life: tune.jetMissileLife,
    bomb: false,
    // -2: a missile flying straight on.
    homing: target >= 0 ? target : -2,
    style: "jetmissile",
  };
  m.fires.push(f);
  m.events.push({ kind: "jetMissile", x: f.x, y: f.y, z: f.z, player: p.id, target });
}

/**
 * Fly a Jet Raven missile one step: a locked one turns (in three dimensions, up to jetMissileTurn radians a second)
 * toward its target's chest; a straight one flies on. It bursts on an enemy, the ground, a building, or at the end of
 * its fuel. False once it has burst.
 */
function stepJetMissile(m: Match, f: Firecracker): boolean {
  const t = f.homing !== undefined && f.homing >= 0 ? m.players[f.homing] : undefined;
  // Smoke (or a knock out, a dive, a barrel roll or a loop) shakes it off: it flies on straight.
  if (t && (t.out > 0 || sheltered(t) || hidden(m, t) || evading(t))) {
    if (evading(t)) f.dodged = t.id;
    f.homing = -2;
  }
  else if (t) {
    const speed = Math.hypot(f.vx, f.vy, f.vz) || 1;
    const dx = t.x - f.x;
    const dy = t.y + 0.8 - f.y;
    const dz = t.z - f.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    const ux = f.vx / speed;
    const uy = f.vy / speed;
    const uz = f.vz / speed;
    const cos = clamp((ux * dx + uy * dy + uz * dz) / d, -1, 1);
    const ang = Math.acos(cos);
    const turn = (f.owner === -1 ? tune.strykerMissileTurn : tune.jetMissileTurn) * STEP;
    if (ang <= turn) {
      f.vx = (dx / d) * speed;
      f.vy = (dy / d) * speed;
      f.vz = (dz / d) * speed;
    } else {
      // Turn part way along the great circle from where it heads to where it wants to.
      const s = Math.sin(ang);
      const a = Math.sin(ang - turn) / s;
      const b = Math.sin(turn) / s;
      const nx = ux * a + (dx / d) * b;
      const ny = uy * a + (dy / d) * b;
      const nz = uz * a + (dz / d) * b;
      const n = Math.hypot(nx, ny, nz) || 1;
      f.vx = (nx / n) * speed;
      f.vy = (ny / n) * speed;
      f.vz = (nz / n) * speed;
    }
  }
  f.x += f.vx * STEP;
  f.y += f.vy * STEP;
  f.z += f.vz * STEP;
  if (!inWorld(f.x, f.z)) {
    m.events.push({ kind: "fizzle", x: f.x, y: f.y, z: f.z });
    return false;
  }
  const surf = surfaceHeight(m, f.x, f.z);
  if (f.y <= surf + 0.15) {
    jetBlast(m, f, f.x, surf, f.z);
    return false;
  }
  if (hitBuilding(m, f.x, f.z, f.y, 0) || f.life <= 0) {
    jetBlast(m, f, f.x, f.y, f.z);
    return false;
  }
  if (m.stryker && m.stryker.active && m.stryker.team !== f.team) {
    const sdx = m.stryker.x - f.x;
    const sdz = m.stryker.z - f.z;
    const r = tune.strykerRadius + 0.6;
    if (sdx * sdx + sdz * sdz < r * r && f.y >= m.stryker.y - 0.5 && f.y <= m.stryker.y + 4.3) {
      jetBlast(m, f, f.x, f.y, f.z);
      return false;
    }
  }
  for (const o of queryPlayers(m, f.x, f.z, 3)) {
    if (o.team === f.team || o.out > 0 || sheltered(o)) continue;
    const dx = o.x - f.x;
    const dy = o.y + 0.8 - f.y;
    const dz = o.z - f.z;
    if (dx * dx + dy * dy + dz * dz < 1.8 * 1.8) {
      jetBlast(m, f, f.x, f.y, f.z);
      return false;
    }
  }
  return true;
}

/** A Jet Raven missile bursts at (x, y, z): a bomb's blast, a little wider, at whatever height it went off. */
function jetBlast(m: Match, f: Firecracker, x: number, y: number, z: number): void {
  m.events.push({ kind: "boom", x, y, z, player: f.owner });
  const r = tune.jetMissileRadius;
  for (const p of queryPlayers(m, x, z, r + 2)) {
    if (p.team === f.team || p.out > 0 || (p.stun > 0 && !f.salvo) || sheltered(p)) continue;
    const dx = p.x - x;
    const dz = p.z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < r * r && Math.abs(p.y + 0.6 - y) < 3.5) pop(m, p, f.owner, dx || f.vx, dz || f.vz, d2 < tune.jetMissileCore * tune.jetMissileCore ? 2 : 1);
  }
  hitMiniFish(m, x, y + 1, z, f.team, r, 1);
  hitHull(m, x, y, z, r, f.team, 1, f.owner, "blast");
  hitHealFlag(m, x, z, f.team, r);
  damageBuildingsAt(m, x, z, r + 1, 3);
  damageTowersAt(m, x, z, r, f.team, 2);
  damageStrykerAt(m, x, z, r, f.team, 2, f.owner);
}

/** Lava stings: one hit, and a hop back toward the nearest dry ground. */
function burn(m: Match, p: Player): void {
  p.burnCd = tune.burnCooldown;
  let best: [number, number] = [0, 0];
  let bestD = Infinity;
  for (let r = 3; r <= 24 && bestD === Infinity; r += 3) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const dx = Math.cos(a) * r;
      const dz = Math.sin(a) * r;
      if (!m.field.isWater(p.x + dx, p.z + dz) && r < bestD) {
        bestD = r;
        best = [dx, dz];
      }
    }
  }
  m.events.push({ kind: "burn", x: p.x, y: p.y, z: p.z, player: p.id });
  const [dx, dz] = bestD === Infinity ? [-p.x, Math.sign(p.team === 0 ? 1 : -1) * 10] : best;
  const len = Math.hypot(dx, dz) || 1;
  p.diving = false;
  // Even a shield doesn't stop lava pushing you out, but it saves the hit.
  if (!protectedFrom(p)) pop(m, p, -1, dx, dz);
  if (p.out > 0) return;
  p.vy = tune.burnLift;
  p.jumpArc = false;
  p.onSurface = false;
  p.kx = (dx / len) * tune.burnPush;
  p.kz = (dz / len) * tune.burnPush;
  p.speed *= 0.3;
}

/**
 * Storm Spire & rainy lightning rounds: wind swings around the compass and
 * lightning lands near teams after a warning glow, creating small charred
 * craters that can reveal power-ups and costing 1 heart on hit.
 */
function stepStorm(m: Match): void {
  const a = (m.time / 40) * Math.PI * 2;
  const gust = tune.windSpeed * (0.75 + 0.25 * Math.sin(m.time * 0.9));
  m.wind[0] = Math.sin(a) * gust;
  m.wind[1] = Math.cos(a) * gust;
  m.nextStrike -= STEP;
  if (m.nextStrike <= 0) {
    m.nextStrike = m.world.storm ? 6 + m.rng() * 3 : 9 + m.rng() * 5;
    if (m.world.storm) {
      // Storm Spire keeps its signature alternating team-nearby strikes untouched.
      const team = m.strikeTeam;
      m.strikeTeam = team === 0 ? 1 : 0;
      const pool = m.players.filter((p) => p.team === team && p.out <= 0);
      if (pool.length > 0) {
        const o = pool[Math.floor(m.rng() * pool.length)];
        const ang = m.rng() * Math.PI * 2;
        const off = 1 + m.rng() * 4;
        const sx = clamp(o.x + Math.cos(ang) * off, 4 - WORLD_HALF_X, WORLD_HALF_X - 4);
        const sz = clamp(o.z + Math.sin(ang) * off, 4 - WORLD_HALF_Z, WORLD_HALF_Z - 4);
        const s: Strike = { x: sx, z: sz, t: tune.strikeWarn };
        m.strikes.push(s);
        m.events.push({ kind: "strike_warn", x: s.x, z: s.z, t: s.t });
      }
    } else {
      // Rainy-round lightning (non-Storm-Spire): hits chosen dry ground and does NOT lock onto players.
      let sx = 0;
      let sz = 0;
      let found = false;
      for (let tries = 0; tries < 20; tries++) {
        const tx = (m.rng() * 2 - 1) * (WORLD_HALF_X - 8);
        const tz = (m.rng() * 2 - 1) * (WORLD_HALF_Z - 8);
        if (!m.field.isWater(tx, tz)) {
          sx = tx;
          sz = tz;
          found = true;
          break;
        }
      }
      if (!found) {
        sx = (m.rng() * 2 - 1) * (WORLD_HALF_X - 10);
        sz = (m.rng() * 2 - 1) * (WORLD_HALF_Z - 10);
      }
      const s: Strike = { x: sx, z: sz, t: tune.strikeWarn };
      m.strikes.push(s);
      m.events.push({ kind: "strike_warn", x: s.x, z: s.z, t: s.t });
    }
  }
  for (let i = m.strikes.length - 1; i >= 0; i--) {
    const s = m.strikes[i];
    s.t -= STEP;
    if (s.t > 0) continue;
    m.strikes.splice(i, 1);
    const sy = surfaceHeight(m, s.x, s.z);
    m.events.push({ kind: "strike", x: s.x, y: sy, z: s.z });
    const nearby = queryPlayers(m, s.x, s.z, tune.strikeRadius + 2);
    for (const p of nearby) {
      const dx = p.x - s.x;
      const dz = p.z - s.z;
      if (p.out <= 0 && dx * dx + dz * dz < tune.strikeRadius ** 2) pop(m, p, -1, dx || 1, dz, 1, 1);
    }
    damageBuildingsAt(m, s.x, s.z, tune.strikeRadius + 2, 2);
    damageTowersAt(m, s.x, s.z, tune.strikeRadius + 1, -1, 1);
    // Lightning leaves small charred craters on dry ground that sometimes reveal power-ups.
    if (!isWater(m, s.x, s.z)) {
      const item: ItemKind | null = m.rng() < tune.craterItemChance ? rollItem(m) : null;
      const crater: Crater = { id: m.nextCraterId++, x: s.x, y: sy, z: s.z, r: tune.craterRadius, item };
      m.craters.push(crater);
      if (m.craters.length > 24) m.craters.shift();
      m.events.push({ kind: "crater", x: crater.x, y: crater.y, z: crater.z, id: crater.id, item });
    }
  }
}

/** Players driving over a lightning crater pick up any revealed power-up. */
function stepCraters(m: Match): void {
  if (m.craters.length === 0) return;
  for (const c of m.craters) {
    if (!c.item) continue;
    const nearby = queryPlayers(m, c.x, c.z, c.r + 1.5);
    for (const p of nearby) {
      if (p.out > 0 || p.stun > 0 || p.item || p.liftBy >= 0) continue;
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      if (dx * dx + dz * dz > (c.r + 0.6) ** 2 || Math.abs(p.y - c.y) > 3) continue;
      p.item = c.item;
      p.itemHeld = 0;
      m.events.push({ kind: "item", x: c.x, z: c.z, player: p.id, item: c.item, station: -1 });
      c.item = null;
      break;
    }
  }
}

function stepDive(m: Match, p: Player, want: boolean): void {
  const can = p.def.dive && p.diveCd <= 0 && p.breath > 0;
  if (want && can && !p.diving) {
    p.diving = true;
    markEvade(m, p);
    m.events.push({ kind: "dive", x: p.x, z: p.z, player: p.id });
  } else if (p.diving && !(want && can)) {
    p.diving = false;
    if (p.breath <= 0) p.diveCd = 1.5;
    m.events.push({ kind: "surface", x: p.x, z: p.z, player: p.id });
  }
  if (p.diving) {
    p.breath = Math.max(0, p.breath - STEP);
    p.y = surfaceHeight(m, p.x, p.z) - tune.diveDepth;
  } else {
    p.breath = Math.min(tune.diveBreath, p.breath + STEP * 0.8);
  }
}

function throwFire(m: Match, p: Player): void {
  const mult = p.crownBuffT > 0 ? tune.crownFireMult : 1;
  p.throwCd = tune.throwCooldown * p.def.shotCooldown * mult;
  launch(m, p, 0);
}

/** Mammoth Forward Bash: full tank melee lunge dealing 2 hearts (3-second recharge, no dynamite). */
function doMammothBash(m: Match, p: Player): void {
  p.throwCd = tune.bashCooldown * (p.crownBuffT > 0 ? tune.crownFireMult : 1);
  p.bashT = 0.35;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  // Lunge forward with heavy momentum
  p.kx += fx * 11;
  p.kz += fz * 11;
  const bx = p.x + fx * 2.2;
  const bz = p.z + fz * 2.2;
  m.events.push({ kind: "bash", x: bx, y: p.y + 0.9, z: bz, player: p.id });
  const nearby = queryPlayers(m, bx, bz, tune.bashRange + 2);
  for (const o of nearby) {
    if (o.team === p.team || o.out > 0 || sheltered(o)) continue;
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > tune.bashRange || Math.abs(o.y - p.y) > 2.6) continue;
    const dot = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
    if (dot < 0.15) continue;
    // The blade slams into them: knocked flying and left dazed (unless it knocked them out).
    if (pop(m, o, p.id, fx, fz, 2, tune.bashDamage) && o.out <= 0) o.stun = Math.max(o.stun, tune.bashStun);
  }
  hitMiniFish(m, bx, p.y + 1.2, bz, p.team, tune.bashRange, tune.bashDamage);
  hitHull(m, bx, p.y + 1.2, bz, tune.bashRange * 0.7, p.team, tune.bashDamage, p.id, "blast");
  hitHealFlag(m, bx, bz, p.team, tune.bashRange);
  damageBuildingsAt(m, bx, bz, tune.bashRange + 1, 2);
  damageTowersAt(m, bx, bz, tune.bashRange, p.team, 2);
  damageStrykerAt(m, bx, bz, tune.bashRange, p.team, tune.bashDamage, p.id);
}

/** The Mech Frog folds down into its frog form, or stands back up. */
function morph(m: Match, p: Player, frog: boolean): void {
  p.leaping = frog;
  p.morphT = tune.morphTime;
  if (frog) p.bashT = p.smgBurst = p.swings = p.smashT = 0;
  m.events.push({ kind: "morph", x: p.x, y: p.y + 0.8, z: p.z, player: p.id, frog });
}

/** Rivals of `p` (the Mech Frog, or the Big Rig Duck's grill) out within `reach` of it and roughly in front (`cone`: the cosine of how far off its nose). */
export function inFront(m: Match, p: Player, reach: number, cone: number): Player[] {
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  return queryPlayers(m, p.x, p.z, reach + 1).filter((o) => {
    if (o.team === p.team || o.out > 0 || sheltered(o)) return false;
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > reach || Math.abs(o.y - p.y) > 2.6) return false;
    return d < 0.6 || (dx * fx + dz * fz) / d >= cone;
  });
}

/** What isn't a player that such a blow lands on: `reach` out from (x, z), for `dmg` hearts. */
export function strikeThings(m: Match, p: Player, x: number, z: number, reach: number, dmg: number): void {
  hitHull(m, x, p.y + 1.2, z, reach * 0.8, p.team, dmg, p.id, "blast");
  strikeLoose(m, p, x, z, reach, dmg);
}

/** The same without the ships. */
export function strikeLoose(m: Match, p: Player, x: number, z: number, reach: number, dmg: number): void {
  hitMiniFish(m, x, p.y + 1.2, z, p.team, reach, dmg);
  hitHealFlag(m, x, z, p.team, reach);
  damageBuildingsAt(m, x, z, reach, dmg);
  damageTowersAt(m, x, z, reach, p.team, dmg);
  damageStrykerAt(m, x, z, reach, p.team, dmg, p.id);
}

/**
 * FIRE on the Mech Frog: a sword swing. In its frog form it stands up first, and the swing follows by itself. Behind its
 * raised shield it's the bash, if that's ready (what sliding up on the SHIELD button does on a touch screen).
 */
function swingSword(m: Match, p: Player): void {
  if (p.guardOn) {
    if (specialReady(p)) startShieldBash(m, p);
    return;
  }
  if (p.leaping || p.morphT > 0) {
    if (p.leaping) morph(m, p, false);
    p.smgBurst = 1;
    p.throwCd = p.morphT;
    return;
  }
  slash(m, p);
}

/** The sword comes round: half a heart to every rival in front within reach. The third in a row is the spinning smash. */
function slash(m: Match, p: Player): void {
  const quick = p.crownBuffT > 0 ? tune.crownFireMult : 1;
  const n = p.swingT > 0 ? p.swings : 0;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  m.events.push({ kind: "slash", x: p.x + fx * 1.6, y: p.y + 1.1, z: p.z + fz * 1.6, player: p.id, n });
  if (n >= 2) {
    p.swings = 0;
    p.swingT = 0;
    p.smashT = tune.smashTime;
    p.throwCd = Math.max(tune.smashTime + 0.2, tune.smashCooldown * quick);
    // It steps into it.
    p.kx += fx * 4;
    p.kz += fz * 4;
    return;
  }
  p.swings = n + 1;
  p.swingT = tune.comboTime;
  p.throwCd = tune.slashCooldown * quick;
  for (const o of inFront(m, p, tune.slashRange, 0.2)) pop(m, o, p.id, fx, fz, 1, tune.slashDamage);
  strikeThings(m, p, p.x + fx * 1.7, p.z + fz * 1.7, tune.slashRange - 1.7, tune.slashDamage);
}

/** The smash comes down out of its spin: half a heart to every rival round about, thrown back from where it lands. */
function smash(m: Match, p: Player): void {
  const x = p.x + Math.sin(p.heading) * 1.2;
  const z = p.z + Math.cos(p.heading) * 1.2;
  m.events.push({ kind: "smash", x, y: p.y, z, player: p.id });
  for (const o of inFront(m, p, tune.smashRange, -1)) pop(m, o, p.id, o.x - p.x, o.z - p.z, 2, tune.smashDamage);
  strikeThings(m, p, x, z, tune.smashRange - 1.2, tune.smashDamage);
}

/** The special on the Mech Frog: it charges behind its shield (standing up as it goes, if it was a frog). */
function startShieldBash(m: Match, p: Player): void {
  if (p.leaping) morph(m, p, false);
  p.specialCd = tune.shieldBashCooldown;
  p.bashT = tune.shieldBashTime + tune.shieldBashTail;
  p.throwCd = Math.max(p.throwCd, p.bashT);
  p.smgBurst = 0;
  p.swings = p.smashT = 0;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  p.kx += fx * tune.shieldBashRush;
  p.kz += fz * tune.shieldBashRush;
  m.events.push({ kind: "shieldBash", x: p.x + fx, y: p.y + 0.9, z: p.z + fz, player: p.id });
}

/** Each step for the Mech Frog: a swing that waited for it to stand up, and the bash's charge running into someone. */
function stepMech(m: Match, p: Player, stunned: boolean): void {
  // A hit that makes it flinch breaks off the charge and the swing.
  if (stunned) p.bashT = p.smgBurst = p.swings = p.smashT = 0;
  if (p.smashT > 0) {
    p.smashT = Math.max(0, p.smashT - STEP);
    if (p.smashT <= 0 && !p.diving) smash(m, p);
  }
  if (p.smgBurst > 0 && p.morphT <= 0) {
    p.smgBurst = 0;
    if (!p.diving) slash(m, p);
  }
  if (p.bashT <= tune.shieldBashTail || p.diving) return;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  const hit = inFront(m, p, tune.shieldBashReach, 0.35);
  const last = p.bashT - STEP <= tune.shieldBashTail;
  if (!hit.length && !last) return;
  for (const o of hit) pop(m, o, p.id, fx, fz, 2, tune.shieldBashDamage);
  // Towers, buildings and the boss take it once too, where the charge ends.
  strikeThings(m, p, p.x + fx * 1.4, p.z + fz * 1.4, tune.shieldBashReach - 1, tune.shieldBashDamage);
  p.bashT = tune.shieldBashTail;
}

/** The Mech Frog's shield: up while it's held on its feet on land, unless it's broken; and mending (see tune.guardHits). */
function stepGuard(m: Match, p: Player, want: boolean): void {
  mendWall(p);
  const dry = !p.diving && (m.field.lava || !m.field.isWater(p.x, p.z));
  // As a frog it stands up first.
  if (want && dry && p.leaping && p.morphT <= 0 && !p.bladeBroken) morph(m, p, false);
  p.guardOn = want && dry && !p.leaping && p.morphT <= 0 && p.smashT <= 0 && !p.bladeBroken;
}

/** Behind its raised shield with the stick let go, it turns to the nearest rival ahead and edges up on them. */
function guardWalk(m: Match, p: Player, input: Input): Input {
  if (input.back || Math.hypot(input.dirX, input.dirZ) > 0.05) return input;
  const foe = inFront(m, p, tune.guardSeek, 0.1).reduce<Player | null>((a, o) => (!a || Math.hypot(o.x - p.x, o.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? o : a), null);
  if (!foe) return input;
  const dx = foe.x - p.x;
  const dz = foe.z - p.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.5) return input;
  // Up to a sword's length off, and never off the land: there it only turns to them.
  const near = d < tune.slashRange - 0.4 || (!m.field.lava && m.field.isWater(p.x + (dx / d) * 1.5, p.z + (dz / d) * 1.5)) || (m.field.lava && m.field.heightAt(p.x + (dx / d) * 1.5, p.z + (dz / d) * 1.5) <= 0);
  if (near) {
    const turn = p.def.turnRate * 0.6 * STEP;
    p.heading = wrapAngle(p.heading + clamp(wrapAngle(Math.atan2(dx, dz) - p.heading), -turn, turn));
    return input;
  }
  return { ...input, dirX: (dx / d) * tune.guardCreep, dirZ: (dz / d) * tune.guardCreep };
}

/**
 * Whether the Mech Frog's raised shield takes something coming at it, from any side. It counts one hit, and breaks on
 * the last; the rest of a burst (within tune.guardGrace) is part of the same hit, the one that broke it included.
 */
function guardTakes(m: Match, p: Player): boolean {
  if (!p.def.leapForm || (!p.guardOn && !p.bladeBroken)) return false;
  if (p.bladeMendT > tune.guardRegen - tune.guardGrace) return true;
  if (!p.guardOn) return false;
  p.bladeHp = Math.max(0, p.bladeHp - 1);
  p.bladeMendT = tune.guardRegen;
  m.events.push({ kind: "block", x: p.x, y: p.y + 1.1, z: p.z, player: p.id });
  if (p.bladeHp <= 0) {
    p.bladeBroken = true;
    p.guardOn = false;
    m.events.push({ kind: "bladeBreak", x: p.x, y: p.y + 1.2, z: p.z, player: p.id });
  }
  return true;
}

/** Where the Mammoth's grenade launcher would drop a grenade now: on the nearest rival ahead in range, else out front. */
export function grenadeAim(m: Match, p: Player): [number, number, number] {
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  let best: Player | undefined;
  let bestD = tune.grenadeRange;
  for (const o of queryPlayers(m, p.x, p.z, tune.grenadeRange + 1)) {
    if (o.team === p.team || o.out > 0 || sheltered(o) || hidden(m, o)) continue;
    // Flyers up high are out of reach of a lob.
    if (o.y - p.y > 4) continue;
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > bestD || d < 2.5 || (dx * fx + dz * fz) / d < 0.8) continue;
    best = o;
    bestD = d;
  }
  if (best) {
    // Where they'll be when it comes down.
    const t = tune.grenadeFlight;
    const x = best.x + (Math.sin(best.heading) * best.speed + best.kx) * t * 0.8;
    const z = best.z + (Math.cos(best.heading) * best.speed + best.kz) * t * 0.8;
    return [x, m.field.surfaceAt(x, z), z];
  }
  const x = p.x + fx * tune.grenadeFar;
  const z = p.z + fz * tune.grenadeFar;
  return [x, m.field.surfaceAt(x, z), z];
}

/** Seconds of reload one grenade takes: a full launcher of tune.grenadeVolley takes tune.grenadeCooldown. */
const grenadeEach = (): number => tune.grenadeCooldown / tune.grenadeVolley;

/**
 * How many grenades the Mammoth's launcher has loaded (0 to tune.grenadeVolley). They load back one at a time while
 * its specialCd runs down, so this rides on specialCd alone and needs nothing more sent to guests.
 */
export function grenadesLeft(p: Player): number {
  if (p.def.ability !== "grenade") return 0;
  const n = Math.floor((tune.grenadeCooldown - p.specialCd) / grenadeEach() + 1e-6);
  return Math.max(0, Math.min(tune.grenadeVolley, n));
}

/** Whether a player's special can go now: a Mammoth with a grenade loaded, anyone else with no cooldown left. */
export function specialReady(p: Player): boolean {
  if (isPatrol(p)) return patrolReady(p);
  return p.def.ability === "grenade" ? grenadesLeft(p) > 0 : p.specialCd <= 0;
}

/**
 * The Mammoth's grenade launcher: `count` grenades lobbed high from the top of the dozer (a tap fires one, holding
 * fires all it has), the middle one to come down on grenadeAim and the others fanned out to either side of it. Each
 * one adds its share of the reload. Every grenade fired before the launcher is full again counts as one volley, so
 * tapping them out one by one can't hit a rival harder than firing them together.
 */
function fireGrenade(m: Match, p: Player, count: number): void {
  if (count <= 0) return;
  if (p.specialCd <= 0 || p.grenadeMag < 0) p.grenadeMag = m.nextFireId;
  p.specialCd = Math.min(tune.grenadeCooldown, p.specialCd + count * grenadeEach());
  const [tx, ty, tz] = grenadeAim(m, p);
  // From the launcher's mouth on the hood's front right corner (0.4 m to the right, 0.8 m ahead, 1.6 m up).
  const sin = Math.sin(p.heading);
  const cos = Math.cos(p.heading);
  const x = p.x - 0.4 * cos + 0.8 * sin;
  const y = p.y + 1.6;
  const z = p.z + 0.4 * sin + 0.8 * cos;
  // Across the line of fire, for the fan.
  const ax = tx - x;
  const az = tz - z;
  const al = Math.hypot(ax, az) || 1;
  const sx = az / al;
  const sz = -ax / al;
  const n = count;
  const volley = p.grenadeMag;
  for (let i = 0; i < n; i++) {
    const k = i - (n - 1) / 2;
    const gx = tx + sx * k * tune.grenadeSpread;
    const gz = tz + sz * k * tune.grenadeSpread;
    const gy = k === 0 ? ty : m.field.surfaceAt(gx, gz);
    // A touch apart in time, so they land as a ragged pattern rather than all at once.
    const t = tune.grenadeFlight * (1 + k * 0.06);
    m.fires.push({
      id: m.nextFireId++,
      owner: p.id,
      team: p.team,
      x,
      y,
      z,
      vx: (gx - x) / t,
      // Up and over so it comes down where it's aimed just as its flight time runs out.
      vy: (gy + 0.3 - y) / t + (tune.gravity * t) / 2,
      vz: (gz - z) / t,
      skidding: false,
      life: 4,
      bomb: true,
      style: "grenade",
      volley,
    });
  }
  m.events.push({ kind: "grenade", x, y, z, player: p.id, heading: p.heading });
}

/** How high a rolling grenade's middle rides over the ground (m). */
const GRENADE_UP = 0.15;

/** A grenade in flight that has hit a rival on the way down (or on the way up close by). */
function grenadeStrikes(m: Match, f: Firecracker): boolean {
  for (const o of queryPlayers(m, f.x, f.z, 2)) {
    if (o.team === f.team || o.out > 0 || sheltered(o)) continue;
    if (Math.abs(o.x - f.x) < 0.9 && Math.abs(o.z - f.z) < 0.9 && f.y > o.y - 0.2 && f.y < o.y + 1.8) return true;
  }
  return false;
}

/**
 * Lion Confetti Shotgun: 5-pellet confetti cone doing 1.5 hearts up close (<=6m),
 * 1 heart mid (6-13m), and 0.5 heart far (13-21m).
 */
function doLionShotgun(m: Match, p: Player): void {
  p.throwCd = tune.shotgunCooldown * (p.crownBuffT > 0 ? tune.crownFireMult : 1);
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  m.events.push({ kind: "shotgun", x: p.x + fx * 1.4, y: p.y + 1.0, z: p.z + fz * 1.4, player: p.id, heading: p.heading });
  // Spawn visual confetti burst pellets (style "shotgun", damage 0 since cone resolves cleanly per target below)
  for (const off of [-0.24, -0.12, 0, 0.12, 0.24]) {
    const a = p.heading + off;
    const sp = 30;
    m.fires.push({
      id: m.nextFireId++,
      owner: p.id,
      team: p.team,
      x: p.x + Math.sin(a) * 1.2,
      y: p.y + 1.0,
      z: p.z + Math.cos(a) * 1.2,
      vx: Math.sin(a) * sp,
      vy: 0,
      vz: Math.cos(a) * sp,
      skidding: false,
      life: 0.36,
      bomb: false,
      confetti: true,
      damage: 0,
      style: "shotgun",
    });
  }
  const nearby = queryPlayers(m, p.x + fx * 10, p.z + fz * 10, tune.shotgunFar + 2);
  for (const o of nearby) {
    if (o.team === p.team || o.out > 0 || sheltered(o)) continue;
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > tune.shotgunFar || Math.abs(o.y - p.y) > 4.2 + d * 0.16) continue;
    const dot = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
    if (dot < 0.78) continue;
    const dmg = d <= tune.shotgunClose ? 1.5 : d <= tune.shotgunMid ? 1.0 : 0.5;
    const kb = dmg >= 1.5 ? 1.15 : dmg >= 1.0 ? 0.75 : 0.35;
    pop(m, o, p.id, dx || fx, dz || fz, kb, dmg);
  }
  hitMiniFish(m, p.x + fx * 6, p.y + 1.5, p.z + fz * 6, p.team, 7, 1);
  hitHull(m, p.x + fx * 6, p.y + 1, p.z + fz * 6, 4.5, p.team, 1, p.id, "blast");
  hitHealFlag(m, p.x + fx * 8, p.z + fz * 8, p.team, 9);
  damageBuildingsAt(m, p.x + fx * 8, p.z + fz * 8, 9, 1);
  damageTowersAt(m, p.x + fx * 8, p.z + fz * 8, 9, p.team, 1);
  damageStrykerAt(m, p.x + fx * 8, p.z + fz * 8, 9, p.team, 1.5, p.id);
}

/** Lion Roar (v1.0): 30s cd, stuns nearby enemies for 3s, buffs teammates + Lion with 1.5x attack for 2s; never stuns teammates. */
function doLionRoar(m: Match, p: Player): void {
  p.specialCd = tune.roarCooldown;
  p.buffT = Math.max(p.buffT, tune.roarBuffTime);
  m.events.push({ kind: "roar", x: p.x, y: p.y + 1.1, z: p.z, player: p.id });
  const nearby = queryPlayers(m, p.x, p.z, Math.max(tune.roarStunRange, tune.roarBuffRange) + 2);
  for (const o of nearby) {
    if (o.out > 0) continue;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (o.team === p.team) {
      if (d <= tune.roarBuffRange) o.buffT = Math.max(o.buffT, tune.roarBuffTime);
    } else if (!sheltered(o) && !protectedFrom(o) && d <= tune.roarStunRange && !walledOff(m, o, p.x, p.y, p.z, tune.bladeStunCost, p.id) && !guardTakes(m, o)) {
      o.stun = Math.max(o.stun, tune.roarStunTime);
      o.speed *= 0.3;
    }
  }
}

/** Wolf Confetti SMG: fires rapid 4-round confetti bursts. */
function startSmgBurst(m: Match, p: Player): void {
  const mult = p.crownBuffT > 0 ? tune.crownFireMult : 1;
  p.throwCd = tune.smgCooldown * mult;
  p.smgBurst = tune.smgBurstCount - 1;
  p.smgTick = tune.smgBurstInterval * mult;
  fireSmgRound(m, p, 0);
}

function stepSmgBurst(m: Match, p: Player): void {
  if (p.stun > 0 || sheltered(p) || p.out > 0) {
    p.smgBurst = 0;
    return;
  }
  p.smgTick -= STEP;
  if (p.smgTick <= 0 && p.smgBurst > 0) {
    p.smgBurst--;
    p.smgTick = tune.smgBurstInterval * (p.crownBuffT > 0 ? tune.crownFireMult : 1);
    fireSmgRound(m, p, (m.rng() - 0.5) * 0.12);
  }
}

function fireSmgRound(m: Match, p: Player, spread: number): void {
  const aim = aimTarget(m, p);
  const a = (p.aimAssist && aim ? aim.heading : p.heading) + spread;
  const fx = Math.sin(a);
  const fz = Math.cos(a);
  const speed = tune.smgSpeed + Math.max(0, p.speed) * 0.35;
  const x0 = p.x + fx * 1.4;
  const y0 = p.y + 1.0;
  const z0 = p.z + fz * 1.4;
  let pitch: number;
  if (aim) {
    const flat = Math.max(1, Math.hypot(aim.target.x - x0, aim.target.z - z0));
    pitch = clamp(Math.atan2(aim.target.y + 0.8 - y0, flat), -0.4, 0.45);
  } else {
    const ty = m.field.surfaceAt(p.x + fx * 12, p.z + fz * 12) + 0.9;
    pitch = clamp(Math.atan2(ty - y0, 12), -0.35, 0.25);
  }
  const shot: Firecracker = {
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: x0,
    y: y0,
    z: z0,
    vx: fx * Math.cos(pitch) * speed,
    vy: Math.sin(pitch) * speed,
    vz: fz * Math.cos(pitch) * speed,
    skidding: false,
    life: 0.56,
    bomb: false,
    confetti: true,
    damage: tune.smgDamage,
    style: "smg",
  };
  m.fires.push(shot);
  m.events.push({ kind: "smg", x: shot.x, y: shot.y, z: shot.z, player: p.id });
}

/** One firecracker off the front, turned `offset` radians from the heading. */
/**
 * Aim assist: the rival a throw from `p` would bend toward, and the heading to
 * throw on to meet them, or null for none. A rival counts if they are within
 * aimRange and where they'll be when the throw gets there is within aimCone of
 * straight ahead; the one nearest straight ahead (then nearest) wins.
 */
export function aimTarget(m: Match, p: Player): { target: Player; heading: number } | null {
  const speed = tune.throwSpeed * p.def.shotSpeed + Math.max(0, p.speed) * 0.6;
  let best: { target: Player; heading: number } | null = null;
  let bestScore = Infinity;
  for (const o of queryPlayers(m, p.x, p.z, tune.aimRange)) {
    if (o.team === p.team || o.out > 0 || sheltered(o) || cloaked(o) || o.id === p.id) continue;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d > tune.aimRange || d < 0.5 || Math.abs(o.y - p.y) > 5) continue;
    // Lead: where they'll be when the throw arrives.
    const lead = d / Math.max(1, speed);
    const vx = Math.sin(o.heading) * o.speed + o.kx;
    const vz = Math.cos(o.heading) * o.speed + o.kz;
    const ax = o.x + vx * lead - p.x;
    const az = o.z + vz * lead - p.z;
    const want = Math.atan2(ax, az);
    const off = Math.abs(wrapAngle(want - p.heading));
    if (off > tune.aimCone) continue;
    const score = off + d * 0.004;
    if (score < bestScore) {
      bestScore = score;
      best = { target: o, heading: want };
    }
  }
  return best;
}

/** The heading a throw from `p` goes on: bent toward a rival by aim assist when it's on. */
function aimHeading(m: Match, p: Player): number {
  if (!p.aimAssist) return p.heading;
  return aimTarget(m, p)?.heading ?? p.heading;
}

function launch(m: Match, p: Player, offset: number, homing = -1): void {
  const d = p.def;
  const missile = homing !== -1;
  const aim = !missile ? aimTarget(m, p) : null;
  const base = missile ? p.heading : (p.aimAssist && aim ? aim.heading : p.heading);
  const fx = Math.sin(base + offset);
  const fz = Math.cos(base + offset);
  const speed = missile ? tune.missileSpeed : tune.throwSpeed * d.shotSpeed + Math.max(0, p.speed) * 0.6;
  const x0 = p.x + fx * 1.4;
  const y0 = p.y + 1.2;
  const z0 = p.z + fz * 1.4;
  let vy = missile ? 0 : tune.throwLift * d.shotLift;
  if (!missile) {
    if (aim) {
      const dist = Math.hypot(aim.target.x - x0, aim.target.z - z0);
      if (dist > 1.5 && dist < tune.aimRange) {
        const tf = dist / Math.max(1, speed);
        const exactVy = (aim.target.y + 0.75 - y0 + 0.5 * tune.gravity * tf * tf) / tf;
        vy = clamp(exactVy, 0.5, tune.throwLift * d.shotLift + 5.5);
      }
    } else {
      const look = 11;
      const ty = m.field.surfaceAt(x0 + fx * look, z0 + fz * look) + 0.75;
      const tf = look / Math.max(1, speed);
      const slopeVy = (ty - y0 + 0.5 * tune.gravity * tf * tf) / tf;
      vy = clamp(slopeVy, 1.5, tune.throwLift * d.shotLift + 3.0);
    }
  }
  const fire: Firecracker = {
    id: m.nextFireId++,
    owner: p.id,
    team: p.team,
    x: x0,
    y: y0,
    z: z0,
    vx: fx * speed,
    vy,
    vz: fz * speed,
    skidding: false,
    life: missile ? 4 : tune.fireLife,
    bomb: false,
    homing,
  };
  m.fires.push(fire);
  m.events.push({ kind: "throw", x: fire.x, y: fire.y, z: fire.z, player: p.id });
}

function stepFires(m: Match): void {
  const keep: Firecracker[] = [];
  for (const f of m.fires) {
    f.life -= STEP;
    if (f.style === "jetmissile") {
      if (stepJetMissile(m, f)) keep.push(f);
      continue;
    }
    if (f.style === "groundmissile") {
      if (stepGroundMissile(m, f)) keep.push(f);
      continue;
    }
    if (f.style === "net") {
      if (stepNetProjectile(m, f)) keep.push(f);
      continue;
    }
    if (isShell(m, f)) {
      if (stepShell(m, f)) keep.push(f);
      continue;
    }
    if (f.style === "nuke") {
      if (stepNuke(m, f)) keep.push(f);
      continue;
    }
    if (f.style === "rigrocket") {
      if (stepRigRocket(m, f)) keep.push(f);
      continue;
    }
    if (f.style === "snowball") {
      if (stepSnowball(m, f)) keep.push(f);
      continue;
    }
    if (!f.skidding) {
      if (!f.confetti) f.vy -= tune.gravity * STEP;
      f.y += f.vy * STEP;
    }
    f.x += f.vx * STEP;
    f.z += f.vz * STEP;
    // Into a rival's blade wall: it stops there, and the wall takes the hit (grenades handle their own blast below).
    if (walls.length && !f.bomb && f.style !== "grenade" && f.damage !== 0) {
      const hit = wallAcross(f.team === 0 ? 1 : 0, f.x - f.vx * STEP, f.y, f.z - f.vz * STEP, f.x, f.y, f.z);
      if (hit) {
        const wallDmg = f.damage ?? (f.confetti ? 1 / tune.confettiStings : 1);
        wallTakes(m, hit.w, wallDmg, f.x - f.vx * STEP * (1 - hit.t), f.y, f.z - f.vz * STEP * (1 - hit.t), f.owner);
        continue;
      }
    }
    const surf = surfaceHeight(m, f.x, f.z);
    if (f.style === "grenade") {
      // Into a rival's raised blade: it goes off against the wall, which takes the worst of it.
      if (walls.length) {
        const hit = wallAcross(f.team === 0 ? 1 : 0, f.x - f.vx * STEP, f.y, f.z - f.vz * STEP, f.x, f.y, f.z);
        if (hit) {
          const hx = f.x - f.vx * STEP * (1 - hit.t);
          const hz = f.z - f.vz * STEP * (1 - hit.t);
          wallTakes(m, hit.w, tune.grenadeCoreDamage, hx, f.y, hz, f.owner);
          m.events.push({ kind: "boom", x: hx, y: f.y, z: hz, player: f.owner, small: true });
          continue;
        }
      }
      if (f.skidding) {
        // Rolling along the ground, slowing, its fuse (life) burning down.
        const k = Math.exp(-tune.grenadeRollDrag * STEP);
        f.vx *= k;
        f.vz *= k;
        f.y = surf + GRENADE_UP;
        if (f.life <= 0) explode(m, f, surf);
        else if (inWorld(f.x, f.z)) keep.push(f);
        else explode(m, f, surf);
        continue;
      }
      if (grenadeStrikes(m, f)) explode(m, f, Math.min(surf, f.y));
      else if (f.y <= surf + GRENADE_UP) {
        // Down: it bounces on into a roll, and the fuse starts.
        f.skidding = true;
        f.y = surf + GRENADE_UP;
        f.vy = 0;
        f.vx *= tune.grenadeRoll;
        f.vz *= tune.grenadeRoll;
        f.life = tune.grenadeFuse;
        keep.push(f);
      } else if (inWorld(f.x, f.z) && f.life > 0) keep.push(f);
      continue;
    }
    if (f.bomb) {
      if (f.y <= surf + 0.3) explode(m, f, surf);
      else if (inWorld(f.x, f.z) && f.life > 0) keep.push(f);
      continue;
    }
    if (f.confetti) {
      if (f.seek !== undefined) seekConfetti(m, f);
      // Shotgun visual pellets (damage === 0) simply fly and expire
      if (f.damage === 0) {
        if (f.y > surf - 0.5 && f.life > 0 && inWorld(f.x, f.z)) keep.push(f);
        continue;
      }
      if (f.y > surf - 0.3 && f.life > 0 && inWorld(f.x, f.z) && !stingAny(m, f)) keep.push(f);
      continue;
    }
    const missile = f.homing !== undefined && f.homing !== -1;
    if (missile) {
      steerMissile(m, f);
      f.vy = 0;
      if (f.style === "minirocket") {
        const mt = f.homing !== undefined && f.homing >= 0 ? m.players[f.homing] : undefined;
        const targetY = mt && mt.out <= 0 ? Math.max(surf + 0.7, mt.y + 0.7) : surf + 1;
        f.y += (targetY - f.y) * Math.min(1, 10 * STEP);
      } else {
        f.y = surf + 1;
      }
    } else if (!f.skidding && f.y <= surf + 0.3) {
      f.skidding = true;
      f.vy = 0;
    }
    if (f.skidding && !missile) {
      f.y = surf + 0.3;
      const k = Math.exp(-tune.skidFriction * STEP);
      f.vx *= k;
      f.vz *= k;
    }
    // Check building, rocket tower, healing flag, Stryker hull, & orbiting mini-fish impact first
    if (
      hitBuilding(m, f.x, f.z, f.y, missile ? 2 : 1) ||
      hitTower(m, f.x, f.z, f.team, 1) ||
      hitStryker(m, f.x, f.z, f.y, f.team, f.damage ?? (missile ? 2 : 1), f.owner) ||
      hitHealFlag(m, f.x, f.z, f.team, tune.hitRadius) ||
      hitMiniFish(m, f.x, f.y, f.z, f.team, tune.hitRadius + 0.6, f.damage ?? 1) ||
      hitHull(m, f.x, f.y, f.z, 0.3, f.team, f.damage ?? 1, f.owner)
    ) {
      m.events.push({ kind: "fizzle", x: f.x, y: f.y, z: f.z });
      continue;
    }
    let hit = false;
    const nearby = queryPlayers(m, f.x, f.z, tune.hitRadius + 1.5);
    for (const p of nearby) {
      if (p.team === f.team || p.out > 0 || p.stun > 0 || sheltered(p)) continue;
      const dx = p.x - f.x;
      const dz = p.z - f.z;
      const dy = p.y + 0.7 - f.y;
      if (dx * dx + dz * dz + dy * dy < tune.hitRadius * tune.hitRadius) {
        pop(m, p, f.owner, f.vx, f.vz, 1, f.damage);
        hit = true;
        break;
      }
    }
    if (hit) continue;
    if (f.life <= 0 || !inWorld(f.x, f.z)) {
      m.events.push({ kind: "fizzle", x: f.x, y: f.y, z: f.z });
      continue;
    }
    keep.push(f);
  }
  m.fires = keep;
}

/** Turn a missile toward its target, picking a new one if the old is down. Mini rocket tower missiles steer only within maxRange. */
function steerMissile(m: Match, f: Firecracker): void {
  if (f.maxRange !== undefined && f.originX !== undefined && f.originZ !== undefined) {
    if (Math.hypot(f.x - f.originX, f.z - f.originZ) > f.maxRange) {
      f.homing = -2;
      return;
    }
  }
  // A missile shaken off by a barrel roll or loop has lost its lock for good and flies straight on,
  // as a jet missile does, rather than swinging round onto someone else.
  if (f.dodged !== undefined) return;
  let t = f.homing !== undefined && f.homing >= 0 ? m.players[f.homing] : undefined;
  if (t && evading(t)) {
    f.dodged = t.id;
    f.homing = -2;
    return;
  }
  if (!t || t.out > 0 || t.stun > 0 || sheltered(t) || hidden(m, t)) {
    t = missileTarget(m, f.team, f.x, f.z, Math.atan2(f.vx, f.vz), [], f.maxRange ?? 45);
    f.homing = t ? t.id : -2;
  }
  if (!t) return;
  const heading = Math.atan2(f.vx, f.vz);
  const want = Math.atan2(t.x - f.x, t.z - f.z);
  const turn = clamp(wrapAngle(want - heading), -tune.missileTurn * STEP, tune.missileTurn * STEP);
  const speed = Math.hypot(f.vx, f.vz);
  f.vx = Math.sin(heading + turn) * speed;
  f.vz = Math.cos(heading + turn) * speed;
}

/** The enemy a missile should chase: a flag carrier first, else the nearest ahead. */
function missileTarget(m: Match, team: Team, x: number, z: number, heading: number, skip: readonly number[] = [], range = 45): Player | undefined {
  let best: Player | undefined;
  let bestScore = Infinity;
  const pool = queryPlayers(m, x, z, range + 4);
  for (const o of pool) {
    if (o.team === team || o.out > 0 || o.stun > 0 || sheltered(o) || evading(o) || skip.includes(o.id)) continue;
    const d = Math.hypot(o.x - x, o.z - z);
    if (d > range || hidden(m, o)) continue;
    const ahead = Math.cos(wrapAngle(Math.atan2(o.x - x, o.z - z) - heading));
    const score = d * (1.6 - ahead * 0.6) * (o.carrying >= 0 ? 0.4 : 1);
    if (score < bestScore) {
      bestScore = score;
      best = o;
    }
  }
  return best;
}

function explode(m: Match, f: Firecracker, surf: number): void {
  if (f.healCluster) {
    // Axolotl Heal Cluster Bomb: 0.5-heart enemy blast + splits into 3 gift-box-with-wrench 1-heart heal pickups.
    m.events.push({ kind: "healBombBoom", x: f.x, y: surf, z: f.z, player: f.owner });
    const nearby = queryPlayers(m, f.x, f.z, tune.bombRadius + 2);
    for (const p of nearby) {
      if (p.team === f.team || p.out > 0 || p.stun > 0 || sheltered(p)) continue;
      const dx = p.x - f.x;
      const dz = p.z - f.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < tune.bombRadius * tune.bombRadius && Math.abs(p.y - surf) < 3.5) {
        pop(m, p, f.owner, dx || 1, dz, 0.7, tune.healBombBlastDamage);
      }
    }
    hitMiniFish(m, f.x, surf + 1.5, f.z, f.team, tune.bombRadius, tune.healBombBlastDamage);
    hitHull(m, f.x, surf, f.z, tune.bombRadius, f.team, tune.healBombBlastDamage, f.owner, "blast");
    hitHealFlag(m, f.x, f.z, f.team, tune.bombRadius);
    const count = tune.healPickupCount;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.4;
      const px = clamp(f.x + Math.cos(a) * 2.8, 4 - WORLD_HALF_X, WORLD_HALF_X - 4);
      const pz = clamp(f.z + Math.sin(a) * 2.8, 4 - WORLD_HALF_Z, WORLD_HALF_Z - 4);
      m.healPickups.push({
        id: m.nextHealPickupId++,
        owner: f.owner,
        team: f.team,
        x: px,
        y: m.field.surfaceAt(px, pz),
        z: pz,
        life: tune.healPickupLife,
      });
    }
    if (m.healPickups.length > 36) m.healPickups.splice(0, m.healPickups.length - 36);
    return;
  }
  if (f.style === "grenade") {
    // A grenade: a little less splash than a bomb.
    m.events.push({ kind: "boom", x: f.x, y: surf, z: f.z, player: f.owner, small: true });
    const r = tune.grenadeRadius;
    for (const p of queryPlayers(m, f.x, f.z, r + 2)) {
      if (p.team === f.team || p.out > 0 || p.stun > 0 || sheltered(p)) continue;
      // Already caught by another of this volley.
      if (f.volley !== undefined && p.grenadeHitBy === f.volley) continue;
      const dx = p.x - f.x;
      const dz = p.z - f.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r && Math.abs(p.y - surf) < 3) {
        const core = d2 < tune.grenadeCore * tune.grenadeCore;
        if (pop(m, p, f.owner, dx || 1, dz, core ? 2 : 1, core ? tune.grenadeCoreDamage : tune.grenadeDamage) && f.volley !== undefined) p.grenadeHitBy = f.volley;
      }
    }
    hitMiniFish(m, f.x, surf + 1.5, f.z, f.team, r, tune.grenadeDamage);
    hitHull(m, f.x, surf, f.z, r, f.team, tune.grenadeDamage, f.owner, "blast");
    hitHealFlag(m, f.x, f.z, f.team, r);
    damageBuildingsAt(m, f.x, f.z, r + 1.5, 2);
    damageTowersAt(m, f.x, f.z, r + 0.5, f.team, 2);
    damageStrykerAt(m, f.x, f.z, r + 0.5, f.team, tune.grenadeCoreDamage, f.owner);
    return;
  }
  if (f.style === "rain") return rainBlast(m, f, surf);
  if (f.style === "bomblet") return burstBomblet(m, f, surf);
  if (f.style === "mortar") {
    // The Shark Carrier's shell: the widest burst there is, short of a nuke.
    const r = FLEET.gunRadius;
    m.events.push({ kind: "boom", x: f.x, y: surf, z: f.z, player: f.owner, reach: r });
    for (const p of queryPlayers(m, f.x, f.z, r + 2)) {
      if (p.team === f.team || p.out > 0 || p.stun > 0 || sheltered(p)) continue;
      const dx = p.x - f.x;
      const dz = p.z - f.z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r || Math.abs(p.y - surf) > FLEET.gunTall) continue;
      const core = d2 < FLEET.gunCore * FLEET.gunCore;
      pop(m, p, f.owner, dx || 1, dz, 2, core ? FLEET.gunCoreDamage : FLEET.gunDamage);
    }
    hitMiniFish(m, f.x, surf + 1.5, f.z, f.team, r, 2);
    hitHull(m, f.x, surf, f.z, r - 1.5, f.team, FLEET.gunCoreDamage, f.owner, "blast");
    hitHealFlag(m, f.x, f.z, f.team, r);
    damageBuildingsAt(m, f.x, f.z, r + 2, 4);
    damageTowersAt(m, f.x, f.z, r + 1, f.team, 2);
    damageStrykerAt(m, f.x, f.z, r + 1, f.team, 4, f.owner);
    return;
  }
  m.events.push({ kind: "boom", x: f.x, y: surf, z: f.z, player: f.owner });
  const nearby = queryPlayers(m, f.x, f.z, tune.bombRadius + 2);
  for (const p of nearby) {
    if (p.team === f.team || p.out > 0 || p.stun > 0 || sheltered(p)) continue;
    const dx = p.x - f.x;
    const dz = p.z - f.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < tune.bombRadius * tune.bombRadius && Math.abs(p.y - surf) < 3) pop(m, p, f.owner, dx, dz, d2 < tune.bombCore * tune.bombCore ? 2 : 1);
  }
  hitMiniFish(m, f.x, surf + 1.5, f.z, f.team, tune.bombRadius, 1);
  hitHull(m, f.x, surf, f.z, tune.bombRadius, f.team, 1, f.owner, "blast");
  hitHealFlag(m, f.x, f.z, f.team, tune.bombRadius);
  damageBuildingsAt(m, f.x, f.z, tune.bombRadius + 2, 3);
  damageTowersAt(m, f.x, f.z, tune.bombRadius + 1, f.team, 2);
  damageStrykerAt(m, f.x, f.z, tune.bombRadius + 1, f.team, 2.5, f.owner);
}

/** Locked-on confetti or capture net bends toward its target's chest, enough to follow a dodge or slope but not turn round. */
function seekConfetti(m: Match, f: Firecracker, rate = tune.confettiSeek): void {
  const o = m.players[f.seek!];
  if (!o || o.out > 0 || sheltered(o)) return;
  const dx = o.x - f.x;
  const dy = o.y + 0.9 - f.y;
  const dz = o.z - f.z;
  const d = Math.hypot(dx, dy, dz) || 1;
  const speed = Math.hypot(f.vx, f.vy, f.vz);
  if ((dx * f.vx + dy * f.vy + dz * f.vz) / (d * speed) < 0.3) return;
  const k = Math.min(1, rate * STEP);
  const vx = f.vx + (dx / d * speed - f.vx) * k;
  const vy = f.vy + (dy / d * speed - f.vy) * k;
  const vz = f.vz + (dz / d * speed - f.vz) * k;
  const n = speed / (Math.hypot(vx, vy, vz) || 1);
  f.vx = vx * n;
  f.vy = vy * n;
  f.vz = vz * n;
}

/** Fly a helicopter capture net one step: locked nets home in 3D (shaken by smoke/dive/roll/loop); unlocked nets arc gently. */
function stepNetProjectile(m: Match, f: Firecracker): boolean {
  const t = f.homing !== undefined && f.homing >= 0 ? m.players[f.homing] : undefined;
  if (t && (t.out > 0 || sheltered(t) || hidden(m, t) || evading(t))) {
    if (evading(t)) f.dodged = t.id;
    f.homing = -2;
  } else if (t) {
    const speed = Math.hypot(f.vx, f.vy, f.vz) || 1;
    const dx = t.x - f.x;
    const dy = t.y + 0.9 - f.y;
    const dz = t.z - f.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    const ux = f.vx / speed;
    const uy = f.vy / speed;
    const uz = f.vz / speed;
    const cos = clamp((ux * dx + uy * dy + uz * dz) / d, -1, 1);
    const ang = Math.acos(cos);
    const turn = tune.netTurn * STEP;
    if (ang <= turn) {
      f.vx = (dx / d) * speed;
      f.vy = (dy / d) * speed;
      f.vz = (dz / d) * speed;
    } else {
      const s = Math.sin(ang);
      const a = Math.sin(ang - turn) / s;
      const b = Math.sin(turn) / s;
      const nx = ux * a + (dx / d) * b;
      const ny = uy * a + (dy / d) * b;
      const nz = uz * a + (dz / d) * b;
      const n = Math.hypot(nx, ny, nz) || 1;
      f.vx = (nx / n) * speed;
      f.vy = (ny / n) * speed;
      f.vz = (nz / n) * speed;
    }
  } else {
    f.vy -= tune.gravity * 0.35 * STEP;
  }
  const px = f.x;
  const py = f.y;
  const pz = f.z;
  f.x += f.vx * STEP;
  f.y += f.vy * STEP;
  f.z += f.vz * STEP;
  if (walls.length) {
    const hit = wallAcross(f.team === 0 ? 1 : 0, px, py, pz, f.x, f.y, f.z);
    if (hit) {
      wallTakes(m, hit.w, tune.bladeStunCost, px + (f.x - px) * hit.t, py + (f.y - py) * hit.t, pz + (f.z - pz) * hit.t, f.owner);
      return false;
    }
  }
  if (catchNet(m, f)) return false;
  const surf = surfaceHeight(m, f.x, f.z);
  if ((f.y <= surf + 0.15 && f.vy <= 0) || f.life <= 0 || !inWorld(f.x, f.z)) {
    m.events.push({ kind: "fizzle", x: f.x, y: Math.max(f.y, surf + 0.2), z: f.z });
    return false;
  }
  return true;
}

/** Helicopter capture net hit check: wraps and immobilizes a rival stunned for 3 seconds. */
function catchNet(m: Match, f: Firecracker): boolean {
  if (hitBuilding(m, f.x, f.z, f.y, 0.5)) {
    m.events.push({ kind: "fizzle", x: f.x, y: f.y, z: f.z });
    return true;
  }
  const owner = f.owner >= 0 ? m.players[f.owner] : undefined;
  const nearby = queryPlayers(m, f.x, f.z, tune.netRadius + 1.5);
  for (const p of nearby) {
    // (No net is big enough for a ship.)
    if (p.team === f.team || p.out > 0 || sheltered(p) || p.rollT > 0 || p.def.ship) continue;
    const dx = p.x - f.x;
    const dz = p.z - f.z;
    if (dx * dx + dz * dz > tune.netRadius * tune.netRadius || Math.abs(f.y - (p.y + 0.9)) > 2.4) continue;
    if (protectedFrom(p)) {
      m.events.push({ kind: "block", x: p.x, y: p.y + 0.8, z: p.z, player: p.id });
      return true;
    }
    if (owner && walledOff(m, p, owner.x, owner.y, owner.z, tune.bladeStunCost, owner.id)) return true;
    if (guardTakes(m, p)) return true;
    p.stun = Math.max(p.stun, tune.netStun);
    p.netT = Math.max(p.netT, tune.netStun);
    p.speed = 0;
    p.sx = 0;
    p.sz = 0;
    p.kx = 0;
    p.kz = 0;
    p.vy = Math.min(p.vy, 0);
    p.carrierSprintT = 0;
    if (owner && owner.team !== p.team) {
      owner.score += 3;
      bumpCombo(owner);
      p.damageLog.push({ by: owner.id, at: m.time });
      if (p.damageLog.length > 10) p.damageLog.shift();
      noteRival(p.mind, owner.id, m.time);
    }
    m.events.push({ kind: "netCatch", x: p.x, y: p.y + 0.9, z: p.z, player: p.id, by: f.owner });
    return true;
  }
  return false;
}

/** Confetti projectile hit check: SMG rounds deal direct fractional damage; flyer confetti stings until 5 hits. */
function stingAny(m: Match, f: Firecracker): boolean {
  if (
    hitBuilding(m, f.x, f.z, f.y, 0.5) ||
    hitTower(m, f.x, f.z, f.team, 0.5) ||
    hitStryker(m, f.x, f.z, f.y, f.team, f.damage && f.damage > 0 ? f.damage : 0.35, f.owner) ||
    hitHealFlag(m, f.x, f.z, f.team, tune.confettiReach) ||
    hitMiniFish(m, f.x, f.y, f.z, f.team, tune.confettiReach + 0.5, f.damage ?? 0.5) ||
    hitHull(m, f.x, f.y, f.z, 0.2, f.team, f.damage ?? 0.2, f.owner, f.damage ? "shot" : "sting")
  ) {
    return true;
  }
  const nearby = queryPlayers(m, f.x, f.z, tune.confettiReach + 1.5);
  const heavy = f.style === "heavy";
  const dualMg = f.style === "tracer" && f.damage !== undefined && f.damage > 0;
  const smg = f.style === "smg";
  const rapid = heavy || dualMg || smg;
  const reach = heavy ? tune.closeGunHit : dualMg ? 1.15 : tune.confettiReach;
  for (const p of nearby) {
    if (p.team === f.team || p.out > 0 || sheltered(p) || p.rollT > 0) continue;
    const dx = p.x - f.x;
    const dz = p.z - f.z;
    if (dx * dx + dz * dz > reach * reach || f.y < p.y - (heavy ? 0.4 : 1) || f.y > p.y + (heavy ? 2 : 2.4)) continue;
    if (p.stun > 0 || protectedFrom(p)) return true;
    if (f.damage !== undefined && f.damage > 0) {
      // Wolf SMG burst rounds, Apache Parrot dual wing MGs, and Tank Turtle sniper/close-in gun rounds: direct damage.
      // Rapid multi-round streams don't flinch each round so follow-up shots aren't swallowed by flinch immunity.
      pop(m, p, f.owner, f.vx, f.vz, smg ? 0.45 : rapid ? 0.35 : 0.7, f.damage, !rapid);
      return true;
    }
    p.stings++;
    p.stingT = 2;
    rouse(p);
    if (camouflaged(p)) ripple(m, p);
    m.events.push({ kind: "sting", x: f.x, y: f.y, z: f.z, player: p.id, by: f.owner });
    const bomber = gatlingOnBomber(m, f.owner, p);
    if (p.stings >= (bomber ? STEALTH.gunBomberRounds : tune.confettiStings)) {
      p.stings = 0;
      const hearts = bomber ? 1 : stingHearts(m, f.owner);
      if (m.players[f.owner]?.def.weapon === "gatling") pop(m, p, f.owner, f.vx, f.vz, 0.35, hearts, false);
      else pop(m, p, f.owner, f.vx, f.vz);
    }
    return true;
  }
  return false;
}

/** What it costs (hearts) when enough stings from `by`'s gun have added up: a heart, or less from the Stealth Eagle's mini gun. */
export function stingHearts(m: Match, by: number): number {
  return m.players[by]?.def.weapon === "gatling" ? STEALTH.gunHearts : 1;
}

/** Whether `by`'s mini gun is on a person's bomber, `p`, with a CPU flying it, on Medium or Hard (see gunBomberRounds). */
function gatlingOnBomber(m: Match, by: number, p: Player): boolean {
  const o = m.players[by];
  return !!o && o.cpu && o.def.weapon === "gatling" && !p.cpu && p.def.weapon === "belly" && m.difficulty !== "easy";
}

export function protectedFrom(p: Player): boolean {
  return p.shieldT > 0 || p.starT > 0;
}

/**
 * How many hearts `def` has where everyone gets `base`: the Mammoth's, the Tank Turtle's and the Shark Carrier's armor
 * add their extra ones, and the carrier's aircraft have their own few whatever the mode.
 */
export function heartsFor(def: AnimalDef, base: number): number {
  return def.hearts ?? base + (def.armor ?? 0);
}

/**
 * The Mammoth's blade: held up (`want`) it stands as a wall, unless broken. A blade that's been hit mends whole
 * tune.bladeRegen seconds after the last hit, a broken one too.
 */
function stepBlade(p: Player, want: boolean): void {
  if (!p.def.blade) {
    p.bladeOn = false;
    return;
  }
  mendWall(p);
  p.bladeOn = want && !p.bladeBroken && p.bladeHp > 0;
}

/** What a whole wall takes: hearts for the Mammoth's blade, hits for the Mech Frog's shield. */
export function wallHp(def: AnimalDef): number {
  return def.leapForm ? tune.guardHits : tune.bladeHp;
}

/** Whether a teammate's raised blade, or `o`'s own raised blade or shield, stops what `by` throws out to grab `o` with. */
export function grabBlocked(m: Match, o: Player, by: Player): boolean {
  return walledOff(m, o, by.x, by.y, by.z, tune.bladeStunCost, by.id) || guardTakes(m, o);
}

/** Whether nothing stands between `p` and `o`: no building, and no rise of ground. */
export function canSee(m: Match, p: Player, o: Player): boolean {
  return !wallBetween(m, p.x, p.z, o.x, o.z) && !hillBetween(p, o);
}

/** A blade or shield that's been hit counts down to being whole again. */
function mendWall(p: Player): void {
  if (p.bladeMendT <= 0) return;
  p.bladeMendT = Math.max(0, p.bladeMendT - STEP);
  if (p.bladeMendT > 0) return;
  p.bladeHp = wallHp(p.def);
  p.bladeBroken = false;
}

/** Raised blades this step, read once at its start (see step). */
let walls: Player[] = [];
/** And the Patrol Pythons out cruising, with a slipstream behind them. */
let trucks: Player[] = [];

/** Whether `w`'s wall is standing. The hit that breaks it goes no further: it still stands for the rest of that step. */
function wallUp(w: Player): boolean {
  return w.out <= 0 && (w.bladeOn || (w.bladeBroken && w.bladeMendT >= tune.bladeRegen));
}

/**
 * Where along the path from (ax, az) to (bx, bz) it meets `w`'s blade wall, 0 to 1, or -1 if it doesn't (or comes
 * from behind it: a wall only stops what comes at its front).
 */
function wallCross(w: Player, ax: number, az: number, bx: number, bz: number): number {
  const fx = Math.sin(w.heading);
  const fz = Math.cos(w.heading);
  const cx = w.x + fx * tune.bladeAhead;
  const cz = w.z + fz * tune.bladeAhead;
  // Signed distances in front of the wall's line: the path must start in front and end behind.
  const da = (ax - cx) * fx + (az - cz) * fz;
  const db = (bx - cx) * fx + (bz - cz) * fz;
  if (da <= 0 || db > 0) return -1;
  const t = da / (da - db);
  // How far along the wall (sideways) it crosses.
  const side = (ax + (bx - ax) * t - cx) * fz - (az + (bz - az) * t - cz) * fx;
  return Math.abs(side) <= tune.bladeWide / 2 ? t : -1;
}

/**
 * The raised blade wall of `team` (if any) standing across the path of something coming from (ax, ay, az) at
 * (bx, by, bz), and where it meets it. What comes from (or goes to) high over the wall's top passes over.
 */
function wallAcross(team: Team, ax: number, ay: number, az: number, bx: number, by: number, bz: number): { w: Player; t: number } | null {
  for (const w of walls) {
    if (w.team !== team || !wallUp(w)) continue;
    const top = w.y + tune.bladeTall;
    if (by > top + 0.4 || ay > top + 2.5) continue;
    const t = wallCross(w, ax, az, bx, bz);
    if (t >= 0) return { w, t };
  }
  return null;
}

/**
 * (x, z) seen from `w`'s blade wall: meters out in front of the wall's line (negative behind it), and meters
 * sideways along it from its middle (to the dozer's right).
 */
export function wallLocal(w: Player, x: number, z: number): [number, number] {
  const fx = Math.sin(w.heading);
  const fz = Math.cos(w.heading);
  const rx = x - w.x - fx * tune.bladeAhead;
  const rz = z - w.z - fz * tune.bladeAhead;
  return [rx * fx + rz * fz, rx * fz - rz * fx];
}

/** The world spot `ahead` meters out in front of `w`'s wall line and `side` meters along it (see wallLocal). */
export function wallSpot(w: Player, ahead: number, side: number): [number, number] {
  const fx = Math.sin(w.heading);
  const fz = Math.cos(w.heading);
  const a = tune.bladeAhead + ahead;
  return [w.x + fx * a + fz * side, w.z + fz * a - fx * side];
}

/** Half the width of the cover behind a raised blade (see tune.coverDeep). */
const COVER_HALF = tune.bladeWide / 2 + tune.coverSlack;

/** Whether local spot (ahead, side) of a wall (see wallLocal) lies in the cover behind it. */
function inCoverPatch(ahead: number, side: number): boolean {
  return ahead <= 0 && ahead >= -tune.coverDeep && Math.abs(side) <= COVER_HALF;
}

/** A raised blade of `p`'s own team in `list` that `p` stands in cover behind, if any (never its own). */
function coverIn(list: readonly Player[], p: Player): Player | null {
  if (p.out > 0 || flies(p.def)) return null;
  for (const w of list) {
    if (w === p || w.team !== p.team || !wallUp(w)) continue;
    // Up on something over the wall's top, it's not behind it.
    if (p.y > w.y + tune.bladeTall + 0.5) continue;
    const [a, s] = wallLocal(w, p.x, p.z);
    if (inCoverPatch(a, s)) return w;
  }
  return null;
}

/**
 * The places to tuck in behind a raised blade: out from the wall's line (negative behind it) and along it. One either
 * side of the dozer, clear of its tracks and with the wall reaching out past them, then two in behind the dozer itself.
 */
export const COVER_SPOTS: ReadonlyArray<readonly [number, number]> = [
  [-2.7, -2.3],
  [-2.7, 2.3],
  [-5.7, -1.2],
  [-5.7, 1.2],
];

/** Whether `o` is behind `w`'s raised blade, or on its way there. */
function takingCover(w: Player, o: Player): boolean {
  if (o === w || o.team !== w.team || o.out > 0 || flies(o.def)) return false;
  if ((o.coverGoT > 0 && o.coverGoId === w.id) || (o.cpu && o.coverBy === w.id)) return true;
  const [a, s] = wallLocal(w, o.x, o.z);
  return inCoverPatch(a, s);
}

/**
 * Which of COVER_SPOTS behind `w`'s blade is `p`'s: the nearest one nobody else has, people first, then by number. So
 * two never head for the same one, and whoever's already tucked in stays put. -1 if they're all taken.
 */
function coverSpot(m: Match, w: Player, p: Player): number {
  const rank = (o: Player) => (o.cpu ? 1e6 : 0) + o.id;
  let used = 0;
  const pick = (o: Player): number => {
    const [a, s] = wallLocal(w, o.x, o.z);
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < COVER_SPOTS.length; i++) {
      if (used & (1 << i)) continue;
      const d = Math.hypot(a - COVER_SPOTS[i][0], s - COVER_SPOTS[i][1]);
      if (d < bestD) [best, bestD] = [i, d];
    }
    return best;
  };
  let last = -1;
  const mine = rank(p);
  // Those before it take their pick first, in order.
  for (let n = 0; n < COVER_SPOTS.length; n++) {
    let next: Player | null = null;
    for (const o of m.players) {
      const r = rank(o);
      if (o === p || r <= last || r >= mine || (next && r >= rank(next)) || !takingCover(w, o)) continue;
      next = o;
    }
    if (!next) break;
    const i = pick(next);
    if (i >= 0) used |= 1 << i;
    last = rank(next);
  }
  return pick(p);
}

/** The teammate Mammoth whose raised blade `p` is taking cover behind, if any (for the HUD and the views). */
export function coverOf(m: Match, p: Player): Player | null {
  return coverIn(m.players, p);
}

/** How many teammates are in cover behind `w`'s raised blade (for its driver's HUD). */
export function coveredBy(m: Match, w: Player): number {
  if (!w.def.blade || !w.bladeOn || w.out > 0) return 0;
  let n = 0;
  for (const o of m.players) if (o !== w && o.team === w.team && coverIn([w], o)) n++;
  return n;
}

/**
 * Something coming at `p` from (ax, ay, az): whether the blade wall `p` takes cover behind faces it (it's out in
 * front of the wall, not too far round to the side, and not coming down from high above it).
 */
function coverFaces(w: Player, ax: number, ay: number, az: number): boolean {
  if (ay > w.y + tune.bladeTall + 2.5) return false;
  const [a, s] = wallLocal(w, ax, az);
  return a > 0 && Math.abs(s) - tune.bladeWide / 2 <= a * tune.coverArc;
}

/**
 * How cover pulls `p` this step (m/s, added to its way): one in cover that isn't pushing hard rides along with the
 * dozer and tucks in behind the blade (clear of the dozer itself); a person steering at the cover, or letting go,
 * close by it is drawn in. `dirX`, `dirZ` and `mag` are its stick.
 */
function coverDrift(m: Match, p: Player, dirX: number, dirZ: number, mag: number): [number, number] {
  if (!walls.length || p.out > 0 || flies(p.def) || p.def.blade || sheltered(p)) return NO_DRIFT;
  let best: Player | null = null;
  let bestGap = Infinity;
  let bestA = 0;
  let bestS = 0;
  for (const w of walls) {
    if (w.team !== p.team || !w.bladeOn || w.out > 0 || p.y > w.y + tune.bladeTall + 0.5) continue;
    const [a, s] = wallLocal(w, p.x, p.z);
    // How far outside the cover it is (0 in it).
    const gap = Math.hypot(Math.max(0, a, -tune.coverDeep - a), Math.max(0, Math.abs(s) - COVER_HALF));
    if (gap < bestGap) {
      best = w;
      bestGap = gap;
      bestA = a;
      bestS = s;
    }
  }
  if (!best) return NO_DRIFT;
  if (bestGap > 0 && (p.cpu || bestGap > tune.coverReach)) return NO_DRIFT;
  // Where to tuck in: its own spot of the four, or where it is if they're full.
  const spot = coverSpot(m, best, p);
  const [tx, tz] = spot >= 0 ? wallSpot(best, COVER_SPOTS[spot][0], COVER_SPOTS[spot][1]) : wallSpot(best, clamp(bestA, 0.8 - tune.coverDeep, -0.7), clamp(bestS, 0.8 - COVER_HALF, COVER_HALF - 0.8));
  const rx = tx - p.x;
  const rz = tz - p.z;
  const rl = Math.hypot(rx, rz);
  if (bestGap > 0) {
    // Outside it: steering at it (or not steering at all) draws it in, harder the closer it is.
    const toward = mag < 0.1 ? 1 : (dirX * rx + dirZ * rz) / (Math.max(mag, 1e-6) * Math.max(rl, 1e-6));
    if (toward < 0.3 || rl < 0.05) return NO_DRIFT;
    const k = ((0.8 + tune.coverPull * (1 - bestGap / tune.coverReach)) * tune.coverSpeed) / rl;
    drift[0] = rx * k;
    drift[1] = rz * k;
    return drift;
  }
  // In it, pushing hard: it goes where it's steered.
  if (mag >= 0.5) return NO_DRIFT;
  // In it: carried along with the dozer, and eased into its tucked-in spot (quick enough to swing round with the wall).
  const ease = Math.min(5, rl * 4) / Math.max(rl, 1e-6);
  drift[0] = best.sx + rx * ease;
  drift[1] = best.sz + rz * ease;
  return drift;
}
const NO_DRIFT: [number, number] = [0, 0];

/** Whether a CPU Mammoth would put its blade up for a teammate who asks: it has one to raise, and its paws free. */
function tankReady(w: Player): boolean {
  return w.cpu && !!w.def.blade && !w.bladeOn && !w.bladeBroken && w.bladeHp > 0 && w.stun <= 0 && w.carrying < 0 && !sheltered(w);
}

/** A rival on the field within `r` meters of `p`. */
function rivalWithin(m: Match, p: Player, r: number): boolean {
  for (const o of m.players) {
    if (o.team !== p.team && o.out <= 0 && Math.abs(o.x - p.x) < r && Math.abs(o.z - p.z) < r && Math.hypot(o.x - p.x, o.z - p.z) < r) return true;
  }
  return false;
}

/** Whether there's lava (or, for a CPU that shuns it, water) on the way from `p` to `w`: no way to go sliding. */
function wayWet(m: Match, p: Player, w: Player): boolean {
  if (!m.field.lava && !(p.cpu && shunsWater(p.def))) return false;
  for (let k = 1; k <= 6; k++) if (m.field.isWater(p.x + ((w.x - p.x) * k) / 6, p.z + ((w.z - p.z) * k) / 6)) return true;
  return false;
}

/**
 * The teammate Mammoth COVER takes `p` behind, if any: the nearest within tune.coverCall with its blade up, or else the
 * nearest computer one that would raise it for them, while there are rivals about.
 */
export function coverCallFor(m: Match, p: Player): Player | null {
  if (p.out > 0 || flies(p.def) || p.def.blade || p.def.ship) return null;
  let up: Player | null = null;
  let upD = tune.coverCall;
  let ready: Player | null = null;
  let readyD = tune.coverCall;
  for (const w of m.players) {
    if (w === p || !w.def.blade || w.team !== p.team || w.out > 0) continue;
    const d = Math.hypot(w.x - p.x, w.z - p.z);
    if (d >= (w.bladeOn ? upD : readyD) || (!w.bladeOn && !tankReady(w)) || wayWet(m, p, w)) continue;
    if (w.bladeOn) [up, upD] = [w, d];
    else [ready, readyD] = [w, d];
  }
  if (up) return up;
  return ready && (rivalWithin(m, ready, COVER_THREAT) || rivalWithin(m, p, COVER_THREAT)) ? ready : null;
}

/** COVER pressed: slide round behind the nearest teammate's blade, if there's one close enough to have (see tune.coverSlide). */
function callCover(m: Match, p: Player): void {
  const w = coverCallFor(m, p);
  if (!w || p.coverGoT > 0 || coverIn(walls, p) === w) return;
  p.coverGoT = tune.coverGoTime;
  p.coverGoId = w.id;
  if (p.coverSafeCd <= 0) {
    p.coverSafeT = tune.coverGuard;
    p.coverSafeCd = tune.coverGuardCd;
  }
  // Its blade is down: it hears you, and up it goes.
  if (!w.bladeOn) {
    w.tankCall = p.id;
    w.tankT = Math.max(w.tankT, TANK.hold);
    w.tankFor = 0;
  }
}

/**
 * Heading for cover after COVER: the stick is steered for you, round the end of the wall if you're out in front of it,
 * then in to your spot behind it, easing up as you get there. Once you're in, the cover's own ride takes over. Pushing
 * the stick hard the other way, the blade going down or running out of time calls it off.
 */
function goToCover(m: Match, p: Player, input: Input, stunned: boolean): Input {
  p.coverGoT = Math.max(0, p.coverGoT - STEP);
  const w = m.players[p.coverGoId];
  // (One that was called has a moment to get its blade up.)
  const up = !!w && (w.bladeOn || (w.cpu && !w.bladeBroken && p.coverGoT > tune.coverGoTime - 0.7));
  if (!w || !up || w.out > 0 || w.team !== p.team || p.coverGoT <= 0 || p.out > 0) {
    p.coverGoT = 0;
    return input;
  }
  if (stunned) return input;
  const [a, s] = wallLocal(w, p.x, p.z);
  const side = s < 0 ? -1 : 1;
  const spot = COVER_SPOTS[Math.max(0, coverSpot(m, w, p))];
  // Out in front of the wall: round its end first. Behind it: straight in to the spot.
  const round = a > -0.3 && Math.abs(s) < COVER_HALF + 0.4;
  const [tx, tz] = a > -0.3 ? wallSpot(w, round ? Math.min(a, 1) : -0.8, side * (COVER_HALF + 0.9)) : wallSpot(w, spot[0], spot[1]);
  let dx = tx - p.x;
  let dz = tz - p.z;
  const len = Math.hypot(dx, dz);
  if (a <= -0.3 && len < 0.8) {
    // There.
    p.coverGoT = 0;
    p.speed *= 0.3;
    return { ...input, dirX: 0, dirZ: 0, back: false };
  }
  if (len < 1e-3) return input;
  dx /= len;
  dz /= len;
  const mag = Math.hypot(input.dirX, input.dirZ);
  if (mag > 0.5 && (input.dirX * dx + input.dirZ * dz) / mag < -0.2) {
    p.coverGoT = 0;
    return input;
  }
  const k = a > -0.3 ? 1 : Math.max(0.3, Math.min(1, len / 1.8));
  return { ...input, dirX: dx * k, dirZ: dz * k, back: false };
}

/** The raised wall that's taking `p`'s hits for it while it slides in behind it, if any (see tune.coverGuard). */
function slideGuard(p: Player): Player | null {
  if (p.coverGoT <= 0 || p.coverSafeT <= 0 || p.out > 0) return null;
  for (const w of walls) if (w.id === p.coverGoId && w.team === p.team && wallUp(w)) return w;
  return null;
}

/**
 * Whether `p` is sliding in behind a teammate's raised blade with the wall already taking its hits (for the views). Of
 * somebody else, a guest's phone is told just that it is (see playerBits).
 */
export function coverShielded(m: Match, p: Player): boolean {
  if (p.coverSafeT <= 0 || p.out > 0) return false;
  if (p.coverGoT <= 0) return true;
  const w = m.players[p.coverGoId];
  return !!w && w.bladeOn && w.out <= 0;
}
const drift: [number, number] = [0, 0];

/**
 * `w`'s blade wall takes `dmg` hearts at (x, y, z) from player `by`: it shows a block, and breaks if that was the last
 * of it. `target` is a teammate it saved who isn't straight behind that spot (sliding in, or round the wall's end).
 */
function wallTakes(m: Match, w: Player, dmg: number, x: number, y: number, z: number, by = -1, target = -1): void {
  const had = w.bladeHp;
  w.bladeHp = Math.max(0, Math.round((w.bladeHp - dmg) * 2) / 2);
  w.bladeMendT = tune.bladeRegen;
  m.events.push({ kind: "block", x, y, z, player: w.id, dmg: had - w.bladeHp, by, target });
  if (w.bladeHp <= 0 && !w.bladeBroken) {
    w.bladeBroken = true;
    w.bladeOn = false;
    m.events.push({ kind: "bladeBreak", x: w.x + Math.sin(w.heading) * tune.bladeAhead, y: w.y + 1.2, z: w.z + Math.cos(w.heading) * tune.bladeAhead, player: w.id });
  }
}

/**
 * Whether a blade wall of `p`'s team stands between `p` and something coming at it from `from` (player `by`, or a
 * point), taking `dmg` hearts if so.
 */
function walledOff(m: Match, p: Player, ax: number, ay: number, az: number, dmg: number, by = -1): boolean {
  if (!walls.length) return false;
  // On its way in after COVER, the wall has it covered already.
  const guard = slideGuard(p);
  if (guard) {
    const l = Math.hypot(ax - p.x, az - p.z) || 1;
    wallTakes(m, guard, dmg, p.x + ((ax - p.x) / l) * 1.1, p.y + 1.1, p.z + ((az - p.z) / l) * 1.1, by, p.id);
    return true;
  }
  const hit = wallAcross(p.team, ax, ay + 1, az, p.x, p.y + 1, p.z);
  if (hit) {
    wallTakes(m, hit.w, dmg, ax + (p.x - ax) * hit.t, p.y + 1.1, az + (p.z - az) * hit.t, by, p === hit.w ? -1 : p.id);
    return true;
  }
  // Taking cover behind a teammate's blade: what comes at the wall's front stops on the wall, even round its ends.
  const w = coverIn(walls, p);
  if (!w || !coverFaces(w, ax, ay, az)) return false;
  const [, s] = wallLocal(w, p.x, p.z);
  const [bx, bz] = wallSpot(w, 0.05, clamp(s, -tune.bladeWide / 2, tune.bladeWide / 2));
  wallTakes(m, w, dmg, bx, w.y + 1.1, bz, by, p.id);
  return true;
}

/**
 * Hit `p` from along (dirX, dirZ). Supports fractional damage (0.5, 1.0, 1.5, 2.0),
 * Horde 2x defender multiplier, Lion Roar 1.5x damage buff, assist logging,
 * Conquest broken-down ride state, and Horde enemy wave tracking.
 */
/**
 * A hit on `p` from player `by` (-1: nobody's): `rawDamage` hearts, or by `power` 1 or 2. A hit that doesn't `flinch`
 * (the Tank Turtle's close-in gun) only stings: no stun, hop or lost aim, and a lighter push.
 */
export function pop(m: Match, p: Player, by: number, dirX: number, dirZ: number, power = 1, rawDamage?: number, flinch = true): boolean {
  if (p.out > 0 || p.liftBy >= 0) return false;
  // Mid barrel roll, shots and blasts slip past.
  if (p.rollT > 0 && by >= 0) return false;
  // Nor on its run off a carrier's deck.
  if (p.craft > 0 && p.launchT > 0) return false;
  // A ship takes a hit without so much as a wobble.
  if (p.def.ship) flinch = false;
  if (protectedFrom(p)) {
    m.events.push({ kind: "block", x: p.x, y: p.y + 0.8, z: p.z, player: p.id });
    return false;
  }
  const owner = by >= 0 ? m.players[by] : undefined;
  let dmg = rawDamage ?? (power >= 2 ? 2 : 1);
  if (owner) {
    if (m.mode === "horde" && owner.team === 0) dmg *= tune.hordeDamageMult;
    if (owner.buffT > 0) dmg *= tune.roarBuffMult;
  }
  // Round to nearest 0.5 heart for crisp fractional heart display.
  dmg = Math.max(0.5, Math.round(dmg * 2) / 2);
  // A rival's blade wall standing between them takes it instead.
  if (owner && owner.team !== p.team && walledOff(m, p, owner.x, owner.y, owner.z, dmg, owner.id)) return false;
  if (guardTakes(m, p)) return false;

  if (owner && owner.team !== p.team) {
    p.damageLog.push({ by: owner.id, at: m.time });
    if (p.damageLog.length > 10) p.damageLog.shift();
    // Whatever it was looking at, it knows who just hit it; and the hit knocks its aim off, so it has to settle again.
    noteRival(p.mind, owner.id, m.time);
    if (flinch) {
      p.mind.shakeT = 1.2;
      p.mind.aimT = 0;
      p.mind.aimErr = (mindRand(p.mind) < 0.5 ? -1 : 1) * (0.9 + mindRand(p.mind) * 1.2);
    }
  }

  p.hp = Math.max(0, Math.round((p.hp - dmg) * 2) / 2);
  if (p.def.weapon === "gatling") breakCloak(m, p);
  rouse(p);
  // A hidden Patrol Python stays hidden, but whoever's watching sees the hit; one holding somebody loses some of its hold.
  if (camouflaged(p)) ripple(m, p);
  if (p.hookOn >= 0) jolted(m, p, dmg);
  if (p.craft <= 0) p.healCd = m.mode === "horde" && p.team === 0 ? tune.healTime * tune.hordeHealSlow : tune.healTime;
  const len = Math.hypot(dirX, dirZ) || 1;
  const t = p.def.toughness;
  if (p.hp > 0) {
    // A person sniping with the Night Bat rides it out: the gun loses the same beat, but it isn't thrown out of its sights.
    const braced = flinch && !p.cpu && p.def.weapon === "belly" && p.gunMode === 1 && p.scopeT > 0;
    if (braced) p.throwCd = Math.max(p.throwCd, 0) + tune.flinchTime * t * (dmg < 1 ? 0.55 : 1);
    else if (flinch) {
      p.stun = tune.flinchTime * t * (dmg < 1 ? 0.55 : 1);
      p.vy = tune.popLift * (dmg < 1 ? 0.18 : 0.3);
      p.jumpArc = false;
      p.onSurface = false;
    }
    const push = tune.popPush * 0.5 * (0.5 + 0.5 * t) * Math.min(2, power) * (braced ? tune.snipeBrace : 1);
    p.kx = (dirX / len) * push;
    p.kz = (dirZ / len) * push;
    p.speed *= flinch && !braced ? 0.5 : 0.9;
    if (owner) {
      owner.score += 2;
      if (owner.team !== p.team) bumpCombo(owner);
    }
    if (p.cpu && isTeamNeuralEnabled(p.team)) {
      p.mind.net.dodgeWatchT = 0;
      const psk = p.skill ?? m.tierSkills[p.team][p.mind.tier];
      learnTactical(p.mind.net, -0.24 * Math.min(1.5, dmg), p.mind.tier, psk.tactics);
    }
    if (owner && owner.cpu && owner.team !== p.team && isTeamNeuralEnabled(owner.team)) {
      const osk = owner.skill ?? m.tierSkills[owner.team][owner.mind.tier];
      learnTactical(owner.mind.net, 0.26 * Math.min(1.5, dmg), owner.mind.tier, osk.tactics);
    }
    m.events.push({
      kind: "hit",
      x: p.x,
      y: p.y + 0.8,
      z: p.z,
      player: p.id,
      by,
      hp: p.hp,
      dmg,
      ...(owner ? { fromX: owner.x, fromZ: owner.z } : {}),
      ...(camouflaged(p) ? { veiled: true as const } : {}),
    });
    return true;
  }
  // A carrier's aircraft: they're lost, but not the one flying them.
  if (p.craft > 0) {
    craftDown(m, p, owner);
    return true;
  }
  // Knocked out
  if (owner) {
    owner.score += 8;
    if (owner.team !== p.team) bumpCombo(owner);
  }
  p.combo = 0;
  p.comboT = 0;
  p.carrierSprintT = 0;
  p.killedBy = owner ? owner.id : -1;
  if (p.cpu) {
    onBotDowned(p.mind, owner ? owner.id : -1);
    if (isTeamNeuralEnabled(p.team)) {
      p.mind.net.dodgeWatchT = 0;
      const psk = p.skill ?? m.tierSkills[p.team][p.mind.tier];
      learnTactical(p.mind.net, -0.72, p.mind.tier, psk.tactics);
    }
  }
  if (owner && owner.cpu && owner.id !== p.id) {
    onBotKo(owner.mind, p.id);
    if (isTeamNeuralEnabled(owner.team)) {
      const osk = owner.skill ?? m.tierSkills[owner.team][owner.mind.tier];
      learnTactical(owner.mind.net, 0.78, owner.mind.tier, osk.tactics);
    }
  }
  if (owner && owner.team !== p.team) spreadFight(m, owner.team, p.x, p.z);
  if (owner && owner.team !== p.team && !(m.mode === "horde" && p.team === 1)) callTrade(m, p, owner);
  if (owner && owner.team !== p.team) noteBeef(m, p, owner);
  const wasCrown = p.id === m.crownHolder;
  m.events.push({ kind: "pop", x: p.x, y: p.y + 0.8, z: p.z, player: p.id, by });
  m.events.push({ kind: "ko", x: p.x, y: p.y + 0.8, z: p.z, player: p.id, by });
  countStreak(m, p, owner);
  if (wasCrown && owner && owner.cpu && owner.id !== p.id) {
    tryBotCallout(m, owner, "crown", undefined, false, 2.2);
  } else if (owner && owner.cpu && owner.streak >= 3) {
    tryBotCallout(m, owner, "nice", undefined, false, 1.4);
  }
  dropFlag(m, p);
  dropAll(m, p);
  p.speed = 0;
  p.kx = p.kz = p.vy = 0;
  p.diving = false;
  p.shieldT = p.starT = p.turboT = 0;
  p.bladeOn = p.guardOn = false;
  if (m.mode === "conquest") {
    // Enter broken-down ride state for 7s (friendly medics can revive in 2.5s).
    p.downed = true;
    p.reviveT = 0;
    p.reviver = -1;
    p.out = tune.conquestDownedTime;
    p.stun = tune.conquestDownedTime;
    if (p.cpu) tryBotCallout(m, p, "medic_need", undefined, true, 1.6);
  } else if (m.mode === "horde" && p.team === 1) {
    // Wave enemy defeated: park until next wave spawn.
    p.out = 99999;
    p.stun = 99999;
    if (m.horde) {
      m.horde.active = Math.max(0, m.horde.active - 1);
      m.horde.waveDefeated++;
    }
  } else {
    p.out = tune.outTime;
    p.stun = tune.outTime;
  }
  return true;
}

/** Choose a Conquest respawn anchor (owned flag, auto-frontline, medic flag, or home base). */
function chooseConquestSpawn(m: Match, p: Player): { x: number; z: number; r: number; biasZ: number } {
  const homeBase = m.bases[p.team];
  const homeFlag = p.team === 0 ? m.controlFlags[0] : m.controlFlags[2];
  const flip = p.team === 0 ? 1 : -1;
  const homeSpot = homeFlag
    ? { x: homeBase.x * 0.45 + homeFlag.x * 0.55, z: homeBase.z * 0.45 + homeFlag.z * 0.55, r: 16, biasZ: flip }
    : { x: homeBase.x, z: homeBase.z, r: 14, biasZ: flip };
  const owned = (m.field.tide ? zonesFrom(m, p.team) : m.controlFlags).filter((cf) => cf.owner === p.team && (!p.cpu || forRide(m, p, cf)));
  const enemyTeam: Team = p.team === 0 ? 1 : 0;

  // Score how "forward" a flag is for this team (smaller z for team 0, larger z for team 1).
  const forwardOrder = [...owned].sort((a, b) => (p.team === 0 ? a.z - b.z : b.z - a.z));
  const bestFrontline =
    forwardOrder.find((cf) => cf.capCount[enemyTeam] <= cf.capCount[p.team] + 2) ?? forwardOrder[0] ?? null;

  if (!p.cpu) {
    if (p.spawnTarget === -2) return homeSpot;
    if (p.spawnTarget >= 0 && p.spawnTarget < m.controlFlags.length) {
      const chosen = m.controlFlags[p.spawnTarget];
      if (chosen.owner === p.team) return { x: chosen.x, z: chosen.z, r: 15, biasZ: flip };
    }
    // Auto-frontline (-1) or fallback if chosen flag was captured by the enemy
    if (bestFrontline) return { x: bestFrontline.x, z: bestFrontline.z, r: 15, biasZ: flip };
    const medFlag = m.respawns.find((f) => f.team === p.team);
    if (medFlag) return { x: medFlag.x, z: medFlag.z, r: 5, biasZ: flip };
    return homeSpot;
  }

  const wing = tideSpawn(m, p, WORLD_HALF_X);
  if (wing) return { x: wing[0], z: wing[1], r: 18, biasZ: flip };
  // Bot distribution: defenders spawn at their assigned owned flag, pushers/medics at forward owned flags or medic flags, flankers split across flanks & home.
  const teamRespawns = m.respawns.filter((f) => f.team === p.team);
  if (p.conquestRole === "defender") {
    const assigned = m.controlFlags[p.jobTarget];
    if (assigned && assigned.owner === p.team) return { x: assigned.x, z: assigned.z, r: 16, biasZ: flip };
    if (owned.length) {
      const pick = owned[placeOf(m, p) % owned.length];
      return { x: pick.x, z: pick.z, r: 16, biasZ: flip };
    }
    return homeSpot;
  }
  if (p.conquestRole === "flanker") {
    if (teamRespawns.length && m.rng() < 0.45) {
      const rf = teamRespawns[placeOf(m, p) % teamRespawns.length];
      return { x: rf.x, z: rf.z, r: 6, biasZ: flip };
    }
    if (owned.length && m.rng() < 0.5) {
      const pick = owned[placeOf(m, p) % owned.length];
      return { x: pick.x, z: pick.z, r: 20, biasZ: flip };
    }
    // Launch fresh wide wing flank from opposite side of home territory
    return { x: (p.lane || (p.id % 2 === 0 ? 1 : -1)) * WORLD_HALF_X * 0.48, z: homeBase.z * 0.72, r: 18, biasZ: flip };
  }
  // Pushers & medics: spawn across forward owned flags or forward medic respawn flags
  if (teamRespawns.length && m.rng() < 0.35) {
    const rf = teamRespawns[Math.floor(m.rng() * teamRespawns.length)];
    return { x: rf.x, z: rf.z, r: 6, biasZ: flip };
  }
  if (forwardOrder.length) {
    const pick = m.rng() < 0.7 && bestFrontline ? bestFrontline : forwardOrder[placeOf(m, p) % forwardOrder.length];
    return { x: pick.x, z: pick.z, r: 18, biasZ: flip };
  }
  return homeSpot;
}

/**
 * Bring a knocked out animal back at the closest of its team's bases and
 * respawn flags to where it fell (or owned Conquest control flags), with
 * full health and a moment of shield.
 */
function respawn(m: Match, p: Player): void {
  stowCraft(p);
  const fellX = p.x;
  const fellZ = p.z;
  p.lockTarget = -1;
  p.lockT = 0;
  p.lockHoldT = 0;
  p.scopeT = 0;
  p.snipeQueued = false;
  p.aimPitch = 0;
  p.aaShots = 0;
  p.aaUp = 0;
  p.closeYaw = 0;
  p.closePitch = 0;
  p.closeTarget = -1;
  let best: { x: number; z: number; r: number };
  let biasZ = 0;
  if (m.mode === "conquest" && m.controlFlags.length >= 3) {
    const c = chooseConquestSpawn(m, p);
    best = c;
    biasZ = c.biasZ;
  } else {
    const spots: Array<{ x: number; z: number; r: number }> = [
      ...m.bases.filter((b) => b.team === p.team).map((b) => ({ x: b.x, z: b.z, r: m.baseRadius + 2 })),
      ...m.respawns.filter((f) => f.team === p.team).map((f) => ({ x: f.x, z: f.z, r: 2 })),
    ];
    best = spots[0];
    let bestD = Infinity;
    for (const sp of spots) {
      const d = (sp.x - p.x) ** 2 + (sp.z - p.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = sp;
      }
    }
  }
  let x = best.x;
  let z = best.z;
  if (m.mode === "conquest") {
    let foundSafe = false;
    for (let i = 0; i < 12; i++) {
      const a = m.rng() * Math.PI * 2;
      const rad = best.r * (0.65 + 0.55 * m.rng());
      const tx = best.x + Math.cos(a) * rad;
      const tz = best.z + Math.sin(a) * rad + biasZ * 5;
      if (isWater(m, tx, tz) || !inWorld(tx, tz)) continue;
      if (!foundSafe) {
        x = tx;
        z = tz;
        foundSafe = true;
      }
      // Prefer a spot with no enemies right on top of it
      const foeNear = queryPlayers(m, tx, tz, 13).some((o) => o.team !== p.team && o.out <= 0);
      if (!foeNear) {
        x = tx;
        z = tz;
        break;
      }
    }
  } else {
    for (let i = 0; i < 8; i++) {
      const a = m.rng() * Math.PI * 2;
      const tx = best.x + Math.cos(a) * best.r;
      const tz = best.z + Math.sin(a) * best.r;
      if (!isWater(m, tx, tz) && inWorld(tx, tz)) {
        x = tx;
        z = tz;
        break;
      }
    }
  }
  p.x = x;
  p.z = z;
  p.y = surfaceHeight(m, x, z);
  p.vy = 0;
  p.kx = p.kz = 0;
  p.speed = 0;
  p.alt = cruiseOf(p.def, tune.flyHeight);
  p.swoopT = 0;
  p.rollT = p.loopT = p.flareT = 0;
  p.offT = p.chaseT = p.engageT = 0;
  p.offId = p.engageId = -1;
  p.tailAlt = tune.flyHeight;
  p.heat = p.overheat = p.gunCd = 0;
  // Knocked out on the way up with its nuke still aboard, it gets it back.
  if (p.nukeT > tune.nukeRun - tune.nukeDropAt) p.nukeKills = tune.nukeKills;
  p.nukeT = p.tiltT = p.snipeN = 0;
  p.quietT = p.showT = p.cloakWant = 0;
  p.liftBy = -1;
  p.liftAsk = 0;
  p.stings = 0;
  p.stingT = 0;
  p.smgBurst = 0;
  p.smgTick = 0;
  p.glideDiveT = 0;
  p.bashT = 0;
  p.leaping = false;
  p.morphT = 0;
  p.swings = p.swingT = p.smashT = 0;
  freshMoto(p);
  freshSnow(p);
  freshPatrol(p);
  p.smokeT = 0;
  p.healTarget = -1;
  p.healTick = 0;
  p.hopWindowT = 0;
  p.hopChain = 0;
  p.hopBoostT = 0;
  if (p.def.special === "groundmissile") {
    p.rocketShots = tune.groundMissileShots;
    p.bombCd = 0;
  }
  p.boostFuel = tune.boostTime;
  p.boostOn = p.boostDry = false;
  p.bladeHp = wallHp(p.def);
  p.bladeOn = p.guardOn = p.bladeBroken = false;
  p.bladeMendT = 0;
  p.coverBy = -1;
  p.coverGoT = 0;
  p.coverGoId = -1;
  p.coverSafeT = p.coverSafeCd = p.coverAskT = 0;
  p.coverStay = p.coverRest = 0;
  p.tankT = p.tankFor = p.tankRest = 0;
  p.tankCall = -1;
  p.onSurface = true;
  p.medium = isWater(m, x, z) ? "water" : "land";
  p.heading = Math.atan2(-x, -z);
  p.hp = p.maxHp;
  p.healCd = 0;
  p.out = 0;
  p.stun = 0;
  p.netT = p.tipT = 0;
  p.downed = false;
  p.reviveT = 0;
  p.reviver = -1;
  p.killedBy = -1;
  p.damageLog.length = 0;
  p.breath = tune.diveBreath;
  p.shieldT = tune.spawnShield;
  p.grabCd = 0.5;
  p.runFor = "";
  // A ride picked from "Change character" is taken now, on the way back in.
  if (p.nextAnimal) {
    const next = p.nextAnimal;
    p.nextAnimal = "";
    if (next !== p.def.id && ANIMALS[next] && allowedOn(next, m.world.id)) changeRide(m, p, next, x, z);
  }
  // Each CPU reads the match, learns from the life it just had, and picks how to play the next one, and on what.
  else if (p.cpu && !(m.mode === "horde" && p.team === 1)) rethinkOnRespawn(m, p, x, z);
  // A ship comes back at sea, wherever everyone else does.
  if (p.def.ship) floatHome(m, p, fellX, fellZ);
  m.events.push({ kind: "respawn", x: p.x, y: p.y, z: p.z, player: p.id });
}

/** Put `p` on a different ride, clearing what belonged to the old one, and tell everyone. */
function changeRide(m: Match, p: Player, nextAnimal: string, x: number, z: number): void {
  const fromId = p.def.id;
  setAnimal(p, nextAnimal);
  p.hp = p.maxHp;
  // Clean up class-specific transient state on swap
  p.diving = false;
  p.glideDiveT = 0;
  p.overheat = 0;
  p.heat = 0;
  for (let i = m.miniFish.length - 1; i >= 0; i--) {
    if (m.miniFish[i].owner === p.id) m.miniFish.splice(i, 1);
  }
  p.role = p.medic ? "medic" : p.def.style === "guardian" ? "defend" : "attack";
  if (m.mode === "conquest") {
    p.conquestRole = p.medic ? "medic" : p.conquestRole === "medic" ? "pusher" : p.conquestRole;
  }
  m.events.push({ kind: "swap", x, y: p.y, z, player: p.id, from: fromId, to: nextAnimal });
}

/** Points for a team as a lead is read: Hoard and Conquest count fractions, the rest whole scores. */
function teamPoints(m: Match, t: Team): number {
  return m.mode === "hoard" || m.mode === "conquest" ? m.points[t] : m.scores[t];
}

/** `team`'s lead, -1..1: 0 level, near +1 well clear. */
export function leadFor(m: Match, team: Team): number {
  const a = teamPoints(m, team);
  const b = teamPoints(m, (1 - team) as Team);
  return Math.tanh((2 * (a - b)) / (a + b + 3));
}

/**
 * What a bot sees of the match as it comes back in (adapt.ts MatchRead): the score, who holds the map (Conquest's
 * points, or else how far each side has got into the other's half and who has whose flag), its team's fights as it
 * has heard of them, how its own lives have gone, and how much of the other side flies. One pass over the players.
 */
export function readMatch(m: Match, p: Player): MatchRead {
  const team = p.team;
  let control = 0;
  let foes = 0;
  let air = 0;
  if (m.mode === "conquest" && m.controlFlags.length) {
    for (const cf of m.controlFlags) control += cf.owner === team ? 1 : cf.owner === 1 - team ? -1 : 0;
    control /= m.controlFlags.length;
    for (const o of m.players) if (o.team !== team) {
      foes++;
      if (o.def.cls === "air") air++;
    }
  } else {
    const home = m.bases.find((b) => b.team === team);
    const toFoe = home && home.z > 0 ? -1 : 1;
    let mine = 0;
    let mineN = 0;
    let theirs = 0;
    for (const o of m.players) {
      if (o.team !== team) {
        foes++;
        if (o.def.cls === "air") air++;
      }
      if (o.out > 0) continue;
      const deep = (o.z * toFoe) / WORLD_HALF_Z;
      if (o.team === team) {
        mine += deep;
        mineN++;
      } else theirs -= deep;
    }
    const theirN = Math.max(1, foes);
    control = mine / Math.max(1, mineN) - theirs / theirN;
    for (const f of m.flags) {
      if (f.state !== "carried" && f.state !== "dropped") continue;
      control += f.owner === team ? -0.25 : 0.25;
    }
  }
  return {
    lead: leadFor(m, team),
    late: m.time / Math.max(1, m.time + m.timeLeft),
    control: clamp(control, -1, 1),
    fights: p.mind.adapt.fightRead,
    form: p.mind.adapt.form,
    enemyAir: foes ? air / foes : 0,
  };
}

// Per-step cached anchor coordinates for O(1) proximity-tiered neural LOD in 64v64 & 128v128.
let _lodMatch: Match | null = null;
let _lodTime = -1;
const _lodAnchors: Array<{ x: number; z: number }> = [];

function nearestHumanDistSq(m: Match, p: Player): number {
  if (m.players.length <= 32) return 0;
  if (_lodMatch !== m || _lodTime !== m.time) {
    _lodMatch = m;
    _lodTime = m.time;
    _lodAnchors.length = 0;
    for (const o of m.players) {
      if (!o.cpu) _lodAnchors.push({ x: o.x, z: o.z });
    }
    if (_lodAnchors.length === 0 && m.players.length > 0) {
      _lodAnchors.push({ x: m.players[0].x, z: m.players[0].z });
    }
  }
  let best = Infinity;
  for (let i = 0; i < _lodAnchors.length; i++) {
    const a = _lodAnchors[i];
    const dx = p.x - a.x;
    const dz = p.z - a.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < best) best = d2;
  }
  return best;
}

const _tSensors: TacticalSensors = {
  hpRatio: 1,
  foeDist: Infinity,
  foeHpRatio: 1,
  foeCos: 0,
  foeSin: 0,
  foeClosing: 0,
  foeCarrying: false,
  foeDiving: false,
  foeAir: false,
  selfCarrying: false,
  nearAllies: 0,
  nearEnemies: 0,
  threatShot: false,
  pressed: false,
  covered: false,
  hasCoverNearby: false,
  specialReady: false,
  hasItem: false,
  isFlyer: false,
  isWater: false,
  weaponKind: "mid",
  momentum: 0,
};

const _sSensors: StrategicSensors = {
  lead: 0,
  late: 0,
  control: 0,
  fights: 0,
  form: 0,
  enemyAir: 0,
  enemyWater: 0,
  enemyHeavy: 0,
  humanThreat: 0,
  momentum: 0,
};

/** Populate StrategicSensors for a bot's Strategic Macro MLP without heap allocations. */
function buildStrategicSensors(m: Match, p: Player, read: MatchRead): StrategicSensors {
  let foes = 0;
  let water = 0;
  let heavy = 0;
  let topRivalThreat = 0;
  for (const o of m.players) {
    if (o.team === p.team) continue;
    foes++;
    if (o.def.cls === "water") water++;
    if (o.def.toughness <= 0.7 || o.maxHp >= 4) heavy++;
    if (!o.cpu || o.id === m.crownHolder || o.streak >= 3) {
      const threat = clamp((o.streak * 0.22 + (o.kos - o.outs) * 0.12) * (o.cpu ? 0.75 : 1.15), -1, 1);
      if (threat > topRivalThreat) topRivalThreat = threat;
    }
  }
  _sSensors.lead = read.lead;
  _sSensors.late = read.late;
  _sSensors.control = read.control;
  _sSensors.fights = read.fights;
  _sSensors.form = read.form;
  _sSensors.enemyAir = read.enemyAir;
  _sSensors.enemyWater = foes ? water / foes : 0;
  _sSensors.enemyHeavy = foes ? heavy / foes : 0;
  _sSensors.humanThreat = topRivalThreat;
  _sSensors.momentum = p.mind.momentum;
  return _sSensors;
}

/** A CPU coming back in: learn from the life just gone, choose its stance, maybe change ride, and say why. */
function rethinkOnRespawn(m: Match, p: Player, x: number, z: number): void {
  const a = p.mind.adapt;
  const sk = p.skill ?? m.tierSkills[p.team][p.mind.tier];
  const useNet = isTeamNeuralEnabled(p.team);
  const lead = leadFor(m, p.team);
  if (m.time > 0) {
    const reward = lifeReward(a, lead, m.time);
    learn(a, p.def.id, reward);
    if (useNet) learnStrategic(p.mind.net, reward, p.mind.tier, sk.tactics);
  }
  const read = readMatch(m, p);
  const sSensors = useNet ? buildStrategicSensors(m, p, read) : undefined;
  const sOut = useNet && sSensors ? evalStrategicNet(p.mind.net, sSensors, p.team) : undefined;
  const noise = () => mindRand(p.mind);
  const jitter = p.mind.tier === "rookie" ? 0.5 : p.mind.tier === "casual" ? 0.3 : 0.15;
  chooseStance(a, p.mind, read, noise, jitter, sOut);
  a.lifeKos = 0;
  a.lifeLead = lead;
  a.lifeT = m.time;
  const said = a.why ? tryBotCallout(m, p, "rethink", a.why, false, 1.5) : false;

  // A new ride, at most every half minute or so; never off one of the team's set number of healers, and never onto
  // a role the team is full up on.
  if (p.mind.swapCd > 0) return;
  let teamMedics = 0;
  let teamSize = 0;
  const teamStyles: Partial<Record<Style, number>> = {};
  for (const mate of m.players) {
    if (mate.team !== p.team) continue;
    teamSize++;
    if (mate.medic) teamMedics++;
    if (mate !== p) teamStyles[mate.def.style] = (teamStyles[mate.def.style] ?? 0) + 1;
  }
  const every = healerEvery(m.mode);
  const healers = Math.max(1, healersFor(teamSize, every));
  if (p.medic && teamMedics <= healers) return;
  const { roles } = teamRoles(m, p);
  const allowMedic = !(m.mode === "horde" && p.team === 1);
  const options: AnimalDef[] = [];
  for (const id of allowedAnimals(m.world.id)) if (id === p.def.id || !roleFull(id, roles, teamSize, every)) options.push(ANIMALS[id]);
  // Short of the team's set number of healers (one left the job): the bot fills it.
  const medicRide = allowMedic && (roles.get("healer") ?? 0) < healersFor(teamSize, every) ? options.find((d) => d.medic) : undefined;
  if (medicRide && !p.medic) {
    changeRide(m, p, medicRide.id, x, z);
    p.mind.deathsSinceSwap = 0;
    p.mind.swapCd = 24 + mindRand(p.mind) * 22;
    if (!said) tryBotCallout(m, p, "swap", p.def.name.split(" ").pop(), false, 1.35);
    return;
  }
  if (options.length < 2) return;
  // The bot brain picks how a bot plays, not which animal it rides: its nudge toward counter-picks (a swimmer when
  // rivals are in the water, and so on) put bots on animals they then fought badly on, swimmers on dry land above all.
  const next = chooseRide(
    a,
    {
      current: p.def,
      options,
      fit: (d) => worldFit(d, m.world.id),
      teamStyles,
      teamSize,
      teamMedics,
      isMedic: p.medic,
      allowMedic,
      read,
    },
    noise,
  );
  if (!next || next === p.def.id) return;
  changeRide(m, p, next, x, z);
  p.mind.deathsSinceSwap = 0;
  p.mind.swapCd = 24 + mindRand(p.mind) * 22;
  if (!said) tryBotCallout(m, p, "swap", p.def.name.split(" ").pop(), false, 1.35);
}

/** Everyone on both teams hears of a knockout: a fight won for one side, lost for the other; louder close by. */
function spreadFight(m: Match, winner: Team, x: number, z: number): void {
  if (m.mode === "horde") return;
  for (const o of m.players) {
    if (!o.cpu) continue;
    const near = (o.x - x) ** 2 + (o.z - z) ** 2 < 60 * 60;
    noteFight(o.mind.adapt, o.team === winner, near ? 1 : 0.45);
  }
}

/** True where a medic may plant: ground that's dry at any tide, outside the enemy's bases. */
export function canPlant(m: Match, p: Player): boolean {
  if (!p.medic || p.medicCd > 0 || p.out > 0) return false;
  if (!staysDry(m, p.x, p.z) || (!p.onSurface && !flies(p.def))) return false;
  return !m.bases.some((b) => b.team !== p.team && Math.hypot(b.x - p.x, b.z - p.z) < m.baseRadius + 6);
}

function plantRespawn(m: Match, p: Player): void {
  if (!canPlant(m, p)) return;
  const mine = m.respawns.filter((f) => f.owner === p.id);
  if (mine.length >= tune.medicFlags) m.respawns.splice(m.respawns.indexOf(mine[0]), 1);
  const flag: RespawnFlag = { id: m.nextRespawnId++, team: p.team, owner: p.id, x: p.x, z: p.z };
  m.respawns.push(flag);
  // Medic respawn flags have a 45-second cooldown in Conquest Control.
  p.medicCd = m.mode === "conquest" ? tune.conquestMedicCooldown : tune.medicCooldown;
  p.score += 3;
  m.events.push({ kind: "plant", x: p.x, z: p.z, player: p.id, flag: flag.id });
}

/** Enemies who drive into a respawn flag knock it down. */
function stepRespawns(m: Match): void {
  for (let i = m.respawns.length - 1; i >= 0; i--) {
    const f = m.respawns[i];
    const surf = surfaceHeight(m, f.x, f.z);
    const nearby = queryPlayers(m, f.x, f.z, tune.respawnRadius + 2);
    const by = nearby.find(
      (o) => o.team !== f.team && o.out <= 0 && o.stun <= 0 && Math.hypot(o.x - f.x, o.z - f.z) < tune.respawnRadius && o.y - surf < 2.5,
    );
    if (!by) continue;
    m.respawns.splice(i, 1);
    by.score += 3;
    m.events.push({ kind: "unplant", x: f.x, z: f.z, flag: f.id, by: by.id });
  }
}

/** True when a player can deploy a mini rocket tower in Conquest Control. */
export function canDeployTower(m: Match, p: Player): boolean {
  if (m.mode !== "conquest" || p.towerCd > 0 || p.out > 0 || p.stun > 0) return false;
  if (!staysDry(m, p.x, p.z) || (!p.onSurface && !flies(p.def))) return false;
  return true;
}

/** Deploy a mini rocket tower (20s cooldown, max 1 active per player). */
export function deployTower(m: Match, p: Player): boolean {
  if (!canDeployTower(m, p)) return false;
  // Max 1 active per player: replace existing tower owned by p.
  for (let i = m.towers.length - 1; i >= 0; i--) {
    if (m.towers[i].owner === p.id) m.towers.splice(i, 1);
  }
  const tx = p.x + Math.sin(p.heading) * 2.2;
  const tz = p.z + Math.cos(p.heading) * 2.2;
  const ty = surfaceHeight(m, tx, tz);
  const tower: RocketTower = {
    id: m.nextTowerId++,
    team: p.team,
    owner: p.id,
    x: tx,
    y: ty,
    z: tz,
    hp: tune.towerHp,
    fireCd: 0.7,
    yaw: p.heading,
  };
  m.towers.push(tower);
  p.towerCd = tune.towerCooldown;
  m.events.push({ kind: "towerPlant", x: tx, y: ty, z: tz, player: p.id, team: p.team, tower: tower.id });
  return true;
}

/** Mini rocket towers track and fire steering homing rockets within ~36 units. */
function stepTowers(m: Match): void {
  for (let i = m.towers.length - 1; i >= 0; i--) {
    const tw = m.towers[i];
    if (tw.hp <= 0) {
      m.towers.splice(i, 1);
      continue;
    }
    tw.fireCd = Math.max(0, tw.fireCd - STEP);
    const target = missileTarget(m, tw.team, tw.x, tw.z, tw.yaw, [], tune.towerRange);
    if (!target) continue;
    tw.yaw = Math.atan2(target.x - tw.x, target.z - tw.z);
    if (tw.fireCd > 0) continue;
    tw.fireCd = tune.towerFireCooldown;
    const fx = Math.sin(tw.yaw);
    const fz = Math.cos(tw.yaw);
    const rocket: Firecracker = {
      id: m.nextFireId++,
      owner: tw.owner,
      team: tw.team,
      x: tw.x + fx * 1.1,
      y: tw.y + 2.0,
      z: tw.z + fz * 1.1,
      vx: fx * tune.missileSpeed,
      vy: 0,
      vz: fz * tune.missileSpeed,
      skidding: false,
      life: 2.2,
      bomb: false,
      homing: target.id,
      originX: tw.x,
      originZ: tw.z,
      maxRange: tune.towerRange,
      style: "tower",
    };
    m.fires.push(rocket);
    m.events.push({ kind: "towerFire", x: tw.x, y: tw.y + 2, z: tw.z, tower: tw.id, team: tw.team });
  }
}

function hitTower(m: Match, x: number, z: number, byTeam: Team, dmg: number): boolean {
  for (let i = m.towers.length - 1; i >= 0; i--) {
    const tw = m.towers[i];
    if (tw.team === byTeam) continue;
    if ((tw.x - x) ** 2 + (tw.z - z) ** 2 < 2.2 * 2.2) {
      tw.hp -= dmg;
      if (tw.hp <= 0) {
        m.events.push({ kind: "towerDestroy", x: tw.x, y: tw.y, z: tw.z, tower: tw.id });
        m.towers.splice(i, 1);
      }
      return true;
    }
  }
  return false;
}

export function damageTowersAt(m: Match, x: number, z: number, r: number, byTeam: Team | -1, dmg: number): void {
  const r2 = r * r;
  for (let i = m.towers.length - 1; i >= 0; i--) {
    const tw = m.towers[i];
    if (byTeam !== -1 && tw.team === byTeam) continue;
    if ((tw.x - x) ** 2 + (tw.z - z) ** 2 <= r2) {
      tw.hp -= dmg;
      if (tw.hp <= 0) {
        m.events.push({ kind: "towerDestroy", x: tw.x, y: tw.y, z: tw.z, tower: tw.id });
        m.towers.splice(i, 1);
      }
    }
  }
}

/** Damage a destructible Conquest building; once destroyed, it stays rubble until match end. */
export function damageBuilding(m: Match, b: Building, dmg: number): void {
  if (b.state === "destroyed") return;
  b.hp = Math.max(0, b.hp - dmg);
  if (b.hp <= 0) {
    b.state = "destroyed";
    m.events.push({ kind: "buildingDestroy", building: b.id, x: b.x, y: surfaceHeight(m, b.x, b.z), z: b.z });
  } else {
    if (b.hp <= b.maxHp * 0.5) b.state = "damaged";
    m.events.push({ kind: "buildingHit", building: b.id, state: b.state, x: b.x, y: surfaceHeight(m, b.x, b.z) + b.h * 0.5, z: b.z });
  }
}

function hitBuilding(m: Match, x: number, z: number, y: number, dmg: number): boolean {
  if (m.buildings.length === 0) return false;
  for (const b of m.buildings) {
    if (b.state === "destroyed") continue;
    const rad = Math.max(b.w, b.d) * 0.52;
    if ((b.x - x) ** 2 + (b.z - z) ** 2 < rad * rad && y < surfaceHeight(m, b.x, b.z) + b.h + 1) {
      damageBuilding(m, b, dmg);
      return true;
    }
  }
  return false;
}

export function damageBuildingsAt(m: Match, x: number, z: number, r: number, dmg: number): void {
  if (m.buildings.length === 0) return;
  for (const b of m.buildings) {
    if (b.state === "destroyed") continue;
    const rad = Math.max(b.w, b.d) * 0.5 + r;
    if ((b.x - x) ** 2 + (b.z - z) ** 2 <= rad * rad) damageBuilding(m, b, dmg);
  }
}

/**
 * Conquest Control:
 * - 5 capture points (26 m radius): the v1.0 diagonal (Flag One, Center, North Flag) plus two flank
 *   points across the center line (v1.1).
 * - Points/sec: 0.75 for 1 point, 1.0 for 2, 1.5 for 3 or more (a majority of the 5).
 * - First to 1,000 points wins, OR Dominance: a 400+ lead starts a 60s timer,
 *   which stops if the trailing team closes the gap by 50+ points.
 */
function stepConquest(m: Match): void {
  let held0 = 0;
  let held1 = 0;

  for (const cf of m.controlFlags) {
    const capRadius = cf.capRadius || CONQUEST_CAP_RADIUS;
    const capR2 = capRadius * capRadius;
    let c0 = 0;
    let c1 = 0;
    const nearby = queryPlayers(m, cf.x, cf.z, capRadius + 2);
    for (const p of nearby) {
      if (p.out > 0 || p.stun > 0 || sheltered(p)) continue;
      const dx = p.x - cf.x;
      const dz = p.z - cf.z;
      if (dx * dx + dz * dz <= capR2) {
        if (p.team === 0) c0++;
        else c1++;
      }
    }
    // An active Cow-Piloted Stryker counts as 2 units inside a Conquest capture ring!
    if (m.stryker && m.stryker.active && m.stryker.phase !== "flipping") {
      const sdx = m.stryker.x - cf.x;
      const sdz = m.stryker.z - cf.z;
      if (sdx * sdx + sdz * sdz <= capR2) {
        if (m.stryker.team === 0) c0 += 2;
        else c1 += 2;
      }
    }
    cf.capCount = [c0, c1];
    cf.contested = c0 > 0 && c1 > 0;
    const diff = c0 - c1;
    if (diff !== 0) {
      const isHotZone = m.hotZone.active && m.hotZone.kind === "sector" && m.hotZone.flagIdx === cf.id;
      const rate = clamp(Math.abs(diff) * 0.14, 0.14, 0.55) * Math.sign(diff) * (isHotZone ? 2 : 1);
      cf.progress = clamp(cf.progress + rate * STEP, -1, 1);
      const prev = cf.owner;
      if (cf.progress >= 1) cf.owner = 0;
      else if (cf.progress <= -1) cf.owner = 1;
      else if ((prev === 0 && cf.progress <= 0) || (prev === 1 && cf.progress >= 0)) cf.owner = -1;
      if (cf.owner !== prev && cf.owner !== -1) {
        const capY = surfaceHeight(m, cf.x, cf.z);
        m.events.push({ kind: "flagCap", flag: cf.id, name: cf.name, team: cf.owner, x: cf.x, y: capY, z: cf.z });
        let capperId = -1;
        m.spatial.forEachNear(m.players, cf.x, cf.z, capRadius + 4, (o) => {
          if (o.team === cf.owner && o.out <= 0) {
            if (capperId < 0 || !o.cpu) capperId = o.id;
            bumpCombo(o);
            if (isHotZone) o.score += 25;
            if (o.cpu && isTeamNeuralEnabled(cf.owner)) {
              const osk = o.skill ?? m.tierSkills[o.team][o.mind.tier];
              learnTactical(o.mind.net, 0.55, o.mind.tier, osk.tactics);
              learnStrategic(o.mind.net, 0.4, o.mind.tier, osk.tactics);
            }
          }
        });
        if (isHotZone) {
          m.events.push({ kind: "hotZoneClaim", x: cf.x, y: capY + 1.5, z: cf.z, player: capperId, team: cf.owner, kindTag: "sector" });
          m.hotZone.active = false;
          m.hotZone.timer = 0;
          m.hotZone.nextAt = m.time + 45;
        }
        const otherTeam: Team = cf.owner === 0 ? 1 : 0;
        if (m.points[otherTeam] - m.points[cf.owner] >= 120) {
          m.events.push({ kind: "clutch", tag: "comeback", x: cf.x, y: capY + 1.2, z: cf.z, player: capperId, team: cf.owner });
        }
      }
    }
    if (cf.owner === 0) held0++;
    else if (cf.owner === 1) held1++;
  }

  const rateFor = (n: number) => (n >= 3 ? 1.5 : n === 2 ? 1.0 : n === 1 ? 0.75 : 0);
  m.points[0] = Math.min(CONQUEST_TARGET, m.points[0] + rateFor(held0) * STEP);
  m.points[1] = Math.min(CONQUEST_TARGET, m.points[1] + rateFor(held1) * STEP);
  m.scores[0] = Math.min(CONQUEST_TARGET, Math.floor(m.points[0]));
  m.scores[1] = Math.min(CONQUEST_TARGET, Math.floor(m.points[1]));

  if (m.scores[0] >= CONQUEST_TARGET || m.scores[1] >= CONQUEST_TARGET) {
    m.timeLeft = 0;
    return;
  }

  // Dominance rule: lead >= 400 starts a 60s countdown; stops if trailing team closes gap by 50+.
  const lead = m.points[0] - m.points[1];
  const absLead = Math.abs(lead);
  const leader: Team | -1 = lead > 0 ? 0 : lead < 0 ? 1 : -1;
  const dom = m.dominance;
  if (dom.team === -1) {
    if (leader !== -1 && absLead >= tune.conquestDominanceLead) {
      dom.team = leader;
      dom.timer = tune.conquestDominanceTime;
      dom.peakLead = absLead;
      m.events.push({ kind: "dominance", team: leader, active: true, timer: dom.timer });
    }
  } else {
    const curLead = dom.team === 0 ? lead : -lead;
    if (curLead > dom.peakLead) dom.peakLead = curLead;
    if (curLead <= dom.peakLead - tune.conquestDominanceClose || curLead <= 0) {
      const prevTeam = dom.team;
      dom.team = -1;
      dom.timer = 0;
      dom.peakLead = 0;
      m.events.push({ kind: "dominance", team: prevTeam, active: false, timer: 0 });
    } else {
      dom.timer -= STEP;
      if (dom.timer <= 0) {
        // Dominance victory!
        m.over = true;
        resetNemesisState(m.nemesis);
        m.timeLeft = 0;
        m.events.push({ kind: "end", winner: dom.team });
      }
    }
  }
}

/**
 * Conquest Control Medics: revive popped teammates in their broken-down rides
 * with a 2.5s fix channel. A revived knockout counts as 0.5 of a kill.
 */
function stepRevives(m: Match): void {
  const r2 = tune.conquestReviveRadius * tune.conquestReviveRadius;
  for (const p of m.players) {
    if (!p.downed || p.out <= 0) continue;
    const nearby = queryPlayers(m, p.x, p.z, tune.conquestReviveRadius + 2);
    let medic: Player | undefined;
    for (const o of nearby) {
      if (o.team !== p.team || !o.medic || o.out > 0 || o.stun > 0 || sheltered(o) || o.id === p.id) continue;
      const dx = o.x - p.x;
      const dz = o.z - p.z;
      if (dx * dx + dz * dz <= r2) {
        medic = o;
        break;
      }
    }
    if (medic) {
      p.reviver = medic.id;
      p.reviveT += STEP;
      if (p.reviveT >= tune.conquestReviveTime) {
        // Revive in place!
        const killer = p.killedBy >= 0 ? m.players[p.killedBy] : undefined;
        if (killer && killer.kos >= 0.5) {
          killer.kos = Math.max(0, Math.round((killer.kos - 0.5) * 2) / 2);
          updateCrownHolder(m);
        }
        p.downed = false;
        p.out = 0;
        p.stun = 0;
        p.reviveT = 0;
        p.reviver = -1;
        p.killedBy = -1;
        p.hp = Math.max(1.5, Math.round(p.maxHp * 0.5 * 2) / 2);
        p.shieldT = 1.5;
        medic.score += 10;
        bumpCombo(medic);
        if (medic.cpu && isTeamNeuralEnabled(medic.team)) {
          const msk = medic.skill ?? m.tierSkills[medic.team][medic.mind.tier];
          learnTactical(medic.mind.net, 0.65, medic.mind.tier, msk.tactics);
          learnStrategic(medic.mind.net, 0.35, medic.mind.tier, msk.tactics);
        }
        m.events.push({ kind: "revive", x: p.x, y: p.y + 0.8, z: p.z, player: p.id, by: medic.id });
      }
    } else {
      p.reviver = -1;
      p.reviveT = Math.max(0, p.reviveT - STEP * 0.5);
    }
  }
}

/** Default Horde ring radius in meters (tune.hordeRingRadius): about 7 s of running for a 15 m/s animal. */
export const HORDE_RING_RADIUS = 110;

/**
 * A Horde spawn spot on the ring around the defended flag (an ellipse clipped to the island). It tries the
 * full ring at many angles before stepping inward, so the horde arrives from every bit of dry land around the
 * flag instead of piling up on the shore right next to it; the first try uses `angle` when given.
 */
export function hordeRingSpot(m: Match, cx: number, cz: number, angle?: number): [number, number] {
  const rx = Math.max(24, Math.min(tune.hordeRingRadius, WORLD_HALF_X - 8 - Math.abs(cx)));
  const rz = Math.max(24, Math.min(tune.hordeRingRadius, WORLD_HALF_Z - 8 - Math.abs(cz)));
  let fallback: [number, number] | null = null;
  let near: [number, number] | null = null;
  for (let k = 1; k >= 0.55; k -= 0.075) {
    for (let tries = 0; tries < 14; tries++) {
      const a = tries === 0 && angle !== undefined ? angle : m.rng() * Math.PI * 2;
      const x = clamp(cx + Math.cos(a) * rx * k, 6 - WORLD_HALF_X, WORLD_HALF_X - 6);
      const z = clamp(cz + Math.sin(a) * rz * k, 6 - WORLD_HALF_Z, WORLD_HALF_Z - 6);
      if (!isWater(m, x, z)) {
        if (Math.hypot(x - cx, z - cz) >= tune.hordeRingMin) return [x, z];
        if (!near) near = [x, z];
      } else if (!fallback && !m.field.lava) fallback = [x, z];
    }
  }
  return near ?? fallback ?? [clamp(cx, 6 - WORLD_HALF_X, WORLD_HALF_X - 6), clamp(cz - rz, 6 - WORLD_HALF_Z, WORLD_HALF_Z - 6)];
}

/**
 * Horde Mode wave director: spawns escalating enemy waves (1..maxWaves)
 * respecting the active enemy cap (1..500). Defenders win by clearing all waves;
 * enemies win if they steal and bank Team 0's flag.
 */
function stepHorde(m: Match): void {
  const h = m.horde;
  if (!h || m.over) return;
  if (h.breakT > 0) {
    h.breakT -= STEP;
    if (h.breakT <= 0) {
      h.wave++;
      const teamSize = m.players.filter((p) => p.team === 0).length;
      h.waveTotal = waveTargetSize(h.wave, teamSize, h.enemyCap);
      h.toSpawn = h.waveTotal;
      h.waveDefeated = 0;
      h.spawnCd = 0.25;
      m.events.push({ kind: "wave", wave: h.wave, maxWaves: h.maxWaves });
    }
    return;
  }
  // Spawn enemies on a ring all around the defended flag, up to the active cap
  if (h.toSpawn > 0 && h.active < h.enemyCap) {
    h.spawnCd -= STEP;
    if (h.spawnCd <= 0) {
      // Spawn small bursts on higher waves for snappy pacing
      const batch = Math.min(h.toSpawn, h.enemyCap - h.active, Math.max(1, Math.ceil(h.wave / 6)));
      const flag = m.flags[0];
      const cx = flag && flag.state === "home" ? flag.x : m.bases[0].x;
      const cz = flag && flag.state === "home" ? flag.z : m.bases[0].z;
      let spawned = 0;
      for (const e of m.players) {
        if (spawned >= batch) break;
        if (e.team !== 1 || e.out <= 9000) continue;
        const [sx, sz] = hordeRingSpot(m, cx, cz);
        e.x = sx;
        e.z = sz;
        e.y = surfaceHeight(m, sx, sz);
        e.heading = Math.atan2(cx - sx, cz - sz);
        e.speed = 0;
        e.vy = 0;
        e.kx = e.kz = 0;
        e.out = 0;
        e.stun = 0;
        e.onSurface = true;
        e.medium = isWater(m, sx, sz) ? "water" : "land";
        // Waves get tougher gradually (higher HP on later waves)
        e.maxHp = heartsFor(e.def, tune.maxHits + Math.floor((h.wave - 1) / 10));
        e.hp = e.maxHp;
        e.healCd = 0;
        e.damageLog.length = 0;
        e.shieldT = 0.5;
        e.runFor = "";
        h.toSpawn--;
        h.active++;
        spawned++;
      }
      h.spawnCd = Math.max(0.18, 0.7 - h.wave * 0.012);
    }
  }
  // Check wave clear
  if (h.toSpawn <= 0 && h.active <= 0) {
    m.scores[0] = h.wave;
    if (h.wave >= h.maxWaves) {
      m.over = true;
      resetNemesisState(m.nemesis);
      m.timeLeft = 0;
      m.events.push({ kind: "end", winner: 0 });
    } else {
      h.breakT = 3.0;
    }
  }
}

/** Find a clean dry spawn spot for the Cow-Piloted Stryker near a reference point. */
function strykerSpawnSpot(m: Match, team: Team, custom?: [number, number]): [number, number] {
  if (custom) return custom;
  if (m.mode === "horde") {
    const flag = m.flags[0];
    const cx = flag && flag.state === "home" ? flag.x : m.bases[0].x;
    const cz = flag && flag.state === "home" ? flag.z : m.bases[0].z;
    return hordeRingSpot(m, cx, cz);
  }
  const base = m.bases[team] ?? m.bases[0];
  const dirZ = team === 0 ? -1 : 1;
  for (let dist = 12; dist <= 34; dist += 4) {
    for (const offX of [0, 8, -8, 16, -16]) {
      const tx = clamp(base.x + offX, 8 - WORLD_HALF_X, WORLD_HALF_X - 8);
      const tz = clamp(base.z + dirZ * dist, 8 - WORLD_HALF_Z, WORLD_HALF_Z - 8);
      if (!m.field.isWater(tx, tz)) return [tx, tz];
    }
  }
  return [clamp(base.x, 8 - WORLD_HALF_X, WORLD_HALF_X - 8), clamp(base.z + dirZ * 12, 8 - WORLD_HALF_Z, WORLD_HALF_Z - 8)];
}

/** Spawn the Cow-Piloted Stryker Juggernaut Boss for `team`. */
export function spawnStryker(m: Match, team: Team, customSpot?: [number, number]): StrykerState {
  const [sx, sz] = strykerSpawnSpot(m, team, customSpot);
  const sy = m.field.surfaceAt(sx, sz);
  const heading = Math.atan2(-sx, -sz);
  const st: StrykerState = {
    active: true,
    team,
    flips: 0,
    x: sx,
    y: sy,
    z: sz,
    heading,
    speed: 0,
    hp: tune.strykerMaxHp,
    maxHp: tune.strykerMaxHp,
    phase: "moving",
    phaseT: 0,
    outriggerK: 0,
    launcherK: 0,
    scanYaw: heading,
    mgYaw: heading,
    mgPitch: 0,
    mgCd: 0.25,
    salvoCd: 0,
    lockIds: [],
    lockTs: [],
    fireQueue: [],
    fireGapT: 0,
    goalFlag: -1,
    hitT: 0,
    noEnemyT: 0,
    stuckT: 0,
    lastX: sx,
    lastZ: sz,
  };
  m.stryker = st;
  m.events.push({ kind: "strykerSpawn", x: sx, y: sy + 2, z: sz, team });
  return st;
}

/** Pick the next objective point for the Stryker to roll toward (pushing enemy Conquest flags or Horde objective). */
function strykerGoal(m: Match, s: StrykerState): [number, number, number] {
  if (m.mode === "conquest" && m.controlFlags.length > 0) {
    let bestCf: ControlFlag | undefined;
    let bestScore = Infinity;
    for (const cf of m.controlFlags) {
      if (cf.owner === s.team && !cf.contested) continue;
      const d = Math.hypot(cf.x - s.x, cf.z - s.z);
      // Prefer contested or enemy-owned flags, then nearest neutral flag.
      const weight = cf.contested ? 0.72 : cf.owner !== -1 ? 0.85 : 1.0;
      const score = d * weight;
      if (score < bestScore) {
        bestScore = score;
        bestCf = cf;
      }
    }
    if (!bestCf) {
      // All flags owned: patrol center flag or push toward enemy home flag.
      bestCf = m.controlFlags[s.team === 0 ? 2 : 0] ?? m.controlFlags[1] ?? m.controlFlags[0];
    }
    return [bestCf.x, bestCf.z, bestCf.id];
  }
  // Horde or other modes: Team 1 pushes defended flag, Team 0 hunts nearest enemy / guards flag.
  if (s.team === 1 && m.flags.length > 0) {
    const fl = m.flags[0];
    return [fl.x, fl.z, -1];
  }
  let nearFoe: Player | undefined;
  let nearD = Infinity;
  for (const p of m.players) {
    if (p.team === s.team || p.out > 0 || sheltered(p) || cloaked(p)) continue;
    const d = Math.hypot(p.x - s.x, p.z - s.z);
    if (d < nearD) {
      nearD = d;
      nearFoe = p;
    }
  }
  if (nearFoe) return [nearFoe.x, nearFoe.z, -1];
  const center = m.bases[0];
  return [center ? center.x : 0, center ? center.z : 0, -1];
}

/** Apply damage to the Stryker; defeating all 50 hearts flips it to the opposing team to escort them! */
function applyStrykerDamage(m: Match, s: StrykerState, dmg: number, byPlayer: number): void {
  if (!s.active || s.phase === "flipping" || dmg <= 0) return;
  s.hp = Math.max(0, Math.round((s.hp - dmg) * 10) / 10);
  s.hitT = 0.16;
  m.events.push({ kind: "strykerHit", x: s.x, y: s.y + 2.1, z: s.z, hp: s.hp, dmg, by: byPlayer });
  if (s.hp <= 0) {
    const newTeam: Team = s.team === 0 ? 1 : 0;
    s.team = newTeam;
    s.flips++;
    s.hp = s.maxHp;
    s.phase = "flipping";
    s.phaseT = 0;
    s.speed = 0;
    s.lockIds.length = 0;
    s.lockTs.length = 0;
    s.fireQueue.length = 0;
    s.fireGapT = 0;
    s.salvoCd = 1.5;
    s.noEnemyT = 0;
    const killer = byPlayer >= 0 ? m.players[byPlayer] : undefined;
    if (killer && killer.team === newTeam) {
      killer.score += 50;
      bumpCombo(killer);
    }
    m.spatial.forEachNear(m.players, s.x, s.z, 26, (ally) => {
      if (ally.team === newTeam && ally.out <= 0 && ally.id !== byPlayer) {
        ally.score += 15;
      }
    });
    m.events.push({ kind: "strykerFlip", x: s.x, y: s.y + 2.2, z: s.z, team: newTeam, by: byPlayer, flips: s.flips });
  }
}

export function hitStryker(m: Match, x: number, z: number, y: number, byTeam: Team, dmg: number, byPlayer = -1): boolean {
  const s = m.stryker;
  if (!s || !s.active || s.team === byTeam) return false;
  const r = tune.strykerRadius + 0.65;
  const dx = x - s.x;
  const dz = z - s.z;
  if (dx * dx + dz * dz > r * r || y < s.y - 0.6 || y > s.y + 4.3) return false;
  applyStrykerDamage(m, s, dmg, byPlayer);
  return true;
}

export function damageStrykerAt(m: Match, x: number, z: number, r: number, byTeam: Team | -1, dmg: number, byPlayer = -1): void {
  const s = m.stryker;
  if (!s || !s.active || (byTeam !== -1 && s.team === byTeam)) return;
  const reach = r + tune.strykerRadius;
  const dx = x - s.x;
  const dz = z - s.z;
  if (dx * dx + dz * dz <= reach * reach) {
    applyStrykerDamage(m, s, dmg, byPlayer);
  }
}

/** Check if a player is a valid target for the Stryker's lock-on scanner. */
function strykerCanSee(m: Match, s: StrykerState, p: Player | undefined, range: number): p is Player {
  if (!p || p.team === s.team || p.out > 0 || sheltered(p) || hidden(m, p)) return false;
  const dx = p.x - s.x;
  const dz = p.z - s.z;
  return dx * dx + dz * dz <= range * range;
}

/** Fire one tracking homing missile from the Stryker's elevated dorsal launcher pod. */
function fireStrykerMissile(m: Match, s: StrykerState, targetId: number, tubeIdx: number): void {
  const t = m.players[targetId];
  const validTarget = strykerCanSee(m, s, t, tune.strykerKeepRange + 14) && !evading(t) ? t : undefined;
  const yaw = validTarget ? Math.atan2(validTarget.x - s.x, validTarget.z - s.z) : s.scanYaw;
  const side = (tubeIdx - 1) * 0.65;
  const sx = s.x + Math.cos(yaw) * side + Math.sin(yaw) * 0.35;
  const sz = s.z - Math.sin(yaw) * side + Math.cos(yaw) * 0.35;
  const sy = s.y + 3.15;
  const sp = tune.strykerMissileSpeed;
  // Launch upward-and-toward target so the salvo arcs cleanly out of the roof pod before diving onto locked foes.
  const vx = Math.sin(yaw) * sp * 0.78;
  const vy = sp * 0.62;
  const vz = Math.cos(yaw) * sp * 0.78;
  m.fires.push({
    id: m.nextFireId++,
    owner: -1,
    team: s.team,
    x: sx,
    y: sy,
    z: sz,
    vx,
    vy,
    vz,
    skidding: false,
    life: tune.strykerMissileLife,
    bomb: false,
    confetti: false,
    homing: validTarget ? validTarget.id : -2,
    style: "jetmissile",
    salvo: true,
  });
}

/** Step the Cow-Piloted Stryker Juggernaut Boss: spawn trigger, movement, siege deploy, 5s 3-target lock, tracking missiles, & close MG. */
function stepStryker(m: Match): void {
  // Spawn trigger: Conquest winning team gets the Juggernaut once they take a clear lead.
  if (!m.stryker) {
    if (m.mode === "conquest") {
      const lead = m.points[0] - m.points[1];
      const absLead = Math.abs(lead);
      const leader: Team | -1 = lead > 0 ? 0 : lead < 0 ? 1 : -1;
      if (m.time >= 20 && leader !== -1 && (absLead >= 12 || m.points[leader] >= 45)) {
        spawnStryker(m, leader);
      }
    } else if (m.mode === "horde" && m.horde && m.horde.breakT <= 0) {
      const bossWave = m.horde.maxWaves < 3 ? m.horde.maxWaves : 3;
      if (m.horde.wave >= bossWave) {
        spawnStryker(m, 1);
      }
    }
    return;
  }

  const s = m.stryker;
  if (!s.active) return;

  if (s.hitT > 0) s.hitT = Math.max(0, s.hitT - STEP);
  if (s.mgCd > 0) s.mgCd = Math.max(0, s.mgCd - STEP);
  if (s.salvoCd > 0) s.salvoCd = Math.max(0, s.salvoCd - STEP);
  s.phaseT += STEP;

  // Rebooting after being defeated & flipped to the opposing team.
  if (s.phase === "flipping") {
    s.speed = 0;
    s.launcherK = Math.max(0, s.launcherK - STEP * 2.2);
    s.outriggerK = Math.max(0, s.outriggerK - STEP * 2.2);
    if (s.phaseT >= tune.strykerFlipTime) {
      s.phase = "moving";
      s.phaseT = 0;
      s.outriggerK = 0;
      s.launcherK = 0;
    }
    return;
  }

  // Close-range coaxial machine gun: fires rapid 0.5-heart bursts at the closest enemy within 20m (even while rolling or deployed).
  const mgNear = queryPlayers(m, s.x, s.z, tune.strykerMgRange + 2);
  let mgTarget: Player | undefined;
  let mgBestD = tune.strykerMgRange;
  for (const o of mgNear) {
    if (!strykerCanSee(m, s, o, mgBestD)) continue;
    if (Math.abs(o.y - s.y) > 12) continue;
    const d = Math.hypot(o.x - s.x, o.z - s.z);
    if (d < mgBestD) {
      mgBestD = d;
      mgTarget = o;
    }
  }
  if (mgTarget) {
    const mdx = mgTarget.x - s.x;
    const mdz = mgTarget.z - s.z;
    const horiz = Math.hypot(mdx, mdz) || 1;
    const wantYaw = Math.atan2(mdx, mdz);
    const wantPitch = clamp(Math.atan2(mgTarget.y + 0.9 - (s.y + 2.35), horiz), -0.35, 0.72);
    const yawDiff = wrapAngle(wantYaw - s.mgYaw);
    s.mgYaw = wrapAngle(s.mgYaw + clamp(yawDiff, -5.0 * STEP, 5.0 * STEP));
    s.mgPitch += clamp(wantPitch - s.mgPitch, -3.5 * STEP, 3.5 * STEP);
    if (s.mgCd <= 0 && Math.abs(yawDiff) < 0.35) {
      s.mgCd = 1 / tune.strykerMgRate;
      const spreadYaw = s.mgYaw + (m.rng() - 0.5) * 0.06;
      const spreadPitch = s.mgPitch + (m.rng() - 0.5) * 0.04;
      const cosP = Math.cos(spreadPitch);
      const bx = s.x + Math.sin(s.mgYaw) * 1.9;
      const by = s.y + 2.35;
      const bz = s.z + Math.cos(s.mgYaw) * 1.9;
      m.fires.push({
        id: m.nextFireId++,
        owner: -1,
        team: s.team,
        x: bx,
        y: by,
        z: bz,
        vx: Math.sin(spreadYaw) * cosP * tune.strykerMgSpeed,
        vy: Math.sin(spreadPitch) * tune.strykerMgSpeed,
        vz: Math.cos(spreadYaw) * cosP * tune.strykerMgSpeed,
        skidding: false,
        life: 0.45,
        bomb: false,
        confetti: true,
        damage: tune.strykerMgDamage,
        style: "heavy",
      });
      m.events.push({ kind: "strykerMg", x: bx, y: by, z: bz, team: s.team });
    }
  } else {
    // Relax coaxial turret forward with hull.
    s.mgYaw = wrapAngle(s.mgYaw + clamp(wrapAngle(s.heading - s.mgYaw), -2.4 * STEP, 2.4 * STEP));
    s.mgPitch *= Math.exp(-5 * STEP);
  }

  // Gather visible enemies in sight / keep range.
  const scanRange = s.phase === "moving" ? tune.strykerSightRange : tune.strykerKeepRange;
  const visibleEnemies: Array<{ p: Player; d: number }> = [];
  for (const o of queryPlayers(m, s.x, s.z, scanRange + 2)) {
    if (!strykerCanSee(m, s, o, scanRange) || evading(o)) continue;
    visibleEnemies.push({ p: o, d: Math.hypot(o.x - s.x, o.z - s.z) });
  }
  visibleEnemies.sort((a, b) => a.d - b.d);

  if (s.phase === "moving") {
    s.outriggerK = 0;
    s.launcherK = 0;
    s.lockIds.length = 0;
    s.lockTs.length = 0;
    s.scanYaw = wrapAngle(s.scanYaw + clamp(wrapAngle(s.heading - s.scanYaw), -2.5 * STEP, 2.5 * STEP));

    // Once it sees enemies, stop and deploy hydraulic outriggers & missile launchers!
    if (visibleEnemies.length > 0) {
      s.phase = "deploying";
      s.phaseT = 0;
      s.noEnemyT = 0;
      m.events.push({ kind: "strykerDeploy", x: s.x, y: s.y + 2, z: s.z, team: s.team, up: true });
      return;
    }

    const [gx, gz, goalFlag] = strykerGoal(m, s);
    s.goalFlag = goalFlag;
    const dx = gx - s.x;
    const dz = gz - s.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 4.5) {
      let wantYaw = Math.atan2(dx, dz);
      // Gently steer away from deep water / lava directly ahead.
      const lookX = s.x + Math.sin(wantYaw) * 6;
      const lookZ = s.z + Math.cos(wantYaw) * 6;
      if (m.field.isWater(lookX, lookZ)) {
        for (const off of [0.65, -0.65, 1.25, -1.25]) {
          const cand = wantYaw + off;
          if (!m.field.isWater(s.x + Math.sin(cand) * 6, s.z + Math.cos(cand) * 6)) {
            wantYaw = cand;
            break;
          }
        }
      }
      const turn = clamp(wrapAngle(wantYaw - s.heading), -tune.strykerTurnRate * STEP, tune.strykerTurnRate * STEP);
      s.heading = wrapAngle(s.heading + turn);
      const align = Math.max(0.35, Math.cos(wrapAngle(wantYaw - s.heading)));
      const waterSlow = m.field.isWater(s.x, s.z) ? 0.78 : 1;
      const targetSpeed = tune.strykerSpeed * align * waterSlow;
      s.speed += clamp(targetSpeed - s.speed, -16 * STEP, 12 * STEP);
    } else {
      s.speed = Math.max(0, s.speed - 18 * STEP);
    }

    let nx = clamp(s.x + Math.sin(s.heading) * s.speed * STEP, 6 - WORLD_HALF_X, WORLD_HALF_X - 6);
    let nz = clamp(s.z + Math.cos(s.heading) * s.speed * STEP, 6 - WORLD_HALF_Z, WORLD_HALF_Z - 6);
    // Avoid driving through intact buildings.
    for (const b of m.buildings) {
      if (b.state === "destroyed") continue;
      const rad = Math.max(b.w, b.d) * 0.5 + tune.strykerRadius;
      const bx = nx - b.x;
      const bz = nz - b.z;
      const d2 = bx * bx + bz * bz;
      if (d2 < rad * rad && d2 > 1e-4) {
        const d = Math.sqrt(d2);
        nx = b.x + (bx / d) * rad;
        nz = b.z + (bz / d) * rad;
      }
    }
    s.x = nx;
    s.z = nz;
    s.y = m.field.surfaceAt(s.x, s.z);
    s.lastX = s.x;
    s.lastZ = s.z;
    return;
  }

  if (s.phase === "deploying") {
    // Brake to a full stop, extend 4 hydraulic outriggers (first half), then elevate missile launchers (second half).
    s.speed = Math.max(0, s.speed - 28 * STEP);
    if (s.speed > 0.05) {
      s.x = clamp(s.x + Math.sin(s.heading) * s.speed * STEP, 6 - WORLD_HALF_X, WORLD_HALF_X - 6);
      s.z = clamp(s.z + Math.cos(s.heading) * s.speed * STEP, 6 - WORLD_HALF_Z, WORLD_HALF_Z - 6);
      s.y = m.field.surfaceAt(s.x, s.z);
    }
    const half = tune.strykerDeployTime * 0.5;
    s.outriggerK = clamp(s.phaseT / half, 0, 1);
    s.launcherK = clamp((s.phaseT - half) / half, 0, 1);
    if (s.phaseT >= tune.strykerDeployTime) {
      s.outriggerK = 1;
      s.launcherK = 1;
      s.phase = "scanning";
      s.phaseT = 0;
    }
    return;
  }

  if (s.phase === "scanning") {
    s.speed = 0;
    s.outriggerK = 1;
    s.launcherK = 1;

    // Drop any locked targets that died, dived, smoked, or escaped keep range.
    for (let i = s.lockIds.length - 1; i >= 0; i--) {
      const target = m.players[s.lockIds[i]];
      if (!strykerCanSee(m, s, target, tune.strykerKeepRange + 4)) {
        s.lockIds.splice(i, 1);
        s.lockTs.splice(i, 1);
      }
    }

    // Acquire up to strykerMaxLocks (3) enemies simultaneously.
    for (const { p: foe } of visibleEnemies) {
      if (s.lockIds.length >= tune.strykerMaxLocks) break;
      if (!s.lockIds.includes(foe.id)) {
        s.lockIds.push(foe.id);
        s.lockTs.push(0);
      }
    }

    if (s.lockIds.length > 0) {
      s.noEnemyT = 0;
      // Aim dorsal scanner toward the primary locked enemy with a gentle scanning sweep.
      const primary = m.players[s.lockIds[0]];
      if (primary) {
        const want = Math.atan2(primary.x - s.x, primary.z - s.z) + Math.sin(m.time * 3.4) * 0.22;
        s.scanYaw = wrapAngle(s.scanYaw + clamp(wrapAngle(want - s.scanYaw), -3.2 * STEP, 3.2 * STEP));
      }
      // Build 5-second lock timers while salvo is off cooldown.
      if (s.salvoCd <= 0) {
        const readyIndices: number[] = [];
        for (let i = 0; i < s.lockTs.length; i++) {
          s.lockTs[i] += STEP;
          if (s.lockTs[i] >= tune.strykerLockTime) readyIndices.push(i);
        }
        if (readyIndices.length > 0) {
          // Fire tracking missiles at every target that finished its 5s lock!
          s.fireQueue.length = 0;
          for (let i = readyIndices.length - 1; i >= 0; i--) {
            const idx = readyIndices[i];
            s.fireQueue.unshift(s.lockIds[idx]);
            s.lockIds.splice(idx, 1);
            s.lockTs.splice(idx, 1);
          }
          s.fireGapT = 0;
          s.phase = "firing";
          s.phaseT = 0;
          m.events.push({ kind: "strykerSalvo", x: s.x, y: s.y + 3.2, z: s.z, team: s.team, n: s.fireQueue.length });
        }
      }
    } else {
      // Sweep radar looking for targets; pack up once the area stays clear for 1.5s.
      s.scanYaw = wrapAngle(s.scanYaw + 1.8 * STEP);
      s.noEnemyT += STEP;
      if (s.noEnemyT >= 1.5) {
        s.phase = "packing";
        s.phaseT = 0;
        m.events.push({ kind: "strykerDeploy", x: s.x, y: s.y + 2, z: s.z, team: s.team, up: false });
      }
    }
    return;
  }

  if (s.phase === "firing") {
    s.speed = 0;
    s.outriggerK = 1;
    s.launcherK = 1;
    s.fireGapT -= STEP;
    if (s.fireGapT <= 0 && s.fireQueue.length > 0) {
      const targetId = s.fireQueue.shift()!;
      const tubeIdx = s.fireQueue.length % 3;
      fireStrykerMissile(m, s, targetId, tubeIdx);
      s.fireGapT = 0.22;
    }
    if (s.fireQueue.length === 0 && s.phaseT >= 0.45) {
      s.salvoCd = tune.strykerSalvoCd;
      s.phase = "scanning";
      s.phaseT = 0;
    }
    return;
  }

  if (s.phase === "packing") {
    s.speed = 0;
    const half = tune.strykerPackTime * 0.5;
    s.launcherK = clamp(1 - s.phaseT / half, 0, 1);
    s.outriggerK = clamp(1 - (s.phaseT - half) / half, 0, 1);
    if (s.phaseT >= tune.strykerPackTime) {
      s.launcherK = 0;
      s.outriggerK = 0;
      s.phase = "moving";
      s.phaseT = 0;
    }
  }
}

/** A Star pops any enemy it bumps into. */
function stepStars(m: Match): void {
  for (const p of m.players) {
    if (p.starT <= 0 || p.stun > 0 || p.out > 0 || p.liftBy >= 0) continue;
    const nearby = queryPlayers(m, p.x, p.z, 4);
    for (const o of nearby) {
      if (o.team === p.team || o.out > 0 || o.stun > 0 || sheltered(o)) continue;
      const dx = o.x - p.x;
      const dz = o.z - p.z;
      if (dx * dx + dz * dz < 3.2 && Math.abs(o.y - p.y) < 2) pop(m, o, p.id, dx, dz, 1.3);
    }
  }
}

/** Drive through a ready station with empty hands to get an item. */
function stepStations(m: Match): void {
  for (const st of m.stations) {
    if (st.cd > 0) {
      st.cd = Math.max(0, st.cd - STEP);
      continue;
    }
    const surf = surfaceHeight(m, st.x, st.z);
    const nearby = queryPlayers(m, st.x, st.z, tune.stationRadius + 1.5);
    for (const p of nearby) {
      if (p.out > 0 || p.item || p.stun > 0 || p.liftBy >= 0) continue;
      const dx = p.x - st.x;
      const dz = p.z - st.z;
      if (dx * dx + dz * dz > tune.stationRadius * tune.stationRadius || p.y - surf > 3) continue;
      p.item = rollItem(m);
      p.itemHeld = 0;
      st.cd = tune.stationCooldown;
      m.events.push({ kind: "item", x: st.x, z: st.z, player: p.id, item: p.item, station: st.id });
      break;
    }
  }
}

function rollItem(m: Match): ItemKind {
  let total = 0;
  for (const k of ITEM_KINDS) total += ITEMS[k].weight;
  let r = m.rng() * total;
  for (const k of ITEM_KINDS) {
    r -= ITEMS[k].weight;
    if (r <= 0) return k;
  }
  return "turbo";
}

export function giveItem(p: Player, item: ItemKind): void {
  p.item = item;
  p.itemHeld = 0;
}

export function useItem(m: Match, p: Player): void {
  const item = p.item!;
  p.item = null;
  p.itemHeld = 0;
  if (p.diving && item !== "shield" && item !== "star") {
    p.diving = false;
    p.y = surfaceHeight(m, p.x, p.z);
  }
  m.events.push({ kind: "use", x: p.x, y: p.y, z: p.z, player: p.id, item });
  switch (item) {
    case "shield":
      p.shieldT = tune.itemTime;
      break;
    case "star":
      p.starT = tune.itemTime;
      break;
    case "turbo":
      p.turboT = tune.turboTime;
      break;
    case "triple":
      for (const off of [-0.26, 0, 0.26]) launch(m, p, off);
      p.throwCd = Math.max(p.throwCd, tune.throwCooldown * p.def.shotCooldown);
      break;
    case "missile": {
      const t = missileTarget(m, p.team, p.x, p.z, p.heading);
      launch(m, p, 0, t ? t.id : -2);
      break;
    }
    case "superjump":
      if (p.def.ship) {
        // No leaping for ten meters of ship: it surges ahead instead.
        p.turboT = tune.turboTime;
        break;
      }
      p.vy = tune.superJump;
      p.jumpArc = false;
      p.onSurface = false;
      p.floatLeft = p.def.floatTime + 0.6;
      m.events.push({ kind: "jump", player: p.id });
      break;
    case "lightning": {
      const nearby = queryPlayers(m, p.x, p.z, tune.lightningRadius + 2);
      for (const o of nearby) {
        if (o.team === p.team || o.out > 0 || o.stun > 0 || sheltered(o)) continue;
        if (Math.hypot(o.x - p.x, o.z - p.z) > tune.lightningRadius) continue;
        if (!protectedFrom(o)) m.events.push({ kind: "zap", x: o.x, y: o.y, z: o.z, player: o.id, by: p.id });
        pop(m, o, p.id, o.x - p.x, o.z - p.z);
      }
      damageStrykerAt(m, p.x, p.z, tune.lightningRadius, p.team, 3, p.id);
      break;
    }
    case "blast": {
      const nearby = queryPlayers(m, p.x, p.z, tune.blastRadius + 2);
      for (const o of nearby) {
        if (o.team === p.team || o.out > 0 || o.stun > 0 || sheltered(o)) continue;
        if (Math.hypot(o.x - p.x, o.z - p.z) > tune.blastRadius) continue;
        pop(m, o, p.id, o.x - p.x, o.z - p.z, 2);
      }
      damageBuildingsAt(m, p.x, p.z, tune.blastRadius + 1, 2);
      damageTowersAt(m, p.x, p.z, tune.blastRadius + 1, p.team, 2);
      damageStrykerAt(m, p.x, p.z, tune.blastRadius + 1, p.team, 3, p.id);
      break;
    }
  }
}

export function dropFlag(m: Match, p: Player): void {
  if (p.carrying < 0) return;
  const flag = m.flags[p.carrying];
  p.carrying = -1;
  p.grabCd = 0.8;
  flag.state = "dropped";
  flag.timer = 12;
  flag.carrier = -1;
  flag.x = p.x;
  flag.z = p.z;
  flag.y = surfaceHeight(m, p.x, p.z);
  flag.vx = 0;
  flag.vy = 0;
  flag.vz = 0;
  flag.tossedBy = -1;
  flag.tossT = 0;
  m.events.push({ kind: "drop", x: flag.x, y: flag.y, z: flag.z, player: p.id });
}

/** Ballistic Teammate Flag Toss: arcs the carried flag toward the best forward teammate (or straight ahead). */
function tossFlag(m: Match, p: Player): void {
  if (p.carrying < 0) return;
  const flag = m.flags[p.carrying];
  const fwdX = Math.sin(p.heading);
  const fwdZ = Math.cos(p.heading);
  const home = nearestBase(m, p.team, p.x, p.z);
  let bestAlly: Player | undefined;
  let bestScore = -Infinity;
  for (const o of m.players) {
    if (o.id === p.id || o.team !== p.team || o.out > 0 || o.stun > 0 || o.carrying >= 0 || o.liftBy >= 0 || lifting(m, o)) continue;
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 3.5 || dist > 44) continue;
    const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
    if (dot < -0.15) continue;
    const homeGain = Math.hypot(p.x - home.x, p.z - home.z) - Math.hypot(o.x - home.x, o.z - home.z);
    const sc = dot * 26 + homeGain * 0.45 - Math.abs(dist - 18) * 0.4;
    if (sc > bestScore) {
      bestScore = sc;
      bestAlly = o;
    }
  }
  const tx = bestAlly ? clamp(bestAlly.x + bestAlly.sx * 0.4, 6 - WORLD_HALF_X, WORLD_HALF_X - 6) : clamp(p.x + fwdX * 22, 6 - WORLD_HALF_X, WORLD_HALF_X - 6);
  const tz = bestAlly ? clamp(bestAlly.z + bestAlly.sz * 0.4, 6 - WORLD_HALF_Z, WORLD_HALF_Z - 6) : clamp(p.z + fwdZ * 22, 6 - WORLD_HALF_Z, WORLD_HALF_Z - 6);
  const ty = bestAlly ? bestAlly.y + 0.6 : surfaceHeight(m, tx, tz);
  const dist = Math.hypot(tx - p.x, tz - p.z);
  const flightT = clamp(dist / 26, 0.45, 1.15);
  const g = 24;
  p.carrying = -1;
  p.grabCd = 0.75;
  flag.state = "dropped";
  flag.timer = 12;
  flag.carrier = -1;
  flag.x = p.x;
  flag.y = p.y + 1.4;
  flag.z = p.z;
  flag.vx = (tx - p.x) / flightT;
  flag.vz = (tz - p.z) / flightT;
  flag.vy = (ty - flag.y + 0.5 * g * flightT * flightT) / flightT;
  flag.tossedBy = p.id;
  flag.tossTeam = p.team;
  flag.tossT = 2.6;
  m.events.push({ kind: "flagToss", x: flag.x, y: flag.y, z: flag.z, player: p.id, target: bestAlly?.id ?? -1 });
}

/** Deterministic seed-derived roll for Hot-Zone drops so core match RNG stays untouched. */
function hzRand(seed: number, salt: number): number {
  let x = (Math.imul(seed | 0, 1664525) + Math.imul(salt | 0, 1013904223)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

/** Mid-match Hot-Zone Supply Drops: Golden Crates (Capture/Hoard/Playful/DM) and 2x Conquest Hot-Zone sectors. */
function stepHotZone(m: Match): void {
  if (m.mode === "horde" || m.over) return;
  const hz = m.hotZone;
  const salt = Math.floor(m.time * 10);
  if (!hz.active && hz.warnT <= 0) {
    if (m.time < hz.nextAt) return;
    if (m.mode === "conquest") {
      if (!m.controlFlags.length) return;
      const leadTeam: Team | -1 = m.points[0] > m.points[1] + 25 ? 0 : m.points[1] > m.points[0] + 25 ? 1 : -1;
      const pool = m.controlFlags.filter((cf) => cf.contested || cf.owner === -1 || (leadTeam !== -1 && cf.owner === leadTeam));
      const list = pool.length ? pool : m.controlFlags;
      const pick = list[Math.floor(hzRand(m.seed, salt + 7) * list.length)];
      hz.kind = "sector";
      hz.flagIdx = pick.id;
      hz.x = pick.x;
      hz.z = pick.z;
      hz.warnT = 4.0;
      m.events.push({ kind: "hotZoneWarn", x: hz.x, z: hz.z, kindTag: "sector", flagIdx: pick.id, name: pick.name });
    } else {
      // Pick dry contested middle land for the Golden Supply Crate.
      let sx = 0;
      let sz = 0;
      for (let i = 0; i < 18; i++) {
        const cx = (hzRand(m.seed, salt + i * 2 + 1) * 2 - 1) * Math.min(42, m.field.halfX * 0.42);
        const cz = (hzRand(m.seed, salt + i * 2 + 2) * 2 - 1) * Math.min(24, m.field.halfZ * 0.22);
        if (!m.field.isWater(cx, cz)) {
          sx = cx;
          sz = cz;
          break;
        }
      }
      hz.kind = "crate";
      hz.flagIdx = -1;
      hz.x = sx;
      hz.z = sz;
      hz.warnT = 4.0;
      m.events.push({ kind: "hotZoneWarn", x: sx, z: sz, kindTag: "crate", flagIdx: -1 });
    }
    return;
  }
  if (hz.warnT > 0) {
    hz.warnT = Math.max(0, hz.warnT - STEP);
    if (hz.warnT <= 0) {
      hz.active = true;
      hz.timer = 35;
      const hzName = hz.flagIdx >= 0 ? m.controlFlags[hz.flagIdx]?.name : undefined;
      m.events.push({
        kind: "hotZoneStart",
        x: hz.x,
        z: hz.z,
        kindTag: hz.kind,
        flagIdx: hz.flagIdx,
        ...(hzName !== undefined ? { name: hzName } : {}),
      });
    }
    return;
  }
  if (hz.active) {
    hz.timer -= STEP;
    if (hz.kind === "crate") {
      const nearby = queryPlayers(m, hz.x, hz.z, 4.6);
      for (const p of nearby) {
        if (p.out > 0 || p.stun > 0 || sheltered(p)) continue;
        const dx = p.x - hz.x;
        const dz = p.z - hz.z;
        if (dx * dx + dz * dz <= 4.2 * 4.2) {
          bumpCombo(p);
          p.hp = p.maxHp;
          p.score += 25;
          let bonusItem: ItemKind | null = null;
          if (!p.item) {
            const gifts: readonly ItemKind[] = ["star", "turbo", "shield"];
            bonusItem = gifts[Math.floor(hzRand(m.seed, salt + p.id + 31) * gifts.length)];
            p.item = bonusItem;
            p.itemHeld = 0;
          }
          m.events.push({
            kind: "hotZoneClaim",
            x: hz.x,
            y: surfaceHeight(m, hz.x, hz.z) + 1.0,
            z: hz.z,
            player: p.id,
            team: p.team,
            kindTag: "crate",
            item: bonusItem,
          });
          hz.active = false;
          hz.timer = 0;
          hz.nextAt = m.time + 45;
          return;
        }
      }
    }
    if (hz.timer <= 0) {
      hz.active = false;
      hz.timer = 0;
      hz.nextAt = m.time + 40;
    }
  }
}

const SLOT_RINGS: Array<[radius: number, count: number]> = [
  [2.7, 8],
  [1.3, 4],
  [4.0, 12],
  [5.3, 16],
  [6.5, 20],
  [7.7, 24],
];

export function baseSlot(b: Base, slot: number, padRadius = 4.2): [number, number] {
  let k = slot;
  for (const [r0, count] of SLOT_RINGS) {
    if (k < count) {
      const r = Math.min(r0, padRadius - 0.5);
      const a = (k / count) * Math.PI * 2 + Math.PI / count + (b.team === 1 ? Math.PI : 0);
      return [b.x + Math.cos(a) * r, b.z + Math.sin(a) * r];
    }
    k -= count;
  }
  return [b.x, b.z];
}

/**
 * Where turn `k` of a team's starting spiral stands: a sunflower spiral round
 * the base, starting just off the pad, about 6 m between neighbors, wider
 * across the island than along it.
 */
export function startSpot(b: { x: number; z: number }, k: number, padRadius: number, flip: number): [number, number] {
  const a = k * 2.39996;
  const r = padRadius + tune.startRing + tune.startGap * Math.sqrt(k);
  return [b.x + Math.cos(a) * r * 1.2 * flip, b.z + Math.sin(a) * r * 0.8 * flip];
}

function homeSpot(b: Base, slot: number, padRadius: number, flagsPerTeam: number): [number, number] {
  if (flagsPerTeam !== 1) return baseSlot(b, slot, padRadius);
  return slot === 0 ? [b.x, b.z] : baseSlot(b, slot - 1, padRadius);
}

function placeHome(m: Match, flag: Flag, base: Base): void {
  const taken = new Set(m.flags.filter((f) => f !== flag && f.base === base.id && f.state === "home").map((f) => f.slot));
  let slot = 0;
  while (taken.has(slot)) slot++;
  const [x, z] = homeSpot(base, slot, m.baseRadius, m.flagsPerTeam);
  flag.team = base.team;
  flag.base = base.id;
  flag.state = "home";
  flag.slot = slot;
  flag.carrier = -1;
  flag.x = x;
  flag.z = z;
  flag.y = surfaceHeight(m, x, z);
  flag.vx = 0;
  flag.vy = 0;
  flag.vz = 0;
  flag.tossedBy = -1;
  flag.tossT = 0;
}

function stepFlags(m: Match): void {
  for (const flag of m.flags) {
    if (flag.state === "carried") {
      const c = m.players[flag.carrier];
      flag.x = c.x;
      flag.y = c.y;
      flag.z = c.z;
      const base = nearestBase(m, c.team, c.x, c.z);
      if (Math.hypot(c.x - base.x, c.z - base.z) < m.baseRadius) {
        const oppTeam: Team = c.team === 0 ? 1 : 0;
        const trailingHard = m.mode !== "hoard" && m.scores[oppTeam] - m.scores[c.team] >= 2;
        c.carrying = -1;
        c.score += 25;
        bumpCombo(c);
        if (m.mode !== "hoard") m.scores[c.team] += 1;
        const back = m.mode !== "hoard" && m.flagsPerTeam === 1;
        placeHome(m, flag, back ? m.bases[flag.owner] : base);
        const by = surfaceHeight(m, base.x, base.z);
        m.events.push({ kind: "bank", x: base.x, y: by, z: base.z, player: c.id, team: c.team });
        if (trailingHard) {
          m.events.push({ kind: "clutch", tag: "comeback", x: base.x, y: by + 1.2, z: base.z, player: c.id, team: c.team });
        }
        if (c.cpu && isTeamNeuralEnabled(c.team)) {
          const csk = c.skill ?? m.tierSkills[c.team][c.mind.tier];
          learnTactical(c.mind.net, 0.85, c.mind.tier, csk.tactics);
          learnStrategic(c.mind.net, 0.55, c.mind.tier, csk.tactics);
        }
        // Horde loss condition: if enemies steal and bank Team 0's flag, the Horde wins.
        if (m.mode === "horde" && c.team === 1) {
          m.over = true;
          resetNemesisState(m.nemesis);
          m.timeLeft = 0;
          m.events.push({ kind: "end", winner: 1 });
          return;
        }
      }
      continue;
    }
    if (flag.state === "dropped") {
      if (flag.tossT && flag.tossT > 0) flag.tossT = Math.max(0, flag.tossT - STEP);
      if ((flag.vx ?? 0) !== 0 || (flag.vy ?? 0) !== 0 || (flag.vz ?? 0) !== 0) {
        flag.x = clamp(flag.x + (flag.vx ?? 0) * STEP, 4 - WORLD_HALF_X, WORLD_HALF_X - 4);
        flag.z = clamp(flag.z + (flag.vz ?? 0) * STEP, 4 - WORLD_HALF_Z, WORLD_HALF_Z - 4);
        flag.vy = (flag.vy ?? 0) - 24 * STEP;
        flag.y += flag.vy * STEP;
        const gh = surfaceHeight(m, flag.x, flag.z);
        if (flag.y <= gh) {
          flag.y = gh;
          flag.vx = 0;
          flag.vy = 0;
          flag.vz = 0;
        }
      }
      flag.timer -= STEP;
      if (flag.timer <= 0) {
        sendHome(m, flag, -1);
        continue;
      }
    }
    const tossActive = (flag.tossT ?? 0) > 0;
    const nearby = queryPlayers(m, flag.x, flag.z, tune.grabRadius + (tossActive ? 2.2 : 1.5));
    for (const p of nearby) {
      if (p.out > 0 || p.stun > 0 || p.liftBy >= 0) continue;
      const dx = p.x - flag.x;
      const dz = p.z - flag.z;
      const grabR = tune.grabRadius + (tossActive && p.team === flag.tossTeam && p.id !== flag.tossedBy ? 0.9 : 0);
      const maxDy = tossActive ? 3.8 : 2.5;
      if (dx * dx + dz * dz >= grabR * grabR || Math.abs(p.y - flag.y) >= maxDy) continue;
      if (p.team === flag.team) {
        if (flag.state !== "dropped") continue;
        const intercepted = tossActive && flag.tossTeam !== p.team;
        const enemyBase = nearestBase(m, p.team === 0 ? 1 : 0, flag.x, flag.z);
        const nearEnemyBase = Math.hypot(flag.x - enemyBase.x, flag.z - enemyBase.z) < 30;
        p.score += intercepted ? 15 : nearEnemyBase ? 12 : 5;
        bumpCombo(p);
        if (intercepted) {
          m.events.push({ kind: "clutch", tag: "intercept", x: flag.x, y: flag.y + 1, z: flag.z, player: p.id, team: p.team });
        } else if (nearEnemyBase) {
          m.events.push({ kind: "clutch", tag: "save", x: flag.x, y: flag.y + 1, z: flag.z, player: p.id, team: p.team });
        }
        if (p.cpu && isTeamNeuralEnabled(p.team)) {
          const psk = p.skill ?? m.tierSkills[p.team][p.mind.tier];
          learnTactical(p.mind.net, 0.55, p.mind.tier, psk.tactics);
          learnStrategic(p.mind.net, 0.35, p.mind.tier, psk.tactics);
        }
        sendHome(m, flag, p.id);
        break;
      }
      // A ship can't bring a flag ashore, so it leaves them for its aircraft (and everyone else).
      // Nor a Stealth Eagle, with its talons full of teammates.
      if (p.carrying >= 0 || p.grabCd > 0 || p.def.ship || lifting(m, p)) continue;
      const isPassCatch = tossActive && flag.tossTeam === p.team && flag.tossedBy !== undefined && flag.tossedBy >= 0 && flag.tossedBy !== p.id;
      const passerId = isPassCatch ? (flag.tossedBy as number) : -1;
      flag.state = "carried";
      flag.carrier = p.id;
      flag.vx = 0;
      flag.vy = 0;
      flag.vz = 0;
      flag.tossedBy = -1;
      flag.tossT = 0;
      p.carrying = flag.id;
      m.events.push({ kind: "grab", x: flag.x, y: flag.y, z: flag.z, player: p.id });
      if (isPassCatch) {
        p.score += 15;
        p.carrierSprintT = Math.max(p.carrierSprintT, 1.8);
        bumpCombo(p);
        const passer = m.players[passerId];
        if (passer && passer.team === p.team) {
          passer.score += 15;
          bumpCombo(passer);
        }
        m.events.push({ kind: "flagPass", x: flag.x, y: flag.y + 1, z: flag.z, passer: passerId, catcher: p.id, team: p.team });
      } else {
        bumpCombo(p);
      }
      if (p.cpu) {
        if (isTeamNeuralEnabled(p.team)) {
          const psk = p.skill ?? m.tierSkills[p.team][p.mind.tier];
          learnTactical(p.mind.net, 0.42, p.mind.tier, psk.tactics);
        }
        tryBotCallout(m, p, "escort", undefined, true, 1.4);
      }
      break;
    }
  }
}

function sendHome(m: Match, flag: Flag, by: number): void {
  const at = { x: flag.x, y: flag.y, z: flag.z };
  placeHome(m, flag, m.bases[flag.base]);
  m.events.push({ kind: "return", ...at, player: by, team: flag.team });
}

/** The closest base of `team` to a spot; where carriers head to bank. */
export function nearestBase(m: Match, team: Team, x: number, z: number): Base {
  let best = m.bases[team];
  let bestD = Infinity;
  for (const b of m.bases) {
    if (b.team !== team) continue;
    const d = Math.hypot(b.x - x, b.z - z);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

/**
 * CPU brains. Every few tenths of a second a CPU weighs what it could do
 * (steal, carry home, chase a thief, save a dropped flag, fight, grab a
 * power up, back off to heal, guard, escort, knock down a respawn flag) and
 * picks the best, the way a player would: by distance, danger, the score and
 * the clock. Between decisions it steers, dodges shots it sees coming and
 * throws when a target lines up. How well it does each of those comes from
 * its team's Skill, so Easy CPUs react late, choose loosely and miss more.
 */
function cpuInput(m: Match, p: Player): Input {
  const sk = p.skill ?? m.tierSkills[p.team][p.mind.tier];
  p.wits = sk.tactics;
  if (p.def.ship) return cpuShip(m, p, sk);
  p.thinkCd -= STEP;
  let thought = false;
  if (p.thinkCd <= 0) {
    thought = true;
    p.thinkCd = sk.react * (0.8 + m.rng() * 0.4);
    let [gx, gz] = cpuGoal(m, p, sk);
    // A teammate's blade up close by with rivals out in front of it: in behind it to fight from cover.
    const tuck = cpuCover(m, p, sk);
    if (tuck) [gx, gz] = tuck;
    elbowRoom(m, p);
    p.pressed = sk.dodge > 0.2 && threatened(m, p);
    // Safe human-like micro-quirks when not carrying, patrolling, retreating, or under immediate fire
    const safeForQuirk =
      p.carrying < 0 &&
      !p.pressed &&
      p.goalTag !== "guard" &&
      p.goalTag !== "retreat" &&
      p.goalTag !== "regroup" &&
      p.goalTag !== "wingman" &&
      p.goalTag !== "help" &&
      p.goalTag !== "nemesis" &&
      p.goalTag !== "revive" &&
      p.goalTag !== "humanPing" &&
      !p.goalTag.startsWith("stage") &&
      p.foe < 0 &&
      !(wetBias(m, p) > 0 && !wet(m, p.x, p.z)) &&
      !(m.mode === "horde" && p.team === 1);
    if (safeForQuirk) {
      maybeStartQuirk(p.mind, p.x, p.z, WORLD_HALF_X, WORLD_HALF_Z, true);
    } else if (p.mind.quirk === "scan" || p.mind.quirk === "sightsee" || (p.mind.quirk === "celebrate" && p.pressed)) {
      p.mind.quirk = "none";
      p.mind.quirkT = 0;
    }
    // A Stealth Eagle with teammates in its talons takes them where they were going.
    const drop = cpuCourier(m, p, sk);
    if (drop) [gx, gz] = drop;
    // A snowflake that would mend it, or its own team's ice on the way: by way of that.
    const snow = cpuSnowStop(m, p, sk, gx, gz);
    if (snow) {
      [gx, gz] = snow;
      if (p.hp < p.maxHp) p.foe = -1;
    }
    // A teammate's Patrol Python cruising their way: along behind it.
    const slip = snow ? null : cpuSlipStop(m, p, sk, gx, gz);
    if (slip) [gx, gz] = slip;
    const bridges = shunsWater(p.def) || (m.world.liquid === "lava" && p.def.cls !== "air");
    // Never aim past the edge of the world.
    const [cx, cz] = [clamp(gx, 3 - WORLD_HALF_X, WORLD_HALF_X - 3), clamp(gz, 3 - WORLD_HALF_Z, WORLD_HALF_Z - 3)];
    [p.goalX, p.goalZ] = m.field.tide && !flies(p.def) ? overChannels(m, p, cx, cz) : bridges ? viaBridge(p, cx, cz) : [cx, cz];
  }
  let targetX = p.goalX;
  let targetZ = p.goalZ;
  if (
    p.mind.quirk === "sightsee" &&
    p.carrying < 0 &&
    p.foe < 0 &&
    !(wetBias(m, p) > 0 && !wet(m, p.mind.sightX, p.mind.sightZ))
  ) {
    targetX = p.mind.sightX;
    targetZ = p.mind.sightZ;
  }
  let dx = targetX - p.x;
  let dz = targetZ - p.z;
  const d = Math.hypot(dx, dz) || 1;
  dx /= d;
  dz /= d;
  // Taking cover behind a teammate's blade, and in behind it now.
  const coverW = p.coverBy >= 0 ? m.players[p.coverBy] : undefined;
  const covered = !!coverW && coverIn(walls, p) === coverW;
  // A Patrol Python sitting tight where it's keeping watch, hidden or about to be.
  const lies = isPatrol(p) && cpuLies(m, p, d);
  p.coverStay = covered ? p.coverStay + STEP : Math.max(0, p.coverStay - STEP * 0.5);
  p.coverRest = Math.max(0, p.coverRest - STEP);
  // A Mammoth holding its blade up for a teammate, and which way the trouble is.
  const tank = p.def.blade ? cpuTank(m, p, sk, thought) : null;
  // Check incoming projectile early so the Tactical Neural Net can react immediately.
  p.dodgeCd -= STEP;
  // (A Shark Carrier's open jaws are one more thing to get out of the way of.)
  const shot = p.dodgeCd <= 0 && !p.diving && !covered && !tank ? (incoming(m, p) ?? jawsComing(p, sk.react)) : undefined;
  const useNet = isTeamNeuralEnabled(p.team);
  const netScale = useNet ? clamp(0.42 + sk.tactics * 0.68, 0.35, 1.1) : 0;
  const net = p.mind.net;
  if (useNet) {
    // Reward clean dodges when the bot evades without getting hit.
    if (net.dodgeWatchT > 0) {
      net.dodgeWatchT -= STEP;
      if (net.dodgeWatchT <= 0) {
        net.dodgeWatchT = 0;
        learnTactical(net, 0.26, p.mind.tier, sk.tactics);
      }
    }
    const focusFoe = p.foe >= 0 ? m.players[p.foe] : undefined;
    const validFoe = focusFoe && focusFoe.team !== p.team && focusFoe.out <= 0 ? focusFoe : undefined;
    if (validFoe) {
      const fdObs = Math.hypot(validFoe.x - p.x, validFoe.z - p.z);
      if (fdObs < 30) {
        observeRivalHabit(
          net,
          validFoe.id,
          p.x,
          p.z,
          validFoe.x,
          validFoe.z,
          !validFoe.onSurface || validFoe.medium === "air" || validFoe.specialCd > 2 || validFoe.turboT > 0 || validFoe.starT > 0,
          m.time,
        );
      }
    }
    const lodInterval = tacticalLodInterval(m.players.length, nearestHumanDistSq(m, p));
    const urgentEval = thought || (shot !== undefined && lodInterval <= 0.2);
    if (net.lodCd <= 0 || urgentEval) {
      let nearAllies = 0;
      let nearEnemies = 0;
      m.spatial.forEachNear(m.players, p.x, p.z, 18, (o) => {
        if (o === p || o.out > 0) return;
        const ox = o.x - p.x;
        const oz = o.z - p.z;
        if (ox * ox + oz * oz > 18 * 18) return;
        if (o.team === p.team) nearAllies++;
        else if (o.stun <= 0) nearEnemies++;
      });
      let foeDist = Infinity;
      let foeHpRatio = 1;
      let foeCos = 0;
      let foeSin = 0;
      let foeClosing = 0;
      if (validFoe) {
        const fx = validFoe.x - p.x;
        const fz = validFoe.z - p.z;
        foeDist = Math.hypot(fx, fz) || 1;
        foeHpRatio = validFoe.hp / Math.max(1, validFoe.maxHp);
        const relA = wrapAngle(Math.atan2(fx, fz) - p.heading);
        foeCos = Math.cos(relA);
        foeSin = Math.sin(relA);
        const fvx = Math.sin(validFoe.heading) * validFoe.speed;
        const fvz = Math.cos(validFoe.heading) * validFoe.speed;
        foeClosing = -(fvx * (fx / foeDist) + fvz * (fz / foeDist));
      }
      _tSensors.hpRatio = p.hp / Math.max(1, p.maxHp);
      _tSensors.foeDist = foeDist;
      _tSensors.foeHpRatio = foeHpRatio;
      _tSensors.foeCos = foeCos;
      _tSensors.foeSin = foeSin;
      _tSensors.foeClosing = foeClosing;
      _tSensors.foeCarrying = !!validFoe && validFoe.carrying >= 0;
      _tSensors.foeDiving = !!validFoe && validFoe.diving;
      _tSensors.foeAir = !!validFoe && (validFoe.medium === "air" || flies(validFoe.def));
      _tSensors.selfCarrying = p.carrying >= 0;
      _tSensors.nearAllies = nearAllies;
      _tSensors.nearEnemies = nearEnemies;
      _tSensors.threatShot = shot !== undefined;
      _tSensors.pressed = p.pressed;
      _tSensors.covered = covered;
      _tSensors.hasCoverNearby = coverW !== undefined;
      _tSensors.specialReady = p.specialCd <= 0 && !!(p.def.ability || p.def.special);
      _tSensors.hasItem = p.item !== null;
      _tSensors.isFlyer = flies(p.def);
      _tSensors.isWater = p.def.cls === "water";
      _tSensors.weaponKind = p.def.weapon === "bash" || p.def.weapon === "sword" || p.def.weapon === "shotgun" ? "short" : p.def.weapon === "sniper" ? "long" : "mid";
      _tSensors.momentum = p.mind.momentum;
      evalTacticalNet(net, _tSensors, p.team);
      net.lodCd = lodInterval * (0.85 + mindRand(p.mind) * 0.3);
    }
  }
  const tOut = net.tOut;
  // Multi-band anti-crowding: lean away and fan into skirmish arcs so allies never pile into a blob (carriers keep their line).
  if (p.carrying < 0 && (p.sepX || p.sepZ) && !covered && !tank) {
    const sepW = m.mode === "conquest" && m.time < 8 ? 0.25 : 0.85;
    dx += p.sepX * sepW;
    dz += p.sepZ * sepW;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
  }
  // Carriers and the badly hurt steer around enemies in the way.
  if (sk.tactics > 0 && (p.carrying >= 0 || p.goalTag === "retreat" || p.goalTag === "regroup")) {
    let ax = 0;
    let az = 0;
    m.spatial.forEachNear(m.players, p.x, p.z, 11, (o) => {
      if (o.team === p.team || o.out > 0 || o.stun > 0) return;
      const rx = p.x - o.x;
      const rz = p.z - o.z;
      const r2 = rx * rx + rz * rz;
      if (r2 > 100 || r2 < 0.01) return;
      ax += (rx / r2) * 4;
      az += (rz / r2) * 4;
    });
    dx += ax * sk.tactics;
    dz += az * sk.tactics;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
  }
  // Shots flying about on a long run: jink side to side, each CPU to its own beat, so it's harder to hit and no two run alike.
  if (d > 8 && p.pressed && p.carrying < 0 && p.dodgeT <= 0) {
    const netSwayMult = useNet ? clamp(1 + tOut[TOUT.STRAFE_AMP] * 0.45 * netScale, 0.55, 1.55) : 1;
    const sway = Math.sin(m.time * (2.0 + p.mind.dodgeReflex * 1.1) + p.weave + p.mind.wanderAngle) * 0.32 * sk.dodge * p.mind.dodgeReflex * netSwayMult;
    [dx, dz] = [dx + dz * sway, dz - dx * sway];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
  }
  let throttle = Math.min(1, d / 4) * sk.pace;
  let jump = false;
  let back = false;
  let rollCmd = 0;
  // Holding a spot: once there, turn to face the way trouble comes from rather than whichever way it walked in.
  // A helicopter can too: it hovers on the spot and swings round to face it.
  if (p.mind.posted && d < 1.2 && p.foe < 0 && p.carrying < 0 && (!flies(p.def) || isHeli(p.def)) && (p.mind.postFX || p.mind.postFZ) && p.mind.quirk === "none") {
    const off = Math.abs(wrapAngle(Math.atan2(p.mind.postFX, p.mind.postFZ) - p.heading));
    dx = p.mind.postFX;
    dz = p.mind.postFZ;
    throttle = off > 0.3 ? 0.1 : 0;
  }
  // Apply active human micro-quirks (brief tactical horizon scan, scenic pace, or a breath after a knockout)
  if (p.mind.quirk === "scan" && p.mind.quirkT > 0 && p.carrying < 0) {
    const pan = Math.sin(m.time * 4.2 + p.mind.wanderAngle) * p.mind.quirkAngle;
    const cs = Math.cos(pan);
    const sn = Math.sin(pan);
    [dx, dz] = [dx * cs - dz * sn, dx * sn + dz * cs];
    throttle *= 0.42;
  } else if (p.mind.quirk === "sightsee" && p.mind.quirkT > 0 && p.carrying < 0) {
    throttle *= 0.86;
  } else if (p.mind.quirk === "celebrate" && p.mind.quirkT > 0 && p.carrying < 0 && !flies(p.def)) {
    throttle *= 0.55;
  }
  if (isMoto(p)) throttle *= cpuConvoy(m, p);
  if (isPatrol(p)) throttle *= cpuLeads(m, p);
  const fwdX = Math.sin(p.heading);
  const fwdZ = Math.cos(p.heading);
  // Sea-creature shore-exit awareness: swimmers leave water cleanly whenever their objective is on dry land,
  // while still holding the water's edge to fight shore rivals from the water.
  const landJob =
    p.carrying >= 0 ||
    p.goalTag === "steal" ||
    p.goalTag === "bank" ||
    p.goalTag === "save" ||
    p.goalTag === "prize" ||
    p.goalTag === "cap" ||
    p.goalTag.startsWith("cap_") ||
    p.goalTag === "defend" ||
    p.goalTag.startsWith("defend_") ||
    p.goalTag.startsWith("flank_") ||
    p.goalTag === "revive" ||
    p.goalTag === "humanPing" ||
    p.goalTag === "attack" ||
    p.goalTag === "station" ||
    p.goalTag === "unplant";
  const goalDry = !m.field.isWater(p.goalX, p.goalZ);
  const wantsLand =
    p.def.cls === "water" &&
    p.goalTag !== "shore" &&
    (landJob || (goalDry && m.mode !== "deathmatch"));
  const holdWaterEdge = wetBias(m, p) > 0 && !wantsLand;
  const keepLandDry =
    m.mode === "deathmatch" &&
    shunsWater(p.def) &&
    m.world.liquid === "water" &&
    !m.field.isWater(p.x, p.z);

  // A plane on a rival flyer's tail sits back and matches their speed, and meeting one it breaks past, rather than
  // flying on through them (see dogfight.ts).
  const quarry = duelWith(m, p);
  const over = quarry && overBomber(m, p, quarry, sk);
  const run = quarry && !over ? cpuRun(m, p, quarry, sk) : undefined;
  if (run) {
    throttle = run.pace;
    [dx, dz] = run.dir;
  } else if (quarry && (over?.move === "on" || over?.move === "under")) {
    throttle = 1;
    const l = Math.hypot(quarry.x - p.x, quarry.z - p.z) || 1;
    [dx, dz] = over.move === "on" ? awayFrom(p, quarry, WORLD_HALF_X, WORLD_HALF_Z) : [(quarry.x - p.x) / l, (quarry.z - p.z) / l];
  } else if (quarry) {
    // (With its throttle right off a plane holds its line.)
    throttle = over?.move === "brake" ? 0 : Math.min(throttle, tailPace(p, quarry));
    if (over?.move === "strike") {
      const [ax, az] = gunLead(p, quarry, Math.hypot(quarry.x - p.x, quarry.z - p.z));
      const l = Math.hypot(ax - p.x, az - p.z) || 1;
      [dx, dz] = strikeAim(p, quarry, (ax - p.x) / l, (az - p.z) / l);
      if ((!p.def.weapon || p.def.weapon === "gatling") && aimedAt(p, quarry)) throttle = Math.min(throttle, DOGFIGHT.ease);
    } else [dx, dz] = duelAim(p, quarry, dx, dz);
  }
  // It doesn't open fire on a person's bomber till they've had a moment to see it coming, and in a loop have seen it come
  // over the top. (While a hit has it flinching it can't shoot anyway, and the warning about it stays up.)
  const bomber = bomberNear(m, p, sk);
  if (!bomber) p.mind.seenT = 0;
  else if (p.stun <= 0) p.mind.seenT = seesComing(m, bomber, p) ? p.mind.seenT + STEP : 0;
  const early = !!bomber && (p.mind.seenT < DOGFIGHT.fair || p.loopT > DOGFIGHT.loopHold);

  // Squaring up to a rival in range: ease off to turn and throw rather than ram in, back off when they're on top of
  // you, and curve along your own ground instead of freezing at the shoreline.
  const squares = p.foe >= 0 && p.carrying < 0 && !flies(p.def) && (!holdWaterEdge || wet(m, p.x, p.z));
  const foe = squares ? m.players[p.foe] : undefined;
  let aimingAcrossEdge = false;
  if (foe && foe.team !== p.team && foe.out <= 0 && p.def.weapon === "sword") {
    // A swordsman wants to be right up against them: straight in at where they'll be, then toe to toe.
    const [ax, az] = aimPoint(p, foe, sk);
    const fx = ax - p.x;
    const fz = az - p.z;
    const fd = Math.hypot(fx, fz) || 1;
    [dx, dz] = [fx / fd, fz / fd];
    throttle = fd < tune.slashRange * 0.6 ? 0.2 : sk.pace;
  } else if (foe && isMoto(p) && foe.team !== p.team && foe.out <= 0 && !covered) {
    ({ dx, dz, throttle } = cpuRide(m, p, foe, sk));
  } else if (foe && isSled(p) && foe.team !== p.team && foe.out <= 0 && !covered) {
    ({ dx, dz, throttle } = cpuSledRun(p, foe, sk));
  } else if (isPatrol(p) && p.hookOn >= 0) {
    // Somebody on its line: it stays put, nose on to them.
    const o = m.players[p.hookOn];
    const od = Math.hypot(o.x - p.x, o.z - p.z) || 1;
    [dx, dz] = [(o.x - p.x) / od, (o.z - p.z) / od];
    throttle = 0.08;
  } else if (foe && isPatrol(p) && foe.team !== p.team && foe.out <= 0 && !covered && !holdWaterEdge && copCharges(p, foe)) {
    // The grapple loaded: in close, and there it stays with them till it's on.
    const fd = Math.hypot(foe.x - p.x, foe.z - p.z) || 1;
    [dx, dz] = [(foe.x + foe.sx * 0.25 - p.x) / fd, (foe.z + foe.sz * 0.25 - p.z) / fd];
    throttle = fd > 5.5 ? sk.pace : Math.min(sk.pace, Math.max(0.25, Math.abs(foe.speed) / p.def.landSpeed));
  } else if (foe && isPatrol(p) && foe.team !== p.team && foe.out <= 0 && !covered && !holdWaterEdge && copSquares(m, p, foe)) {
    // Its guns only point ahead: it turns its nose on them to shoot, and rolls in closer as it does.
    const [aim] = botAim(p, foe, sk);
    [dx, dz] = [Math.sin(aim), Math.cos(aim)];
    const fd = Math.hypot(foe.x - p.x, foe.z - p.z);
    throttle = fd > 11 ? sk.pace : fd > 6 ? sk.pace * 0.55 : 0.12;
  } else if (foe && foe.team !== p.team && foe.out <= 0 && p.def.bigRig && !holdWaterEdge && rigCharges(p, foe)) {
    // The truck with its bash loaded goes straight at them.
    const fd = Math.hypot(foe.x - p.x, foe.z - p.z) || 1;
    [dx, dz] = [(foe.x - p.x) / fd, (foe.z - p.z) / fd];
    throttle = sk.pace;
  } else if (foe && foe.team !== p.team && foe.out <= 0) {
    const fx = foe.x - p.x;
    const fz = foe.z - p.z;
    const fd = Math.hypot(fx, fz) || 1;
    const prefRange = useNet
      ? clamp(botStandoffRange(p.mind, 7) + tOut[TOUT.RANGE_SHIFT] * 2.1 * netScale, 4.1, 12.6)
      : botStandoffRange(p.mind, 7);
    const backDist = clamp(prefRange * 0.62, 4.2, 6.0);
    const holdDist = holdWaterEdge ? 15 : clamp(prefRange * 1.22, 8.2, 12.6);
    // A swimmer that has just thrown from the water, or held one spot a couple of seconds, slides along the water to a
    // new spot (often under it) before the next throw, the way a person shoots and moves, rather than throwing from
    // one spot at the shore all fight long.
    const shifting = holdWaterEdge && wet(m, p.x, p.z) && p.mind.shiftT > 0;
    /** Across the line to the rival, easing off if they're close and in if they're far, so the next throw reaches. */
    const slide = (aimX: number, aimZ: number): [number, number] => {
      const keep = fd < 6 ? -0.5 : fd < 8 ? -0.3 : fd > 12 ? 0.35 : 0;
      let side = p.mind.shiftSide;
      let sx = aimZ * side + aimX * keep;
      let sz = -aimX * side + aimZ * keep;
      if (!inWorld(p.x + sx * 3, p.z + sz * 3) || !wet(m, p.x + sx * 3, p.z + sz * 3)) {
        // The water (or the world) runs out this way: slide the other way.
        side = p.mind.shiftSide = side === 1 ? -1 : 1;
        sx = aimZ * side + aimX * keep;
        sz = -aimX * side + aimZ * keep;
      }
      const l = Math.hypot(sx, sz) || 1;
      throttle = 0.9 * sk.pace;
      return [sx / l, sz / l];
    };
    if (fd < backDist && shifting) {
      [dx, dz] = slide(fx / fd, fz / fd);
    } else if (fd < backDist) {
      [dx, dz] = [-fx / fd, -fz / fd];
      throttle = 0.7 * sk.pace;
      // Sharper players back up still facing the rival, so they can throw again on the way out.
      back = sk.tactics > 0.3 && p.onSurface && (p.mind.archetype !== "rusher" || (useNet && tOut[TOUT.AGGRO_PUSH] < -0.25));
      if (holdWaterEdge && wet(m, p.x, p.z) && !wet(m, p.x + dx * 3, p.z + dz * 3)) {
        [dx, dz] = steerAlongGround(m, p, dx, dz, true);
      } else if (keepLandDry && m.field.isWater(p.x + dx * 3, p.z + dz * 3)) {
        [dx, dz] = steerAlongGround(m, p, dx, dz, false);
      }
    } else if (fd < holdDist) {
      // Nothing to line up on while the rival is under water: keep moving until it comes up.
      const readyToThrow = !shifting && !foe.diving && (holdWaterEdge && m.mode === "deathmatch" ? fd < 15.5 : p.throwCd <= 0.42 && fd < 15.5);
      // Ready to throw, it turns to where it means to throw; otherwise it heads for where the rival is going.
      let aimX: number;
      let aimZ: number;
      if (readyToThrow) {
        const [aim] = botAim(p, foe, sk);
        [aimX, aimZ] = [Math.sin(aim), Math.cos(aim)];
      } else {
        const [ax, az] = lead(foe);
        const al = Math.hypot(ax - p.x, az - p.z) || 1;
        [aimX, aimZ] = [(ax - p.x) / al, (az - p.z) / al];
      }
      // Individualized duel circle-strafing when holding mid-range so bots don't stand stiffly
      if (!readyToThrow && fd > backDist + 0.8 && sk.dodge > 0.15) {
        if (useNet && tOut[TOUT.JUKE_FLIP] > 0.32 && net.jukeCd <= 0) {
          p.mind.strafeBias = -p.mind.strafeBias;
          net.jukeCd = 1.05 + mindRand(p.mind) * 1.1;
        }
        const netStrafeMult = useNet ? clamp(1 + tOut[TOUT.STRAFE_AMP] * 0.55 * netScale, 0.5, 1.6) : 1;
        const st = botStrafeOffset(p.mind, m.time) * netStrafeMult;
        const cs = Math.cos(st);
        const sn = Math.sin(st);
        const sx = aimX * cs - aimZ * sn;
        const sz = aimX * sn + aimZ * cs;
        const strafeWet = wet(m, p.x + sx * 3, p.z + sz * 3);
        const safeStrafe = holdWaterEdge ? strafeWet : !(shunsWater(p.def) && !m.field.isWater(p.x, p.z) && strafeWet);
        if (safeStrafe) {
          aimX = sx;
          aimZ = sz;
        }
      }
      [dx, dz] = [aimX, aimZ];
      // Close in to personal throwing range, then hold/strafe and aim; a teammate right alongside, and it shuffles over first.
      const aggroSpeedMult = useNet ? clamp(1 + tOut[TOUT.AGGRO_PUSH] * 0.18 * netScale, 0.85, 1.25) : 1;
      throttle = Math.min(throttle, (fd < prefRange * 0.82 ? 0.24 + Math.abs(p.mind.strafeBias) * 0.2 : 0.45) * sk.pace * aggroSpeedMult);
      const crowd = Math.hypot(p.sepX, p.sepZ);
      if (crowd > 0.25) {
        dx += p.sepX * 1.5;
        dz += p.sepZ * 1.5;
        const l = Math.hypot(dx, dz) || 1;
        dx /= l;
        dz /= l;
        throttle = Math.max(throttle, 0.45 * sk.pace);
      }
      if (shifting) [dx, dz] = slide(aimX, aimZ);
      else if (holdWaterEdge && wet(m, p.x, p.z) && readyToThrow && fd < 12.5) {
        // In range from the water: hold this spot and turn to throw, rather than creeping back in to the one bit of
        // water nearest the rival after every move.
        const [aim, tol] = botAim(p, foe, sk);
        [dx, dz] = [Math.sin(aim), Math.cos(aim)];
        throttle = Math.abs(wrapAngle(aim - p.heading)) > Math.min(0.14, tol * 0.8) ? 0.08 : 0;
        aimingAcrossEdge = true;
      }
      const stepCrossesEdge = holdWaterEdge
        ? wet(m, p.x, p.z) && !wet(m, p.x + dx * 2.5, p.z + dz * 2.5)
        : shunsWater(p.def) && !m.field.isWater(p.x, p.z) && (wet(m, p.x + dx * 2.5, p.z + dz * 2.5) || m.field.isWater(p.x + dx * 2.5, p.z + dz * 2.5));
      if (stepCrossesEdge) {
        if (readyToThrow) {
          // Turn cleanly toward the rival to fire without crossing the shoreline; once lined up, hold steady to shoot.
          // Lined up means on the point the trigger checks: lead() sits 3 m along a rival's heading even when they
          // stand still, and holding steady on that left a swimmer frozen beside a rival, never throwing.
          const [aim, tol] = botAim(p, foe, sk);
          [dx, dz] = [Math.sin(aim), Math.cos(aim)];
          throttle = Math.abs(wrapAngle(aim - p.heading)) > Math.min(0.14, tol * 0.8) ? 0.08 : 0;
          aimingAcrossEdge = true;
        } else {
          // Between throws, weave along the shoreline instead of sitting frozen.
          const [sx, sz, ok] = steerAlongGround(m, p, dx, dz, holdWaterEdge);
          if (ok) {
            dx = sx;
            dz = sz;
            throttle = Math.max(throttle, 0.4 * sk.pace);
          } else {
            throttle = 0.08;
          }
        }
      }
    }
  }
  // In cover at its spot: it holds there behind the blade (riding along with the dozer) and turns to face the fight,
  // throwing over the wall rather than strafing out from behind it.
  if (covered && coverW && d < 2) {
    const foeNow = p.foe >= 0 ? m.players[p.foe] : undefined;
    let fx: number;
    let fz: number;
    if (foeNow && foeNow.out <= 0 && foeNow.team !== p.team) {
      const [aim] = botAim(p, foeNow, sk);
      fx = Math.sin(aim);
      fz = Math.cos(aim);
    } else {
      fx = Math.sin(coverW.heading);
      fz = Math.cos(coverW.heading);
    }
    const off = Math.abs(wrapAngle(Math.atan2(fx, fz) - p.heading));
    dx = fx;
    dz = fz;
    back = false;
    throttle = off > 0.2 ? 0.12 : 0;
  }
  // Holding the wall for a teammate: it turns it to the rivals and walks it in on them, edging up once they're close.
  if (tank) {
    dx = tank.x;
    dz = tank.z;
    back = false;
    const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - p.heading));
    const dry = !wet(m, p.x + dx * 4, p.z + dz * 4);
    throttle = off > 0.5 ? 0.3 : !dry ? 0.05 : tank.d > TANK.closing ? TANK.creep : TANK.edge;
  }
  // Keep edge-holding swimmers in water and Deathmatch land animals dry by curving smoothly along the shore
  // rather than zeroing throttle (zero throttle sets mag=0 and deadlocks steering when heading faces the edge).
  if (!aimingAcrossEdge && holdWaterEdge && m.field.isWater(p.x, p.z)) {
    const dirDry = !wet(m, p.x + dx * 2.5, p.z + dz * 2.5);
    if (dirDry) {
      const [sx, sz, ok] = steerAlongGround(m, p, dx, dz, true);
      if (ok) {
        dx = sx;
        dz = sz;
        throttle = Math.max(throttle, 0.35 * sk.pace);
      }
    }
    if (!m.field.isWater(p.x + fwdX * 2.4, p.z + fwdZ * 2.4)) {
      // Pivot back toward open water without beaching (mag 0.12 rotates heading smoothly at <0.5 m/s crawl).
      throttle = Math.min(Math.max(throttle, 0.12), 0.14);
    }
  } else if (!aimingAcrossEdge && keepLandDry) {
    const dirWet = wet(m, p.x + dx * 2.8, p.z + dz * 2.8) || m.field.isWater(p.x + dx * 2.5, p.z + dz * 2.5);
    if (dirWet) {
      const [sx, sz, ok] = steerAlongGround(m, p, dx, dz, false);
      if (ok) {
        dx = sx;
        dz = sz;
        throttle = Math.max(throttle, 0.38 * sk.pace);
      }
    }
    if (m.field.isWater(p.x + fwdX * 2.4, p.z + fwdZ * 2.4)) {
      // Pivot away from water without stepping in (mag 0.12 rotates heading smoothly at <0.5 m/s crawl).
      throttle = Math.min(Math.max(throttle, 0.12), 0.14);
    }
  }

  // Dodge: notice a shot coming (or not), then hop it or sidestep.
  if (shot) {
    p.dodgeCd = 0.7;
    // A shot it can see coming it can try to get out of the way of, and it sees where that came from. One from behind
    // it mostly can't, unless it already knew someone was back there.
    const sv = Math.hypot(shot.vx, shot.vz) || 1;
    const sees = flies(p.def) || p.mind.quirk === "scan" || (Math.sin(p.heading) * -shot.vx + Math.cos(p.heading) * -shot.vz) / sv > -0.2;
    const thrower = m.players[shot.owner];
    if (sees && thrower && thrower.team !== p.team) noteRival(p.mind, thrower.id, m.time);
    const odds = sees ? 1 : thrower && knowsRival(p.mind, thrower.id, m.time, 2) ? 0.45 : 0.15;
    const dodgeUrge = useNet ? tOut[TOUT.DODGE_URGE] * netScale : 0;
    if (flies(p.def) && !isHeli(p.def) && sees && p.rollCd <= 0 && p.loopT <= 0 && m.rng() < sk.dodge * clamp(0.7 + dodgeUrge * 0.25, 0.35, 0.96)) {
      // A plane that sees it coming barrel rolls out of the way, away from the shot's line. A helicopter sidesteps.
      const away = Math.sign((p.x - shot.x) * shot.vz - (p.z - shot.z) * shot.vx) || 1;
      rollCmd = -Math.cos(p.heading) * shot.vz * away - Math.sin(p.heading) * shot.vx * away >= 0 ? 1 : -1;
      if (useNet) net.dodgeWatchT = 0.55;
    } else if (m.rng() < clamp(sk.dodge * p.mind.dodgeReflex * odds * clamp(1 + dodgeUrge * 0.32, 0.65, 1.4), 0.05, 0.98)) {
      const low = shot.skidding || shot.y - m.field.surfaceAt(shot.x, shot.z) < 1.4;
      if (low && p.onSurface && p.def.cls === "land") {
        p.dodgeJump = 0.15;
        if (useNet) net.dodgeWatchT = 0.55;
      } else {
        // Step off the shot's line, staying on own ground when holding edge.
        const v = Math.hypot(shot.vx, shot.vz) || 1;
        let side = Math.sign((p.x - shot.x) * shot.vz - (p.z - shot.z) * shot.vx) || 1;
        const stepX = (shot.vz / v) * side * 3;
        const stepZ = (-shot.vx / v) * side * 3;
        if (
          (holdWaterEdge && wet(m, p.x, p.z) && !wet(m, p.x + stepX, p.z + stepZ)) ||
          (shunsWater(p.def) && !m.field.isWater(p.x, p.z) && m.field.isWater(p.x + stepX, p.z + stepZ))
        ) {
          side = -side;
        }
        p.dodgeX = (shot.vz / v) * side;
        p.dodgeZ = (-shot.vx / v) * side;
        p.dodgeT = 0.35;
        if (useNet) net.dodgeWatchT = 0.55;
      }
    }
  }
  if (p.dodgeT > 0) {
    back = false;
    p.dodgeT -= STEP;
    dx = dx * 0.3 + p.dodgeX;
    dz = dz * 0.3 + p.dodgeZ;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const aheadWet = wet(m, p.x + dx * 3, p.z + dz * 3);
    const badStep =
      (holdWaterEdge && wet(m, p.x, p.z) && !aheadWet) ||
      (shunsWater(p.def) && !m.field.isWater(p.x, p.z) && (aheadWet || m.field.isWater(p.x + dx * 2.5, p.z + dz * 2.5)));
    if (badStep) {
      const [sx, sz, ok] = steerAlongGround(m, p, dx, dz, holdWaterEdge && wet(m, p.x, p.z));
      if (ok) {
        dx = sx;
        dz = sz;
        throttle = sk.pace * 0.7;
      } else {
        throttle = 0.12;
      }
    } else {
      throttle = sk.pace;
    }
  }
  if (p.dodgeJump > 0) {
    p.dodgeJump -= STEP;
    jump = true;
  }
  // Standing in a rival's flames: straight out of them.
  if (m.burns.length > 0 && p.dodgeT <= 0 && !flies(p.def)) {
    const out = burnEscape(m, p);
    if (out) {
      [p.dodgeX, p.dodgeZ] = out;
      p.dodgeT = 0.4;
    }
  }
  // Stuck on a slope, a shore or a crowd: back out at an angle and hop (swimmers exit water cleanly instead of turning back).
  const activeFoe = p.foe >= 0 ? m.players[p.foe] : undefined;
  const holdingGround =
    m.mode === "deathmatch" &&
    holdWaterEdge &&
    aimingAcrossEdge &&
    !!activeFoe &&
    activeFoe.out <= 0 &&
    Math.hypot(activeFoe.x - p.x, activeFoe.z - p.z) < 14;
  if (p.unstickT > 0) {
    back = false;
    p.unstickT -= STEP;
    dx = p.unstickX;
    dz = p.unstickZ;
    throttle = sk.pace;
    jump = jump || (p.onSurface && p.unstickT > 0.6);
  } else if (!holdingGround && !covered && !tank && !lies && p.hookBy < 0 && p.spunT <= 0 && p.stun <= 0 && p.out <= 0 && Math.hypot(p.x - p.lastX, p.z - p.lastZ) < STEP) {
    // Pushing and getting nowhere, or standing still too long: reposition cleanly along valid ground.
    p.stuckT += STEP;
    if (p.stuckT > (throttle > 0.4 ? 1.1 : 1.8)) {
      p.thinkCd = 0;
      p.stuckT = 0;
      p.unstickT = 0.8;
      if (wantsLand && wet(m, p.x, p.z)) {
        // Sea creature trying to leave water: climb straight toward the land goal with a crisp hop.
        const gl = Math.hypot(p.goalX - p.x, p.goalZ - p.z) || 1;
        p.unstickX = (p.goalX - p.x) / gl;
        p.unstickZ = (p.goalZ - p.z) / gl;
      } else {
        const baseA = Math.atan2(dx, dz);
        const turn = (m.rng() < 0.5 ? -1 : 1) * (1.4 + m.rng() * 0.9);
        const stayWetNow = holdWaterEdge && wet(m, p.x, p.z);
        const stayDryNow = shunsWater(p.def) && !m.field.isWater(p.x, p.z);
        let chosen = baseA + turn;
        for (const cand of [baseA + turn, baseA - turn, baseA + Math.PI, baseA + 0.9, baseA - 0.9]) {
          const cx = p.x + Math.sin(cand) * 3;
          const cz = p.z + Math.cos(cand) * 3;
          const ok = stayWetNow ? wet(m, cx, cz) : stayDryNow ? !m.field.isWater(cx, cz) : true;
          if (ok) {
            chosen = cand;
            break;
          }
        }
        p.unstickX = Math.sin(chosen);
        p.unstickZ = Math.cos(chosen);
      }
    }
  } else p.stuckT = 0;
  p.lastX = p.x;
  p.lastZ = p.z;
  // Lava Loop: steer round the lava rather than into it.
  if (m.world.liquid === "lava" && p.medium !== "air") [dx, dz] = avoidLava(m, p, dx, dz);

  // Drawing a bead: a new rival starts the aim afresh, a little off one way or the other, and it settles from there.
  if (p.foe !== p.mind.aimId) {
    p.mind.aimId = p.foe;
    p.mind.aimT = 0;
    p.mind.aimErr = (mindRand(p.mind) < 0.5 ? -1 : 1) * (0.9 + mindRand(p.mind) * 1.2);
  } else if (p.foe >= 0 && p.stun <= 0) p.mind.aimT += STEP;

  // Throw / primary attack & kit specials when targets line up. Flyers spray confetti instead.
  const flyer = flies(p.def);
  let throwPressed = false;
  let special = false;
  let bomb = false;
  let fire = flyer && cpuGun(m, p, sk, early);
  let aimPitch: number | undefined;
  if (p.def.weapon === "sniper") {
    // Tank Turtle: stop, swing the barrel onto an enemy (round, and up or down to it), hold it there a moment and
    // let fly.
    const t = cpuSnipeTarget(m, p);
    if (t && p.throwCd <= 0) {
      const [aim, tol] = botAim(p, t, sk);
      const off = Math.abs(wrapAngle(aim - p.heading));
      const tilt = pitchTo(p, t);
      const steady = p.scopeT >= 0.45 + (1 - sk.tactics) * 0.4 && Math.abs(p.speed) < tune.sniperStill;
      const level = Math.abs(tilt - p.aimPitch) < 0.03;
      if (p.scopeT > 0 && ((steady && level && off < Math.max(tol, tune.sniperCone * 0.6)) || p.scopeT > 3)) fire = false;
      else if (p.scopeT > 0 || m.rng() < 0.025 * Math.max(0.4, m.aggro) * p.mind.triggerHappy) {
        fire = true;
        dx = Math.sin(aim);
        dz = Math.cos(aim);
        throttle = 1;
        aimPitch = tilt;
      }
    }
  }
  let horn = false;
  /** Its snowball is for its own team to ride over, whoever's ahead. */
  let own: boolean | undefined;
  const cop: CpuCop | undefined = isPatrol(p) ? cpuPatrol(m, p, sk, d) : undefined;
  if (cop) ({ throwPressed, special } = cop);
  else if (isSled(p)) ({ fire, special, own } = cpuSled(m, p, sk));
  else if (p.def.bigRig) {
    if (!p.diving) ({ fire, special, bomb, horn } = cpuRig(m, p, sk));
  } else if (isMoto(p)) fire = !p.diving && cpuPistols(m, p);
  else if (!flyer && !p.diving && p.def.weapon !== "sniper") {
    const attackRange = p.def.weapon === "bash" ? tune.bashRange + 0.5 : p.def.weapon === "sword" ? tune.slashRange : p.def.weapon === "shotgun" ? tune.shotgunFar - 2 : 16;
    const scanR = Math.max(attackRange, 16) + 2;
    if (p.throwCd <= 0) {
      m.spatial.forEachNear(m.players, p.x, p.z, scanR, (o) => {
        if (o.team === p.team || o.out > 0 || o.stun > 0 || sheltered(o) || unseen(p, o)) return;
        const ox = o.x - p.x;
        const oz = o.z - p.z;
        const od = Math.hypot(ox, oz);
        if (od > attackRange || od < 0.6) return;
        if (p.def.weapon === "bash" || p.def.weapon === "sword") {
          const [ax, az] = aimPoint(p, o, sk);
          if (Math.abs(wrapAngle(Math.atan2(ax - p.x, az - p.z) - p.heading)) > 0.65) return;
        } else {
          // Nowhere near facing them: no throw at them however its aim is off.
          if (Math.abs(wrapAngle(Math.atan2(ox, oz) - p.heading)) > 1.5) return;
          const [aim, tol] = botAim(p, o, sk);
          if (Math.abs(wrapAngle(aim - p.heading)) > tol) return;
        }
        const grudgeKeen = (o.id === p.mind.grudgeId && p.mind.grudgeT > 0) || (o.id === p.mind.beefId && p.mind.nemesisT > 0) ? 1.35 : 1;
        const keen = (o.carrying >= 0 ? 2.4 : o.hp <= 1 ? 1.4 : 1) * (o.id === p.foe ? 1.5 : 1) * grudgeKeen;
        // Rattled, it lets fly quicker as well as looser.
        const rattled = p.mind.shakeT > 0 ? 1.4 : 1;
        const fireTempoMult = useNet ? clamp(1 + tOut[TOUT.FIRE_TEMPO] * 0.36 * netScale, 0.65, 1.45) : 1;
        throwPressed = m.rng() < sk.throwRate * keen * Math.max(0.28, m.aggro) * p.mind.triggerHappy * rattled * fireTempoMult;
        return false;
      });
    }
    // Also engage an opposing Cow-Piloted Stryker boss when lined up in front!
    if (!throwPressed && p.throwCd <= 0 && m.stryker && m.stryker.active && m.stryker.team !== p.team && m.stryker.phase !== "flipping") {
      const sdx = m.stryker.x - p.x;
      const sdz = m.stryker.z - p.z;
      const sd = Math.hypot(sdx, sdz);
      if (sd < attackRange + 4 && Math.abs(wrapAngle(Math.atan2(sdx, sdz) - p.heading)) < 0.72) {
        throwPressed = m.rng() < sk.throwRate * 1.45 * Math.max(0.35, m.aggro);
      }
    }
    // Kit specials: Mammoth grenade launcher & Lion Roar
    const specUrge = useNet ? tOut[TOUT.SPECIAL_URGE] * netScale : 0;
    if (p.specialCd <= 0 && p.def.ability) {
      m.spatial.forEachNear(m.players, p.x, p.z, scanR, (o) => {
        if (o.team === p.team || o.out > 0 || o.stun > 0 || sheltered(o) || unseen(p, o)) return;
        const od = Math.hypot(o.x - p.x, o.z - p.z);
        if (p.def.ability === "grenade" && od <= tune.grenadeRange - 1 && od > 3 && o.y - p.y < 4) {
          // A rival out ahead in lobbing range: one over the top at them.
          const off = Math.abs(wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading));
          if (off < 0.6 && m.rng() < clamp(0.25 + specUrge * 0.18, 0.08, 0.52)) {
            special = true;
            return false;
          }
        } else if (p.def.ability === "shieldbash" && od > 2.2 && od < 6.5 && !p.leaping && Math.abs(o.y - p.y) < 2.4) {
          // A rival a short run ahead: charge them.
          const [ax, az] = aimPoint(p, o, sk);
          const off = Math.abs(wrapAngle(Math.atan2(ax - p.x, az - p.z) - p.heading));
          if (off < 0.25 && m.rng() < clamp(0.12 + specUrge * 0.1, 0.04, 0.3)) {
            special = true;
            return false;
          }
        } else if (p.def.ability === "roar" && od <= tune.roarStunRange - 1 && m.rng() < clamp(0.22 + specUrge * 0.18, 0.08, 0.5)) {
          special = true;
          return false;
        }
      });
    }
  }
  // Flyer kit specials & actions: Glide Fish dive/escort, Axolotl heal beam/flag/cluster bomb, Eagle/Bat bombs.
  const specUrgeFly = useNet ? tOut[TOUT.SPECIAL_URGE] * netScale : 0;
  if (flyer) {
    if (p.def.special === "glidedive") {
      if (p.glideDiveT <= 0.4 && m.field.isWater(p.x, p.z) && !m.field.lava && throttle > 0.5 && m.rng() < 0.08) {
        jump = true;
      }
      if (p.specialCd <= 0 && m.rng() < clamp(0.03 + specUrgeFly * 0.025, 0.01, 0.08)) {
        const foeNear = queryPlayers(m, p.x, p.z, 26).some((o) => o.team !== p.team && o.out <= 0);
        if (foeNear) special = true;
      }
    } else if (p.def.special === "healbeam") {
      const hurtAlly = queryPlayers(m, p.x, p.z, tune.healBeamMax).find(
        (o) => o.team === p.team && o.id !== p.id && o.out <= 0 && o.hp < o.maxHp,
      );
      // Hold the beam while it's on a hurt teammate, or while the nearest one (whom it would grab) is hurt.
      const on = p.healTarget >= 0 ? m.players[p.healTarget] : undefined;
      const grab = on && on.out <= 0 ? on : healBeamPick(m, p);
      if (grab && grab.hp < grab.maxHp) jump = true;
      if (p.bombCd <= 0 && (p.hp < p.maxHp || hurtAlly) && m.rng() < clamp(0.06 + specUrgeFly * 0.04, 0.02, 0.14)) {
        bomb = true;
      }
      if (p.specialCd <= 0 && m.rng() < clamp(0.04 + specUrgeFly * 0.035, 0.015, 0.1)) {
        const hurtCount = queryPlayers(m, p.x, p.z, tune.healFlagRadius).filter(
          (o) => o.team === p.team && o.out <= 0 && o.hp < o.maxHp,
        ).length;
        if (hurtCount >= 1) special = true;
      }
    } else if (p.def.special === "jetmissile") {
      jump = cpuJetMissile(m, p, sk, !!over);
    } else if (p.def.special === "groundmissile") {
      jump = cpuGroundMissile(m, p, sk);
    } else if (p.def.special === "recall") {
      jump = cpuGoesHome(m, p);
    } else if (p.def.special === "rain") {
      jump = cpuRain(m, p, sk);
    } else {
      jump = (p.def.special === "nuke" && cpuNuke(m, p)) || cpuBomb(m, p, sk);
    }
    if (p.def.ability === "gunswap" && cpuSwapsGun(m, p, sk)) special = true;
  } else if (!jump) {
    // Water animals chain timed hop-taps on land; others hop rises ONLY when actively moving forward (prevents stationary shore bobbing).
    if (p.def.cls === "water" && p.medium === "land" && p.onSurface && p.hopWindowT > 0 && throttle > 0.4) {
      jump = m.rng() < 0.45 + sk.tactics * 0.35;
    } else if (throttle > 0.25) {
      const stepAhead = m.field.heightAt(p.x + fwdX * 3, p.z + fwdZ * 3);
      const climbJump = stepAhead - p.y > 1.2 && !(p.def.cls === "water" && wet(m, p.x, p.z) && stepAhead < 2.2);
      jump = p.onSurface ? climbJump || m.rng() < 0.004 : p.vy > 0;
    }
  }
  // Only divers duck, and never stay underwater while actively exiting water onto dry land.
  // The Mammoth's BLADE shares the Dive slot.
  const dive = cop ? cop.dive : !flyer && (p.def.leapForm && !m.field.isWater(p.x, p.z) ? cpuMorph(m, p, d, thought) : p.def.dive ? cpuDive(m, p, sk, shot, thought, !wantsLand || wet(m, p.x + dx * 3, p.z + dz * 3)) : !!p.def.blade && cpuBlade(m, p, sk));
  const guard = cop ? cop.guard : p.def.ability === "laser" ? cpuLaser(m, p, sk) : !flyer && (isMoto(p) ? cpuSticks(m, p, sk) : cpuGuard(m, p, sk));
  // After two or three throws from the water, or a few seconds on one spot, a swimmer in a fight moves to a new spot.
  if (holdWaterEdge && p.foe >= 0 && wet(m, p.x, p.z) && p.mind.shiftT <= 0) {
    if (throwPressed) p.mind.volley++;
    const volleyDone = throwPressed && p.mind.volley >= 2 + Math.floor(mindRand(p.mind) * 2);
    if (volleyDone || p.mind.shiftCd <= 0) {
      p.mind.volley = 0;
      p.mind.shiftT = 0.8 + mindRand(p.mind) * 0.6;
      // Mostly on the same way round, so it works its way along rather than back and forth over one spot.
      if (mindRand(p.mind) < 0.25) p.mind.shiftSide = p.mind.shiftSide === 1 ? -1 : 1;
      // Divers often slip under on the way and come up somewhere new.
      if (p.def.dive && p.breath > 2.6 && mindRand(p.mind) < 0.55) p.mind.diveT = Math.min(p.mind.shiftT, p.breath - 0.8);
      p.mind.shiftCd = p.mind.shiftT + 3 + mindRand(p.mind) * 1.5;
    }
  }
  if (p.def.smoke && p.bombCd <= 0 && cpuWantsSmoke(m, p) && m.rng() < clamp(0.2 + specUrgeFly * 0.14, 0.06, 0.42)) bomb = true;
  if (p.def.ability === "aaturret" && p.specialCd <= 0 && p.aaShots <= 0 && m.rng() < clamp(0.08 + specUrgeFly * 0.06, 0.03, 0.18)) {
    special = queryPlayers(m, p.x, p.z, tune.aaRange * 0.85).some((o) => o.team !== p.team && o.out <= 0 && !cloaked(o) && (o.medium === "air" || flies(o.def)));
  }
  // Locked on to a flyer running a flag (and now and then to any), it lets the whole SALVO go.
  if (turretLocked(p) && (m.players[p.lockTarget].carrying >= 0 || (p.aaShots >= 2 && mindRand(p.mind) < 0.004))) special = true;
  const neuralClutchItem =
    useNet &&
    p.item !== null &&
    sk.itemSmart &&
    p.itemHeld >= 0.4 &&
    tOut[TOUT.ITEM_URGE] * netScale > 0.48 &&
    (((p.item === "shield" || p.item === "star") && p.hp <= p.maxHp * 0.55 && p.foe >= 0) ||
      (p.item === "turbo" && (p.goalTag === "retreat" || p.goalTag === "steal" || p.goalTag === "chase")) ||
      (p.item === "blast" && countEnemies(m, p, tune.blastRadius) > 0));
  const useItem =
    p.item !== null && (neuralClutchItem || (sk.itemSmart ? cpuWantsItem(m, p, d) : p.itemHeld > 2 + ((p.id % Math.max(1, m.players.length / 2)) % 5)));
  const plant = p.medic ? cpuWantsPlant(m, p) : cpuLift(m, p, sk);
  // Conquest defenders, tacticians, and pushers deploy mini rocket towers around owned or contested flags.
  const towerBias = p.mind.archetype === "tactician" ? 1.75 : p.mind.intent === "defend" ? 1.45 : 1;
  const towerChance = (p.conquestRole === "defender" ? 0.015 : 0.005) * towerBias;
  const tower =
    m.mode === "conquest" &&
    m.towers.length < 24 &&
    m.controlFlags.some((cf) => (cf.owner === p.team || cf.contested) && Math.hypot(cf.x - p.x, cf.z - p.z) < 28) &&
    // Last of the free checks: it asks the ground whether this is water, the dearest of them.
    canDeployTower(m, p) &&
    m.rng() < towerChance;
  let climb = flyer ? ((!run && p.def.weapon === "gatling" && sk.itemSmart && (!over || over.move === "strike") ? cpuGunClimb(m, p) : undefined) ?? cpuClimb(m, p, sk, run && quarry ? runAlt(p, quarry) : over?.alt)) : 0;
  const heli = isHeli(p.def);
  // A laser lock about to go off: out of the way, at the right moment, if it's quick enough to see it.
  if (cpuDodgesLaser(p, sk)) {
    if (p.def.ability === "flares" && p.specialCd <= 0) special = true;
    else if (heli) {
      climb = jink(p);
      p.climbWay = 0;
    } else if (flyer) rollCmd = mindRand(p.mind) < 0.5 ? -1 : 1;
    else p.dodgeJump = 0.15;
  }
  const room = !quarry || !huntsBomber(m, p, quarry, sk) || roomToLoop(p, WORLD_HALF_X, WORLD_HALF_Z);
  // (The Loop slot is the Big Rig Duck's horn.)
  const loop = horn || (flyer && !heli && (run ? run.over : room && ((quarry && over?.move === "on" && loopsBack(p, quarry)) || cpuLoop(m, p, sk))));
  // (On the ground that's COVER: off to a teammate's raised blade, it slides in like anyone else.)
  const roll = flyer && !heli ? rollCmd : coverW && !covered && !flyer && coverW.bladeOn && p.coverGoT <= 0 && d > 2.5 && d < tune.coverCall ? 1 : 0;
  // Fighting a person's bomber it stays near them, saving its boost for a dive under them or to catch them with a flag.
  const under = over?.move === "under";
  const near = !!over && !under && !!quarry && quarry.carrying < 0;
  const boost = flyer && !near && !(fire && p.gunMode === 1) && (run ? run.bolt : cpuBoost(m, p, sk, dx, dz, under));
  // A helicopter eases off in time to stop at its spot (it has a helicopter's momentum), rather than sailing past it.
  if (heli) throttle = Math.min(throttle, Math.sqrt(2 * tune.heliBrake * 0.7 * d) / Math.max(1, p.def.airSpeed));
  if (heli && !back && d < 3) {
    // A helicopter at its spot hovers there and swings round to face whom it's there for (a rival to shoot at, or the
    // teammate it's healing) with a sliver of a push that turns it without moving it, rather than chasing the spot
    // round in circles as it drifts past.
    const foe = p.foe >= 0 ? m.players[p.foe] : undefined;
    const pat = p.goalTag === "tend" && p.mind.patient >= 0 ? m.players[p.mind.patient] : undefined;
    const face = foe && foe.out <= 0 ? foe : pat && pat.out <= 0 ? pat : undefined;
    if (face) {
      const fx = face.x - p.x;
      const fz = face.z - p.z;
      const fl = Math.hypot(fx, fz);
      if (fl > 0.5) {
        dx = fx / fl;
        dz = fz / fl;
        throttle = HOVER_TURN;
      }
    }
  }
  // In a dogfight it sweeps round after its rival rather than spinning on the spot (see pilotTurn). Rolling or looping in
  // on a person's bomber it comes round as sharply as the stunt lets it, as you do.
  if (quarry && !back) {
    let h = Math.atan2(dx, dz);
    if (huntsBomber(m, p, quarry, sk)) h = clearOfEdge(p, h, Math.max(p.speed, p.def.airSpeed) / pilotRate(p, sk.tactics), WORLD_HALF_X, WORLD_HALF_Z);
    if (!over || (p.rollT <= 0 && p.loopT <= 0)) h = pilotTurn(p, h, sk.tactics, STEP);
    const l = Math.hypot(dx, dz) || 1;
    dx = Math.sin(h) * l;
    dz = Math.cos(h) * l;
  }
  // Sniping, the Night Bat flies straight on by itself, and its stick aims the gun.
  if (fire && p.def.weapon === "belly" && p.gunMode === 1) {
    [dx, dz, aimPitch] = cpuSideAim(m, p, sk);
    throttle = 1;
  }
  // Smart bot usage of Carrier Sprint-Burst & Clutch Flag Toss (enabled for all neural bots).
  const neuralOn = isTeamNeuralEnabled(p.team);
  const carrierSprint = neuralOn && p.carrying >= 0 && p.carrierSprintCd <= 0 && (p.pressed || p.hp <= 2 || d < 28);
  const home = p.carrying >= 0 ? nearestBase(m, p.team, p.x, p.z) : null;
  const homeDist = home ? Math.hypot(p.x - home.x, p.z - home.z) : 0;
  const flagToss =
    neuralOn &&
    p.carrying >= 0 &&
    p.hp <= 1 &&
    p.pressed &&
    home !== null &&
    homeDist > 16 &&
    m.players.some(
      (o) =>
        o.id !== p.id &&
        o.team === p.team &&
        o.out <= 0 &&
        o.carrying < 0 &&
        o.hp >= 2 &&
        Math.hypot(o.x - p.x, o.z - p.z) < 28 &&
        Math.hypot(o.x - home.x, o.z - home.z) < homeDist - 8,
    );
  // On the end of a grapple: mash the button, the sharper the quicker. A rival's spikes ahead: round them, or over them.
  if (held(p)) jump = Math.sin(m.time * (9 + sk.tactics * 15) + p.id) > 0;
  else if (m.spikes.length && !back) {
    const way = cpuMindsStrip(m, p, sk, dx, dz);
    if (way?.hop) jump = true;
    else if (way) [dx, dz] = [way.dx, way.dz];
  }
  // (Changing over or hidden, the Patrol Python keeps its wheels still.)
  if (lies && !dive) return { ...NO_INPUT, throwPressed: false, special, guard };
  if (back) {
    // Backing up: point where to go tail first; the animal turns to face the other way, toward the rival.
    return { dirX: dx * throttle, dirZ: dz * throttle, jump: jump && !dive, throwPressed, dive, guard, bomb, useItem, plant, fire, special, specialOne: own, tower, back, loop, aimPitch, carrierSprint, flagToss };
  }
  return { dirX: dx * throttle, dirZ: dz * throttle, jump: jump && !dive, throwPressed, dive, guard, bomb, useItem, plant, fire, special, specialOne: own, tower, climb, roll, loop, boost, aimPitch, carrierSprint, flagToss };
}

/**
 * The person a CPU plane is in a dogfight with: the rival plane it's after, close by, when that's where it's headed.
 * CPUs fighting each other fly as they always have, so matches between them come out the same, and so does any fight
 * with a helicopter in it: a plane that swept round one at a distance could hardly be hit by it.
 */
function duelWith(m: Match, p: Player): Player | undefined {
  const plane = (o: Player) => flies(o.def) && !isHeli(o.def);
  if (!plane(p) || p.foe < 0 || p.carrying >= 0) return undefined;
  const o = m.players[p.foe];
  if (!o || o.cpu || o.team === p.team || o.out > 0 || !plane(o)) return undefined;
  if (Math.hypot(o.x - p.x, o.z - p.z) > DOGFIGHT.duelRange) return undefined;
  // It noticed them on its way somewhere else (to a flag, say): it flies on there.
  return Math.hypot(p.goalX - o.x, p.goalZ - o.z) < 12 ? o : undefined;
}

/**
 * How CPU plane `p` flies with person `quarry` on its tail in a plane: it runs for it, letting them close in (see
 * runFrom), then breaks, the sharper ones with a loop `over` them onto their tail, and fights them for a while.
 */
function cpuRun(m: Match, p: Player, quarry: Player, sk: Skill): { dir: [number, number]; pace: number; bolt: boolean; over: boolean } | undefined {
  const mind = p.mind;
  const running = mind.runEnd > 0;
  if (!running && m.time < mind.runNext) return undefined;
  if (!tucksUnder(quarry, p) || p.carrying >= 0 || quarry.carrying >= 0 || !chasedBy(p, quarry, running)) {
    mind.runEnd = 0;
    return undefined;
  }
  if (!running) {
    mind.runEnd = m.time + (DOGFIGHT.runMax + (DOGFIGHT.runMin - DOGFIGHT.runMax) * sk.tactics) * (0.8 + 0.4 * mindRand(mind));
    mind.runDir = Math.atan2(p.x - quarry.x, p.z - quarry.z);
  }
  const hurt = p.damageLog[p.damageLog.length - 1];
  if (sk.tactics > DOGFIGHT.runSharp && hurt?.by === quarry.id && m.time - hurt.at < STEP * 2) mind.runEnd = Math.min(mind.runEnd, hurt.at + DOGFIGHT.hitBreak);
  const left = mind.runEnd - m.time;
  const d = Math.hypot(p.x - quarry.x, p.z - quarry.z);
  if (left <= 0 || d < DOGFIGHT.runNear) {
    mind.runEnd = 0;
    mind.runNext = m.time + DOGFIGHT.runRest;
    const over = p.loopCd <= 0 && p.stun <= 0 && p.rollT <= 0 && d < 12 && mindRand(mind) < sk.tactics;
    return over ? { dir: [Math.sin(p.heading), Math.cos(p.heading)], pace: 1, bolt: false, over } : undefined;
  }
  mind.runDir = runLine(p, mind.runDir, (x, z) => (Math.abs(x) > WORLD_HALF_X - 6 || Math.abs(z) > WORLD_HALF_Z - 6 ? undefined : !m.field.isWater(x, z)), STEP);
  const run = runFrom(p, quarry, mind.runDir, sk.tactics, m.time, left);
  return { ...run, bolt: run.bolt && p.stun <= 0 && !p.boostDry && p.boostFuel > 0.2, over: false };
}

/** The nearest person's bomber that CPU plane `p` could have in its sights any moment, whoever it's after (see huntsBomber). */
function bomberNear(m: Match, p: Player, sk: Skill): Player | undefined {
  if (!flies(p.def) || isHeli(p.def)) return undefined;
  let best: Player | undefined;
  let bestD: number = DOGFIGHT.duelRange;
  for (const o of m.players) {
    if (o.cpu || o.team === p.team || o.out > 0 || !huntsBomber(m, p, o, sk)) continue;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d >= bestD) continue;
    best = o;
    bestD = d;
  }
  return best;
}

/**
 * Whether CPU plane `p` fights `o` as a bomber: not from another bomber, and the Shark Carrier's little jets fight their
 * own way. The clumsiest pilots, and everyone on Easy, fight it as they would any plane.
 */
function huntsBomber(m: Match, p: Player, o: Player, sk: Skill): boolean {
  return m.difficulty !== "easy" && o.def.weapon === "belly" && p.def.weapon !== "belly" && p.craft <= 0 && sk.tactics > DOGFIGHT.witless;
}

/** What a CPU plane does about a person's bomber (see overBomber), and the height it wants to do it at. */
interface OverBomber {
  move: "strike" | "on" | "brake" | "under" | "circle";
  alt: number;
}

/**
 * How CPU plane `p` fights `quarry` in the Night Bat's bomber, if it has its wits about it. The bomber's belly gun points
 * down and level but never up, so it climbs over where that can point. With the gun off it, or in a roll or loop, it
 * turns in on the bomber to shoot (strike); once past, it flies on a way (on) before it loops back or comes round again;
 * and with the bomber close and coming after it, it brakes and lets them fly by (brake). With the gun on it, it circles
 * as in any dogfight, unless the bomber is too high over it to climb past: then it dives right under the bomber and comes
 * up behind (under).
 */
function overBomber(m: Match, p: Player, quarry: Player, sk: Skill): OverBomber | undefined {
  if (!huntsBomber(m, p, quarry, sk) || !hasWits(p.id, m.time, sk.tactics)) return undefined;
  const top = ceilingOf(p.def, tune.flyCeiling);
  const ground = m.field.surfaceAt(p.x, p.z);
  const stunt = p.rollT > 0 || p.loopT > 0;
  const under = !stunt && outclimbed(p, quarry, ground, top);
  const alt = clamp(under ? DOGFIGHT.under : overGun(p, quarry, ground), tune.flyHeight, top);
  const strike = p.loopT <= 0 && letsYouBy(p, quarry) && roomToLoop(p, WORLD_HALF_X, WORLD_HALF_Z) ? "brake" : "strike";
  if (stunt) return { move: strike, alt };
  if (bellyCovers(quarry, p)) return { move: under ? "under" : "circle", alt };
  return { move: justPast(p, quarry) ? "on" : strike, alt };
}

/** How far up (or down) the sniper barrel has to point to look at `t`'s chest, within how far it can tilt. */
function pitchTo(p: Player, t: Player): number {
  const bx = p.x + Math.sin(p.heading) * 0.6;
  const bz = p.z + Math.cos(p.heading) * 0.6;
  const up = Math.atan2(t.y + 0.9 - (p.y + 1.3), Math.hypot(t.x - bx, t.z - bz));
  return clamp(up, -tune.sniperPitchDown, tune.sniperPitchUp);
}

/**
 * The enemy a CPU Tank Turtle would snipe: the rival it's after if in range, else the nearest one in range not far off
 * its nose. Never while it's running a flag, out of the water, or when the rival is hidden in smoke.
 */
function cpuSnipeTarget(m: Match, p: Player): Player | undefined {
  if (p.carrying >= 0 || p.medium !== "land") return undefined;
  // Gathering for and going in on a Conquest point with its wave, it keeps with them rather than stopping to snipe.
  const brain = m.brains[p.team];
  if (m.mode === "conquest" && brain.pushCf !== undefined && brain.pushCf >= 0 && p.goalTag.endsWith(`_${brain.pushCf}`)) return undefined;
  const reach = tune.sniperRange * 0.55;
  const ok = (o: Player | undefined): o is Player =>
    !!o && o.team !== p.team && o.out <= 0 && !sheltered(o) && Math.hypot(o.x - p.x, o.z - p.z) < reach && !hidden(m, o);
  const foe = p.foe >= 0 ? m.players[p.foe] : undefined;
  if (ok(foe)) return foe;
  let best: Player | undefined;
  let bestD = Infinity;
  for (const o of queryPlayers(m, p.x, p.z, reach * 0.85)) {
    if (!ok(o)) continue;
    if (Math.abs(wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading)) > 1.3) continue;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

/** A CPU Tank Turtle lays smoke when something's locking on to it or a missile is coming for it. */
function cpuWantsSmoke(m: Match, p: Player): boolean {
  if (inSmoke(m, p)) return false;
  for (const o of m.players) if (o.team !== p.team && o.out <= 0 && o.lockTarget === p.id && o.lockT > 0.3) return true;
  for (const f of m.fires) {
    if (f.team === p.team || f.homing !== p.id) continue;
    if (Math.hypot(f.x - p.x, f.z - p.z) < 45) return true;
  }
  return false;
}

/**
 * Whether a CPU plane holds boost. Like a person it saves the meter for when speed counts: running a flag home,
 * running down an enemy carrier or getting to a dropped flag first, shaking a rival flyer off its tail, or in a `hurry` to
 * dive under a person's bomber (see overBomber). Not on an ordinary trip: it would leave its team behind when they go in
 * together. It boosts only pointed about where it's steering (no burning it in a turn), and starts only with a good part
 * of the meter; once going it holds on till the reason's gone or the meter's dry.
 */
function cpuBoost(m: Match, p: Player, sk: Skill, dx: number, dz: number, hurry = false): boolean {
  if (!canBoost(p.def) || p.stun > 0 || p.boostDry || p.loopT > 0 || sk.tactics < 0.1) return false;
  const lined = (dx !== 0 || dz !== 0) && Math.cos(wrapAngle(Math.atan2(dx, dz) - p.heading)) > 0.9;
  const gd = Math.hypot(p.goalX - p.x, p.goalZ - p.z);
  const foe = p.foe >= 0 ? m.players[p.foe] : undefined;
  let want = false;
  if (hurry || cpuTailed(m, p, 14)) want = true;
  else if (!lined) want = false;
  else if (p.carrying >= 0) want = gd > 8;
  else if (foe && foe.out <= 0 && foe.team !== p.team && foe.carrying >= 0) want = Math.hypot(foe.x - p.x, foe.z - p.z) > 12;
  else if (p.goalTag === "save") want = gd > 20;
  if (!want) return false;
  return p.boostOn || p.boostFuel >= tune.boostTime * (0.75 - 0.35 * Math.min(1, sk.tactics));
}

/** A rival flyer sitting on this flyer's tail: behind it, within `reach`, near its height and pointed at it. */
function cpuTailed(m: Match, p: Player, reach: number): boolean {
  let tail = false;
  m.spatial.forEachNear(m.players, p.x, p.z, reach + 1, (o) => {
    if (o.team === p.team || o.out > 0 || !flies(o.def) || unseen(p, o) || Math.abs(o.y - p.y) > 3) return;
    const rx = p.x - o.x;
    const rz = p.z - o.z;
    const d = Math.hypot(rx, rz);
    if (d > reach || d < 1) return;
    const behind = Math.cos(wrapAngle(Math.atan2(-rx, -rz) - p.heading)) < -0.6;
    const aimed = Math.cos(wrapAngle(Math.atan2(rx, rz) - o.heading)) > 0.8;
    if (behind && aimed) {
      tail = true;
      return false;
    }
  });
  return tail;
}

/**
 * Whether a CPU flyer loops: a rival flyer sitting on its tail, close and closing, firing or about to. Over the top it
 * pulls back, the chaser overshoots, and it comes out behind them; it then has a go at that chaser for a few seconds.
 */
function cpuLoop(m: Match, p: Player, sk: Skill): boolean {
  if (p.loopCd > 0 || p.rollT > 0 || p.stun > 0 || p.carrying >= 0 || sk.dodge < 0.2) return false;
  let tail = false;
  let chaser = -1;
  m.spatial.forEachNear(m.players, p.x, p.z, 12, (o) => {
    if (o.team === p.team || o.out > 0 || !flies(o.def) || unseen(p, o) || Math.abs(o.y - p.y) > 3) return;
    const rx = p.x - o.x;
    const rz = p.z - o.z;
    const d = Math.hypot(rx, rz);
    if (d > 11 || d < 1) return;
    // It's behind us, and pointed at us.
    const behind = Math.cos(wrapAngle(Math.atan2(-rx, -rz) - p.heading)) < -0.6;
    const aimed = Math.cos(wrapAngle(Math.atan2(rx, rz) - o.heading)) > 0.8;
    if (behind && aimed) {
      tail = true;
      chaser = o.id;
      return false;
    }
  });
  const go = tail && m.rng() < 0.04 * sk.dodge;
  if (go && p.mind.grudgeT < 6) {
    p.mind.grudgeId = chaser;
    p.mind.grudgeT = 6;
  }
  return go;
}

/**
 * The height a CPU flyer wants. It cruises high between jobs, out of reach of throws, and swoops down onto what it's
 * after on the ground (a flag, a rival, a teammate to heal): the dive gives it a burst of speed going in. A rival
 * flyer it fights at that one's height, a touch above so its gun (which shoots level and down) bears. A flag carrier
 * flies low, as it has to, and one in trouble with nothing in the air after it climbs out of reach.
 */
function cpuAlt(m: Match, p: Player, sk: Skill): number {
  const low = tune.flyHeight;
  if (p.carrying >= 0) return low;
  const high = p.def.highFlyer;
  const ceiling = ceilingOf(p.def, tune.flyCeiling);
  // Each flyer its own cruising height, so a team's flyers don't stack at one level.
  const cruise = (high ? high.cruise + 3 : 5.5) + ((p.id * 2.3) % 4) + sk.tactics * 1.5;
  const foe = p.foe >= 0 ? m.players[p.foe] : undefined;
  if (foe && foe.out <= 0 && foe.team !== p.team) {
    const fd = Math.hypot(foe.x - p.x, foe.z - p.z);
    if (flies(foe.def)) return clamp(foe.alt + (high ? 1.6 : 0.8), low, ceiling);
    // The bomber's guns point down: it works from up there rather than swooping in.
    if (high) return fd < 30 ? high.cruise + 1 : cruise;
    // A ground rival: hang back high, then swoop in to strafe it once close.
    return fd < 16 ? low : fd < 30 ? Math.min(cruise, 6) : cruise;
  }
  const g = p.goalTag;
  const gd = Math.hypot(p.goalX - p.x, p.goalZ - p.z);
  // Jobs done at the ground: pick up flags and items, heal, bomb, escort a carrier.
  const groundJob =
    g === "steal" || g === "bank" || g === "save" || g === "prize" || g === "revive" || g === "tend" || g === "escort" || g === "cap" || g.startsWith("cap_") || g === "bombrun" || g === "station";
  if (groundJob) return gd < 14 ? low : cruise;
  if (p.medic) return gd < 18 ? low + 1 : cruise;
  if ((g === "retreat" || g === "regroup") && p.hp <= 1) return ceiling;
  return cruise;
}

/** Climb or dive toward the height it wants (see cpuAlt), easing off as it gets there. */
function cpuClimb(m: Match, p: Player, sk: Skill, alt = cpuAlt(m, p, sk)): number {
  if (p.stun > 0) return 0;
  const gap = alt - p.alt;
  return Math.abs(gap) < 0.25 ? 0 : clamp(gap / 1.5, -1, 1);
}

/**
 * Whether a CPU diver is under water this frame. Like a person it commits: it ducks a shot it sees coming, or slips
 * under when shots are flying about or it's hurt in a fight, stays down a beat, then stays up long enough to look
 * round and throw before it goes under again. (Choosing afresh every frame had swimmers bob up and down about twice
 * a second.) A carrier stays under while its breath lasts and goes back down once it has caught its breath.
 */
function cpuDive(m: Match, p: Player, sk: Skill, shot: Firecracker | undefined, thought: boolean, may: boolean): boolean {
  const mind = p.mind;
  if (!may || !wet(m, p.x, p.z)) {
    mind.diveT = 0;
    return false;
  }
  if (p.carrying >= 0) return p.diving ? p.breath > 0.5 : p.breath > 3;
  if (mind.diveT > 0 && p.breath > 0.35) return true;
  if (p.diving) {
    // Coming up: it stays up a while to look round and throw.
    mind.diveT = 0;
    mind.upT = 0.9 + mindRand(mind) * 1.1;
    return false;
  }
  const hold = (lo: number, hi: number): boolean => {
    mind.diveT = Math.min(lo + mindRand(mind) * (hi - lo), Math.max(0, p.breath - 0.5));
    return mind.diveT > 0.3;
  };
  // A shot about to land: duck it, if it's seen in time, and come straight back up to answer it.
  if (shot && mindRand(mind) < clamp(sk.dodge + 0.25, 0.1, 0.95)) return hold(0.45, 0.85);
  if (!thought || mind.upT > 0 || p.breath < 2.5) return false;
  // Shots flying about, or hurt in a fight: the warier it is, the likelier it slips under for a while.
  const pressed = threatened(m, p) || (p.foe >= 0 && p.hp < p.maxHp);
  if (pressed && mindRand(mind) < 0.15 + (1 - mind.boldness) * 0.35) return hold(1.0, 2.0);
  return false;
}

/** How far off a teammate's raised blade a CPU sees it as somewhere to take cover, and how far out rivals count. */
const COVER_SEEK = 14;
const COVER_THREAT = 24;
/** Jobs (goal tags) a CPU won't drop to take cover unless it's already in a fight. */
const COVER_BUSY = /^(steal|bank|save|prize|cap|revive|unplant|humanPing|station|escort|wingman)/;
/** A rival out in front of `w`'s wall, close enough to be a threat to whoever's behind it. */
function rivalFacing(m: Match, w: Player): boolean {
  let found = false;
  m.spatial.forEachNear(m.players, w.x, w.z, COVER_THREAT, (o) => {
    if (o.team === w.team || o.out > 0) return;
    if (Math.abs(o.x - w.x) > COVER_THREAT || Math.abs(o.z - w.z) > COVER_THREAT) return;
    if (!coverFaces(w, o.x, o.y, o.z)) return;
    found = true;
    return false;
  });
  return found;
}

/**
 * How a CPU Mammoth looks after its team with its blade (see cpuTank): how near a teammate has to be for it to put the
 * wall up for them unasked (a CPU one, and a person, who it looks out for further off), how far out rivals count, how
 * long it holds between looks, the longest it does it for CPUs alone before getting on with its job, and the rest it
 * takes after that. With a person behind it, it stays as long as there's a fight on. Then how close the rivals are when
 * it slows from walking the wall in on them to edging it up.
 */
const TANK = { near: 9, nearPerson: 13, threat: 24, hold: 1.6, most: 3.4, rest: 6, closing: 10, creep: 0.45, edge: 0.16, stood: 3 };
/**
 * How long CPUs stay tucked in behind a blade before they're out and at it again, and how long till they'd go back: a
 * breather behind a computer's, but as long as it's any use behind a person's, who's counting on them. And how many at
 * once behind a computer's, so a fight between CPUs doesn't pile up on its dozers (people are never turned away).
 */
const COVER_STAY = 2.8;
const COVER_STAY_PERSON = 9;
const COVER_AGAIN = 6;
const COVER_CROWD = 1;

/** Which way the trouble is from `p` (a unit vector), and how far off the nearest of it: null with no rival about. */
function tankThreat(m: Match, p: Player): { x: number; z: number; d: number } | null {
  let sx = 0;
  let sz = 0;
  let all = 0;
  let near = Infinity;
  let nx = 0;
  let nz = 0;
  m.spatial.forEachNear(m.players, p.x, p.z, TANK.threat + 1, (o) => {
    // (One flying high over it is out of the wall's reach.)
    if (o.team === p.team || o.out > 0 || sheltered(o) || unseen(p, o) || o.y - p.y > 6) return;
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > TANK.threat || d < 0.1) return;
    const w = 1 / (5 + d);
    sx += (dx / d) * w;
    sz += (dz / d) * w;
    all += w;
    if (d < near) [near, nx, nz] = [d, dx / d, dz / d];
  });
  if (near === Infinity) return null;
  const l = Math.hypot(sx, sz);
  // Rivals all round it: it faces the nearest.
  return l < all * 0.4 ? { x: nx, z: nz, d: near } : { x: sx / l, z: sz / l, d: near };
}

/**
 * The teammate CPU Mammoth `p` would hold its wall up for, if any, a person before a CPU: one in behind it or on their
 * way there, or close by and in trouble.
 */
function tankWard(m: Match, p: Player): Player | null {
  let ward: Player | null = null;
  m.spatial.forEachNear(m.players, p.x, p.z, TANK.nearPerson + 1, (o) => {
    if (o === p || o.team !== p.team || o.out > 0 || flies(o.def) || o.def.blade || o.def.ship || sheltered(o)) return;
    if (ward && (!ward.cpu || o.cpu)) return;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    const trouble = o.cpu ? d < TANK.near && (o.pressed || (o.foe >= 0 && o.hp < o.maxHp)) : d < TANK.nearPerson && rivalWithin(m, o, TANK.threat);
    // (A CPU that merely happens to be behind it is no reason to raise it, only to keep it up.)
    if (trouble || ((p.bladeOn || !o.cpu) && takingCover(p, o))) ward = o;
  });
  return ward;
}

/**
 * A CPU Mammoth being the team's tank: whether it's holding its blade up for a teammate, and which way to face it. It
 * puts it up when one is behind it, making for it, or in trouble close by, and at once for a person who presses COVER.
 * It turns the wall to the rivals, walks it in on them while they're a way off, and holds it as long as there's
 * somebody to look after and a rival about. For CPUs alone it goes back to its job after a while.
 */
function cpuTank(m: Match, p: Player, sk: Skill, thought: boolean): { x: number; z: number; d: number } | null {
  p.tankRest = Math.max(0, p.tankRest - STEP);
  const mind = p.mind;
  const caller = p.tankCall >= 0 ? m.players[p.tankCall] : undefined;
  if (p.bladeBroken || p.bladeHp <= 0 || p.stun > 0 || p.carrying >= 0 || (p.tankT <= 0 && !thought)) {
    if (p.bladeBroken || p.carrying >= 0) {
      p.tankT = p.tankFor = 0;
      p.tankCall = -1;
    }
    return null;
  }
  const on = p.tankT > 0;
  if (on) {
    p.tankT = Math.max(0, p.tankT - STEP);
    // Stood at the water's edge with nowhere to walk it in, it has done its bit for the computers sooner.
    p.tankFor += Math.abs(p.speed) < 0.6 ? STEP * TANK.stood : STEP;
  }
  const threat = tankThreat(m, p);
  if (thought || p.tankT <= 0) {
    const called = !!caller && caller.out <= 0 && caller.team === p.team && Math.hypot(caller.x - p.x, caller.z - p.z) < tune.coverCall + 4;
    const ward = threat ? (called ? caller : tankWard(m, p)) : null;
    const person = !!ward && !ward.cpu;
    if (!ward) {
      // Nobody left to cover, or nothing to cover them from: down it comes when its time's up.
    } else if (on) {
      if (person || p.tankFor < TANK.most) p.tankT = Math.max(p.tankT, TANK.hold);
    } else if (person ? sk.tactics >= 0.1 : p.tankRest <= 0 && p.bladeHp >= 1 && threat!.d > 5 && mindRand(mind) < 0.25 + sk.tactics * 0.5) {
      p.tankT = TANK.hold;
      p.tankFor = 0;
    }
    // Somebody who called and has since gone off is no longer its charge.
    if (called && on && p.tankFor > 2.5 && !takingCover(p, caller)) p.tankCall = -1;
    else if (!called) p.tankCall = -1;
  }
  if (p.tankT <= 0) {
    if (on) {
      p.tankRest = TANK.rest;
      p.tankFor = 0;
      p.tankCall = -1;
    }
    return null;
  }
  return threat ?? { x: Math.sin(p.heading), z: Math.cos(p.heading), d: 0 };
}

/**
 * Where a CPU goes to take cover behind a teammate Mammoth's raised blade, or null to carry on with its job. It does
 * when one stands close by with rivals out in front of it and it's in a fight (or under fire) on foot, has no flag to
 * run, and there's room behind it. The sharper the bot, the likelier it thinks of it. Sets p.coverBy.
 */
function cpuCover(m: Match, p: Player, sk: Skill): [number, number] | null {
  const was = p.coverBy;
  p.coverBy = -1;
  if (!walls.length || p.carrying >= 0 || flies(p.def) || p.def.blade || sk.tactics < 0.1) return null;
  // Off on a job that can't wait (a flag to steal, save or bank, a point to take, a teammate to revive), it only
  // stops for cover when it's in a fight right there.
  if (p.foe < 0 && !p.pressed && COVER_BUSY.test(p.goalTag)) return null;
  let best: Player | null = null;
  let bestD = COVER_SEEK;
  for (const w of walls) {
    if (w.team !== p.team || w.out > 0 || !w.bladeOn) continue;
    const d = Math.hypot(w.x - p.x, w.z - p.z);
    if (d < bestD) {
      best = w;
      bestD = d;
    }
  }
  if (!best || !rivalFacing(m, best)) return null;
  // Not every bot thinks of it: each one's own lean, steadier for the sharper ones (no match dice spent).
  if (((p.id * 37 + best.id * 11) % 100) / 100 > 0.3 + sk.tactics * 0.6) return null;
  // It's had its breather there, and isn't due another yet.
  if (p.coverStay > (best.cpu ? COVER_STAY : COVER_STAY_PERSON)) {
    p.coverStay = 0;
    p.coverRest = COVER_AGAIN;
  }
  if (p.coverRest > 0) return null;
  // Room behind it? (Whoever's there already stays.)
  let taken = 0;
  for (const o of m.players) if (o !== p && takingCover(best, o)) taken++;
  if (taken >= COVER_SPOTS.length || (best.cpu && taken >= COVER_CROWD && was !== best.id)) return null;
  p.coverBy = best.id;
  const spot = COVER_SPOTS[Math.max(0, coverSpot(m, best, p))];
  return wallSpot(best, spot[0], spot[1]);
}

/**
 * A CPU Mech Frog's change button on land. It hops: running a flag home, backing off hurt, and with no rival about,
 * on a long way somewhere or keeping up with a teammate. It stands up to fight when one comes close (or there's a rival it's after).
 */
function cpuMorph(m: Match, p: Player, d: number, thought: boolean): boolean {
  if (!thought || p.morphT > 0 || p.stun > 0 || p.diveWasHeld) return false;
  const away = p.carrying >= 0 || p.goalTag === "retreat" || p.goalTag === "regroup";
  const near = countEnemies(m, p, p.leaping ? 9 : 13) > 0;
  const want = away || (!near && (d > 22 || p.goalTag === "wingman" || p.goalTag === "escort"));
  return want !== p.leaping;
}

/**
 * Whether a CPU Mech Frog holds its shield up: when a shot's coming at it, or walking in on a rival out of its sword's
 * reach while its bash recharges. Once up it keeps it up a moment (mind.diveT, as cpuBlade does).
 */
function cpuGuard(m: Match, p: Player, sk: Skill): boolean {
  const mind = p.mind;
  if (!p.def.leapForm || p.leaping || p.diving || p.bladeBroken || p.stun > 0 || p.carrying >= 0 || m.field.isWater(p.x, p.z)) return false;
  if (p.guardOn && mind.diveT > 0) return true;
  if (sk.tactics < 0.1) return false;
  for (const f of m.fires) {
    if (f.team === p.team || f.damage === 0) continue;
    const dx = p.x - f.x;
    const dz = p.z - f.z;
    if (Math.abs(dx) > 12 || Math.abs(dz) > 12) continue;
    // How near it passes, if it gets to it within the next half second.
    const v2 = f.vx * f.vx + f.vz * f.vz || 1;
    const at = (dx * f.vx + dz * f.vz) / v2;
    if (at < 0 || at > 0.5 || Math.hypot(dx - f.vx * at, dz - f.vz * at) > 1.6) continue;
    if (mindRand(mind) >= 0.08 + sk.dodge * 0.2) continue;
    mind.diveT = 0.5 + mindRand(mind) * 0.6;
    return true;
  }
  const o = p.foe >= 0 ? m.players[p.foe] : undefined;
  if (!o || o.out > 0 || p.specialCd <= 0.5) return false;
  const d = Math.hypot(o.x - p.x, o.z - p.z);
  if (d < tune.slashRange + 1 || d > 12 || mindRand(mind) >= 0.01) return false;
  mind.diveT = 0.7 + mindRand(mind) * 0.8;
  return true;
}

/**
 * Whether a CPU Mammoth holds its blade up: for a teammate it's looking after (see cpuTank), when shots are coming at its
 * wall (at it, or at teammates behind it), or carrying a flag with a rival in front.
 * Once up it keeps it up a moment (mind.diveT, which only divers use otherwise).
 */
function cpuBlade(m: Match, p: Player, sk: Skill): boolean {
  const mind = p.mind;
  if (p.bladeBroken || p.stun > 0) {
    mind.diveT = 0;
    return false;
  }
  // Looking after a teammate (see cpuTank).
  if (p.tankT > 0 && p.carrying < 0) return true;
  if (p.bladeOn && mind.diveT > 0) return true;
  if (sk.tactics < 0.1) return false;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  let incoming = false;
  for (const f of m.fires) {
    if (f.team === p.team || f.damage === 0 || f.bomb) continue;
    if (Math.abs(p.x - f.x) > 14 || Math.abs(p.z - f.z) > 14) continue;
    // Would it fly into the wall (at it, or at a teammate behind it) in the next half second?
    if (wallCross(p, f.x, f.z, f.x + f.vx * 0.5, f.z + f.vz * 0.5) < 0) continue;
    incoming = true;
    break;
  }
  if (incoming && mindRand(mind) < 0.35 + sk.dodge * 0.6) {
    mind.diveT = 0.6 + mindRand(mind) * 0.7;
    return true;
  }
  if (p.carrying >= 0 && p.foe >= 0) {
    const o = m.players[p.foe];
    if (o && o.out <= 0) {
      const dx = o.x - p.x;
      const dz = o.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 18 && d > 0.5 && (dx * fx + dz * fz) / d > 0.6 && mindRand(mind) < 0.1) {
        mind.diveT = 1 + mindRand(mind) * 1.2;
        return true;
      }
    }
  }
  return false;
}

/**
 * A CPU flyer's trigger finger. It opens up once an enemy lines up ahead and
 * keeps spraying while they stay roughly in front. Good CPUs let go before
 * the gun overheats and wait for it to cool a little; Easy ones hold on until
 * it locks up. While it's `early` it leaves a person's bomber be (a net or missile locking on has its own alarm).
 */
function cpuGun(m: Match, p: Player, sk: Skill, early = false): boolean {
  if (p.def.weapon === "net") {
    if (p.throwCd > 0) return (p.firing = false);
    // Hold to build lock-on just like a human pilot, then release once locked to launch the homing capture net.
    if (p.lockHoldT > 0) {
      if (p.lockTarget >= 0 && p.lockT >= tune.netLockTime) return (p.firing = false);
      return (p.firing = p.lockHoldT < tune.netLockTime + 1.4);
    }
    const t = netLockCandidate(m, p);
    if (!t || t.stun > 0) return (p.firing = false);
    const keen = t.carrying >= 0 ? 2.2 : t.hp <= 1 ? 1.5 : 1;
    p.firing = m.rng() < sk.throwRate * keen * m.aggro * 2.5;
    return p.firing;
  }
  if (p.def.weapon === "belly") return cpuBomberGun(m, p, sk);
  if (p.def.weapon === "gatling") return cpuGatling(m, p, sk, early);
  // A salvo once it has somebody ahead, held till they're gone or the load is spent.
  if (p.def.weapon === "rockets") {
    const aimed = p.rocketShots > 0 && p.stun <= 0 && rocketMark(m, p, sk);
    return (p.firing = aimed && (p.firing || m.rng() < sk.throwRate * m.aggro * 2.5));
  }
  if (p.overheat > 0 || (sk.itemSmart && p.heat > 0.8)) return (p.firing = false);
  if (sk.itemSmart && !p.firing && p.heat > 0.35) return false;
  let keen = 0;
  // The Jet Raven's minigun and Apache Parrot's dual MGs reach about twice as far as the Eagle's confetti gun.
  const mini = p.def.weapon === "minigun" || p.def.weapon === "dualmg";
  const range = mini ? 26 : 15;
  const below = mini ? clamp(p.alt + 1, 4, 12) : clamp(p.alt, 3, 8);
  m.spatial.forEachNear(m.players, p.x, p.z, range + 1, (o) => {
    if (o.team === p.team || o.stun > 0 || sheltered(o) || o.out > 0 || unseen(p, o)) return;
    if (Math.abs(o.x - p.x) > range || Math.abs(o.z - p.z) > range) return;
    const od = Math.hypot(o.x - p.x, o.z - p.z);
    if (od > range || od < 0.8 || o.y > p.y + 1.5 || o.y < p.y - below) return;
    if (early && !o.cpu && o.def.weapon === "belly") return;
    const [ax, az] = sk.leads ? gunLead(p, o, od) : [o.x, o.z];
    const off = Math.abs(wrapAngle(Math.atan2(ax - p.x, az - p.z) - p.heading));
    if (off > sk.aimTol * (p.firing ? 3 : 1.6)) return;
    keen = o.carrying >= 0 ? 2 : o.hp === 1 ? 1.4 : 1;
    return false;
  });
  if (keen === 0) return (p.firing = false);
  if (!p.firing) p.firing = m.rng() < sk.throwRate * keen * m.aggro * 2;
  return p.firing;
}

/** Where flyer `p` has to point its gun to hit `o`, `d` meters off, as they fly on. */
function gunLead(p: Player, o: Player, d: number): [number, number] {
  const t = d / (p.def.weapon === "dualmg" ? tune.dualMgSpeed + p.speed * 0.5 : p.def.weapon === "minigun" ? tune.minigunSpeed + p.speed : p.def.weapon === "gatling" ? STEALTH.gunSpeed + p.speed : tune.confettiSpeed);
  return [o.x + (Math.sin(o.heading) * o.speed + o.kx) * t, o.z + (Math.cos(o.heading) * o.speed + o.kz) * t];
}

/** A CPU Night Bat's trigger: on whichever gun it has out, it opens up once that gun has somebody, and stays on them. */
function cpuBomberGun(m: Match, p: Player, sk: Skill): boolean {
  if (p.gunMode === 0 && (p.overheat > 0 || (sk.itemSmart && p.heat > 0.8) || (sk.itemSmart && !p.firing && p.heat > 0.35))) return (p.firing = false);
  // Down to its last heart it doesn't start (or stay on) a straight, slow run for everyone to shoot at. Easy ones do.
  if (p.gunMode === 1 && p.hp <= 1 && sk.itemSmart) return (p.firing = false);
  const seen = p.gunMode === 1 ? cpuSnipes(m, p) !== undefined : bellyTarget(m, p) !== null;
  if (!seen) {
    // Mid count, it holds on a moment for them to come back into its sights.
    if (p.gunMode === 1 && p.firing && p.snipeN > 0 && mindRand(p.mind) > 0.03) return true;
    return (p.firing = false);
  }
  if (!p.firing) p.firing = m.rng() < sk.throwRate * m.aggro * 2;
  return p.firing;
}

/** Who a CPU Night Bat snipes at as it flies past: once in position whoever its gun is nearest to, else the nearest out to either side. */
function cpuSnipes(m: Match, p: Player): Player | undefined {
  if (p.scopeT <= 0) return snipeSights(m, p, 0)[0];
  let best: Player | undefined;
  let bestOff = Infinity;
  for (const o of snipeSights(m, p, snipeSide(p))) {
    const off = Math.abs(wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading - p.closeYaw));
    if (off >= bestOff) continue;
    bestOff = off;
    best = o;
  }
  return best;
}

/**
 * Where a CPU Night Bat points its sniping gun: at whoever it's sniping, led as they move, and off to one side at first
 * (it settles as it aims, and better ones are closer to begin with). With nobody there it holds where it is.
 */
function cpuSideAim(m: Match, p: Player, sk: Skill): [number, number, number] {
  const o = cpuSnipes(m, p);
  if (!o) return [Math.sin(p.heading + p.closeYaw), Math.cos(p.heading + p.closeYaw), p.aimPitch];
  const side = p.scopeT > 0 ? snipeSide(p) : wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading) < 0 ? -1 : 1;
  const [x, y, z] = snipeMount(p, p.heading, side);
  const t = sk.leads ? (Math.hypot(o.x - x, o.y + 0.9 - y, o.z - z) / tune.snipeSpeed) * p.mind.leadBias : 0;
  const ax = o.x + (o.sx + o.kx) * t - x;
  const az = o.z + (o.sz + o.kz) * t - z;
  const d = Math.max(3, Math.hypot(ax, az));
  const err = p.mind.aimErr * (0.4 + sk.aimTol * 3) * (0.35 + Math.exp(-p.scopeT / 0.9));
  const a = Math.atan2(ax, az) + Math.atan2(err, d);
  return [Math.sin(a), Math.cos(a), Math.atan2(o.y + 0.9 - y, d)];
}

/** Whether a CPU Night Bat changes guns: the turret for a rival close by or with a flag aboard, the sniping position as it crosses the map. */
function cpuSwapsGun(m: Match, p: Player, sk: Skill): boolean {
  if (p.specialCd > 0 || p.stun > 0) return false;
  const foe = p.foe >= 0 ? m.players[p.foe] : undefined;
  const d = foe && foe.out <= 0 ? Math.hypot(foe.x - p.x, foe.z - p.z) : 99;
  // Easy ones stay on the turret.
  const want = p.carrying >= 0 || sk.tactics <= 0.3 || d < 27 ? 0 : d > 34 ? 1 : p.gunMode;
  return want !== p.gunMode && mindRand(p.mind) < 0.05;
}

/** When a CPU Night Bat drops its nuke: on a crowd round where it would come down, or on anyone once it has waited. */
function cpuNuke(m: Match, p: Player): boolean {
  if (!nukeReady(m, p) || p.carrying >= 0) return false;
  const ahead = p.speed * (tune.nukeDropAt + 0.7);
  const x = p.x + Math.sin(p.heading) * ahead;
  const z = p.z + Math.cos(p.heading) * ahead;
  let n = 0;
  for (const o of m.players) if (o.team !== p.team && o.out <= 0 && !sheltered(o) && Math.hypot(o.x - x, o.z - z) < tune.nukeRadius * 0.8) n++;
  return (n >= 3 || (n >= 1 && m.time - p.multiT > 12)) && mindRand(p.mind) < 0.06;
}

/**
 * When a CPU flyer lets its bomb go. It lands a beat ahead, so the flyer
 * looks there. Easy CPUs drop it on the first enemy they pass; better ones
 * save it for a crowd, a thief, the guards on the flag they're after, or
 * once it has sat loaded a while.
 */
function cpuBomb(m: Match, p: Player, sk: Skill): boolean {
  if (p.bombCd > 0 || p.stun > 0) return false;
  if (p.def.special === "missiles") return cpuMissiles(m, p, sk);
  const lx = p.x + Math.sin(p.heading) * p.speed * 0.18;
  const lz = p.z + Math.cos(p.heading) * p.speed * 0.18;
  const surf = m.field.surfaceAt(lx, lz);
  const r = tune.bombRadius * 0.8;
  let n = 0;
  let thief = false;
  m.spatial.forEachNear(m.players, lx, lz, r + 1, (o) => {
    if (o.team === p.team || o.stun > 0 || sheltered(o) || o.out > 0 || Math.abs(o.y - surf) > 3) return;
    if (Math.abs(o.x - lx) > r || Math.abs(o.z - lz) > r || Math.hypot(o.x - lx, o.z - lz) > r) return;
    n++;
    if (o.carrying >= 0) thief = true;
  });
  if (n === 0) return false;
  if (!sk.itemSmart) return true;
  return n >= 2 || thief || p.goalTag === "bomb" || p.goalTag === "steal" || p.bombCd < -12;
}

/** When a CPU Apache Parrot fires a ground-attack missile: enemy or hostile Stryker ahead in its firing arc. */
function cpuGroundMissile(m: Match, p: Player, sk: Skill): boolean {
  if (p.bombCd > 0 || p.rocketShots <= 0 || p.stun > 0) return false;
  return rocketMark(m, p, sk);
}

/** Whether there's a rival on the ground (or a hostile Stryker) ahead of `p` where its rockets would go. */
function rocketMark(m: Match, p: Player, sk: Skill): boolean {
  if (m.stryker && m.stryker.active && m.stryker.team !== p.team) {
    const od = Math.hypot(m.stryker.x - p.x, m.stryker.z - p.z);
    if (od >= 5 && od <= 34 && Math.abs(wrapAngle(Math.atan2(m.stryker.x - p.x, m.stryker.z - p.z) - p.heading)) <= 0.36) return true;
  }
  let found = false;
  m.spatial.forEachNear(m.players, p.x, p.z, 34, (o) => {
    if (o.team === p.team || o.stun > 0 || sheltered(o) || o.out > 0 || o.y > p.y + 1.5 || unseen(p, o)) return;
    const od = Math.hypot(o.x - p.x, o.z - p.z);
    if (od < 5 || od > 34) return;
    if (Math.abs(wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading)) > (sk.itemSmart ? 0.32 : 0.42)) return;
    found = true;
    return false;
  });
  return found;
}

/**
 * When a CPU Glide Fish fires its missiles. Easy ones fire at the first enemy in range; better ones wait for a flag
 * carrier, a rival down to its last hit, or a few enemies at once, or fire once the volley has sat loaded a while.
 */
function cpuMissiles(m: Match, p: Player, sk: Skill): boolean {
  let n = 0;
  let prize = false;
  m.spatial.forEachNear(m.players, p.x, p.z, 33, (o) => {
    if (o.team === p.team || o.stun > 0 || sheltered(o) || o.out > 0 || unseen(p, o)) return;
    if (Math.abs(o.x - p.x) > 32 || Math.abs(o.z - p.z) > 32) return;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d > 32) return;
    if (Math.cos(wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading)) < 0.2) return;
    n++;
    if (o.carrying >= 0 || o.hp === 1) prize = true;
  });
  if (n === 0) return false;
  if (!sk.itemSmart) return true;
  return prize || n >= 2 || p.bombCd < -10;
}

/**
 * Whether a CPU Jet Raven holds its missile button. Like a person it holds it down on an enemy ahead, keeps them in
 * its sights until the missile locks, and lets go to fire. Better pilots save it for a flag carrier, a rival down to
 * its last hit or one in the air, or once it has sat loaded a while; easy ones fire at the first enemy they line up.
 * One that loses its target for long lets go anyway, and the missile flies off straight, unless it's working its way
 * `over` a person's bomber (see overBomber): it's turned away for much of that, so it holds on till it has its lock.
 * It holds on, too, right after a loop that has put it behind the person's plane it's fighting, but on Hard (see
 * DOGFIGHT.loopRest).
 */
function cpuJetMissile(m: Match, p: Player, sk: Skill, over = false): boolean {
  if (p.bombCd > 0) return false;
  if (p.lockHoldT > 0) {
    if (m.difficulty !== "hard" && p.loopCd > tune.loopCooldown - tune.loopTime - DOGFIGHT.loopRest) {
      const o = p.lockTarget >= 0 ? m.players[p.lockTarget] : lockCandidate(m, p);
      if (o && !o.cpu && p.foe === o.id && tucksUnder(p, o)) return true;
    }
    if (p.lockTarget >= 0 && p.lockT >= tune.jetLockTime) return false;
    return over || p.lockHoldT < 2.5 + sk.tactics;
  }
  const t = lockCandidate(m, p);
  if (!t) return false;
  if (sk.itemSmart && !(t.carrying >= 0 || t.hp <= 1 || flies(t.def) || p.bombCd < -8 || p.goalTag === "volley")) return false;
  return m.rng() < 0.08 + sk.tactics * 0.1;
}

/** The closest heading to (dx, dz) that keeps lava out of the next few meters. */
function avoidLava(m: Match, p: Player, dx: number, dz: number): [number, number] {
  const a = Math.atan2(dx, dz);
  for (const off of [0, 0.45, -0.45, 0.9, -0.9, 1.5, -1.5, 2.2, -2.2]) {
    const sx = Math.sin(a + off);
    const sz = Math.cos(a + off);
    if (!m.field.isLava(p.x + sx * 2.5, p.z + sz * 2.5) && !m.field.isLava(p.x + sx * 5, p.z + sz * 5)) return [sx, sz];
  }
  return [dx, dz];
}

/**
 * Smoothly bend a desired movement vector along a shoreline so land animals stay dry
 * and edge-holding swimmers stay in water without freezing with zero throttle.
 */
function steerAlongGround(
  m: Match,
  p: Player,
  dx: number,
  dz: number,
  stayWet: boolean,
): [number, number, boolean] {
  const stepDist = stayWet ? 2.6 : 2.8;
  const ok = (x: number, z: number) => (stayWet ? wet(m, x, z) : !m.field.isWater(x, z));
  if (ok(p.x + dx * stepDist, p.z + dz * stepDist)) return [dx, dz, true];
  const a = Math.atan2(dx, dz);
  const s = p.mind.flankSide >= 0 ? 1 : -1;
  const offsets = [0.55 * s, -0.55 * s, 1.15 * s, -1.15 * s, 1.85 * s, -1.85 * s, Math.PI];
  for (const off of offsets) {
    const sx = Math.sin(a + off);
    const sz = Math.cos(a + off);
    if (ok(p.x + sx * stepDist, p.z + sz * stepDist)) return [sx, sz, true];
  }
  return [dx, dz, false];
}

/** An enemy shot about to pass close by, if there is one. */
/**
 * The shots in flight, on a grid 10 m a cell, for `incoming`: built the first time a CPU asks in a step. While the
 * animals move, shots only stand still or get added at the end of the list (they fly and go in stepFires, after),
 * so the grid holds for the rest of the step, and shots added since are checked one by one.
 */
const fireGrid = new PointGrid();
const fireGridAt = { m: null as Match | null, tick: -1, fires: null as Firecracker[] | null, n: 0 };
const fireNear: number[] = [];

/** The first shot in the list (as a walk down it would find) closing on `p` within 10 m. */
function incoming(m: Match, p: Player): Firecracker | undefined {
  const fires = m.fires;
  if (fires.length < 24) return incomingFrom(fires, p, 0, fires.length);
  const at = fireGridAt;
  if (at.m !== m || at.tick !== stepTick || at.fires !== fires) {
    at.m = m;
    at.tick = stepTick;
    at.fires = fires;
    at.n = fires.length;
    fireGrid.build(fires, 0, 0, Math.max(m.field.halfX, m.field.halfZ) + 20, 10 + GRID_SPARE);
  }
  // Shots near p, in list order.
  fireGrid.near(p.x, p.z);
  const found = fireGrid.found;
  fireNear.length = 0;
  for (let k = 0; k < fireGrid.count; k++) fireNear.push(found[k]);
  if (fireNear.length > 1) fireNear.sort((a, b) => a - b);
  for (const i of fireNear) {
    const f = incomingFrom(fires, p, i, i + 1);
    if (f) return f;
  }
  return incomingFrom(fires, p, at.n, fires.length);
}

function incomingFrom(fires: readonly Firecracker[], p: Player, from: number, to: number): Firecracker | undefined {
  for (let i = from; i < to; i++) {
    const f = fires[i];
    if (f.team === p.team || f.damage === 0) continue;
    const rx = p.x - f.x;
    const rz = p.z - f.z;
    if (rx * rx + rz * rz > 100) continue;
    const v = Math.hypot(f.vx, f.vz);
    if (v < 1) continue;
    const closing = (rx * f.vx + rz * f.vz) / v;
    if (closing <= 0 || closing / v > 0.7) continue;
    if (Math.abs(rx * f.vz - rz * f.vx) / v < 1.8) return f;
  }
  return undefined;
}

/** Medics plant once they're out of their homeland and well clear of any other spawn point. */
function cpuWantsPlant(m: Match, p: Player): boolean {
  if (!canPlant(m, p) || landOf(p.z) === p.team) return false;
  const far = 30 * mapScale();
  const clear = (x: number, z: number) => Math.hypot(x - p.x, z - p.z) > far;
  return m.bases.every((b) => b.team !== p.team || clear(b.x, b.z)) && m.respawns.every((f) => f.team !== p.team || clear(f.x, f.z));
}

/** When a CPU fires its power up. Anything held too long gets used anyway. */
function cpuWantsItem(m: Match, p: Player, goalDist: number): boolean {
  if (p.itemHeld > 9) return true;
  if (p.itemHeld < 0.4) return false;
  const near = (r: number) => countEnemies(m, p, r);
  switch (p.item) {
    case "shield":
    case "star":
      return threatened(m, p) || (p.carrying >= 0 && near(16) > 0) || (p.item === "star" && near(10) > 1);
    case "turbo":
      return p.carrying >= 0 || goalDist > 40;
    case "triple":
    case "missile": {
      const t = missileTarget(m, p.team, p.x, p.z, p.heading);
      return !!t && Math.hypot(t.x - p.x, t.z - p.z) < (p.item === "missile" ? 35 : 15);
    }
    case "superjump": {
      // Leap channels and lakes on the way to the goal.
      const ahead = m.field.isWater(p.x + Math.sin(p.heading) * 6, p.z + Math.cos(p.heading) * 6);
      return p.onSurface && p.medium === "land" && ahead && p.def.cls !== "water" && !p.def.hover && !p.def.skims;
    }
    case "lightning": {
      if (near(tune.lightningRadius) > 1) return true;
      let carrierNear = false;
      m.spatial.forEachNear(m.players, p.x, p.z, tune.lightningRadius + 1, (o) => {
        if (o.team !== p.team && o.out <= 0 && o.carrying >= 0 && o.stun <= 0 && Math.hypot(o.x - p.x, o.z - p.z) < tune.lightningRadius) {
          carrierNear = true;
          return false;
        }
      });
      return carrierNear;
    }
    case "blast":
      return near(tune.blastRadius - 1) > 0;
    default:
      return false;
  }
}

function countEnemies(m: Match, p: Player, r: number): number {
  let n = 0;
  m.spatial.forEachNear(m.players, p.x, p.z, r + 1, (o) => {
    if (o.team === p.team || o.out > 0 || o.stun > 0 || sheltered(o) || unseen(p, o) || Math.abs(o.x - p.x) >= r || Math.abs(o.z - p.z) >= r) return;
    if (Math.hypot(o.x - p.x, o.z - p.z) < r) n++;
  });
  return n;
}

function threatened(m: Match, p: Player): boolean {
  return m.fires.some((f) => f.team !== p.team && f.damage !== 0 && Math.abs(f.x - p.x) < 7 && Math.abs(f.z - p.z) < 7 && Math.hypot(f.x - p.x, f.z - p.z) < 7);
}


/**
 * Team plans. Every second or so each team shares out jobs the way a real
 * team talks it over: someone runs down each thief, someone saves each
 * dropped flag, bodyguards go with each carrier, a few guard home while it
 * still has a flag to guard, and the rest raid (or hold the middle once
 * there are plenty of raiders). Who gets which job comes from what their
 * animal is good at (its style) and who's closest, so a wolf hunts, a
 * mammoth guards and a panther raids. Both teams plan with the same rules;
 * only their skill differs.
 */
export type Job = "raid" | "hunt" | "save" | "escort" | "guard" | "support";

/** How well each style suits each job, out of 10. */
const FIT: Record<Style, Record<Job, number>> = {
  raider: { raid: 10, hunt: 4, save: 5, escort: 5, guard: 1, support: 4 },
  hunter: { raid: 4, hunt: 10, save: 8, escort: 6, guard: 5, support: 7 },
  guardian: { raid: 2, hunt: 6, save: 8, escort: 9, guard: 10, support: 5 },
  bomber: { raid: 8, hunt: 7, save: 5, escort: 6, guard: 2, support: 8 },
  allrounder: { raid: 7, hunt: 7, save: 7, escort: 7, guard: 6, support: 7 },
  support: { raid: 3, hunt: 4, save: 7, escort: 10, guard: 5, support: 10 },
};

interface Slot {
  job: Job;
  target: number;
  x: number;
  z: number;
}

/** Trailing late means push (up to 1), leading late means hold (down to -1). */
function pushFor(m: Match, team: Team, sk: Skill): number {
  const enemy: Team = team === 0 ? 1 : 0;
  const own = m.mode === "hoard" ? m.points[team] : m.scores[team];
  const theirs = m.mode === "hoard" ? m.points[enemy] : m.scores[enemy];
  const gap = m.mode === "hoard" ? (theirs - own) / 150 : (theirs - own) / 2;
  const late = m.mode === "hoard" ? Math.max(own, theirs) / HOARD_TARGET : m.overtime ? 1 : 1 - Math.min(1, m.timeLeft / 90);
  return clamp(gap, -1, 1) * (0.4 + 0.6 * late) * sk.tactics;
}

/** Seconds between team plans: good teams talk it over more often. */
function planEvery(sk: Skill): number {
  return 0.6 + (3 - sk.coord) * 0.5;
}

/** Rethinks the team's plan when its time is up, or straight away (for teams that read the game) when someone scores. */
function rethink(m: Match, team: Team, sk: Skill): void {
  const b = m.brains[team];
  const enemy: Team = team === 0 ? 1 : 0;
  // A goal against makes a team that reads the game rethink at once.
  const conceded = m.scores[enemy] > b.seen[enemy];
  // A plan that just scored keeps going a while longer.
  if (m.scores[team] > b.seen[team] && sk.tactics > 0.3) b.until = Math.max(b.until, m.time + 20);
  if (m.time < b.until && !(conceded && sk.tactics > 0.3)) {
    b.seen = [m.scores[0], m.scores[1]];
    return;
  }
  const own = m.mode === "hoard" ? m.points[team] / 150 : m.scores[team];
  const theirs = m.mode === "hoard" ? m.points[enemy] / 150 : m.scores[enemy];
  const late = m.mode === "hoard" ? Math.max(m.points[0], m.points[1]) / HOARD_TARGET : m.overtime ? 1 : 1 - Math.min(1, m.timeLeft / 150);
  // Not what it's doing now or just did, and not what the other team is up to.
  const avoid = [b.plan, ...b.history.slice(-3), m.brains[enemy].plan];
  // Good teams read what the other side is up to and answer it; it takes a little while to see.
  const other = m.brains[enemy];
  const vs = m.rng() < sk.tactics && m.time - other.since > 8 ? other.plan : undefined;
  switchPlan(b, m.rng, pickPlan(m.rng, { behind: theirs - own, late, tactics: sk.tactics, vs }, avoid), m.time, m.scores);
}

/**
 * Pushes on a point in waves, as a team of people plays Conquest: the pushers sent for the frontline point (when it
 * isn't theirs) meet at a spot about 48 m short of it, on their own side, and go in together once most of them are
 * there, after 9 s at the longest, or at once when teammates are already fighting on the point. Once the wave is spent
 * (the point taken, or few of them left up there) the next one gathers.
 */
function conquestWave(m: Match, team: Team, front: ControlFlag | undefined, free: Player[]): void {
  const b = m.brains[team];
  if (!front || front.owner === team) {
    b.pushCf = -1;
    b.wave = "go";
    return;
  }
  const group = free.filter((p) => p.out <= 0 && p.jobTarget === front.id && p.conquestRole === "pusher");
  if (b.pushCf !== front.id) {
    b.pushCf = front.id;
    startGather(m, team, front);
    return;
  }
  if (b.wave === "gather") {
    const there = group.filter((p) => Math.hypot(p.x - b.stageX, p.z - b.stageZ) < 18).length;
    if (there >= Math.max(2, Math.ceil(group.length * 0.6)) || m.time - b.waveT > 9 || front.capCount[team] >= 2) {
      b.wave = "go";
      b.waveT = m.time;
      const caller = group.find((p) => Math.hypot(p.x - b.stageX, p.z - b.stageZ) < 18);
      if (caller && there >= 2) tryBotCallout(m, caller, "push", front.name, true, 1.4);
    }
  } else if (m.time - b.waveT > 12 && group.filter((p) => Math.hypot(p.x - front.x, p.z - front.z) < 40).length < 2) {
    startGather(m, team, front);
  }
}

/** A new wave on the point: where its pushers meet, 44-56 m short of it on the side their own ground is. */
function startGather(m: Match, team: Team, front: ControlFlag): void {
  const b = m.brains[team];
  b.wave = "gather";
  b.waveT = m.time;
  // From the nearest point of theirs, or home.
  let fx = m.bases.find((x) => x.team === team)?.x ?? 0;
  let fz = m.bases.find((x) => x.team === team)?.z ?? 0;
  let best = Infinity;
  for (const cf of m.controlFlags) {
    const d = Math.hypot(cf.x - front.x, cf.z - front.z);
    if (cf.owner === team && d < best) [best, fx, fz] = [d, cf.x, cf.z];
  }
  const d = Math.hypot(fx - front.x, fz - front.z) || 1;
  const ux = (fx - front.x) / d;
  const uz = (fz - front.z) / d;
  [b.stageX, b.stageZ] = [front.x + ux * 48, front.z + uz * 48];
  for (let k = 0; k < 6; k++) {
    const r = 44 + m.rng() * 12;
    const side = (m.rng() - 0.5) * 24;
    const x = front.x + ux * r + uz * side;
    const z = front.z + uz * r - ux * side;
    if (inWorld(x, z) && !isWater(m, x, z) && !isLava(m, x, z)) {
      [b.stageX, b.stageZ] = [x, z];
      break;
    }
  }
}

/** Where a wave of raiders meets before going in together: the far side of the middle, somewhere new each time. */
function stagePoint(m: Match, team: Team, lane: number): [number, number] {
  const flip = team === 0 ? 1 : -1;
  for (let i = 0; i < 4; i++) {
    const x = flip * (lane * 0.3 + (m.rng() - 0.5) * 0.4) * WORLD_HALF_X;
    const z = -flip * ZONE_EDGE * (0.35 + m.rng() * 0.35);
    if (!isWater(m, x, z) && !isLava(m, x, z) && inWorld(x, z)) return [x, z];
  }
  return [0, 0];
}

/** Waves and decoys: raiders hold in the middle until the wave is big enough, or the decoys have pulled the guards out. */
function stepWave(m: Match, team: Team, sk: Skill, raiders: Player[]): void {
  const b = m.brains[team];
  const plan = PLANS[b.plan];
  // Loose teams can't time a wave; they just go.
  if ((plan.wave <= 0 && plan.decoy <= 0) || sk.coord < 1 || !raiders.length) {
    b.wave = "go";
    return;
  }
  const s = mapScale();
  const enemy: Team = team === 0 ? 1 : 0;
  const prize = m.flags.find((f) => f.team === enemy && f.state !== "carried");
  if (b.wave === "gather") {
    if (b.waveT === m.time || (b.stageX === 0 && b.stageZ === 0)) [b.stageX, b.stageZ] = stagePoint(m, team, plan.lanes === "one" ? b.side : 0);
    const waiting = raiders.filter((p) => !p.decoy);
    const there = waiting.filter((p) => p.out <= 0 && Math.hypot(p.x - b.stageX, p.z - b.stageZ) < 14 * s).length;
    const decoysIn = !!prize && raiders.some((p) => p.decoy && p.out <= 0 && Math.hypot(p.x - prize.x, p.z - prize.z) < 30 * s);
    const ready = plan.decoy > 0 ? decoysIn : there >= Math.max(2, Math.ceil(waiting.length * plan.wave));
    if (ready || m.time - b.waveT > 7 || m.players.some((p) => p.team === team && p.carrying >= 0)) {
      b.wave = "go";
      b.waveT = m.time;
    }
  } else if (
    m.time - b.waveT > 8 &&
    !m.players.some((p) => p.team === team && p.carrying >= 0) &&
    // The wave is spent (everyone knocked out or back on our side): regroup for the next.
    !raiders.some((p) => p.out <= 0 && p.z * (team === 0 ? 1 : -1) < 0)
  ) {
    b.wave = "gather";
    b.waveT = m.time;
    [b.stageX, b.stageZ] = stagePoint(m, team, plan.lanes === "one" ? b.side : 0);
  }
}

function planTeam(m: Match, team: Team): void {
  const sk = m.skill[team];
  rethink(m, team, sk);
  const brain = m.brains[team];
  const plan = PLANS[brain.plan];
  const s = mapScale();
  const enemy: Team = team === 0 ? 1 : 0;
  const side = m.players.filter((p) => p.team === team);
  const n = side.length;
  const free = side.filter((p) => p.cpu && p.carrying < 0);
  const human = side.some((p) => !p.cpu && p.carrying < 0);
  const push = pushFor(m, team, sk);
  const slots: Slot[] = [];

  // Conquest & large Horde teams use fast O(N) role distribution so 128v128 and 500-enemy Horde stay instant.
  if (m.mode === "horde") {
    for (let i = 0; i < free.length; i++) {
      const p = free[i];
      p.job = team === 0 ? (i % 3 === 0 ? "guard" : "support") : "raid";
      p.jobTarget = team === 0 ? m.bases[0].id : -1;
    }
    return;
  }
  if (m.mode === "conquest") {
    // With a tide each team reads the zones from its own end, as its far flank lies across the channel. (Elsewhere both
    // read them in the one order, the south's.)
    const turned = !!m.field.tide && team === 1;
    const flags = turned ? zonesFrom(m, team) : m.controlFlags;
    const [ownHome, foeHome] = turned || team === 0 ? [flags[0], flags[2]] : [flags[2], flags[0]];
    const hand = turned ? -1 : 1;
    const owned = flags.filter((cf) => cf.owner === team);
    const threatenedOwned = owned.filter(
      (cf) => cf.contested || (team === 0 ? cf.progress < 0.88 : cf.progress > -0.88) || cf.capCount[enemy] > 0,
    );
    const needCap = flags.filter((cf) => cf.owner !== team);
    const rearEnemy = foeHome ?? needCap[needCap.length - 1] ?? flags[1] ?? flags[0];
    const homeFlag = ownHome ?? flags[0];
    const frontlineFlag =
      threatenedOwned[0] ??
      needCap.find((cf) => cf.id === 1) ??
      needCap[0] ??
      flags[1] ??
      flags[0];

    let defIdx = 0;
    let pushIdx = 0;
    let flankIdx = 0;

    for (let i = 0; i < free.length; i++) {
      const p = free[i];
      // Assign cohesive squad role (30% defenders, 40% pushers, 20% flankers, 10% medics)
      const mod10 = placeOf(m, p) % 10;
      const role: Player["conquestRole"] = p.medic
        ? "medic"
        : mod10 < 3 || (mod10 === 9 && owned.length >= 2)
          ? "defender"
          : mod10 < 7 || mod10 === 9
            ? "pusher"
            : "flanker";
      p.conquestRole = role;

      if (role === "defender") {
        p.job = "guard";
        if (threatenedOwned.length && defIdx % 2 === 0) {
          p.jobTarget = threatenedOwned[(defIdx >> 1) % threatenedOwned.length].id;
        } else if (owned.length) {
          p.jobTarget = owned[defIdx % owned.length].id;
        } else {
          p.jobTarget = homeFlag ? homeFlag.id : -1;
        }
        p.lane = ((defIdx % 3) - 1) * hand;
        defIdx++;
      } else if (role === "flanker") {
        p.job = "raid";
        // Flankers take the v1.1 flank points first (alternating sides), then swing around the outer
        // lanes to back-cap the enemy's rear or least-contested flag.
        const flankPts = flags.filter((cf) => cf.id >= 3 && cf.owner !== team);
        const backTarget = flankPts.length && flankIdx % 3 !== 2
          ? flankPts[flankIdx % flankPts.length]
          : rearEnemy && rearEnemy.owner !== team
            ? rearEnemy
            : needCap.length
              ? needCap[flankIdx % needCap.length]
              : rearEnemy;
        p.jobTarget = backTarget ? backTarget.id : -1;
        p.lane = flankIdx % 2 === 0 ? hand : -hand;
        flankIdx++;
      } else if (role === "medic") {
        p.job = "support";
        const medTarget = threatenedOwned[0] ?? frontlineFlag ?? owned[0];
        p.jobTarget = medTarget ? medTarget.id : -1;
        p.lane = ((i % 3) - 1) * hand;
      } else {
        // Frontline Pushers: split across all enemy/neutral flags along West, Center, and East lanes
        p.job = "raid";
        if (needCap.length) {
          // Bias ~60% to the frontline/center objective and ~40% across other unowned flags
          const pick =
            pushIdx % 5 < 3 && frontlineFlag && frontlineFlag.owner !== team
              ? frontlineFlag
              : needCap[pushIdx % needCap.length];
          p.jobTarget = pick.id;
        } else {
          // Every point held: push forward and patrol between Center and the enemy's home sector
          p.jobTarget = (pushIdx % 2 === 0 ? flags[1] : foeHome)?.id ?? 1;
        }
        // Keep groups of 3 pushers together in the same West/Center/East lane
        p.lane = ((Math.floor(pushIdx / 3) % 3) - 1) * hand;
        pushIdx++;
      }
    }
    conquestWave(m, team, frontlineFlag, free);
    return;
  }

  // Thieves with our flags, closest to scoring first: bots drop everything to chase them down!
  const thieves = m.players.filter((o) => o.team === enemy && o.out <= 0 && o.carrying >= 0 && m.flags[o.carrying]?.team === team);
  const toHome = (o: Player) => {
    const b = nearestBase(m, enemy, o.x, o.z);
    return Math.hypot(b.x - o.x, b.z - o.z);
  };
  thieves.sort((a, b) => toHome(a) - toHome(b));
  for (const o of thieves) {
    const urgent = toHome(o) < 50 * s;
    const k = Math.max(1, (n <= 3 ? 1 : urgent ? 2 + (sk.coord >= 2 ? 1 : 0) : 2) + (n > 4 ? plan.hunters : 0));
    for (let i = 0; i < k; i++) slots.push({ job: "hunt", target: o.id, x: o.x, z: o.z });
    const home = m.bases[team];
    brain.threatX = brain.threatX * 0.97 + clamp(o.x - home.x, -20 * s, 20 * s) * 0.03;
  }
  // Our dropped flags: someone runs over and touches them home.
  for (const f of m.flags) if (f.state === "dropped" && f.team === team) slots.push({ job: "save", target: f.id, x: f.x, z: f.z });
  // Our flag carriers get dedicated defenders/escorts.
  const carriers = side.filter((p) => p.out <= 0 && p.carrying >= 0);
  const escorts = (n <= 4 ? 1 : 2) + plan.escorts;
  for (const c of carriers) for (let i = 0; i < escorts; i++) slots.push({ job: "escort", target: c.id, x: c.x, z: c.z });
  // Guards, only for bases with a flag at home to guard.
  const held = m.bases.filter((b) => b.team === team && m.flags.some((f) => f.state === "home" && f.base === b.id));
  if (held.length && n > 2) {
    const g = Math.max(1, Math.round(n * plan.guard * (1 - 0.6 * push) * (m.mode === "hoard" ? 1.4 : 1)));
    for (let i = 0; i < g; i++) {
      const b = held[i % held.length];
      slots.push({ job: "guard", target: b.id, x: b.x, z: b.z });
    }
  }
  const prize = m.flags.find((f) => f.team === enemy && f.state !== "carried");
  const rest = free.length - slots.length;
  if (prize) {
    const cap = Math.max(2, Math.ceil(n * plan.raid)) - (human ? 1 : 0);
    for (let i = 0; i < Math.min(rest, cap); i++) slots.push({ job: "raid", target: -1, x: prize.x, z: prize.z });
  } else if (carriers.length) {
    for (let i = 0; i < Math.min(rest, 2 + plan.escorts); i++) slots.push({ job: "escort", target: carriers[0].id, x: carriers[0].x, z: carriers[0].z });
  }
  while (slots.length < free.length) slots.push({ job: "support", target: -1, x: 0, z: 0 });

  const swimmers = free.some((p) => wetBias(m, p) > 0);
  const wetSlot = slots.map((slot) => swimmers && slot.job !== "support" && !!waterNear(m, slot.x, slot.z, 14 * s));
  const taken = new Set<Player>();
  slots.forEach((slot, si) => {
    const urgency = slot.job === "hunt" || slot.job === "save" ? 2.5 : slot.job === "escort" ? 1.5 : slot.job === "support" ? 0 : 0.6;
    let best: Player | undefined;
    let bestFit = -Infinity;
    for (const p of free) {
      if (taken.has(p)) continue;
      let fit = FIT[p.def.style][slot.job] - urgency * (Math.hypot(p.x - slot.x, p.z - slot.z) / (10 * s));
      if (p.job === slot.job && p.jobTarget === slot.target) fit += 3;
      if (p.medic && slot.job === "guard") fit -= 6;
      if (p.out > 0) fit -= 4;
      // Swimmers take the jobs out by the water and hold the channels; flyers ride shotgun over a carrier.
      const wb = wetBias(m, p);
      if (wb > 0) fit += slot.job === "support" ? 4 * wb : wetSlot[si] ? 1 : -7 * wb;
      if (flies(p.def) && slot.job === "escort") fit += 2;
      // Loose teams don't share out jobs so well.
      fit += m.rng() * (3 - sk.coord) * 2;
      if (fit > bestFit) {
        bestFit = fit;
        best = p;
      }
    }
    if (!best) return;
    taken.add(best);
    best.job = slot.job;
    best.jobTarget = slot.target;
  });

  // Lanes: raiders come in the way the plan says, the middle fans out, guards round the ring.
  const flip = team === 0 ? 1 : -1;
  const byX = (job: Job) => free.filter((p) => p.job === job).sort((a, b) => a.x * flip - b.x * flip || a.id - b.id);
  const raiders = byX("raid");
  const decoys = plan.decoy > 0 ? Math.max(1, Math.round(raiders.length * plan.decoy)) : 0;
  // Decoys: the raiders nearest the enemy flag go in first, down the other side.
  const order = prize ? [...raiders].sort((a, b) => Math.hypot(a.x - prize.x, a.z - prize.z) - Math.hypot(b.x - prize.x, b.z - prize.z)) : raiders;
  for (const p of free) p.decoy = false;
  order.slice(0, decoys).forEach((p) => (p.decoy = raiders.length > 1));
  raiders.forEach((p, i) => {
    const k = raiders.length;
    if (p.decoy) p.lane = -brain.side;
    else if (plan.lanes === "one") p.lane = brain.side;
    else if (plan.lanes === "both") p.lane = i < k / 2 ? -1 : 1;
    else p.lane = k === 1 ? 0 : Math.round(-1 + (2 * i) / (k - 1));
  });
  const mids = byX("support");
  mids.forEach((p, i) => (p.lane = mids.length === 1 ? 0 : Math.round(-1 + (2 * i) / (mids.length - 1))));
  for (const b of held) {
    const guards = free.filter((p) => p.job === "guard" && p.jobTarget === b.id).sort((a, c) => a.id - c.id);
    guards.forEach((p, i) => (p.lane = i / guards.length));
  }
  for (const c of carriers) {
    free.filter((p) => p.job === "escort" && p.jobTarget === c.id).forEach((p, i) => (p.lane = i));
  }
  stepWave(m, team, sk, raiders);
}

/** Where a hunter heads to cut a thief off: the first spot on their run home it can reach first. */
function intercept(m: Match, p: Player, o: Player, sk: Skill): [number, number] {
  const s = mapScale();
  if (sk.tactics <= 0 || Math.hypot(o.x - p.x, o.z - p.z) < 9) return lead(o);
  const home = nearestBase(m, o.team, o.x, o.z);
  const hx = home.x - o.x;
  const hz = home.z - o.z;
  const len = Math.hypot(hx, hz) || 1;
  const ov = Math.max(4, speedFor(m, o));
  const pv = Math.max(4, speedFor(m, p) * sk.pace);
  for (let t = 0.1; t <= 1.001; t += 0.1) {
    const x = o.x + hx * t;
    const z = o.z + hz * t;
    if (Math.hypot(x - p.x, z - p.z) / pv <= (len * t) / ov) return [x, z];
  }
  // Too far behind to get ahead: block the mouth of their base, swaying side to side.
  const sway = Math.sin(m.time * 1.3 + p.id) * 3 * s;
  return [home.x - (hx / len) * 7 * s + (hz / len) * sway, home.z - (hz / len) * 7 * s - (hx / len) * sway];
}

/** A bodyguard stands between its carrier and the nearest chaser, or runs just ahead. */
function escortSpot(m: Match, p: Player, c: Player): [number, number] {
  const home = nearestBase(m, c.team, c.x, c.z);
  const hx = home.x - c.x;
  const hz = home.z - c.z;
  const len = Math.hypot(hx, hz) || 1;
  const threats = m.players
    .filter((o) => o.team !== c.team && o.stun <= 0 && o.out <= 0 && Math.hypot(o.x - c.x, o.z - c.z) < 22)
    .sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
  const t = threats[p.lane] ?? threats[0];
  if (t) return [c.x + (t.x - c.x) * 0.5, c.z + (t.z - c.z) * 0.5];
  const side = p.lane % 2 === 0 ? 1 : -1;
  return [c.x + (hx / len) * 7 + (hz / len) * 3 * side, c.z + (hz / len) * 7 - (hx / len) * 3 * side];
}

/** Counts calls to step(), so answers worked out once in a step (see pointsNow) are never used in another. */
let stepTick = 0;
const pointsCache = new WeakMap<Match, { tick: number; quiet: Int8Array; threat: Float64Array; known: Uint8Array }>();

/** This step's answers about Conquest points, worked out once whichever bot asks first: they're the same for all. */
function pointsNow(m: Match): { quiet: Int8Array; threat: Float64Array; known: Uint8Array } {
  const n = m.controlFlags.length * 2;
  let c = pointsCache.get(m);
  if (!c || c.quiet.length !== n) {
    c = { tick: stepTick, quiet: new Int8Array(n), threat: new Float64Array(n * 2), known: new Uint8Array(n) };
    pointsCache.set(m, c);
  } else if (c.tick !== stepTick) {
    c.tick = stepTick;
    c.quiet.fill(0);
    c.known.fill(0);
  }
  return c;
}

/** Whether `team` holds point `cf` with no rival near enough to threaten it. */
function quietPoint(m: Match, team: Team, cf: ControlFlag): boolean {
  if (cf.owner !== team || cf.contested || cf.capCount[team === 0 ? 1 : 0] > 0) return false;
  const c = pointsNow(m);
  const k = cf.id * 2 + team;
  if (!c.quiet[k]) c.quiet[k] = countNear(m, team === 0 ? 1 : 0, cf.x, cf.z, cf.capRadius + 25) === 0 ? 1 : 2;
  return c.quiet[k] === 1;
}

/**
 * How many of p's teammates already hold point `cf` as defenders ahead of p: all of them while p is still on its way,
 * and once p is there too, those with a lower id (so it's settled which stay).
 */
function holdersAhead(m: Match, p: Player, cf: ControlFlag): number {
  const r = cf.capRadius + 10;
  const there = Math.hypot(p.x - cf.x, p.z - cf.z) < r;
  let n = 0;
  for (const o of queryPlayers(m, cf.x, cf.z, r)) {
    if (o === p || o.team !== p.team || o.out > 0 || o.conquestRole !== "defender" || (there && o.id > p.id)) continue;
    if (Math.hypot(o.x - cf.x, o.z - cf.z) < r) n++;
  }
  return n;
}

/** The nearest point p's team doesn't hold, or holds but is under attack: where the fight is. */
function conquestFront(m: Match, p: Player): ControlFlag | undefined {
  let best: ControlFlag | undefined;
  let bestD = Infinity;
  for (const cf of m.controlFlags) {
    if (quietPoint(m, p.team, cf) || !forRide(m, p, cf)) continue;
    const d = Math.hypot(cf.x - p.x, cf.z - p.z);
    if (d < bestD) [best, bestD] = [cf, d];
  }
  return best;
}

/**
 * The way trouble comes at point `cf` from, for `team` holding or taking it: the nearest rival close by, else the
 * nearest point the team doesn't hold, else the rivals' home.
 */
function pointThreat(m: Match, team: Team, cf: ControlFlag): [number, number] {
  const c = pointsNow(m);
  const k = cf.id * 2 + team;
  if (!c.known[k]) {
    [c.threat[k * 2], c.threat[k * 2 + 1]] = pointThreatNow(m, team, cf);
    c.known[k] = 1;
  }
  return [c.threat[k * 2], c.threat[k * 2 + 1]];
}

function pointThreatNow(m: Match, team: Team, cf: ControlFlag): [number, number] {
  let tx = 0;
  let tz = 0;
  let best = 50;
  for (const o of queryPlayers(m, cf.x, cf.z, 50)) {
    if (o.team === team || o.out > 0) continue;
    const d = Math.hypot(o.x - cf.x, o.z - cf.z);
    if (d < best) [best, tx, tz] = [d, o.x - cf.x, o.z - cf.z];
  }
  if (tx || tz) return [tx, tz];
  best = Infinity;
  for (const c of m.controlFlags) {
    if (c === cf || c.owner === team) continue;
    const d = Math.hypot(c.x - cf.x, c.z - cf.z);
    if (d < best) [best, tx, tz] = [d, c.x - cf.x, c.z - cf.z];
  }
  if (tx || tz) return [tx, tz];
  const home = m.bases.find((b) => b.team !== team);
  return home ? [home.x - cf.x, home.z - cf.z] : [0, 0];
}

/**
 * A guard's spot in front of its base: out towards where thieves have been coming from (or the one it can see coming),
 * each guard on its own spot. Each team stands its guards a little differently.
 */
function guardPost(m: Match, p: Player, b: Base, enemies: Player[]): PostSpec {
  const s = mapScale();
  const brain = m.brains[b.team];
  const flip = b.team === 0 ? 1 : -1;
  // Shifted towards where thieves come from; turned round the middle for the north team, so both sides stand alike.
  const cx = b.x + brain.threatX * 0.5;
  const cz = b.z - flip * 5 * s;
  const r = 9 * s * PLANS[brain.plan].ring;
  let tx = brain.threatX;
  let tz = -flip * 25 * s;
  const coming = nearest(b, enemies, 45 * s);
  if (coming) [tx, tz] = [coming.x - b.x, coming.z - b.z];
  return { key: "guard", cx, cz, rMin: r * 0.3, rMax: r * 1.05, tx, tz, hold: [5, 10] };
}

/** The middle: each on its own lane, sweeping forward and back to the team's own rhythm; pushier plans sit further up. */
function sweepSpot(m: Match, p: Player): [number, number] {
  const brain = m.brains[p.team];
  const flip = p.team === 0 ? 1 : -1;
  // Each animal a little off its lane's line, so several on one lane don't stand on one spot; flyers sit further up,
  // guardians further back.
  const x = clamp(p.lane + Math.sin(p.weave) * 0.4, -1.3, 1.3) * WORLD_HALF_X * 0.35;
  const depth = flies(p.def) ? 0.12 : p.def.style === "guardian" ? -0.08 : Math.cos(p.weave) * 0.06;
  const up = 0.15 + depth + 0.2 * (PLANS[brain.plan].press - 0.5);
  const z = (-up + Math.sin(m.time * brain.sweepRate + brain.sweepPhase + p.lane * 1.7) * brain.sweepReach) * ZONE_EDGE;
  return [flip * x, flip * z];
}

/**
 * A swimmer's spot in the middle: out in the water by a crossing, where raiders come over the bridges (or, with no
 * bridges, the channel nearest its lane), drifting along the channel to the team's rhythm. Pushier plans hold the far
 * channel, the rest their own side's. Null when there's no water near.
 */
function channelSpot(m: Match, p: Player): [number, number] | null {
  const s = mapScale();
  const brain = m.brains[p.team];
  const flip = p.team === 0 ? 1 : -1;
  const far = PLANS[brain.plan].press > 0.6 && p.lane !== 0;
  const z = flip * ZONE_EDGE * (far ? -1 : 1);
  let x = p.lane * WORLD_HALF_X * 0.35 * flip;
  if (BRIDGES.length) x = BRIDGES.reduce((b, c) => (Math.abs(c - x) < Math.abs(b - x) ? c : b), BRIDGES[0]);
  const drift = Math.sin(m.time * brain.sweepRate + brain.sweepPhase + p.weave) * 7 * s;
  return waterNear(m, x + drift, z, 30 * s);
}

/** Raiders on a side lane swing out wide and come at the flag from their flank, each run a little differently. */
function raidSpot(m: Match, p: Player, f: Flag): [number, number] {
  const s = mapScale();
  if (Math.hypot(f.x - p.x, f.z - p.z) < 24 * s) return [f.x, f.z];
  const flip = p.team === 0 ? 1 : -1;
  const x = f.x + flip * (p.lane * 14 + p.approach * 5) * s;
  const z = f.z + flip * 12 * s;
  if (p.def.cls !== "air" && (isWater(m, x, z) || isLava(m, x, z) || !inWorld(x, z))) return [f.x, f.z];
  return [x, z];
}

/** The nearest open water to (x, z) within r meters, or null (delegates to immutable TerrainField). */
function waterNear(m: Match, x: number, z: number, r: number): [number, number] | null {
  return m.field.waterNear(x, z, r);
}

/** Swimmable water here (not lava), to the nearest grid cell (delegates to immutable TerrainField). */
function wet(m: Match, x: number, z: number): boolean {
  return m.field.wet(x, z);
}

/**
 * How much this animal wants to fight from the water, 0 to 1: none for land animals and flyers, and on worlds without
 * water; the swimmers that crawl on land (shark, penguin, croc) most, the quicker on land (goldfish) a bit less.
 */
function wetBias(m: Match, p: Player): number {
  // A swordsman has nothing to throw from the water.
  if (p.def.cls !== "water" || p.def.weapon === "sword" || m.world.liquid !== "water" || m.world.ground === "land") return 0;
  return clamp(0.5 + (p.def.waterSpeed / p.def.landSpeed - 1), 0.5, 1);
}

/**
 * Where to fight `o` from: ringed round them at throwing range, each CPU from its own side, so a team spreads round a
 * rival instead of piling onto it. Close enough already, it just faces them (cpuInput slows it to aim).
 */
function standoff(p: Player, o: Player, range: number): [number, number] {
  if (p.def.weapon === "sword") return lead(o);
  const pref = botStandoffRange(p.mind, range);
  const d = Math.hypot(o.x - p.x, o.z - p.z);
  if (d < pref + 4) return lead(o);
  const flank = p.mind.strafeBias * 0.68 + Math.sin(p.weave + p.mind.wanderAngle) * 0.25;
  const a = Math.atan2(p.x - o.x, p.z - o.z) + flank;
  return [o.x + Math.sin(a) * pref, o.z + Math.cos(a) * pref];
}

/**
 * Multi-band anti-crowding steering:
 * - Band 1 (close personal space): crisp radial push away from shoulder-to-shoulder allies.
 * - Band 2 (tactical spread): gentle radial + flank-tangent fan-out so approaching groups
 *   naturally form wide Battlefield skirmish arcs instead of stacking down one narrow line.
 */
const ELBOW = 4.8;
const ELBOW_AIR = 7.4;
const SPREAD_R = 10.5;
const SPREAD_AIR = 13.5;
function elbowRoom(m: Match, p: Player): void {
  let ax = 0;
  let az = 0;
  const air = flies(p.def);
  const rInner = air ? ELBOW_AIR : ELBOW;
  const rOuter = air ? SPREAD_AIR : SPREAD_R;
  const rOuter2 = rOuter * rOuter;
  const side = p.mind.flankSide;
  const fwdX = Math.sin(p.heading);
  const fwdZ = Math.cos(p.heading);
  let closeAllies = 0;
  m.spatial.forEachNear(m.players, p.x, p.z, rOuter + 1, (t) => {
    if (t === p || t.team !== p.team || t.out > 0 || flies(t.def) !== air) return;
    const rx = p.x - t.x;
    const rz = p.z - t.z;
    const d2 = rx * rx + rz * rz;
    if (d2 > rOuter2 || d2 < 1e-4) return;
    const d = Math.sqrt(d2);
    closeAllies++;
    if (d < rInner) {
      const k = ((rInner - d) / rInner) * 1.05 / d;
      ax += rx * k;
      az += rz * k;
    } else if (!(m.mode === "conquest" && m.time < 8)) {
      const w = ((rOuter - d) / (rOuter - rInner)) * 0.3 / d;
      // Fan out laterally into a wide skirmish line without shoving trailing allies backward at spawn
      let ox = rx * w - rz * w * 0.38 * side;
      let oz = rz * w + rx * w * 0.38 * side;
      const back = ox * fwdX + oz * fwdZ;
      if (back < 0) {
        ox -= fwdX * back;
        oz -= fwdZ * back;
      }
      ax += ox;
      az += oz;
    }
  });
  const scale = closeAllies >= 3 ? 1.12 : 1;
  p.sepX = clamp(ax * scale, -1, 1);
  p.sepZ = clamp(az * scale, -1, 1);
}

/** Can this animal pass here (on foot, swimming or flying)? */
function passable(m: Match, p: Player, x: number, z: number): boolean {
  if (!inWorld(x, z)) return false;
  if (p.def.cls === "air") return true;
  return !isLava(m, x, z) && (!shunsWater(p.def) || !isWater(m, x, z));
}

/** A spot this animal can stand on, pulled in towards (x0, z0) until it's passable; null if none. */
function landing(m: Match, p: Player, x0: number, z0: number, x: number, z: number): [number, number] | null {
  for (let k = 1; k >= 0.2; k *= 0.6) {
    const tx = x0 + (x - x0) * k;
    const tz = z0 + (z - z0) * k;
    if (passable(m, p, tx, tz)) return [tx, tz];
  }
  return null;
}

/**
 * Each run (a raid, or a flag carried home) takes its own way. A raid goes
 * through up to two turning points: one in the middle of the island, picked
 * fresh every run so it crosses by either bridge, and one in front of the
 * enemy base, out on its lane (all down one side for a flank, both sides for
 * a split), so it comes at the flag from somewhere new. Carriers bend off the
 * straight line home, away from the enemies when they can read the game.
 */
function planRun(m: Match, p: Player, gx: number, gz: number, sk: Skill): void {
  const s = mapScale();
  const brain = m.brains[p.team];
  const plan = PLANS[brain.plan];
  const flip = p.team === 0 ? 1 : -1;
  p.runOn = false;
  p.runStage = 0;
  p.approach = (m.rng() - 0.5) * 2.2;
  const dx = gx - p.x;
  const dz = gz - p.z;
  if (Math.hypot(dx, dz) < 30 * s) return;
  const wide = Math.max(0.3, plan.wide) * brain.wideJitter;
  if (p.carrying >= 0) {
    // Bend round the side with fewer enemies, when it can tell; otherwise either way.
    let left = 0;
    let right = 0;
    m.spatial.forEachNear(m.players, p.x, p.z, 40 * s + 1, (o) => {
      if (o.team === p.team || o.out > 0 || Math.abs(o.x - p.x) > 40 * s || Math.abs(o.z - p.z) > 40 * s || Math.hypot(o.x - p.x, o.z - p.z) > 40 * s) return;
      if ((o.x - p.x) * flip > 0) right++;
      else left++;
    });
    let lean = sk.tactics > 0.3 && left !== right ? (left > right ? 1 : -1) : m.rng() < 0.5 ? -1 : 1;
    lean *= 0.5 + m.rng() * 0.8;
    const t = 0.35 + m.rng() * 0.35;
    const spot = landing(m, p, p.x + dx * t, p.z + dz * t, p.x + dx * t + flip * lean * 14 * s * wide, p.z + dz * t);
    if (spot) [p.runX, p.runZ, p.runOn] = [spot[0], spot[1], true];
    return;
  }
  const side = p.lane !== 0 ? p.lane : m.rng() * 2 - 1;
  // In front of the enemy base, out on the lane.
  const out = clamp(side * (0.6 + 0.4 * m.rng()) * 17 * s * wide, -26 * s, 26 * s);
  const front = landing(m, p, gx, gz + flip * 22 * s, gx + flip * out, gz + flip * (18 + m.rng() * 10) * s);
  if (front) [p.run2X, p.run2Z] = front;
  else [p.run2X, p.run2Z] = [gx, gz];
  // Still at home: cross the middle somewhere new first.
  if (p.z * flip > ZONE_EDGE * 0.6) {
    const mid = landing(m, p, 0, 0, flip * (side * 0.5 + (m.rng() - 0.5)) * 26 * s, (m.rng() - 0.5) * 16 * s);
    if (mid) {
      [p.runX, p.runZ, p.runOn] = [mid[0], mid[1], true];
      return;
    }
  }
  [p.runX, p.runZ, p.runOn, p.runStage] = [p.run2X, p.run2Z, true, 1];
}

/** The next spot on this run: its turning point until it gets there, then the goal itself. */
function along(m: Match, p: Player, tag: string, gx: number, gz: number, sk: Skill): [number, number] {
  if (p.runFor !== tag) {
    p.runFor = tag;
    planRun(m, p, gx, gz, sk);
  }
  if (p.runOn && Math.hypot(p.runX - p.x, p.runZ - p.z) < 7 * mapScale()) {
    // On to the next turning point, if the run has one.
    if (p.runStage === 0 && p.carrying < 0 && (p.run2X !== p.runX || p.run2Z !== p.runZ) && (p.run2X !== gx || p.run2Z !== gz)) [p.runX, p.runZ, p.runStage] = [p.run2X, p.run2Z, 1];
    else p.runOn = false;
  }
  return p.runOn ? [p.runX, p.runZ] : [gx, gz];
}

interface Option {
  tag: string;
  score: number;
  x: number;
  z: number;
  /** The rival this option squares up to, if it's a fight. */
  foe?: number;
  /** For holding a spot at an objective: worked out (see holdPost) only if this option wins. */
  post?: PostSpec;
}

/** An objective to hold a spot at: round (cx, cz), rMin to rMax out, facing (tx, tz), the way trouble comes from. */
interface PostSpec {
  key: string;
  cx: number;
  cz: number;
  rMin: number;
  rMax: number;
  tx: number;
  tz: number;
  /** Seconds to keep the spot before picking afresh. */
  hold: [number, number];
  /** Swimmers keep to the water for this one. */
  swim?: boolean;
}

/**
 * Pick the best thing to do now. The job from the team plan comes first,
 * and anything urgent close by (a thief running past, a flag on the ground,
 * a raider at home) can still pull a CPU off it. Each option gets a score
 * from how much it matters, minus how far away it is, plus a little
 * randomness (more for weaker CPUs) and a bonus for sticking with the plan.
 */
function cpuGoal(m: Match, p: Player, sk: Skill): [number, number] {
  const s = mapScale();
  const enemyTeam: Team = p.team === 0 ? 1 : 0;
  const near = (o: { x: number; z: number }) => Math.hypot(o.x - p.x, o.z - p.z);
  // In tens of meters at this map's size, so scores read the same on every map.
  const far = (o: { x: number; z: number }) => near(o) / (10 * s);
  const shared = (o: { x: number; z: number }, max: number) => sk.coord === 0 || fewCloser(m, p, o, Math.max(1, Math.round((max * sk.coord) / 3)));
  const opts: Option[] = [];
  const add = (tag: string, score: number, x: number, z: number, foe?: number) => opts.push({ tag, score, x, z, foe });
  /** An option to hold a spot at an objective; until it wins, the spot counts as the one it holds now or the middle. */
  const addPost = (tag: string, score: number, post: PostSpec) => {
    const mine = p.mind.postKey === post.key && Math.hypot(p.mind.postX - post.cx, p.mind.postZ - post.cz) <= post.rMax + 4;
    opts.push({ tag, score, x: mine ? p.mind.postX : post.cx, z: mine ? p.mind.postZ : post.cz, post });
  };
  const flyer = flies(p.def);
  /** Where to take on rival `o` from: flyers swoop through, everyone else squares up at throwing range. */
  const fightAt = (o: Player): [number, number] => (flyer ? lead(o) : standoff(p, o, 7));

  if (p.carrying >= 0) {
    // Head for the closest base, or with tactics the one fewer enemies watch.
    let best = nearestBase(m, p.team, p.x, p.z);
    if (sk.tactics > 0.5) {
      let bestCost = Infinity;
      for (const b of m.bases) {
        if (b.team !== p.team) continue;
        const cost = near(b) + 12 * s * countNear(m, enemyTeam, b.x, b.z, 15 * s);
        if (cost < bestCost) {
          bestCost = cost;
          best = b;
        }
      }
    }
    p.goalTag = "carry";
    return along(m, p, `carry${p.carrying}`, best.x, best.z, sk);
  }

  // Contest active Mid-Match Hot-Zone Drops (Golden Crate or 2x Conquest Hot-Zone sector).
  if (m.hotZone.active && m.mode !== "horde") {
    const hz = m.hotZone;
    const hzDist = far(hz);
    if (hz.kind === "crate" && hzDist < 5.5 && shared(hz, 1)) {
      add("hotzone", 76 - hzDist * 8, hz.x, hz.z);
    } else if (hz.kind === "sector" && hz.flagIdx >= 0 && hzDist < 9 && shared(hz, 4)) {
      const cf = m.controlFlags[hz.flagIdx];
      if (cf && cf.owner !== p.team) add("hotzone", 104 - hzDist * 5, hz.x, hz.z);
    }
  }

  const job = p.job;
  const brain = m.brains[p.team];
  const plan = PLANS[brain.plan];
  // A new raid starts a new run.
  if (job !== "raid") p.runFor = "";
  const enemyPool = m.spatial.active ? queryPlayers(m, p.x, p.z, 55 * s) : m.players;
  const around = enemyPool.filter((o) => o.team !== p.team && (m.mode === "deathmatch" ? o.stun < 2 : o.stun <= 0) && o.out <= 0);
  // Only the rivals it knows are there: seen, heard, been hit by or told about. (Horde waves just come on.)
  const enemies = m.mode === "horde" && p.team === 1 ? around.filter((o) => !unseen(p, o)) : noticeRivals(m, p, sk, around);

  // Independent per-bot tactical re-evaluation on its own staggered timer
  if (p.mind.intentTimer <= 0) {
    let nearEnemyDist = Infinity;
    let nearEnemies = 0;
    for (const o of enemies) {
      const d = near(o);
      if (d < nearEnemyDist) nearEnemyDist = d;
      if (d < 28 * s) nearEnemies++;
    }
    let nearAllies = 0;
    m.spatial.forEachNear(m.players, p.x, p.z, 28 * s + 1, (a) => {
      if (a.team === p.team && a !== p && a.out <= 0 && near(a) < 28 * s) nearAllies++;
    });
    const grudge = p.mind.grudgeId >= 0 && p.mind.grudgeT > 0 ? m.players[p.mind.grudgeId] : undefined;
    const grudgeAlive = !!grudge && grudge.team !== p.team && grudge.out <= 0 && grudge.stun <= 0;
    const ownedFlags: number[] = [];
    const enemyFlags: number[] = [];
    const contestedFlags: number[] = [];
    for (const cf of m.controlFlags) {
      if (cf.owner === p.team) ownedFlags.push(cf.id);
      else enemyFlags.push(cf.id);
      if (cf.contested) contestedFlags.push(cf.id);
    }
    const hasCoverNearby = m.buildings.some((b) => b.state !== "destroyed" && near(b) < 48 * s);
    const stationAvailable = !p.item && m.stations.some((st) => st.cd <= 0 && near(st) < 40 * s);
    choosePersonalIntent(p.mind, {
      mode: m.mode,
      hpRatio: p.hp / Math.max(1, p.maxHp),
      hasItem: p.item !== null,
      nearEnemyDist,
      nearEnemies,
      nearAllies,
      grudgeAlive,
      grudgeDist: grudgeAlive && grudge ? near(grudge) : Infinity,
      hasCoverNearby,
      flagCount: m.controlFlags.length,
      ownedFlags,
      enemyFlags,
      contestedFlags,
      stationAvailable,
      isMedic: p.medic,
    });
    // Refresh the bot's Strategic Macro MLP on its staggered personal intent cadence so it adapts mid-life too.
    if (isTeamNeuralEnabled(p.team) && !(m.mode === "horde" && p.team === 1)) {
      const readNow = readMatch(m, p);
      evalStrategicNet(p.mind.net, buildStrategicSensors(m, p, readNow), p.team);
    }
    // Occasional organic tactical callout when a bot commits to a fresh plan
    if (p.mind.intent === "push" || p.mind.intent === "flank" || p.mind.intent === "defend") {
      const cfName =
        m.mode === "conquest" && p.mind.intentTarget >= 0 && p.mind.intentTarget < m.controlFlags.length
          ? m.controlFlags[p.mind.intentTarget].name
          : undefined;
      tryBotCallout(m, p, p.mind.intent, cfName, p.mind.intent !== "flank", 0.75);
    }
  }

  // React to active human player quick-chat ping (`Need Medic!`, `Push!`, `Defend!`)
  if (m.humanPing && m.humanPing.team === p.team && m.humanPing.t > 0 && p.id !== m.humanPing.by) {
    const ping = m.humanPing;
    const pd = Math.hypot(ping.x - p.x, ping.z - p.z);
    if (ping.kind === "medic" && p.medic && pd < 75 * s) {
      add("humanPing", 98 - far(ping) * 1.4, ping.x, ping.z);
    } else if ((ping.kind === "push" || ping.kind === "defend") && pd < 52 * s && shared(ping, 4)) {
      const ang = p.mind.wanderAngle + (p.id % 6) * 1.05;
      const rad = 6 + (p.id % 3) * 3;
      add("humanPing", 87 - far(ping) * 1.3, ping.x + Math.cos(ang) * rad, ping.z + Math.sin(ang) * rad);
    }
  }

  // Roaming skirmish pockets: rotate micro-squads & lone-wolf rovers across quiet map sectors for sporadic Battlefield fights
  if (m.pockets.length > 0 && !(m.mode === "horde" && p.team === 1)) {
    const teamHalf = Math.max(1, Math.floor(m.players.length / 2));
    const pocketCap = m.mode === "conquest" ? Math.max(3, Math.min(7, Math.round(teamHalf / 14))) : Math.max(2, Math.min(4, Math.round(teamHalf / 6)));
    if (p.mind.pocketTimer <= 0 || p.mind.pocketId < 0 || p.mind.pocketId >= m.pockets.length) {
      let chosen = -1;
      // Micro-squad cohesion (~45% chance to adopt a nearby squadmate's under-crowded pocket)
      if (p.mind.squadId >= 0 && mindRand(p.mind) < 0.45) {
        for (const mate of m.players) {
          if (mate === p || mate.team !== p.team || mate.out > 0 || mate.mind.squadId !== p.mind.squadId) continue;
          const pk = m.pockets[mate.mind.pocketId];
          if (pk && countNear(m, p.team, pk.x, pk.z, pk.r + 6) < pocketCap) {
            chosen = pk.id;
            break;
          }
        }
      }
      if (chosen < 0) {
        // Pick among the least-crowded pockets with deterministic personal randomness
        let bestId = Math.floor(mindRand(p.mind) * m.pockets.length);
        let bestScore = -Infinity;
        for (let k = 0; k < Math.min(3, m.pockets.length); k++) {
          const idx = Math.floor(mindRand(p.mind) * m.pockets.length);
          const pk = m.pockets[idx]!;
          const alliesHere = countNear(m, p.team, pk.x, pk.z, pk.r + 4);
          const sc = -alliesHere * 4.5 + mindRand(p.mind) * 7;
          if (sc > bestScore) {
            bestScore = sc;
            bestId = idx;
          }
        }
        chosen = bestId;
      }
      p.mind.pocketId = chosen;
      p.mind.pocketTimer = 10 + mindRand(p.mind) * 14;
    }
    const pk = m.pockets[p.mind.pocketId];
    const swimmer = wetBias(m, p) > 0;
    const under = !!m.field.tide && shunsWater(p.def) && isWater(m, pk?.x ?? 0, pk?.z ?? 0);
    if (pk && !under && (!swimmer || wet(m, pk.x, pk.z))) {
      // Use elbowRoom crowding signal instead of an extra spatial query every cpuGoal
      const crowdedHere = p.sepX * p.sepX + p.sepZ * p.sepZ > 0.32;
      const crowdBonus = crowdedHere ? 9 : 0;
      const basePocket = m.mode === "conquest" ? 62 : m.mode === "deathmatch" ? 48 : 52;
      // A spot in the pocket looking out towards the other side's half.
      const tz = (p.team === 0 ? -1 : 1) * 20;
      addPost("pocket", basePocket + crowdBonus - far(pk) * 0.9, {
        key: `pocket_${pk.id}`,
        cx: pk.x,
        cz: pk.z,
        rMin: pk.r * 0.15,
        rMax: pk.r * 0.6,
        tx: 0,
        tz,
        hold: [5, 10],
        swim: swimmer,
      });
    }
  }

  // Conquest Control Squad AI: individual bots combine squad structure with autonomous personal intent.
  if (m.mode === "conquest") {
    const flip = p.team === 0 ? 1 : -1;
    const effRole = botConquestRole(p.mind, p.conquestRole, p.medic);
    // 1. Medics prioritize reviving nearby downed teammates across active skirmishes
    if (p.medic) {
      let bestDown: Player | undefined;
      let bestDownD = 56;
      const allies = queryPlayers(m, p.x, p.z, 58);
      for (const a of allies) {
        if (a.team !== p.team || !a.downed || a.out <= 0 || a.id === p.id) continue;
        const d = near(a);
        if (d < bestDownD) {
          bestDownD = d;
          bestDown = a;
        }
      }
      if (bestDown) add("revive", 104 - bestDownD * 0.35, bestDown.x, bestDown.z);
    }

    // 2. Role & personal-intent sector navigation (each bot picks its own line, perimeter, or ambush)
    const homeCfId = p.team === 0 ? 0 : m.field.tide ? 2 : m.controlFlags.length - 1;
    const personalCf =
      p.mind.independence >= 0.45 &&
      p.mind.intentTarget >= 0 &&
      p.mind.intentTarget < m.controlFlags.length &&
      (p.mind.intent === "push" || p.mind.intent === "flank" || p.mind.intent === "defend") &&
      !(m.time < 22 && p.mind.intentTarget === homeCfId && p.conquestRole !== "defender")
        ? m.controlFlags[p.mind.intentTarget]
        : undefined;
    let targetCf =
      personalCf ??
      (m.time < 22 && p.jobTarget === homeCfId && placeOf(m, p) % 3 !== 0 ? m.controlFlags[1] : undefined) ??
      m.controlFlags[p.jobTarget] ??
      m.controlFlags[1] ??
      m.controlFlags[0];
    if (m.field.tide && targetCf) targetCf = tideZone(m, p, targetCf);
    // A point nobody is attacking needs one or two to hold it; the rest move on to where the fight is.
    let role = effRole;
    const quiet = !!targetCf && quietPoint(m, p.team, targetCf);
    if (targetCf && quiet && !(m.field.tide && keepsFlank(m, p, targetCf))) {
      const stays = role === "defender" && holdersAhead(m, p, targetCf) < 2;
      const front = stays ? undefined : conquestFront(m, p);
      if (front) {
        targetCf = front;
        if (role === "defender") role = "pusher";
      }
    }
    const lurk = m.field.tide && targetCf ? lurkSpot(m, p, targetCf) : null;
    if (targetCf) {
      const distToTarget = near(targetCf);
      const [tx, tz] = pointThreat(m, p.team, targetCf);
      // The team is gathering for a push on this point: it waits with the others at the meeting spot short of it, and
      // they go in together. (Not if it's already up at the point, past the meeting spot.)
      const brain = m.brains[p.team];
      if (brain.wave === "gather" && brain.pushCf === targetCf.id && targetCf.owner !== p.team && role !== "defender") {
        const stageD = Math.hypot(brain.stageX - targetCf.x, brain.stageZ - targetCf.z);
        if (distToTarget > Math.max(32, stageD - 8)) {
          addPost(`stage_${targetCf.id}`, 93, { key: `stage_${targetCf.id}`, cx: brain.stageX, cz: brain.stageZ, rMin: 1, rMax: 8, tx, tz, hold: [3, 6] });
        }
      }

      const raid = m.field.tide && raids(m, p, targetCf);
      const pack = raid ? packSpot(m, p, targetCf) : null;
      if (pack) {
        // Over the sandbars together, as one pack (see tideplan.ts).
        addPost(`stage_${targetCf.id}`, 95, { key: `pack_${targetCf.id}`, cx: pack[0], cz: pack[1], rMin: 1, rMax: 12, tx, tz, hold: [3, 6] });
      } else if (lurk) {
        // With the sea in, swimmers keep to the water off a zone and fight from there.
        addPost("shore", 95, { key: `shore_${targetCf.id}`, cx: lurk[0], cz: lurk[1], rMin: 0, rMax: 22, tx, tz, hold: [6, 12], swim: true });
      } else if (role === "defender" && !raid) {
        // Hold a spot of its own out at its own range (11-26m), on the side trouble comes from and by cover where there's
        // some; collapse in when contested.
        const guardR = targetCf.contested ? 8 + p.mind.boldness * 3 : 13 + p.mind.preferredRange * 1.25;
        addPost(`defend_${targetCf.id}`, targetCf.contested ? 94 : 84, {
          key: `defend_${targetCf.id}${targetCf.contested ? "c" : ""}`,
          cx: targetCf.x,
          cz: targetCf.z,
          rMin: guardR * 0.55,
          rMax: guardR * 1.1,
          tx,
          tz,
          hold: [6, 12],
        });
      } else if (role === "flanker" && !raid) {
        // Swing wide along the bot's own flank side & corridor width through caves & outer hamlets before cutting in
        const flankSide = p.mind.independence >= 0.4 ? p.mind.flankSide : p.lane !== 0 ? p.lane : p.mind.flankSide;
        const flankX = flankSide * WORLD_HALF_X * p.mind.laneWidth;
        const dzRem = Math.abs(targetCf.z - p.z);
        if (dzRem > 55 && Math.abs(p.x - flankX) > 26) {
          const midZ = p.z * 0.32 + targetCf.z * 0.68;
          add(`flank_out_${targetCf.id}`, 88, clamp(flankX, 16 - WORLD_HALF_X, WORLD_HALF_X - 16), midZ);
        } else if (dzRem > 42) {
          add(`flank_run_${targetCf.id}`, 89, clamp(flankX, 16 - WORLD_HALF_X, WORLD_HALF_X - 16), targetCf.z + flip * 24);
        } else {
          const capR = 6.5 + (p.id % 3) * 2.5;
          addPost(`flank_cap_${targetCf.id}`, 93, { key: `cap_${targetCf.id}`, cx: targetCf.x, cz: targetCf.z, rMin: 2, rMax: capR, tx, tz, hold: [4, 9] });
        }
      } else {
        // Pushers & Medics: advance along personalized curve toward chosen flag, then fan around the 16m ring
        if (distToTarget > 66 && !raid) {
          const laneDir = p.mind.independence > 0.6 ? p.mind.flankSide * 0.75 : p.lane;
          const laneShift = laneDir * WORLD_HALF_X * (0.28 + p.mind.flankDrive * 0.2);
          const wpX = clamp(p.x * 0.45 + targetCf.x * 0.55 + laneShift * 0.65, 18 - WORLD_HALF_X, WORLD_HALF_X - 18);
          const wpZ = p.z * 0.52 + targetCf.z * 0.48;
          add(`cap_${targetCf.id}`, 85, wpX, wpZ);
        } else {
          const ours = targetCf.owner === p.team;
          const capR = ours ? 11 + p.mind.preferredRange * 0.6 : 6 + (p.id % 4) * 2.2;
          addPost(`cap_${targetCf.id}`, ours ? 76 : 91, {
            key: `cap_${targetCf.id}`,
            cx: targetCf.x,
            cz: targetCf.z,
            rMin: ours ? capR * 0.6 : 2,
            rMax: capR,
            tx,
            tz,
            hold: [4, 9],
          });
        }
      }
    }

    // 2b. Opportunistic cover ambush around midfield town buildings for sneaky / ambush-minded bots
    if ((p.mind.intent === "ambush" || p.mind.ambushBias > 0.62) && m.buildings.length > 0) {
      let bestB: Building | undefined;
      let bestBD = 46;
      for (const b of m.buildings) {
        if (b.state === "destroyed" || Math.abs(b.z) > WORLD_HALF_Z * 0.56) continue;
        const d = near(b);
        if (d < bestBD && d > 4) {
          bestBD = d;
          bestB = b;
        }
      }
      if (bestB) {
        const ang = p.mind.wanderAngle + (p.team === 0 ? Math.PI : 0);
        const rad = Math.max(bestB.w, bestB.d) * 0.65 + 3.2;
        add("ambush", 79 - bestBD * 0.22, bestB.x + Math.cos(ang) * rad, bestB.z + Math.sin(ang) * rad);
      }
    }

    // 3. Opportunistic nearby unowned flag capture (within 55m, capped on opening home flag so teams deploy forward)
    for (const cf of m.controlFlags) {
      if (cf.owner === p.team || lurk || !forRide(m, p, cf)) continue;
      if (m.time < 18 && cf.id === homeCfId && p.conquestRole !== "defender" && placeOf(m, p) % 4 !== 0) continue;
      const d = near(cf);
      if (d < 55) {
        const capR = 8 + (p.id % 3) * 2;
        const [tx, tz] = pointThreat(m, p.team, cf);
        addPost(`cap_${cf.id}`, 90 - d * 0.35, { key: `cap_${cf.id}`, cx: cf.x, cz: cf.z, rMin: 2, rMax: capR, tx, tz, hold: [4, 9] });
      }
    }

    // 4. Lively squad firefights around buildings, roads, caves, and perimeters
    const baseEngage = effRole === "defender" ? 36 : effRole === "flanker" ? 25 : 32;
    const engageRange = baseEngage * (0.85 + p.mind.aggression * 0.45);
    const prey = nearest(p, enemies, engageRange);
    if (prey) {
      const fightPriority = effRole === "defender" ? 90 : p.mind.intent === "hunt" ? 91 : 84;
      add("fight", fightPriority - near(prey) * 0.55, ...fightAt(prey), prey.id);
    }
  }

  // Horde Mode AI: Team 0 defends the flag & intercepts waves; Team 1 assaults Team 0's flag.
  if (m.mode === "horde") {
    const flag = m.flags[0];
    if (p.team === 0) {
      const prey = nearest(p, enemies, 48 * s);
      if (prey) add("fight", 82 - far(prey) * 2, ...fightAt(prey), prey.id);
      if (flag) {
        // Hold a spot by the flag facing the wave that's coming, or the way waves come from.
        const wave = nearest(flag, enemies, 80 * s) ?? m.bases[enemyTeam];
        addPost("guard", 70, { key: "guard", cx: flag.x, cz: flag.z, rMin: 3, rMax: 9, tx: wave.x - flag.x, tz: wave.z - flag.z, hold: [5, 10] });
      }
    } else if (flag) {
      if (flag.state !== "carried") add("steal", 90 - far(flag), flag.x, flag.z);
      const prey = nearest(p, enemies, 22);
      if (prey) add("fight", 76 - near(prey) * 0.5, ...fightAt(prey), prey.id);
    }
  }

  // The steal target: the nearest prize, or with tactics the one fewest guard.
  let stealBest: Flag | undefined;
  let stealCost = Infinity;
  for (const f of m.flags) {
    if (f.team === p.team || f.state !== "home") continue;
    const guards = sk.tactics > 0.5 ? countNear(m, enemyTeam, f.x, f.z, 15 * s) * 12 * s : 0;
    const pile = m.mode === "hoard" ? m.flags.filter((g) => g.base === f.base && g.state === "home").length * 3 * s : 0;
    const cost = near(f) + guards - pile;
    if (cost < stealCost) {
      stealCost = cost;
      stealBest = f;
    }
  }

  // The job first.
  if (job === "hunt") {
    const o = m.players[p.jobTarget];
    if (o && o.team !== p.team && o.out <= 0 && o.carrying >= 0) {
      const [x, z] = intercept(m, p, o, sk);
      add("hunt", 96, x, z, o.id);
    }
  } else if (job === "save") {
    const f = m.flags[p.jobTarget];
    if (f && f.team === p.team && f.state === "dropped") add("save", 88, f.x, f.z);
  } else if (job === "escort") {
    const c = m.players[p.jobTarget];
    if (c && c.team === p.team && c.out <= 0 && c.carrying >= 0) {
      const [x, z] = escortSpot(m, p, c);
      add("escort", 90, x, z);
    }
  } else if (job === "guard") {
    const b = m.bases[p.jobTarget] ?? m.bases[p.team];
    addPost("guard", 64, guardPost(m, p, b, enemies));
  } else if (job === "raid") {
    if (stealBest) {
      const waiting = brain.wave === "gather" && !p.decoy && (plan.wave > 0 || plan.decoy > 0) && sk.coord >= 1 && near(stealBest) > 35 * s;
      if (waiting) {
        const tx = stealBest.x - brain.stageX;
        const tz = stealBest.z - brain.stageZ;
        addPost("stage", 76, { key: "stage", cx: brain.stageX, cz: brain.stageZ, rMin: 1, rMax: 5 * s, tx, tz, hold: [4, 8] });
        p.runFor = "";
      } else {
        const [x, z] = along(m, p, "raid", ...raidSpot(m, p, stealBest), sk);
        add("steal", 76 * (1 + 0.2 * push(m, p, sk)), x, z);
      }
      if (flies(p.def) && p.bombCd <= 0) {
        const guard = nearest(p, enemies.filter((o) => Math.hypot(o.x - stealBest!.x, o.z - stealBest!.z) < 10 * s), Infinity);
        if (guard && near(stealBest) < 40 * s) add("bomb", p.def.style === "bomber" ? 80 : 74, guard.x, guard.z);
      }
    }
  }
  if (job === "support" || opts.length === 0) {
    const brawl = m.mode === "deathmatch" ? nearest(p, enemies, Infinity) : undefined;
    const swim = wetBias(m, p) > 0 && ((brawl && waterNear(m, brawl.x, brawl.z, 35 * s)) || channelSpot(m, p));
    const [x, z] = swim || sweepSpot(m, p);
    add("support", 56, x, z);
  }
  if (m.mode === "deathmatch") {
    const [hx, hz] = sweepSpot(m, p);
    const patch = 30 * s;
    const local = enemies.filter((o) => near(o) < 14 || Math.hypot(o.x - hx, o.z - hz) < patch);
    const prey = nearest(p, local.length ? local : enemies, Infinity);
    if (prey && shared(prey, 3)) add("brawl", (local.length ? 68 : 58) - 2 * far(prey), ...fightAt(prey), prey.id);
    if (sk.tactics > 0.3) {
      const weak = nearest(
        p,
        enemies.filter((o) => o.hp <= 1),
        35 * s,
      );
      if (weak && weak !== prey && shared(weak, 2)) add("finish", 74 - 2 * far(weak), ...fightAt(weak), weak.id);
    }
  }

  // A flag on the ground nearby: theirs to grab, ours to save.
  for (const f of m.flags) {
    if (f.state !== "dropped") continue;
    if (f.team === p.team) {
      if (near(f) < 22 * s && shared(f, 2)) add("save", 90 - 5 * far(f), f.x, f.z);
    } else if (job === "raid" || near(f) < 25 * s) add("prize", 95 - 5 * far(f), f.x, f.z);
  }
  // v0.5 AI Priority: Nearby bots drop everything to chase down an enemy flag carrier.
  const chaseR = (20 + sk.coord * 5) * s;
  m.spatial.forEachNear(m.players, p.x, p.z, chaseR + 1, (o) => {
    if (o.team === p.team || o.out > 0 || o.carrying < 0 || m.flags[o.carrying]?.team !== p.team) return;
    if (near(o) > chaseR || !shared(o, Math.max(2, sk.coord + 1))) return;
    // A hunter already after this thief cuts it off (see intercept) rather than trailing it.
    if (job === "hunt" && p.jobTarget === o.id) return;
    const [lx, lz] = lead(o);
    add("chase", 95 - 3.5 * far(o), lx, lz, o.id);
  });
  // v0.5 AI Priority: Nearby teammate carrying a flag gets defended.
  const escortR = (16 + sk.coord * 3) * s;
  m.spatial.forEachNear(m.players, p.x, p.z, escortR + 1, (ally) => {
    if (ally.team !== p.team || ally === p || ally.out > 0 || ally.carrying < 0) return;
    if (near(ally) < escortR && shared(ally, Math.max(1, sk.coord))) {
      const [ex, ez] = escortSpot(m, p, ally);
      add("escort", 85 - 2.5 * far(ally), ex, ez);
    }
  });
  const carrier = job === "escort" ? m.players[p.jobTarget] : undefined;
  const post = job === "guard" ? (m.bases[p.jobTarget] ?? m.bases[p.team]) : undefined;
  for (const o of enemies) {
    if (o.carrying >= 0) continue;
    const d = near(o);
    let score = -Infinity;
    if (post && Math.hypot(o.x - post.x, o.z - post.z) < 30 * s) score = 76 - 2 * far(o);
    else if (carrier && carrier.carrying >= 0 && Math.hypot(o.x - carrier.x, o.z - carrier.z) < 18) score = 92 - d;
    else if (d < 22) {
      const loud = p.decoy && stealBest && near(stealBest) < 30 * s ? 34 : 0;
      const reach = sk.tactics > 0.3 ? 0.3 : 1.2;
      score = (job === "support" ? 62 + 12 * (plan.press - 0.5) : job === "raid" ? 40 + loud : 34) + (o.hp <= 1 ? 10 : 0) - d * reach;
    }
    if (score === -Infinity || !shared(o, 2)) continue;
    if (flyer && countNear(m, p.team, o.x, o.z, 6) >= 2) score -= 8;
    // Flyers would sooner take on a rival flyer: the ground can't reach that one, so it's theirs to deal with.
    if (flyer && flies(o.def)) score += 10;
    add("fight", score, ...fightAt(o), o.id);
  }
  if (stealBest && job !== "raid" && job !== "hunt" && near(stealBest) < 15 * s) add("steal", 70 - 2 * far(stealBest), stealBest.x, stealBest.z);

  // Personal vendetta: bots remember who knocked them out and may hunt them back for payback
  if (p.mind.grudgeId >= 0 && p.mind.grudgeT > 0 && p.carrying < 0) {
    const rival = m.players[p.mind.grudgeId];
    const vendettaRange = (m.mode === "conquest" ? 58 : 34) * s;
    const drySwimmerSkip =
      wetBias(m, p) > 0 &&
      m.mode === "deathmatch" &&
      rival &&
      !wet(m, rival.x, rival.z) &&
      !waterNear(m, rival.x, rival.z, 14);
    if (rival && !unseen(p, rival) && !drySwimmerSkip && rival.team !== p.team && rival.out <= 0 && rival.stun <= 0 && near(rival) < vendettaRange && shared(rival, 2)) {
      const vScore = (m.mode === "conquest" ? 78 : 66) + p.mind.aggression * 10 - far(rival) * 1.6;
      add("vendetta", vScore, ...fightAt(rival), rival.id);
    }
  }

  // A person it has history with: for a minute or so it goes looking for them, further afield than a plain grudge.
  if (p.mind.nemesisT > 0 && !p.medic) {
    const o = m.players[p.mind.beefId];
    if (o && !unseen(p, o) && o.team !== p.team && o.out <= 0 && near(o) < 90 * s) {
      const seen = enemies.includes(o);
      // In sight it squares up to them; otherwise it heads over their way, each from its own side.
      const [x, z] = seen ? fightAt(o) : [o.x + Math.sin(p.mind.wanderAngle) * 8, o.z + Math.cos(p.mind.wanderAngle) * 8];
      add("nemesis", (m.mode === "conquest" ? 82 : 78) + p.mind.aggression * 8 - far(o) * (seen ? 1.2 : 0.8), x, z, seen ? o.id : undefined);
    }
  }

  // A person on its team heading somewhere with purpose: a couple of teammates with nothing pressing go along.
  if (people.length && !p.medic && job !== "hunt" && job !== "save" && job !== "escort" && !(m.mode === "horde" && p.team === 1)) {
    for (const h of people) {
      if (h.team !== p.team || h.out > 0 || (h.leadT ?? 0) < 0.8 || near(h) > 35 * s) continue;
      if (p.goalTag !== "wingman" && wingmen(m, h) >= 2) continue;
      add("wingman", 74 - far(h), ...wingSpot(p, h));
    }
  }

  // A Patrol Python on its team cruising along: in behind it, where it's quicker. More of them for a person's.
  if (!p.medic && !flies(p.def) && !p.def.ship && !isPatrol(p) && job !== "hunt" && job !== "save" && job !== "escort" && !(m.mode === "horde" && p.team === 1)) {
    for (const h of queryPlayers(m, p.x, p.z, 32 * s)) {
      if (h.team !== p.team || !isPatrol(h) || !streaming(h) || h.carrying >= 0 || h.medium === "water") continue;
      if (p.goalTag !== "wingman" && wingmen(m, h) >= (h.cpu ? 1 : 3)) continue;
      const ahead = h.speed * 0.45 - 6;
      add("wingman", (h.cpu ? 68 : 82) - far(h), h.x + Math.sin(h.heading) * ahead, h.z + Math.cos(h.heading) * ahead);
    }
  }

  // A rival on its last hit, turned to run: go after them before they heal up, unless they're running into their friends.
  if (!p.medic && p.hp >= 2 && !(m.mode === "horde" && p.team === 1)) {
    let runner: Player | undefined;
    let runnerD = 28 * s;
    for (const o of enemies) {
      if (o.hp > 1 || o.carrying >= 0 || o.speed < 3) continue;
      const dx = o.x - p.x;
      const dz = o.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d >= runnerD || d < 3 || (Math.sin(o.heading) * dx + Math.cos(o.heading) * dz) / d < 0.3) continue;
      [runner, runnerD] = [o, d];
    }
    if (runner && shared(runner, 2) && countNear(m, runner.team, runner.x, runner.z, 12 * s) <= countNear(m, p.team, p.x, p.z, 12 * s)) {
      add("finish", 84 + p.mind.aggression * 6 - far(runner) * 1.2, ...fightAt(runner), runner.id);
    }
  }

  // Patrol Pythons: whoever one on its team has on its line, or has spun out on its spikes, is there for the taking; and
  // a teammate on a rival one's line wants help.
  if (!p.medic) {
    for (const o of queryPlayers(m, p.x, p.z, 28 * s)) {
      if (o.out > 0 || o === p) continue;
      if (o.team !== p.team && (held(o) || o.spunT > 0.4) && !unseen(p, o) && shared(o, 3)) add("finish", 90 - far(o) * 1.3, ...fightAt(o), o.id);
      else if (o.team === p.team && held(o)) {
        const c = m.players[o.hookBy];
        if (c && !unseen(p, c) && shared(c, 2)) add("help", 82 - far(c) * 1.3, ...fightAt(c), c.id);
      }
    }
  }

  // Trading: a teammate just went down close by, so it goes for whoever did it while they're still busy with it.
  if (p.mind.tradeT > 0 && !p.medic) {
    const k = m.players[p.mind.tradeId];
    // Not into a crowd of theirs, though: only while it's about even round the one it's after.
    const fair = () => countNear(m, k.team, k.x, k.z, 12 * s) <= countNear(m, p.team, p.x, p.z, 12 * s) + 1;
    if (k && k.team !== p.team && k.out <= 0 && k.stun <= 0 && near(k) < 30 * s && shared(k, 3) && fair()) {
      add("trade", 88 + p.mind.aggression * 4 - far(k) * 1.2, ...fightAt(k), k.id);
    }
  }

  // Outnumbered: rather than take on two or three alone, it falls back to the nearest teammate not caught up in it.
  if (!flyer && !p.medic && m.mode !== "horde") {
    const r = 16 * s;
    let foes = 0;
    for (const o of enemies) if (Math.abs(o.x - p.x) < r && Math.abs(o.z - p.z) < r && Math.hypot(o.x - p.x, o.z - p.z) < r) foes++;
    if (foes >= 2) {
      const short = foes - Math.max(1, countNear(m, p.team, p.x, p.z, r));
      if (short >= 2 || (short >= 1 && p.hp < p.maxHp)) {
        const spot = regroupSpot(m, p, enemies, r);
        if (spot) add("regroup", 84 + short * 3 + (p.maxHp - p.hp) * 2 - far({ x: spot[0], z: spot[1] }) * 0.5, spot[0], spot[1]);
      }
    }
  }

  // Hurt and losing it: back off somewhere it can heal, and lie low there until it has.
  backOff(m, p, sk, enemies, job, add);

  // Outnumbered: it shouts for help, and teammates within earshot hear it.
  if (!(m.mode === "horde" && p.team === 1) && m.time - (p.helpT ?? -1e9) > 3) {
    const r = 16 * s;
    let foes = 0;
    for (const o of enemies) if (Math.abs(o.x - p.x) < r && Math.abs(o.z - p.z) < r && Math.hypot(o.x - p.x, o.z - p.z) < r) foes++;
    if (foes >= 2 && foes > countNear(m, p.team, p.x, p.z, r)) {
      p.helpT = m.time;
      p.helpX = p.x;
      p.helpZ = p.z;
      helpCallers(m, p.team).push(p);
      tryBotCallout(m, p, "help", undefined, true, 1.2);
    }
  }
  // A teammate close by called for help (or a person on the team is plainly in trouble): one or two who aren't in a
  // fight of their own go to them, coming up alongside.
  if (!p.medic && p.carrying < 0 && job !== "save" && !(m.mode === "horde" && p.team === 1) && !enemies.some((o) => near(o) < 12 * s)) {
    const caller = helpCall(m, p);
    if (caller) {
      p.mind.helpId = caller.id;
      const d = near(caller) || 1;
      const ax = (caller.x - p.x) / d;
      const az = (caller.z - p.z) / d;
      const side = p.mind.flankSide || 1;
      add("help", 84 + p.mind.aggression * 4 - far(caller) * 3, caller.x - ax * 3 + az * side * 3, caller.z - az * 3 - ax * side * 3);
    }
  }

  if (!p.item) {
    const stationReach = (25 + (p.mind.intent === "scavenge" ? 15 : p.mind.itemGreed * 12)) * s;
    for (const st of m.stations) {
      if (st.cd <= 0 && near(st) < stationReach) {
        add("station", (job === "support" ? 58 : 46) - 1.35 * (near(st) / s), st.x, st.z);
      }
    }
  }
  for (const f of m.respawns) {
    if (f.team !== p.team && near(f) < 20 * s) add("unplant", (job === "support" || job === "guard" ? 64 : 56) - 1.5 * (near(f) / s), f.x, f.z);
  }

  // A medic looks after a teammate of its own (see medicPatient), from just behind them on a slow loop in reach of its
  // heal beam: before anything else while they're hurt, otherwise as keenly as a medic used to tag along at the front.
  // (Every medic used to follow the one teammate furthest forward, so they all bunched up on one animal.)
  if (p.medic && flyer) {
    const pat = medicPatient(m, p);
    if (pat) {
      const hurt = pat.hp < pat.maxHp;
      add("tend", hurt ? (pat.hp <= 1 ? 100 : 97) - far(pat) * 0.8 : 84, ...medicStation(m, p, pat));
    }
  }

  // The Sled Penguin plays support: round and round a teammate who's hurt, shedding snowflakes for them, or else out in
  // front of whoever is running a flag or off on a raid, laying ice and snowflakes in their way.
  if (isSled(p) && !(m.mode === "horde" && p.team === 1)) {
    const pat = sledPatient(m, p, 42 * s);
    if (pat) add("tend", (pat.hp <= 1 ? 95 : pat.carrying >= 0 ? 93 : 86) - far(pat) * 1.1, ...sledRounds(p, pat));
    const lane = sledConvoy(m, p, 48 * s);
    if (lane) add("convoy", (lane[2] ? 92 : 73) - far({ x: lane[0], z: lane[1] }) * 0.8, lane[0], lane[1]);
  }

  if (flyer) flyerRoles(m, p, sk, enemies, add, far, shared);
  // Swimmers look for rivals in reach of the water: in it, or on the shore within a throw of it.
  const tideUp = wetBias(m, p) > 0 && m.mode === "conquest" && seaIn(m);
  if (wetBias(m, p) > 0 && (job === "support" || m.mode === "deathmatch" || tideUp)) {
    let prey: Player | undefined;
    let preyD = tideUp ? 50 : 45 * s;
    let spot: [number, number] | null = null;
    for (const o of enemies) {
      // (They look after their own ships up the channels: a rival by one of those comes first.)
      const d = near(o) - (tideUp && shipNear(p.team, o.x, o.z, 22) ? 20 : 0);
      if (d >= preyD) continue;
      const w = wet(m, o.x, o.z) ? ([o.x, o.z] as [number, number]) : waterNear(m, o.x, o.z, 14);
      if (w) [prey, preyD, spot] = [o, d, w];
    }
    if (prey && spot && shared(prey, 2)) {
      const finishBonus = prey.hp <= 1 ? 14 : prey.hp <= 2 ? 6 : 0;
      const stickyBonus = prey.id === p.foe ? 5 : 0;
      add("shore", (m.mode === "deathmatch" ? 78 : tideUp ? 86 : 68) + finishBonus + stickyBonus - 1.5 * far(prey), spot[0], spot[1], prey.id);
    }
  }
  preferOwnGround(m, p, opts);

  let best: Option | undefined;
  let bestScore = -Infinity;
  const hpRatio = p.hp / Math.max(1, p.maxHp);
  const teamHalf = Math.max(1, Math.floor(m.players.length / 2));
  const softCrowdCap =
    m.mode === "conquest"
      ? Math.max(3, Math.min(7, Math.round(teamHalf / 14)))
      : Math.max(2, Math.min(5, Math.round(teamHalf / 6)));
  const crowdRadius = m.mode === "conquest" ? 20 : 15;
  const needsCrowdCheck = (tag: string) =>
    tag === "pocket" ||
    tag === "ambush" ||
    tag === "steal" ||
    tag.startsWith("cap_") ||
    tag.startsWith("defend_") ||
    tag.startsWith("flank_");
  const goalNetEnabled = isTeamNeuralEnabled(p.team) && !(m.mode === "horde" && p.team === 1);
  const goalNetScale = goalNetEnabled ? clamp(0.4 + sk.tactics * 0.7, 0.35, 1.1) : 0;
  for (const o of opts) {
    const isGrudge = o.foe !== undefined && o.foe === p.mind.grudgeId && p.mind.grudgeT > 0;
    const bias = scoreBiasForOption(p.mind, o.tag, isGrudge, hpRatio) + (goalNetEnabled ? neuralGoalBias(p.mind.net, o.tag, hpRatio, goalNetScale) : 0);
    // Anti-crowding sector penalty on strategic/roam goals so excess allies peel off to quieter sectors without slowing combat loops
    let crowdPenalty = 0;
    if (m.players.length >= 16 && needsCrowdCheck(o.tag) && !(m.mode === "horde" && p.team === 1)) {
      const selfInside = Math.hypot(p.x - o.x, p.z - o.z) < crowdRadius ? 1 : 0;
      const alliesAtGoal = Math.max(0, countNear(m, p.team, o.x, o.z, crowdRadius) - selfInside);
      if (alliesAtGoal >= softCrowdCap) {
        crowdPenalty = Math.min(26, (alliesAtGoal - softCrowdCap + 1) * 6.5);
      }
    }
    const jitterScale = o.tag === "bombrun" || o.tag === "volley" ? 0 : 2.4 + p.mind.independence * 5.2;
    const personalJitter = jitterScale > 0 ? (mindRand(p.mind) - 0.5) * jitterScale : 0;
    const score = o.score + bias - crowdPenalty + personalJitter + m.rng() * sk.noise + (o.tag === p.goalTag ? 8 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = o;
    }
  }
  if (!best) {
    p.foe = -1;
    return [0, m.bases[enemyTeam].z * 0.6];
  }
  if (best.tag === "regroup" && p.goalTag !== "regroup") tryBotCallout(m, p, "regroup", undefined, true, 1.3);
  if (best.tag === "wingman" && p.goalTag !== "wingman") tryBotCallout(m, p, "ack", undefined, false, 1.4);
  if (best.tag === "help" && p.goalTag !== "help") {
    tryBotCallout(m, p, "coming", undefined, false, 1.4);
    const n = answers(m);
    n.set(p.mind.helpId, (n.get(p.mind.helpId) ?? 0) + 1);
  }
  if (best.tag.startsWith("stage") && !p.goalTag.startsWith("stage")) tryBotCallout(m, p, "gather", undefined, true, 0.9);
  p.goalTag = best.tag;
  p.foe = best.foe ?? -1;
  p.mind.posted = !!best.post;
  if (best.post) return holdPost(m, p, best.post, sk);
  return [best.x, best.z];
}

/**
 * Where to stand at an objective, picked the way a person picks a spot: facing the way trouble comes from, by cover or
 * on a rise when there's some, and clear of where teammates stand. It's kept a while, with a step or two about it now
 * and then the way people shift their feet, and picked afresh once it has served its time, the objective has moved, or
 * the bot has been somewhere else. Better players pick better spots: a beginner is as likely to stand anywhere.
 * (Spots used to slide round a ring by the clock, so bots walked circles round flags.)
 */
function holdPost(m: Match, p: Player, spec: PostSpec, sk: Skill): [number, number] {
  const mind = p.mind;
  const tl = Math.hypot(spec.tx, spec.tz);
  // Its time at the spot only starts once it gets there.
  if (mind.postKey === spec.key && Math.hypot(p.x - mind.postX, p.z - mind.postZ) > 6) mind.postT = Math.max(mind.postT, spec.hold[0]);
  if (mind.postKey !== spec.key || mind.postT <= 0 || Math.hypot(mind.postX - spec.cx, mind.postZ - spec.cz) > spec.rMax + 4) {
    const flyer = flies(p.def);
    const swims = !!spec.swim && wetBias(m, p) > 0;
    // Where teammates already stand round here, or are headed to stand.
    const spots: Array<[number, number]> = [];
    for (const o of queryPlayers(m, spec.cx, spec.cz, spec.rMax + 16)) {
      if (o === p || o.team !== p.team || o.out > 0) continue;
      if (o.mind.postKey === spec.key && o.mind.postT > 0) spots.push([o.mind.postX, o.mind.postZ]);
      else if (Math.hypot(o.x - spec.cx, o.z - spec.cz) < spec.rMax + 6) spots.push([o.x, o.z]);
    }
    const ahead = tl > 0 ? Math.atan2(spec.tx, spec.tz) : mindRand(mind) * Math.PI * 2;
    const h0 = groundHeight(spec.cx, spec.cz);
    // With the sea in, a swimmer keeps the water at its back.
    const water = !swims && m.field.tide ? waterBy(m, p, spec.cx, spec.cz) : null;
    let best = -Infinity;
    for (let k = 0; k < 10; k++) {
      const a = ahead + (mindRand(mind) - 0.5) * (tl > 0 ? 2.6 : Math.PI * 2);
      const r = spec.rMin + mindRand(mind) * (spec.rMax - spec.rMin);
      const x = clamp(spec.cx + Math.sin(a) * r, 6 - WORLD_HALF_X, WORLD_HALF_X - 6);
      const z = clamp(spec.cz + Math.cos(a) * r, 6 - WORLD_HALF_Z, WORLD_HALF_Z - 6);
      let sc = mindRand(mind) * (1.5 + (1 - sk.tactics) * 4);
      // Out on the side they'll come from.
      if (tl > 0) sc += ((Math.sin(a) * spec.tx + Math.cos(a) * spec.tz) / tl) * 3 * (0.3 + 0.7 * sk.tactics);
      if (!flyer) {
        if (isLava(m, x, z) || (shunsWater(p.def) && isWater(m, x, z))) sc -= 50;
        if (swims && !wet(m, x, z)) sc -= 30;
        if (water) sc -= 0.15 * Math.hypot(water[0] - x, water[1] - z);
        // A rise to see from.
        sc += clamp(groundHeight(x, z) - h0, -2, 2) * 0.6;
        // Tucked in by a wall, not inside one.
        for (const b of m.buildings) {
          if (b.state === "destroyed" || Math.abs(b.x - x) > 14 || Math.abs(b.z - z) > 14) continue;
          const gap = Math.hypot(b.x - x, b.z - z) - Math.max(b.w, b.d) * 0.6;
          if (gap < 0.5) sc -= 20;
          else if (gap < 5) sc += 2.5;
        }
      }
      // Clear of teammates.
      for (const [ox, oz] of spots) {
        const d = Math.hypot(ox - x, oz - z);
        if (d < 7) sc -= (7 - d) * 1.2;
      }
      if (sc > best) {
        best = sc;
        mind.postX = x;
        mind.postZ = z;
        const ol = Math.hypot(x - spec.cx, z - spec.cz) || 1;
        [mind.postFX, mind.postFZ] = tl > 0 ? [spec.tx / tl, spec.tz / tl] : [(x - spec.cx) / ol, (z - spec.cz) / ol];
      }
    }
    mind.postKey = spec.key;
    mind.postT = spec.hold[0] + mindRand(mind) * (spec.hold[1] - spec.hold[0]);
    mind.stepT = 0.6 + mindRand(mind) * 1.2;
    mind.stepX = mind.stepZ = 0;
  } else if (mind.stepT <= 0) {
    // A step or two to one side or the other, as people shift about while they hold a spot.
    mind.stepT = 1.3 + mindRand(mind) * 1.6;
    const side = mindRand(mind) < 0.5 ? -1 : 1;
    const len = 1.2 + mindRand(mind) * 1.6;
    const fwd = (mindRand(mind) - 0.5) * 1.2;
    const [fx, fz] = mind.postFX || mind.postFZ ? [mind.postFX, mind.postFZ] : [Math.sin(p.heading), Math.cos(p.heading)];
    mind.stepX = fz * side * len + fx * fwd;
    mind.stepZ = -fx * side * len + fz * fwd;
    if (!flies(p.def) && (isLava(m, mind.postX + mind.stepX, mind.postZ + mind.stepZ) || (shunsWater(p.def) && isWater(m, mind.postX + mind.stepX, mind.postZ + mind.stepZ)))) {
      mind.stepX = -mind.stepX;
      mind.stepZ = -mind.stepZ;
    }
  }
  return [mind.postX + mind.stepX, mind.postZ + mind.stepZ];
}

/**
 * The rivals a bot knows are about, out of those near it, the way a person playing would: the ones in front of it it
 * can see (a flyer, up high, sees all round), any close enough to hear, a diver only when right by it, and the few
 * nearest it has noticed in the last few seconds and is keeping track of. It also knows of any a teammate within
 * earshot has just called out. Flag carriers everyone knows about, and so do a Patrol Python's team about whoever it
 * has marked.
 */
function noticeRivals(m: Match, p: Player, sk: Skill, rivals: Player[]): Player[] {
  const s = mapScale();
  const mind = p.mind;
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  const sight = (38 + 17 * sk.tactics) * s;
  const earshot = 35 * s;
  const memory = 2 + 1.5 * sk.tactics;
  const allRound = flies(p.def) || mind.quirk === "scan";
  const seen: Player[] = [];
  const seenD: number[] = [];
  const known: Player[] = [];
  for (const o of rivals) {
    if (unseen(p, o)) continue;
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const d = Math.hypot(dx, dz) || 0.01;
    let sees: boolean;
    if (o.diving) sees = d < 5;
    else if (d < 10) sees = true;
    else sees = d < sight && (allRound || (dx * fx + dz * fz) / d > 0.26) && !wallBetween(m, p.x, p.z, o.x, o.z) && !(d > 16 && hillBetween(p, o));
    const heard = m.time - (o.spotT ?? -1e9);
    if (sees) {
      seen.push(o);
      seenD.push(d);
      // Calling it out: teammates within earshot of here know about it for a few seconds.
      if (heard > 1) {
        if (d > 14 && heard > 8) tryBotCallout(m, p, "spotted", undefined, false, 0.5);
        o.spotT = m.time;
        o.spotX = p.x;
        o.spotZ = p.z;
      }
      known.push(o);
    } else if (o.carrying >= 0 || o.markT > 0 || knowsRival(mind, o.id, m.time, memory) || (heard <= memory && Math.hypot((o.spotX ?? 0) - p.x, (o.spotZ ?? 0) - p.z) < earshot)) {
      known.push(o);
    }
  }
  // It keeps track of the few nearest it can see, not every one in a crowd.
  if (seen.length > 6) {
    const order = seen.map((_, i) => i).sort((a, b) => seenD[a] - seenD[b]);
    for (let i = 0; i < 6; i++) noteRival(mind, seen[order[i]].id, m.time);
  } else for (const o of seen) noteRival(mind, o.id, m.time);
  return known;
}

/**
 * Whether a rise of ground hides o from p: the line from where a person playing p would be looking from (a few metres
 * up, as the camera is) to the top of o passes under a hill or over the far side of the island's dome.
 */
function hillBetween(p: Player, o: Player): boolean {
  return groundHides(p.x, p.y + 4, p.z, o.x, o.y + 1.2, o.z);
}

/** Whether the ground rises over the line from (ax, ay, az) to (bx, by, bz) anywhere along it. */
function groundHides(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  for (let k = 1; k < 5; k++) {
    const t = k * 0.2;
    if (sightHeight(ax + (bx - ax) * t, az + (bz - az) * t) > ay + (by - ay) * t + 0.3) return true;
  }
  return false;
}

/**
 * Backing off hurt, the way a person playing does. On its last hit (the careful a little before; the bold only once they're
 * losing the fight: down against a fresher rival, or two of them), it goes where it can heal: a teammate's healing flag, a
 * medic, a teammate who isn't past the rivals, or out of their sight round a building or over a rise close by; home only
 * when nothing is nearer. Then it lies low there a while until it has healed, rather than walk back into the same fight.
 */
function backOff(m: Match, p: Player, sk: Skill, enemies: Player[], job: string, add: (tag: string, score: number, x: number, z: number) => void): void {
  const mind = p.mind;
  if (!sk.cautious || p.carrying >= 0 || (m.mode === "horde" && p.team === 1)) return;
  // Flying off in a line from a person's bomber would only give its gun a longer look: it stays in the fight.
  const quarry = duelWith(m, p);
  if (quarry && overBomber(m, p, quarry, sk)) {
    mind.fleeT = 0;
    return;
  }
  const careful = mind.boldness < 0.4 || mind.mood === "cautious";
  const bold = !careful && (mind.boldness > 0.68 || mind.mood === "bold");
  const s = mapScale();
  const fleeing = mind.fleeT > 0;
  // Healed enough to go again.
  if (p.hp >= Math.min(p.maxHp, Math.max(2, p.maxHp * 0.6))) {
    mind.fleeT = 0;
    return;
  }
  const reach = (fleeing ? 22 : 16) * s;
  let n = 0;
  let worst = 0;
  let ux = 0;
  let uz = 0;
  let nearest: Player | undefined;
  let nearestD = Infinity;
  for (const o of enemies) {
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const d = Math.hypot(dx, dz) || 0.01;
    if (d > reach) continue;
    n++;
    worst = Math.max(worst, o.hp);
    ux += dx / d;
    uz += dz / d;
    if (d < nearestD) [nearest, nearestD] = [o, d];
  }
  const log = p.damageLog;
  const hitBy = log.length && m.time - log[log.length - 1].at < 2.5 ? m.players[log[log.length - 1].by] : undefined;
  if (!n && !hitBy) {
    // Nobody about: it lies low where it went until it's healed.
    if (fleeing) add("retreat", 80, mind.fleeX, mind.fleeZ);
    return;
  }
  const losing = n >= 2 || worst > p.hp;
  const go = fleeing || (p.hp <= (careful ? 1.5 : 1) && (!bold || losing));
  if (!go) return;
  // Which way the trouble is: the rivals about, or whoever just hit it.
  if (!n && hitBy) [ux, uz] = [hitBy.x - p.x, hitBy.z - p.z];
  const ul = Math.hypot(ux, uz) || 1;
  ux /= ul;
  uz /= ul;
  const swimmer = wetBias(m, p) > 0 && wet(m, p.x, p.z);
  let bx = 0;
  let bz = 0;
  let best = Infinity;
  let toMedic = false;
  const consider = (x: number, z: number, cost: number, medic = false) => {
    const dx = x - p.x;
    const dz = z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    // Nowhere past the rivals; a swimmer keeps to the water; and where it was already headed, unless something's better.
    const toward = (dx * ux + dz * uz) / d;
    if (toward > 0.3) cost += 40 * toward;
    if (swimmer && !wet(m, x, z)) cost += 15;
    if (fleeing && Math.hypot(x - mind.fleeX, z - mind.fleeZ) < 6) cost -= 6;
    if (cost < best) [best, bx, bz, toMedic] = [cost, x, z, medic];
  };
  const range = 50 * s;
  for (const hf of m.healFlags) {
    const d = Math.hypot(hf.x - p.x, hf.z - p.z);
    if (hf.team === p.team && hf.life > 2 && d < range) consider(hf.x - ux * hf.radius * 0.4, hf.z - uz * hf.radius * 0.4, d * 0.6 - 12, true);
  }
  for (const t of queryPlayers(m, p.x, p.z, range)) {
    if (t === p || t.team !== p.team || t.out > 0) continue;
    const dx = t.x - p.x;
    const dz = t.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > range || d < 4) continue;
    if (t.medic && !p.medic) consider(t.x - ux * 3, t.z - uz * 3, d * 0.8 - 6, true);
    else if (t.stun <= 0 && t.hp >= 2) consider(t.x - (dx / d) * 3, t.z - (dz / d) * 3, d + 4);
  }
  // With the sea in, a swimmer's way out is the channel: a diver can't be hit.
  if (!swimmer && m.mode === "conquest" && wetBias(m, p) > 0 && seaIn(m)) {
    const w = waterNear(m, p.x, p.z, 40);
    if (w) consider(w[0], w[1], Math.hypot(w[0] - p.x, w[1] - p.z) * 0.6 - 4);
  }
  // Out of their sight, close by.
  const from = nearest ?? hitBy;
  if (from) {
    const away = Math.atan2(-ux, -uz);
    const air = flies(p.def);
    for (let k = 0; k < 7; k++) {
      const a = away + (k - 3) * 0.4;
      const r = (14 + (k % 3) * 4) * s;
      const x = p.x + Math.sin(a) * r;
      const z = p.z + Math.cos(a) * r;
      if (!inWorld(x, z) || (!air && (isLava(m, x, z) || (shunsWater(p.def) && isWater(m, x, z))))) continue;
      const hidden = wallBetween(m, from.x, from.z, x, z) || groundHides(from.x, from.y + 4, from.z, x, surfaceHeight(m, x, z) + 1.2, z);
      consider(x, z, r * 0.4 + (hidden ? 6 : 24));
    }
  }
  // Home, or one of its team's respawn flags: always there.
  for (const b of m.bases) if (b.team === p.team) consider(b.x, b.z, Math.hypot(b.x - p.x, b.z - p.z) * 1.1 + 18);
  for (const f of m.respawns) if (f.team === p.team) consider(f.x, f.z, Math.hypot(f.x - p.x, f.z - p.z) * 1.1 + 18);
  if (best === Infinity) return;
  if (!fleeing) tryBotCallout(m, p, toMedic ? "medic_need" : "regroup", undefined, toMedic);
  mind.fleeT = 4;
  mind.fleeX = bx;
  mind.fleeZ = bz;
  add("retreat", (job === "hunt" || job === "save" ? 78 : 90) + (losing ? 3 : 0), bx, bz);
}

/** Whether a standing building blocks the view from (ax, az) to (bx, bz). */
export function wallBetween(m: Match, ax: number, az: number, bx: number, bz: number): boolean {
  if (!m.buildings.length) return false;
  const vx = bx - ax;
  const vz = bz - az;
  const vv = vx * vx + vz * vz || 1;
  const lox = Math.min(ax, bx);
  const hix = Math.max(ax, bx);
  const loz = Math.min(az, bz);
  const hiz = Math.max(az, bz);
  for (const b of m.buildings) {
    if (b.state === "destroyed") continue;
    const r = Math.min(b.w, b.d) * 0.5;
    if (b.x < lox - r || b.x > hix + r || b.z < loz - r || b.z > hiz + r) continue;
    const t = clamp(((b.x - ax) * vx + (b.z - az) * vz) / vv, 0, 1);
    if (Math.hypot(ax + vx * t - b.x, az + vz * t - b.z) < r) return true;
  }
  return false;
}

/**
 * What flyers do for the team from the air, beyond a plain fight: bomb runs on a bunch of rivals once the bomb is
 * loaded, the Glide Fish's volley at a prize (a flag carrier or a rival on its last hit), and cover for a teammate
 * that rivals are closing on, flag carriers first, strafing whoever is pressing them.
 */
/** Reused by flyerRoles for its crowd counts (see PointGrid). */
const flyerGrid = new PointGrid();
/** Cells a little wider than the distance tested, so rounding at a cell's edge can never leave a point out. */
const GRID_SPARE = 0.5;

function flyerRoles(
  m: Match,
  p: Player,
  sk: Skill,
  enemies: Player[],
  add: (tag: string, score: number, x: number, z: number, foe?: number) => void,
  far: (o: { x: number; z: number }) => number,
  shared: (o: { x: number; z: number }, max: number) => boolean,
): void {
  const s = mapScale();
  const reach = 45 * s;
  const d2 = (a: { x: number; z: number }, b: { x: number; z: number }) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
  // Only rivals within reach (and a fight's width beyond) matter here; big matches have many more than that.
  const around = enemies.filter((e) => d2(e, p) < (reach + 12) ** 2);
  if (p.bombCd <= 0 && p.def.special !== "missiles" && p.def.special !== "jetmissile" && p.def.special !== "groundmissile") {
    let best: Player | undefined;
    let bestN = 1;
    const r2 = tune.bombRadius ** 2;
    // Each rival is counted against only those in its own and the next cells of a grid a bomb's width across, not all of them.
    flyerGrid.build(around, p.x, p.z, reach + 12, tune.bombRadius + GRID_SPARE);
    for (const e of around) {
      if (d2(e, p) > reach * reach) continue;
      let n = 0;
      flyerGrid.near(e.x, e.z);
      const found = flyerGrid.found;
      for (let k = 0; k < flyerGrid.count; k++) if (d2(around[found[k]], e) < r2) n++;
      if (n > bestN || (n === bestN && best && e.carrying >= 0)) [best, bestN] = [e, n];
    }
    // Only another flyer closer to the bunch takes the run instead; the ground fighting there is what makes it worth bombing.
    let taken = false;
    if (best) {
      const pd = Math.hypot(p.x - best.x, p.z - best.z);
      m.spatial.forEachNear(m.players, best.x, best.z, pd + 1, (t) => {
        if (t !== p && t.team === p.team && flies(t.def) && t.out <= 0 && Math.hypot(t.x - best!.x, t.z - best!.z) < pd) {
          taken = true;
          return false;
        }
      });
    }
    if (best && !taken) add("bombrun", 70 + 5 * Math.min(bestN, 4) - 1.5 * far(best), best.x, best.z);
  }
  if (p.bombCd <= 0 && (p.def.special === "missiles" || p.def.special === "jetmissile" || p.def.special === "groundmissile")) {
    const prize = nearest(
      p,
      enemies.filter((o) => o.carrying >= 0 || o.hp === 1),
      40 * s,
    );
    if (prize) add("volley", 74 - far(prize), prize.x, prize.z);
  }
  // Dogfight: a rival flyer about, above all one harrying a teammate flyer or carrying a flag, is for the flyers to
  // chase down; the ground can't reach it once it climbs.
  let ace: Player | undefined;
  let aceScore = -Infinity;
  for (const e of around) {
    if (!flies(e.def) || e.out > 0 || d2(e, p) > reach * reach || !shared(e, 2)) continue;
    const sc = (e.carrying >= 0 ? 16 : 0) + (e.hp <= 1 ? 6 : 0) - 1.3 * far(e);
    if (sc > aceScore) [ace, aceScore] = [e, sc];
  }
  if (ace) add("dogfight", 64 + aceScore, ...lead(ace), ace.id);
  // Cover: a teammate on the ground with rivals closing in. Good teams see it from further off.
  if (sk.coord < 1) return;
  let ward: Player | undefined;
  let threat: Player | undefined;
  let worst = 0;
  // Rivals within 12 m of each teammate, from a grid 12 m a cell: own cell and the 8 around it.
  flyerGrid.build(around, p.x, p.z, reach + 12, 12 + GRID_SPARE);
  m.spatial.forEachNear(m.players, p.x, p.z, reach + 1, (t) => {
    if (t.team !== p.team || t === p || t.out > 0 || flies(t.def) || d2(t, p) > reach * reach) return;
    let n = 0;
    let close: Player | undefined;
    let closeD = 144;
    // The nearest, and of equally near ones the first in the list, as a walk down it would pick.
    let closeAt = -1;
    flyerGrid.near(t.x, t.z);
    const found = flyerGrid.found;
    for (let k = 0; k < flyerGrid.count; k++) {
      const i = found[k];
      const o = around[i];
      const d = d2(o, t);
      if (d > 144) continue;
      n++;
      if (d < closeD || (d === closeD && close && i < closeAt)) [close, closeD, closeAt] = [o, d, i];
    }
    const weight = n * (t.carrying >= 0 ? 2.5 : 1) + (t.hp === 1 ? 0.5 : 0);
    if (close && weight > worst) [ward, threat, worst] = [t, close, weight];
  });
  if (ward && threat && shared(threat, 2)) add("cover", 66 + 4 * Math.min(worst, 4) - 1.5 * far(threat), ...lead(threat));
}

/**
 * The teammate a medic looks after. Like a person playing medic, it sticks with someone (for a couple of seconds at
 * least, and longer while they're hurt) rather than flitting between whoever is nearest, and it picks someone no other
 * medic is already tending, away from those that are, so a team's medics spread over its fights. Hurt teammates and
 * flag carriers come first, ground animals before flyers, near before far.
 */
function medicPatient(m: Match, p: Player): Player | undefined {
  const mind = p.mind;
  const s = mapScale();
  const fit = (t: Player | undefined): t is Player => !!t && t.team === p.team && t !== p && t.out <= 0 && !t.medic && !t.downed;
  const cur = mind.patient >= 0 ? m.players[mind.patient] : undefined;
  // Stay with them while they're hurt or the medic hasn't had a moment to look round, unless someone close by needs it
  // more: a teammate hurt right here comes before one at full health, or one hurt far away.
  if (fit(cur) && (cur.hp < cur.maxHp || mind.patientT > 0)) {
    const curD = Math.hypot(cur.x - p.x, cur.z - p.z);
    const hurt = cur.hp < cur.maxHp;
    // Still flying out to someone hurt, it turns to a hurt teammate a good deal nearer that no other medic has, rather
    // than passing them by: the one it's after may have run on, and every second in the air is a second not healing.
    if (hurt && curD > 10 * s) {
      let near: Player | undefined;
      let nearD = Math.min(curD * 0.6, 18 * s);
      for (const t of queryPlayers(m, p.x, p.z, nearD)) {
        const d = Math.hypot(t.x - p.x, t.z - p.z);
        if (t !== cur && fit(t) && t.hp < t.maxHp && d < nearD && !medicTends(m, p, t)) [near, nearD] = [t, d];
      }
      if (near) {
        mind.patient = near.id;
        mind.patientT = 2 + mindRand(mind) * 1.5;
        return near;
      }
    }
    if (hurt && curD < 25 * s) return cur;
    let closer = false;
    for (const t of queryPlayers(m, p.x, p.z, 20 * s)) {
      const d = Math.hypot(t.x - p.x, t.z - p.z);
      if (t !== cur && fit(t) && t.hp < t.maxHp && d < 20 * s && (!hurt || d < curD * 0.5) && !medicTends(m, p, t)) closer = true;
    }
    if (!closer) return cur;
  }
  // Where the team's other medics are and who they're tending.
  const taken = new Set<number>();
  const busy: number[] = [];
  for (const o of m.players) {
    if (o === p || !o.medic || o.team !== p.team || o.out > 0) continue;
    busy.push(o.x, o.z);
    const q = o.mind.patient >= 0 ? m.players[o.mind.patient] : undefined;
    if (q) {
      taken.add(q.id);
      busy.push(q.x, q.z);
    }
  }
  let best: Player | undefined;
  let bestScore = -Infinity;
  const consider = (t: Player) => {
    if (!fit(t)) return;
    const d = Math.hypot(t.x - p.x, t.z - p.z) / s;
    let sc = (t.hp < t.maxHp ? 20 + (t.maxHp - t.hp) * 6 : 0) + (t.carrying >= 0 ? 10 : 0) - d * 0.5 - Math.max(0, d - 30) * 0.5;
    // A flyer or a sprinter outruns a medic's wings; a medic tends those it can keep up with.
    if (flies(t.def)) sc -= 8;
    if (t.def.landSpeed > 13) sc -= 3;
    if (t.id === mind.patient) sc += 4;
    // Someone another medic tends, or close by another medic or its patient, is looked after already.
    if (taken.has(t.id)) sc -= 30;
    else {
      for (let i = 0; i < busy.length; i += 2) {
        if (Math.abs(busy[i] - t.x) < 12 && Math.abs(busy[i + 1] - t.z) < 12 && Math.hypot(busy[i] - t.x, busy[i + 1] - t.z) < 12) {
          sc -= 10;
          break;
        }
      }
    }
    if (sc > bestScore) [best, bestScore] = [t, sc];
  };
  for (const t of queryPlayers(m, p.x, p.z, 60 * s)) if (Math.hypot(t.x - p.x, t.z - p.z) < 60 * s) consider(t);
  if (!best) for (const t of m.players) consider(t);
  mind.patient = best ? (best as Player).id : -1;
  mind.patientT = 2 + mindRand(mind) * 1.5;
  return best;
}

/**
 * A teammate who saw `victim` knocked out close by goes after `killer` for a few seconds, while they're still busy with
 * the knockout: a trade, the way people back each other up, rather than each fighting their own fight.
 */
function callTrade(m: Match, victim: Player, killer: Player): void {
  const s = mapScale();
  // The few in a spot to do something about it: close to where it happened and not far from whoever did it.
  const near: Array<[Player, number]> = [];
  for (const t of queryPlayers(m, killer.x, killer.z, 30 * s)) {
    if (t === victim || t.team !== victim.team || !t.cpu || t.out > 0 || t.carrying >= 0 || t.medic) continue;
    const d = Math.hypot(t.x - killer.x, t.z - killer.z);
    if (d > 30 * s || Math.hypot(t.x - victim.x, t.z - victim.z) > 28 * s) continue;
    near.push([t, d]);
  }
  near.sort((a, b) => a[1] - b[1]);
  let called = false;
  for (const [t] of near.slice(0, 3)) {
    t.mind.tradeId = killer.id;
    t.mind.tradeT = 4;
    noteRival(t.mind, killer.id, m.time);
    if (!called) called = tryBotCallout(m, t, "trade", undefined, false, 1.2);
  }
}

/**
 * A CPU and a person who keep knocking each other out: the second time, either way, the CPU makes it personal for a
 * minute or so, going out of its way to find them, and tells them so. No more than two on a team take it up against
 * the same person at once, so it's a rivalry rather than a mob.
 */
function noteBeef(m: Match, victim: Player, killer: Player): void {
  const bot = victim.cpu && !killer.cpu ? victim : killer.cpu && !victim.cpu ? killer : undefined;
  if (!bot || (m.mode === "horde" && bot.team === 1)) return;
  const person = bot === victim ? killer : victim;
  const mind = bot.mind;
  if (mind.beefId !== person.id) {
    mind.beefId = person.id;
    mind.beef = 0;
  }
  mind.beef++;
  if (mind.beef < 2) return;
  const already = mind.nemesisT > 0;
  if (!already) {
    let others = 0;
    for (const o of m.players) if (o !== bot && o.cpu && o.team === bot.team && o.mind.nemesisT > 0 && o.mind.beefId === person.id) others++;
    if (others >= 2) return;
  }
  mind.nemesisT = 60 + mindRand(mind) * 30;
  if (!already) {
    // Said straight out, not left to the usual chance of a callout: the person should know.
    m.events.push({ kind: "callout", player: bot.id, team: bot.team, kindTag: "nemesis", text: pickBotCallout(mind, "nemesis"), x: bot.x, z: bot.z, ping: false });
  }
}

/** The people at the controls in this match: rebuilt at the start of every step. */
const people: Player[] = [];

/** How long a person has been heading somewhere on purpose: moving near full speed, the same way. */
function trackLead(p: Player): void {
  const top = p.medium === "water" ? p.def.waterSpeed : p.medium === "air" ? p.def.airSpeed : p.def.landSpeed;
  const going = p.out <= 0 && p.speed > top * 0.55;
  const k = 0.05;
  p.leadX = (p.leadX ?? 0) * (1 - k) + (going ? Math.sin(p.heading) * k : 0);
  p.leadZ = (p.leadZ ?? 0) * (1 - k) + (going ? Math.cos(p.heading) * k : 0);
  const steady = Math.hypot(p.leadX, p.leadZ) > 0.6;
  p.leadT = going && steady ? Math.min(6, (p.leadT ?? 0) + STEP) : Math.max(0, (p.leadT ?? 0) - 2 * STEP);
}

/** How many of a person's teammates are already going along with them. */
function wingmen(m: Match, h: Player): number {
  let n = 0;
  m.spatial.forEachNear(m.players, h.x, h.z, 40, (o) => {
    if (o.team === h.team && o.cpu && o.out <= 0 && o.goalTag === "wingman") n++;
  });
  return n;
}

/** Alongside a person on the move, a little behind and off to one side, and where they'll be in a moment. */
function wingSpot(p: Player, h: Player): [number, number] {
  const fx = Math.sin(h.heading);
  const fz = Math.cos(h.heading);
  const side = p.mind.flankSide * 5;
  const ahead = h.speed * 0.8 - 3;
  return [h.x + fx * ahead + fz * side, h.z + fz * ahead - fx * side];
}

/**
 * Where an outnumbered CPU falls back to: the nearest teammate out of the fight round it, and not off the way the rivals
 * are; a step short of them, on its own side.
 */
function regroupSpot(m: Match, p: Player, enemies: Player[], r: number): [number, number] | null {
  const s = mapScale();
  let ex = 0;
  let ez = 0;
  let n = 0;
  for (const o of enemies) {
    if (Math.hypot(o.x - p.x, o.z - p.z) >= r) continue;
    ex += o.x - p.x;
    ez += o.z - p.z;
    n++;
  }
  const el = Math.hypot(ex, ez) || 1;
  let best: Player | undefined;
  let bestCost = Infinity;
  for (const t of queryPlayers(m, p.x, p.z, 60 * s)) {
    if (t === p || t.team !== p.team || t.out > 0 || t.stun > 0) continue;
    const dx = t.x - p.x;
    const dz = t.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < r * 0.8 || d > 60 * s) continue;
    // A teammate past the rivals is no refuge.
    const toward = n ? (dx * ex + dz * ez) / (d * el) : 0;
    const cost = d + (toward > 0.3 ? 40 * toward : 0);
    if (cost < bestCost) [best, bestCost] = [t, cost];
  }
  if (!best) return null;
  const d = Math.hypot(best.x - p.x, best.z - p.z) || 1;
  return [best.x - ((best.x - p.x) / d) * 3, best.z - ((best.z - p.z) / d) * 3];
}


/**
 * The teammate within earshot who has just called for help, or a person on the team plainly outnumbered, that p should
 * go to: the nearest one it isn't already beside, so long as two others aren't already on their way.
 */
function helpCall(m: Match, p: Player): Player | undefined {
  const earshot = 40 * mapScale();
  let best: Player | undefined;
  let bestD = earshot;
  for (const t of helpCallers(m, p.team)) {
    if (t === p || t.out > 0) continue;
    const d = Math.hypot(t.x - p.x, t.z - p.z);
    if (d >= bestD || d < 6) continue;
    const called = t.cpu ? m.time - (t.helpT ?? -1e9) < 4 && Math.hypot((t.helpX ?? 0) - p.x, (t.helpZ ?? 0) - p.z) < earshot : outnumbered(m, t);
    if (!called || (!(p.goalTag === "help" && p.mind.helpId === t.id) && answering(m, t) >= 2)) continue;
    [best, bestD] = [t, d];
  }
  return best;
}

/**
 * The players on a team who might want help just now: CPUs who called in the last few seconds, and the people (who
 * never call, so are judged by what's round them). Worked out once a step, rather than by every bot searching its
 * whole earshot, which on the big maps is most of the field; CPUs calling later in the step are added as they do.
 */
const helpLists = new WeakMap<Match, { tick: number; teams: Player[][] }>();
function helpCallers(m: Match, team: number): Player[] {
  let c = helpLists.get(m);
  if (!c || c.tick !== stepTick) {
    c = { tick: stepTick, teams: [] };
    for (const t of m.players) {
      if (t.out > 0 || (t.cpu && !(m.time - (t.helpT ?? -1e9) < 4))) continue;
      (c.teams[t.team] ??= []).push(t);
    }
    helpLists.set(m, c);
  }
  return (c.teams[team] ??= []);
}

/** Whether rivals close round t outnumber its side there, two or more of them. */
function outnumbered(m: Match, t: Player): boolean {
  const r = 16 * mapScale();
  let foes = 0;
  for (const o of queryPlayers(m, t.x, t.z, r)) {
    if (o.team !== t.team && o.out <= 0 && o.stun <= 0 && Math.hypot(o.x - t.x, o.z - t.z) < r) foes++;
  }
  return foes >= 2 && foes > countNear(m, t.team, t.x, t.z, r);
}

/**
 * How many of t's teammates are on their way to help it: counted once a step for every caller at once, and added to as
 * bots set off later in the step.
 */
const answerLists = new WeakMap<Match, { tick: number; n: Map<number, number> }>();
function answers(m: Match): Map<number, number> {
  let c = answerLists.get(m);
  if (!c || c.tick !== stepTick) {
    c = { tick: stepTick, n: new Map() };
    for (const o of m.players) if (o.goalTag === "help" && o.out <= 0 && o.mind.helpId >= 0) c.n.set(o.mind.helpId, (c.n.get(o.mind.helpId) ?? 0) + 1);
    answerLists.set(m, c);
  }
  return c.n;
}
function answering(m: Match, t: Player): number {
  return answers(m).get(t.id) ?? 0;
}

/** Whether another medic on p's team is already looking after t. */
function medicTends(m: Match, p: Player, t: Player): boolean {
  for (const o of m.players) if (o !== p && o.medic && o.team === p.team && o.out <= 0 && o.mind.patient === t.id) return true;
  return false;
}

/**
 * Where a medic flies to tend its patient: round a spot just behind them, away from the nearest rival (or towards
 * home when none is close), on a slow loop each medic flies its own way round, so it's always in reach of the beam
 * without hovering (it can't) or overshooting and doubling back.
 */
function medicStation(m: Match, p: Player, pat: Player): [number, number] {
  let rival: Player | undefined;
  let rivalD = 30;
  for (const o of queryPlayers(m, pat.x, pat.z, 30)) {
    if (o.team === pat.team || o.out > 0) continue;
    const d = Math.hypot(o.x - pat.x, o.z - pat.z);
    if (d < rivalD) [rival, rivalD] = [o, d];
  }
  const home = nearestBase(m, pat.team, pat.x, pat.z);
  let bx = rival ? pat.x - rival.x : home.x - pat.x;
  let bz = rival ? pat.z - rival.z : home.z - pat.z;
  const bl = Math.hypot(bx, bz) || 1;
  bx /= bl;
  bz /= bl;
  // Where they'll be in a moment, so it keeps up with them rather than trailing.
  const px = pat.x + Math.sin(pat.heading) * pat.speed * 0.5;
  const pz = pat.z + Math.cos(pat.heading) * pat.speed * 0.5;
  const cx = px + bx * 2.5;
  const cz = pz + bz * 2.5;
  // A helicopter can hover, so it simply holds station there.
  if (isHeli(p.def)) return [cx, cz];
  const r = 3;
  if (Math.hypot(p.x - cx, p.z - cz) > r + 6) return [cx, cz];
  const a = Math.atan2(p.x - cx, p.z - cz) + p.mind.flankSide * 0.8;
  return [cx + Math.sin(a) * r, cz + Math.cos(a) * r];
}

/** What sends a CPU somewhere loose (a fight, the middle, a pocket): the options whose coordinates can bend to suit its ground. */
const LOOSE = new Set(["fight", "brawl", "shore", "vendetta", "trade", "nemesis", "pocket", "finish", "support", "cover", "help"]);

/**
 * Each animal fights where it's strong. A swimmer takes its fights to the water: it lines up on a rival from the
 * nearest open water within throwing range, holds the middle out in the channels and lagoons, and goes up on dry land
 * only for the jobs that need it (a flag, a thief, a save). A land animal won't wade in after a rival in the water,
 * where it crawls and can't hit a diver.
 */
function preferOwnGround(m: Match, p: Player, opts: Option[]): void {
  const wb = wetBias(m, p);
  const landBound = shunsWater(p.def) && m.world.liquid === "water";
  if (wb <= 0 && !landBound) return;
  const s = mapScale();
  for (const o of opts) {
    if (o.tag === "station" || o.tag === "unplant") {
      // Score-bias without warping coordinates into water, so swimmers never park in water waiting for a dry station.
      if (wb > 0 && !wet(m, o.x, o.z)) o.score -= 10 * wb;
      continue;
    }
    if (!LOOSE.has(o.tag)) continue;
    const inWater = wet(m, o.x, o.z);
    if (wb > 0 && !inWater) {
      const foe = o.foe !== undefined ? m.players[o.foe] : undefined;
      const w = waterNear(m, o.x, o.z, (foe ? 11 : 18) * s);
      if (w && (!foe || Math.hypot(w[0] - foe.x, w[1] - foe.z) < 13)) {
        o.x = w[0];
        o.z = w[1];
        o.score += 4 * wb;
      } else o.score -= (m.mode === "deathmatch" ? 11 : 5) * wb;
    } else if (wb > 0) o.score += 4 * wb;
    else if (inWater) o.score -= 12;
  }
}

function push(m: Match, p: Player, sk: Skill): number {
  return pushFor(m, p.team, sk);
}

function countNear(m: Match, team: Team, x: number, z: number, r: number): number {
  let n = 0;
  m.spatial.forEachNear(m.players, x, z, r + 1, (o) => {
    if (o.team === team && o.out <= 0 && o.stun <= 0 && Math.abs(o.x - x) < r && Math.abs(o.z - z) < r && Math.hypot(o.x - x, o.z - z) < r) n++;
  });
  return n;
}

/** True when fewer than `max` teammates are already closer to `o` than `p` is. */
function fewCloser(m: Match, p: Player, o: { x: number; z: number }, max: number): boolean {
  const d = (o.x - p.x) ** 2 + (o.z - p.z) ** 2;
  let n = 0;
  const r = Math.sqrt(d);
  let ok = true;
  m.spatial.forEachNear(m.players, o.x, o.z, r + 1, (t) => {
    if (t === p || t.team !== p.team || t.out > 0 || t.stun > 0 || t === o) return;
    if ((o.x - t.x) ** 2 + (o.z - t.z) ** 2 < d && ++n >= max) {
      ok = false;
      return false;
    }
  });
  return ok;
}

/**
 * Where a throw at `o` has to go to meet them: where they'll be once it gets there, or just where they are for CPUs
 * that don't lead and for a bash or a sword. Both the aim a CPU turns to and the check that it's lined up use this.
 */
function aimPoint(p: Player, o: Player, sk: Skill): [number, number] {
  if (!sk.leads || p.def.weapon === "bash" || p.def.weapon === "sword") return [o.x, o.z];
  // Each has its own habit of leading a moving rival a bit too little or too much.
  const t = (Math.hypot(o.x - p.x, o.z - p.z) / (isMoto(p) ? MOTO.speed : isSled(p) ? SLED.gunSpeed : tune.throwSpeed)) * p.mind.leadBias;
  return [o.x + (Math.sin(o.heading) * o.speed + o.kx) * t, o.z + (Math.cos(o.heading) * o.speed + o.kz) * t];
}

/**
 * Which way a CPU means to throw at `o` (an angle), and how near its heading must come to that before it lets go.
 * The first throw at someone new is rushed and often off to one side; the longer it stays on them the more that
 * settles (quicker for better players) and the pickier it gets about letting go. Just after being hit its aim shakes
 * and it throws looser.
 */
export function botAim(p: Player, o: Player, sk: Skill): [number, number] {
  const [ax, az] = aimPoint(p, o, sk);
  const mind = p.mind;
  const on = o.id === mind.aimId;
  const shake = Math.min(1, mind.shakeT / 1.2);
  const aimDisc = isTeamNeuralEnabled(p.team) ? mind.net.tOut[TOUT.AIM_DISCIPLINE] * clamp(0.35 + sk.tactics * 0.65, 0.25, 1) : 0;
  const settleScale = clamp(1 - aimDisc * 0.24, 0.74, 1.24);
  const raw = on ? Math.exp(-mind.aimT / ((0.35 + sk.aimTol * 3) * (1 + 1.5 * shake) * settleScale)) : 1;
  // How far to one side of the rival it would land, in meters: a body-width or two on a rushed throw.
  const sloppy = (0.5 + (0.5 * sk.aimTol) / 0.14) * clamp(1 - aimDisc * 0.18, 0.8, 1.18);
  const err = (on ? mind.aimErr : ((o.id + p.id) % 2 ? 1 : -1) * 1.5) * sloppy;
  const d = Math.max(2, Math.hypot(ax - p.x, az - p.z));
  return [Math.atan2(ax - p.x, az - p.z) + Math.atan2(err * raw, d), sk.aimTol * (0.7 + 0.6 * raw) * (1 + 0.5 * shake)];
}

function lead(o: Player): [number, number] {
  return [o.x + Math.sin(o.heading) * 3, o.z + Math.cos(o.heading) * 3];
}

/**
 * Where to head for now to get to (gx, gz) on a map with a tide: the quickest way over the channels as the sea stands
 * (see crossing.ts). One the water slows to a crawl, sent to a spot in it, makes for dry ground by it instead.
 */
function overChannels(m: Match, p: Player, gx: number, gz: number): [number, number] {
  if (shunsWater(p.def) && isWater(m, gx, gz)) [gx, gz] = dryBy(m, p, gx, gz);
  return wayThrough(m.field, m.time, p.def.landSpeed, p.def.waterSpeed, p.x, p.z, gx, gz);
}

/** The dry ground near (x, z) that's the shortest way from `p`; (x, z) itself with none in reach. */
function dryBy(m: Match, p: Player, x: number, z: number): [number, number] {
  let best: [number, number] = [x, z];
  let bestD = Infinity;
  for (let r = 6; r <= 36 && bestD === Infinity; r += 6) {
    for (let k = 0; k < 12; k++) {
      const tx = x + Math.sin((k / 12) * Math.PI * 2) * r;
      const tz = z + Math.cos((k / 12) * Math.PI * 2) * r;
      const d = Math.hypot(tx - p.x, tz - p.z);
      if (d < bestD && inWorld(tx, tz) && !isWater(m, tx, tz)) [best, bestD] = [[tx, tz], d];
    }
  }
  return best;
}

/** Route a land animal over the best bridge when its goal is across a channel. */
function viaBridge(p: Player, gx: number, gz: number): [number, number] {
  // All land and open sea worlds have no bridges: go straight.
  if (!BRIDGES.length) return [gx, gz];
  const s = mapScale();
  let best: [number, number] | null = null;
  let bestGap = Infinity;
  for (const g of [ZONE_EDGE, -ZONE_EDGE]) {
    const away = Math.abs(p.z - g);
    if ((p.z - g) * (gz - g) >= 0 || away < 5 || away >= bestGap) continue;
    // The bridge closest to the straight line from here to the goal.
    const t = (g - p.z) / (gz - p.z || 1);
    const crossX = p.x + (gx - p.x) * Math.max(0, Math.min(1, t));
    let bx = BRIDGES[0];
    for (const b of BRIDGES) {
      // On a tie each team takes its own side, so the map stays mirrored.
      const gap = Math.abs(b - crossX) - Math.abs(bx - crossX);
      if (gap < -1e-6 || (gap < 1e-6 && (p.team === 0 ? b < bx : b > bx))) bx = b;
    }
    // Line up with the bridge first, then drive across it.
    best = away > 11 * s ? [bx, g + Math.sign(p.z - g) * 9 * s] : [bx, g];
    bestGap = away;
  }
  return best ?? [gx, gz];
}

function nearest<T extends { x: number; z: number }>(p: { x: number; z: number }, list: T[], maxD: number): T | undefined {
  let best: T | undefined;
  let bestD = maxD;
  for (const o of list) {
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

export function wrapAngle(a: number): number {
  // A huge angle (a broken save, a bad snapshot) is folded in one go: stepping 2π at a time would take forever, and
  // past about 1e16 it never ends at all, since a - 2π is then a again.
  if (!(a >= -64 && a <= 64)) a = Number.isFinite(a) ? a % (Math.PI * 2) : 0;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
