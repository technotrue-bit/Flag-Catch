/**
 * Flag Pop. Three lands in a row (yours, the middle, the enemy's), two
 * teams of 8 to 64 animals, flags, bases, firecrackers and power ups.
 *
 * Flow: the title screen, then pick your animal, world, mode and team size,
 * then 3, 2, 1, GO!, then the match (with a pause menu), then results.
 */
import * as THREE from "three";
import { flatTexture, readTextureLimits, worldTexture } from "./texfilter";
import { ANIMALS, ANIMAL_IDS, canBoost, flies, isHeli, isMedicAnimal, lookOf, shunsWater } from "./animals";
import { DeckAim, FLEET, HELI, JETS, gunRange, gunSpot, isCarrier, jetsLeft, shellPath, shellTime, shipAt, shipHearts } from "./carrier";
import { CRAFT_NEAR, DeckCam, type DeckEye, SHIP_VIEW, WATCH } from "./deckcam";
import { BITE, bitePrey, jawsAt } from "./bite";
import { BiteButton, OwnBite } from "./bitebutton";
import { BiteCam, type BiteLook, type BitePose, CLAMP, bitePose, biteRing, inJaws, shutJaws, startBite, stepBite, tossed, viewSide } from "./bitelook";
import { BiteSplash } from "./bitesplash";
import { openJaws } from "./jawshape";
import { CLUSTER_REACH, RIG } from "./bigrig";
import { type TipLook, type TruckLook, buildBomblet, buildRigRocket, poseTipped, poseTruck, rigMats, tipSide, truckLook } from "./rigview";
import { LandRing, ShellDots, ringPaint } from "./landring";
import { allowedAnimals } from "./lineup";
import { GAME_NAME } from "./brand";
import { fillActiveNemeses, nemesisBadgeLayout } from "./nemesis";
import { NemesisBadgePool } from "./nemesis-badge";
import { type Mood, buzz, distanceGain, moodTone, music, setRushWind, setWeatherAmbience, sfx, unlockAudio } from "./audio";
import { Contrails, OWN, Rush, WINGTIPS, contrailStrength, diveRush, smooth, stepSky } from "./contrail";
import { Fx, noiseTexture } from "./fx";
import { type Eyes, Lasers } from "./laser";
import { LIFT, hang, lifted, liftable, liftReady, lifting } from "./lift";
import { STEALTH, cloaked, dodgeWord, gunLine, gunMark, gunSights, raining } from "./stealth";
import { VEIL_OFF, VEIL_ON, VEIL_SEEN, Veil } from "./veil";
import { LASER_EYE, TALON_HOLD, TALON_IN, TALON_OUT, TALON_REACH } from "./stealthshape";
import { DogCam, fitBurst, flyerBox, quarry, slimShot } from "./dogcam";
import { FlyBys, INCOMING, Incoming, passes } from "./incoming";
import { StuntPress } from "./dogfight";
import { type BlastEye, BlastView } from "./blastview";
import { SideAim } from "./sideaim";
import { UnderFire } from "./underfire";
import { DriveGlow, groundStreak, sparkRate } from "./driveglow";
import { DriveTrails, trailHeat } from "./drivetrail";
import { Surface, TireCoat, Tracks, sprayStyle, wheelThrow } from "./spray";
import { DustPuffs, DustRings, RingKind, SPIN_WRAP } from "./wash";
import { type WingFlex, newFlex, stepFlex } from "./wingflex";
import { WAKE_WRAP, Wakes } from "./wake";
import { BASH_LOOK, MECH_STILL, MechBody, type MechPose, SLASH_TIME, SMASH_AT, SMASH_LOOK, mechPose, smashPath } from "./mechpose";
import { MOTO, dualWielding, isMoto, pistolTargets } from "./moto";
import { SLED, hunched, isSled } from "./sled";
import { SledBody, sledPose } from "./sledpose";
import { type FlakeSpot, type IceSpot, STRIP_WIDE, SnowFx, iceSteps } from "./snowfx";
import { COP, camouflaged, held, isPatrol, sideTarget, spinning, streaming } from "./patrol";
import { type LaneSpot, type LockSpot, type MarkSpot, PatrolFx, type StrapSpot, type StripSpot, type BeaconSpot } from "./patrolfx";
import { PATROL } from "./patrolmodel";
import { PatrolBody, patrolPose } from "./patrolpose";
import { MotoBody, motoPose } from "./motopose";
import { type SmokeCloud, SmokeScreens } from "./smoke";
import { BladeFace } from "./bladeface";
import { type CoverSpot, CoverPads } from "./cover";
import { matchCard } from "./loadcard";
import { type DailyResult, type DeathMark, type FeedLine, type GunSight, type MatchStats, type TitleDaily, createHud } from "./hud";
import { shortName, streakTitle } from "./streaks";
import { FrameGuard, domErrorScreen } from "./stumble";
import { leaveGame } from "./leave";
import { reportReady } from "./ready";
import { createControls, flyStick, heliStick, keyBinds, padBinds, reverseStick, scopeStick } from "./input";
import { type Action, keyLabel, padLabel } from "./binds";
import { frameGap, ActionBuffer, SpeculativeDedup, latencyProfile } from "./latency";
import { GrenadeTrigger, type GrenadeShot } from "./grenadetrigger";
import { buildMedicBadge } from "./helimodel";
import { type AnimalRig, BIKE, buildAnimal, FACE_BLINK, FACE_HAPPY, keepAnimalLook, prepareAnimal, prepareSteps, setCoat, setInkScale, TIRE_COLOR } from "./critters";
import { Exhaust } from "./exhaust";
import { Crowd, TOKEN_RANGE } from "./crowd";
import { CapsuleShadows, FLAG_DARK, SHADOW_RUN, SHADOW_X, SHADOW_Z } from "./capsule";
import type { Shade } from "./bake";
import { mergeStatic } from "./merge";
import { bentCull, cullTheBend, curveTheWorld, dip, overHorizon, pinDip } from "./globe";
import { NEAR, type Quarry, pickGoal } from "./wayfind";
import { installAtmosphere } from "./atmos";
import { installShade, type ShadeUniform, shadeFor, shadeToon } from "./shade";
import { Sharpness } from "./quality";
import { frameWork, HeatWatch, Pacer, Steady } from "./perf";
import { CanvasSizer } from "./present";
import { type PerfHud, createPerfHud } from "./perfhud";
import {
  type ConquestFlagRig,
  type CraterRig,
  type FlagRig,
  type HealBeamRig,
  type HealFlagRig,
  type RocketTowerRig,
  buildConquestFlag,
  buildCrater,
  buildCrown,
  buildFlag,
  buildHealBeam,
  buildHealFlag,
  buildHealPickup,
  buildRespawnFlag,
  buildRocketTower,
  toon,
  waveFlag,
  restFlag,
  flyCloth,
} from "./models";
import { FLAG_ENEMY, FLAG_FREE, ME_GLOW, TEAMS } from "./palette";
import { MISSILE_COLORS, buildMissileRig, missileFrame, missileGrow, missileSide, missileWarmers, setMissileSide, shellGlow, updateMissile, type MissileRig } from "./missilelook";
import { type StrykerRig, buildStrykerRig, setStrykerTeamColors, updateStrykerRig } from "./stryker";
import {
  CONQUEST_TARGET,
  DEATHMATCH_TIME,
  type Difficulty,
  HOARD_TARGET,
  ITEMS,
  type Input,
  type Match,
  type Player,
  type Mode,
  NO_INPUT,
  STEP,
  heliYawRate,
  type SimEvent,
  aimTarget,
  createMatch,
  isMode,
  predict,
  sendHumanQuickChat,
  queueCharacter,
  setAnimal,
  barrelDir,
  bellyMount,
  bellyTarget,
  closeGunMount,
  closeGunTarget,
  coverOf,
  coverShielded,
  specialReady,
  muzzle,
  snipeMount,
  snipeMuzzle,
  snipeSide,
  snipeSights,
  sniperCone,
  sniperTarget,
  step,
  tune,
  turretLocked,
  updateMissileLock,
  warmMatch,
  wrapAngle,
  wallLocal,
  wallSpot,
} from "./sim";
import { base64ToBytes, bytesToBase64, decodeCheckpoint, encodeCheckpoint } from "./codec";
import { type Build, HEAVY, KART, type Motion, PATROLLER, Suspension, buildOf, homeOf, plant } from "./suspension";
import { CHASE_FAST, CHASE_FOV, CHASE_REST, CHASE_SWING, CHASE_TURN, HIT_FREEZE, HIT_STOP, HIT_STOP_BIG, Kick, LEAN_MAX, Landing, SURGE, type ShakeOffset, type Spring, TRAUMA_DECAY, chaseRun, chaseTurn, groundRush, shakeAt, springTo, surgeStep, wheelDust } from "./feel";
import * as progressStore from "./progress";
import { type ChallengeMode, type Daily, dailyFor, goalProgress, goalText } from "./daily";
import { type OnlineInfo, startCloud } from "./cloud";
import { listenForSiteDs } from "./site-ds";
import { type OnlineSetup, guestMatch, hostMatch, newSetup } from "./net/match";
import { GuestRoom, HostRoom, type Identity, type Picks, type RoomEnv, type RoomEvents, type RoomState, type Rules, findRooms, newId } from "./net/room";
import { type Signal, localSignal, realtimeSignal } from "./net/signal";
import { type Snap, applyMe, applySnap } from "./net/snap";
import { DELAY, DELAY_RELAYED, EventQueue, SnapBuffer } from "./net/client";
import { InputSender } from "./net/inputs";
import { idKey } from "./net/seal";
import { type Who, checkTicket } from "./net/ticket";
import { type RoomScreen, showBusy, showMessage, showOnlineMenu, showRoom } from "./onlineui";
import { MAPS, SEA_Y, WORLD_HALF_X, WORLD_HALF_Z, groundHeight, isWater, landOf, mapFor, onBridge, presetFor, setSeaLevel, surfaceHeight } from "./terrain";
import { tideLevel, tideLine, turnCalled } from "./tide";
import { seaRoom } from "./searoom";
import { type ButtonNames, COACH_KEY, type Coach, type CoachView, loadCoach, saveCoach, type Tip, TIPS } from "./coach";
import { pickDaytime } from "./daytime";
import { acornSpot, reaches, type Spot } from "./secret";
import { STAR, wornLook } from "./mastery";
import { buildHat, seatHat, spinHat, TRAILS, wornDance } from "./cosmetics";
import { type Celebration, CELEBRATIONS, PARTY_REST, type Party, type PartyCue, celebrateBody, cornersOf, newParty, partyPose, poseOf, stepParty, under } from "./celebrate";
import { openBook } from "./book";
import { openDailyChallenges } from "./challenges-ui";
import { openPhoto, type PhotoMode } from "./photo";
import { PODIUM_SLOTS, buildPodiumOverlay, podiumDistance, podiumGround, podiumSpot, podiumStage, topPlayers, type PodiumOverlay, type PodiumStage , type PodiumCard } from "./podium";
import {
  MatchReplayRecorder,
  PlayOfThePopRunner,
  PodiumBurstPool,
  REPLAY_EVT_CAPTURE,
  REPLAY_EVT_FLAG_BURST,
  REPLAY_EVT_KO,
  TAUNT_DANCE_LABELS,
  TAUNT_TIME,
  applyPodiumTaunt,
  attachPodiumHat,
  disposePodiumHat,
  resolveTop3Cosmetics,
  type PodiumTauntSlot,
  type ReplayActorSample,
  type ReplayFlagSample,
  type ReplayPoseInput,
  type ReplaySceneHost,
} from "./podium-replay";
import { setSetting } from "./settings";
import { WORLDS, worldById } from "./worlds";
import { type World, worldSteps } from "./world";
import { sameWeather } from "./weather";
import { VIEW_NEAR, decal, viewFar } from "./decal";
import { camTurnRate, onSettings, settings } from "./settings";
import { createLook, sceneryFor, wantsCanvasAA } from "./look";
import { isPhone } from "./device";
import { cue } from "./cues";
import { applyDs, ds } from "./ds";
import { detectHoliday } from "./holiday";
import { loading } from "./loading";
import { IdleQueue } from "./preload";
import { TitleCast, type TitleHost, type TitleStage, castOf, titleStage } from "./titlecast";
import { rollTrack } from "./trackshape";
import { type Footing, footing, ringLift, settle } from "./footing";
import { hasPortrait, setPortrait } from "./portraits";
import { shootPortrait, shootPortraitLater } from "./portraitshot";
import { type Steps, breath, drain, inSlices } from "./slices";
import { newKinds, restore as restoreWarm, warmSteps, warmUp } from "./warm";
import { MiniNukes, Nukes, buildNuke, nukeMats } from "./nuke";

const params = new URLSearchParams(location.search);
const store = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();
// Where your last picks are kept. Set before the loads below read them.
const MODE_KEY = "flagcatch.mode";
const DIFFICULTY_KEY = "flagcatch.difficulty";
const SIZE_KEY = "flagcatch.size";
const ANIMAL_KEY = "flagcatch.animal";
const WORLD_KEY = "flagcatch.world";
// Points and unlocks; ?unlock=all opens everything for testing.
const device = progressStore.deviceId(store);
const progress = progressStore.load(store, device);
const unlockAll = params.get("unlock") === "all";
const isOpen = (id: string) => progressStore.unlocked(progress, unlockAll).has(id);
// Saved at once, so a first visit is never mistaken for a player from before unlocks.
progressStore.save(store, progress);
let humanAnimal = ANIMALS[params.get("animal") ?? ""] ? params.get("animal")! : loadAnimal();
if (!isOpen(humanAnimal)) humanAnimal = "lion";
let worldId = WORLDS.some((w) => w.id === params.get("world")) ? params.get("world")! : loadWorld();
if (!isOpen(worldId)) worldId = "home";
// Team size: 8 a side at least, up to 64; ?per= still allows small test games.
// Only the Axolotl can be medic in Flag Pop v1.0.
let humanMedic = isMedicAnimal(humanAnimal);
let difficulty: Difficulty = loadDifficulty();
let perTeam = params.has("per") ? clampInt(Number(params.get("per")), 1, 64) : loadSize();
let hordeWaves = 15;
let hordeTeamSize = 8;
let hordeMaxEnemies = 40;
/** Kill leader crown carried across consecutive rounds of the same mode. */
let sessionCrownLeader = -1;
let sessionCrownMode: Mode | null = null;
/** Recent death spots of player 0 shown as X's on the minimap for 5s after respawn. */
let deathMarks: DeathMark[] = [];
let lastDeathPos: { x: number; z: number } | null = null;
let lastKoByMePos: { x: number; y: number; z: number } | null = null;
let missileBeepCd = 0;
/** Testing: ?nuke=1 keeps the Night Bat's nuke earned, on your own only, and pays no points. */
const nukeParam = params.get("nuke") === "1";
/** ?moves=1 opens the riders at once, and each does its celebration as you pick it. */
const movesParam = params.get("moves") === "1";
const timeParam = params.has("time") ? clampInt(Number(params.get("time")), 20, 900) : 0;
let mode: Mode = isMode(params.get("mode")) ? (params.get("mode") as Mode) : loadMode();
if (!isOpen(mode)) mode = "capture";

const app = document.getElementById("app")!;
// The island is drawn on a small round world (globe.ts); set before any shader is built.
curveTheWorld();
// The air for every material: aerial perspective, low mist and cloud shadows (see atmos.ts).
installAtmosphere();
installShade();
const renderer = new THREE.WebGLRenderer({ antialias: wantsCanvasAA(settings.graphics, isPhone(), window.devicePixelRatio || 1), powerPreference: "high-performance" });
renderer.outputColorSpace = THREE.SRGBColorSpace;
// Asking a shader for its errors waits for the graphics chip, and the page with it: up to 11 seconds in all on a
// simulated iPhone, at 76 shaders. Only worth it while building the game.
renderer.debug.checkShaderErrors = import.meta.env.DEV;
readTextureLimits(renderer);
const isSoftwareGl = (() => {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) ?? "");
    return /swiftshader|llvmpipe|software|mesa offscreen|basic render/i.test(name);
  } catch {
    return false;
  }
})();
// Shadows, glow and the color grade at High graphics (see look.ts).
const look = createLook(renderer);
/** An even 60 on fast screens, or 30 with battery saver (see perf.ts). */
const pacer = new Pacer();
pacer.target = settings.batterySaver ? 30 : 60;
if (import.meta.env.VITE_APP === "1") {
  void import("./appshell").then((m) => {
    if (m.lowPowerVisit) pacer.target = 30;
  });
}
/** Drops to an even 30 when a fight is more than the phone can draw at 60 (see perf.ts). */
let steady = new Steady();
/** Notices the phone slowing itself down as it warms, for the whole visit (see perf.ts). */
const heat = new HeatWatch();
/** Play frames since the start, for asking `heat` only now and then. */
let heatAsk = 0;
/** Frames in a row the view has been still (see stillView) since it was last drawn. */
let stillFrames = 0;
/**
 * The view is held still behind the pause menu: nothing moves in a paused
 * match, so the picture already on the glass is kept rather than drawn again
 * 30 times a second. Same for a paused countdown. Not online (the match goes
 * on there), in photo mode or on the end-of-match lineup (those also count as
 * paused in the HUD).
 */
function stillView(): boolean {
  return (phase === "play" || phase === "countdown") && hud.paused && !net && !photo && !podium;
}
/** The Graphics setting the game is drawn at now. (Not look.level: with no graphics chip to draw with that's always Low.) */
let graphicsWas = settings.graphics;
// Sharp as the Graphics setting and screen allow, easing off if the phone can't keep 60.
let sharpness = newSharpness();
/**
 * The frame rate safety net for this Graphics level. High eases sharpness
 * only down to 1.5 at first; if that isn't enough it gives up its glow, then
 * half its shadow work (see holdSixty), and only then goes all the way to 1x.
 */
function newSharpness(): Sharpness {
  graphicsWas = settings.graphics;
  setCoat(isSoftwareGl ? "low" : settings.graphics);
  if (isSoftwareGl) {
    look.set("low");
    return new Sharpness(1, 1);
  }
  const top = look.set(settings.graphics);
  const s = new Sharpness(top, settings.graphics === "high" ? Math.min(top, 1.5) : 1);
  s.slowMs = slowFrame();
  return s;
}

/** A frame this long missed its beat: 21 ms at 60 frames a second, 42 at 30. */
function slowFrame(): number {
  return (1000 / pacer.target) * 1.26;
}

/** Still dropping frames at the lowest sharpness allowed: give up something else. */
function holdSixty(): void {
  if (!sharpness.struggling()) return;
  if (!look.trim()) sharpness.min = 1;
}
renderer.setPixelRatio(sharpness.ratio);
/** Size and sharpness changes, made only just before a frame is drawn (see present.ts). */
const sizer = new CanvasSizer();
sizer.pixelRatio(sharpness.ratio);
app.appendChild(renderer.domElement);
/** The performance overlay, with ?perf on the link (see perfhud.ts). */
const perfHud: PerfHud | null = params.has("perf") ? createPerfHud(renderer) : null;
/** Times input, update, physics and render each frame for the overlay (null without ?perf). */
const clock = perfHud?.phases ?? null;

const scene = new THREE.Scene();
cullTheBend(scene);
// The scene itself never moves, and hidden things (most of the 256 animals'
// full rigs in Conquest, spare effects) aren't drawn, so three.js needn't
// place them every frame: each is placed again the moment it shows.
scene.matrixAutoUpdate = false;
scene.updateMatrixWorld = function (force?: boolean): void {
  if (this.matrixWorldNeedsUpdate || force) {
    this.matrixWorld.copy(this.matrix);
    this.matrixWorldNeedsUpdate = false;
    force = true;
  }
  for (const c of this.children) if (c.visible || force) c.updateMatrixWorld(force);
};
// Near and far planes as tight as the game allows, so surfaces don't flicker through each other (see decal.ts);
// the far plane follows each island's fog as it is built (makeWorld).
const camera = new THREE.PerspectiveCamera(60, 1, VIEW_NEAR, viewFar(400));

/** The plans the CPU teams opened with last match, kept across visits, so the next match opens differently. Read before the first newMatch below. */
let lastPlans: string[] = (() => {
  try {
    const v = JSON.parse(localStorage.getItem("flagcatch.lastPlans") ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 2) : [];
  } catch {
    return [];
  }
})();

/** Today's Flag while one is being played (from the title screen's daily card or a kept match); null otherwise. */
let dailyRun: Daily | null = null;

/**
 * The first match, whose island is built behind the loading screen. Opening on the title builds the title's own
 * island straight away: building the saved pick's island first (a Conquest one takes seconds on a phone) only to
 * swap it for the title's moments later doubled the wait to open the game.
 */
let match: Match = bootsToTitle() ? titleDemoMatch() : firstMatch();
const myId = () => match.localPlayerId;
const myPlayer = () => match.players[match.localPlayerId] ?? match.players[0];
const myTeam = (): 0 | 1 => myPlayer().team;
const visTeam = (t: 0 | 1): 0 | 1 => (t === myTeam() ? 0 : 1);
/** Whether a match has been played on this island since it was built (see installMatch). */
let islandPlayed = false;
// The island and the riders on it are most of the work of opening the game. On TrueAIGaming that happens inside the
// site's page, which a phone runs on the same thread, so they're built a few milliseconds at a time with a turn for the
// page in between (see slices.ts). Here, before anything below is listening: nothing of the game's can run half set up.
let world: World = await inSlices(islandSteps(true));
await inSlices(riderSteps(match));
const crowd = new Crowd(scene);
/** The island's scenery for this match, at the Graphics setting's detail and holiday theme. */
function makeWorld(): World {
  return drain(islandSteps());
}
/** The same in steps, to be spread out; `patient` ones may wait for the graphics chip (see worldSteps). */
function* islandSteps(patient = false): Steps<World> {
  islandPlayed = false;
  look.setBright(match.world.id === "frost" || match.world.id === "snowpeak");
  // The light is picked each time the island is built, so a rematch on the same island keeps it.
  const time = pickDaytime(settings.daytime, Math.random(), new Date().getHours());
  const holiday = detectHoliday(settings.holiday);
  camera.far = viewFar(match.world.fogFar);
  camera.updateProjectionMatrix();
  setSeaLevel(match.field.level);
  return yield* worldSteps(scene, match, sceneryFor(settings.graphics), renderer, holiday, time, patient);
}
/** Each kind of rider in match `m`, in its team's colors, so making everyone's is only copying (see prepareAnimal). */
function* riderSteps(m: Match): Steps<void> {
  for (const p of m.players) {
    // (A carrier needs its ship and all that flies off it.)
    for (const model of p.def.ship ? ["sharkship", "sharkjet", "sharkheli"] : [lookOf(p.def)]) yield* prepareSteps(model, TEAMS[visTeam(p.team)].color);
  }
}
const fx = new Fx(scene);
const biteSplash = new BiteSplash(scene);
/** What waits till you've seen a ship's jaws shut, and its bow slams down (see CLAMP in bitelook.ts). */
let afterClamp: Array<{ t: number; run: () => void }> = [];
await breath();
/** The Night Bat's nukes going off, and the warning of where one will land (see nuke.ts). */
const nukes = new Nukes(scene, noiseTexture(), tune.nukeRadius);
/** The little mushroom clouds of a Stealth Eagle's bombing run. */
const miniNukes = new MiniNukes(scene, noiseTexture());
/** The Stealth Eagles' laser beams and the burning lines they leave (see laser.ts). */
const lasers = new Lasers(scene, noiseTexture());
/**
 * How far the view has drawn back to watch the Stealth Eagle bring the rain (0 to 1), and how long it stays back after
 * the last bomb is away, for the last of them to land.
 */
let rainView = 0;
let rainWatch = 0;
/** What it adds at full: meters back and up, and how far back and down it looks from the plane, onto the bombs. */
const RAIN_VIEW = { back: 11, up: 5, lookBack: 7, lookDown: 6 };
// Wingtip trails and the rush of a dive (see contrail.ts); made now so the shader warm-up covers them.
const contrails = new Contrails(scene);
await breath();
const rush = new Rush(scene);
/** A rival flyer's rounds as they come at you, and who tears by the lens (see incoming.ts). */
const incoming = new Incoming(scene);
const flyBys = new FlyBys();
// Tire tracks in soft ground (see spray.ts); made now so the shader warm-up covers them.
const tracks = new Tracks(scene);
/** The blown-dust circles under low helicopters (see rotorWash). */
const dustRings = new DustRings(scene);
/** The soft clouds of dust they blow out (see rotorWash). */
const dustPuffs = new DustPuffs(scene);
await breath();
/** Team-color ribbons off the back wheels, on Turbo and in the hardest turns. */
const driveTrails = new DriveTrails(scene);
/** Turbo flames, sparks off the wheels and the ground rushing past. */
const driveGlow = new DriveGlow(scene);
const TRAIL_COLORS = TEAMS.map((t) => new THREE.Color(t.color).offsetHSL(0, 0.15, 0));
/** The streaks of churned white water low flyers leave on the sea (see jetWash); made now so the warm-up covers them. */
const wakes = new Wakes(scene, new THREE.Color("#eaf9fb"));
/** The scene's light on blown dust this frame (see World.light). */
const dustLight = new THREE.Color(1, 1, 1);
/** The same on snow, which stays whiter than dust under an orange sky; and what to color a puff (lit by dustLight) to come out so. */
const snowLight = new THREE.Color(1, 1, 1);
const snowPuff = new THREE.Color(1, 1, 1);
/** Tank Turtle smoke screens (see smoke.ts). */
const smokeScreens = new SmokeScreens(scene);
const smokeList: SmokeCloud[] = [];
/** The cover behind your teammates' raised Mammoth blades, marked on the ground (see cover.ts). */
const coverPads = new CoverPads(scene);
const coverList: CoverSpot[] = [];
/** Half the cover's width behind a blade (as sim's COVER_HALF). */
const COVER_HALF = tune.bladeWide / 2 + tune.coverSlack;
/** The Dozer Mammoth's exhaust smoke (see dozerSmoke); made now so the shader warm-up covers it. */
const exhaust = new Exhaust(scene);
/** The Sled Penguins' ice, snowflakes and flying snow. */
await inSlices(iceSteps());
const snowFx = new SnowFx(scene);
await breath();
/** The Patrol Pythons' slipstreams, spikes, straps, locks and marks. */
const patrolFx = new PatrolFx(scene);
const iceList: IceSpot[] = [];
const flakeList: FlakeSpot[] = [];
/** The island the tracks were pressed into: a new one wipes them. */
let tracksOn: World | null = null;
const controls = createControls(document.body);
// In DS mode only the bottom screen steers; the top one is for watching.
controls.canSteer = (x, y) => (!ds || y >= ds.bottom.y) && (x > window.innerWidth * 0.5) === settings.leftHanded;
const hud = createHud(controls);
// Keys and the pad move round the menus whenever no match is being played,
// and round the respawn choices while you're down in Conquest.
controls.menu = () =>
  phase === "title" || phase === "select" || phase === "results" || hud.paused || match.over || !!photo || (phase === "play" && match.mode === "conquest" && myPlayer().out > 0);

type Phase = "title" | "select" | "countdown" | "play" | "results";
let phase: Phase = "title";

interface PlayerView {
  rig: AnimalRig;
  /** Where its ground ring sits; the rings themselves are drawn in batches (ringBatches). */
  ring: THREE.Group;
  /** Your own animal's halo, arrow and lit up materials. */
  me?: { halo: THREE.Mesh; arrow: THREE.Mesh; mats: THREE.MeshToonMaterial[] };
  /** How much sun (x) and sky (y) reach it, set each frame (see shadeFor), which all its materials share. */
  shade: ShadeUniform;
  /** Its own copies of its toon materials, carrying that shade. */
  mats: THREE.Material[];
  /** Shield bubble or Star glow, made on first use. */
  aura?: THREE.Mesh;
  /** Tank Turtle: when its smoke screen was first seen (view time), how far its turret has risen, and where it points. */
  smokeAt?: number;
  aaK?: number;
  aaYaw?: number;
  /** How far the Tank Turtle's barrel (or the Night Bat's sniping gun) is shown tilted up. */
  gunPitch?: number;
  /** Where the Tank Turtle's close-in gun is shown pointing (turn and tilt), and its kick from the last round (1 to 0). */
  closeYaw?: number;
  closePitch?: number;
  closeKick?: number;
  /** The Stealth Eagle: how fast its barrels still spin (0 to 1), how far its bay is open, and where it's looking. */
  gunSpin?: number;
  /** Stealth Eagle: its cloak, and how far that has come on (0 to 1). */
  veil?: Veil;
  veiled?: number;
  bay?: number;
  lookYaw?: number;
  lookNod?: number;
  /** Stealth Eagle: how its wingtips are bent and tipped by its climb or dive (see wingflex.ts). */
  flex?: WingFlex;
  /** The Night Bat: how far tilted over its belly turret it is and to which side, and where its wingtips are in a flap. */
  tilt?: number;
  tiltSide?: number;
  flapAt?: number;
  /** Sniping: how far it's banked over (1 to its left); and that gun: which side it's out of (1 left, -1 right, 0 put away), how far round, and its kick from the last round. */
  sideBank?: number;
  gunOut?: number;
  gunYaw?: number;
  gunKick?: number;
  /** The red cross a medic wears. */
  badge?: THREE.Group;
  animal: string;
  bank: number;
  spin: number;
  /** Landing squash, 1 just after touchdown. */
  squash: number;
  /** Seconds left of a happy face after banking a flag. */
  cheer: number;
  /** Its celebration, under way or waiting for a quiet moment (see celebrate.ts), and whether that has moved it off its spot. */
  party?: Party;
  moved?: boolean;
  /** Seconds since it last fired, hit out or was hit: it only celebrates once that's over. */
  peace?: number;
  grounded: boolean;
  fallVy: number;
  lastSpeed: number;
  lean: number;
  /** A ride on wheels or tracks: its body on its springs (see suspension.ts), and what those are like. */
  ride?: Suspension;
  build: Readonly<Build>;
  /** How a ride on wheels or tracks lies on the ground under it, and how far up its ring floats (see footing.ts). */
  lie?: Footing;
  ringUp?: number;
  /** Turning (heading change per second, above 0 left) and speeding up (m/s², smoothed), for wheel spray. */
  turn: number;
  accel: number;
  /** Each wheel's last track mark end (x, y, z), NaN when lifted. */
  treads: Float32Array;
  /** A helicopter's dust ring's streaks, turning with its rotor. */
  washSpin?: number;
  /** A helicopter's rotor power, 0 to 1: it spools down to an idle once set down and back up to lift off. */
  rotorPow?: number;
  /** Whether a helicopter was down on its skids last frame, for the puff of dust as it touches down. */
  washLanded?: boolean;
  /** A low flyer's last wake mark on the water (x, z, time, strength, distance along), NaN when not over water (see waterWake). */
  wakeAt?: Float32Array;
  /** Snow, sand or mud built up on its tires (wheeled rides only). */
  coat: TireCoat | null;
  /** Spring speeds for the bank, lean and squash, so they overshoot and settle. */
  bankV?: number;
  leanV?: number;
  squashV?: number;
  /** A throw's kick back (radians of pitch), sprung. */
  recoil?: Spring;
  /** A flyer's barrel roll or loop under way: which, which way (1 right, -1 left), and seconds into it. */
  stunt?: { move: "roll" | "loop"; dir: number; t: number };
  /** Seconds a landed hit holds this animal's pose, shaking in place. */
  freeze?: number;
  /** The Dozer Mammoth: how far its blade shield is up (0 to 1, sprung), each track's travel (m), and smoke owed. */
  bladeK?: number;
  bladeV?: number;
  /** What hits have done to its wall (see bladeface.ts); and on a guest's phone, which isn't told, what's left of another's. */
  bladeFace?: BladeFace;
  bladeLeft?: number;
  bladeMend?: number;
  /** The Mech Frog: its weight (springs) and pose, and the swing (n 2 is the spinning smash) or bash under way. */
  mech?: { body: MechBody; pose: MechPose };
  /** The Dash Panther: what its rider and its wheels are in the middle of, and whether it was hovering last frame. */
  moto?: MotoBody;
  hovering?: boolean;
  /**
   * The Sled Penguin: what it's in the middle of, seconds till its guns go in (counted here, so another phone's shows
   * right too), whether they were out last frame, and where the strip of snow behind it has got to.
   */
  sled?: SledBody;
  gunsT?: number;
  gunsOut?: boolean;
  snowAt?: [number, number, number];
  /** The Patrol Python: what it and its truck are in the middle of; and anyone: seconds since a grapple caught them, and how red a mark has them (0 to 1). */
  patrol?: PatrolBody;
  hookedT?: number;
  markK?: number;
  /** Anyone: seconds left of a boost off their team's ice, and of a rival's frost, as shown; and the frost itself. */
  rushT?: number;
  chillT?: number;
  frost?: THREE.Mesh;
  /** What its paint glows on its own, kept while the frost pales it. */
  frostPaint?: Map<THREE.MeshToonMaterial, THREE.Color>;
  /** Somebody's sticky bomb on it, and seconds to its light's next blink. */
  stuck?: THREE.Object3D;
  stuckBlink?: number;
  slash?: { t: number; n: number };
  bashAt?: number;
  /** The Shark Carrier's bite, from its jaws coming open till the ship lies still again. */
  bite?: BiteLook;
  /** Its raised shield: the barrier, how far out it is (0 to 1, sprung), a hit's flash, and how long it shows it was hit. */
  dome?: THREE.Mesh;
  domeUp?: Spring;
  domeHit?: number;
  domeHurt?: number;
  swoosh?: THREE.Mesh;
  treadL?: number;
  treadR?: number;
  smoke?: number;
  /** The Big Rig Duck's truck: its grill, guns, trailer and rocket (see rigview.ts). */
  truck?: TruckLook;
  /** Knocked over by its bash: how far over, and onto which side. */
  tip?: TipLook;
  /** A Shark Carrier's ship going down: seconds since, and where. */
  sink?: { t: number; x: number; z: number; h: number };
  /** Its deck gun as shown: turned and raised, and its kick from the last shell. */
  deckYaw?: number;
  deckTilt?: number;
  /** A knocked-out animal's tumble off the field before it bursts. */
  tumble?: { t: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number; bounced: boolean; toss?: Record<"from" | "jaws" | "to", { x: number; y: number; z: number }> };
  /** Little stars that circle the head of a stunned animal. */
  stars?: THREE.Group;
  /** How high over it they circle. */
  starsUp?: number;
  /** Woven capture net draped over an enemy stunned by a helicopter's net. */
  netWrap?: THREE.Group;
  /** Remaining visual net-wrap timer (synced via netCatch events for online guests too). */
  netHoldT?: number;
  /** A plane's boost: how far into it the look is (0 off, 1 full, eased), whether it was boosting last frame, and its flames. */
  boostK?: number;
  boosting?: boolean;
  flames?: THREE.Mesh[];
  /** Its meshes, which cast the sun's shadows only while near the camera. */
  casters: THREE.Object3D[];
  casting: boolean;
  /** Its kind and team, naming its crowd batch (see crowd.ts). */
  key: string;
  /** Drawn hanging from a Stealth Eagle's talons last frame (see hangFrom). */
  hung?: boolean;
  /** A Stealth Eagle's talons: how far down they reach (0 to 1), and how far each is swung out. */
  clutch?: number;
  splay?: [number, number];
  /** Drawn this frame in any form (its rig, a crowd batch or a stand-in). */
  shown: boolean;
  /** Your hat (your own animal only). */
  hat?: THREE.Object3D;
}
let views: PlayerView[] = [];
/**
 * A Shark Carrier has three views, one of which is in `views` at a time: its ship, its flight of jets and its
 * helicopter. The others wait here by `id:model`, made as they're first needed. The ship is still drawn from here,
 * lying at anchor, while its captain flies (see shipAtAnchor).
 */
const FLEET_MODELS: ReadonlySet<string> = new Set(["sharkship", "sharkjet", "sharkheli"]);
const hangar = new Map<string, PlayerView>();
/** The two jets that fly with each flight's leader, how many of them showed last frame, and where. */
interface Wingmen {
  rigs: AnimalRig[];
  mats: THREE.Material[];
  shade: ShadeUniform;
  up: number;
  at: THREE.Vector3[];
}
const wingmen = new Map<number, Wingmen>();
/** Which model a player is drawn with: a carrier is the whole ship in a match, and a toy of it on the pick screen. */
function modelOf(p: Player): string {
  if (p.def.ship) return phase === "select" && p.id === myId() ? p.def.id : "sharkship";
  return lookOf(p.def);
}
/** How much taller a ship stands than everyone else, for what hangs over its head. */
const SHIP_TALL = 3.8;
const tallOf = (p: Player): number => (p.def.ship ? SHIP_TALL : 0);
/**
 * Where each animal was one sim step ago. The sim ticks at 60 Hz but phones
 * draw at 60 or 120, so animals and the camera are drawn part way between
 * the last two steps, which keeps motion smooth at any frame rate.
 */
let prev = new Float32Array(0);
let alpha = 1;
const ip = { x: 0, y: 0, z: 0, h: 0 };
function snapshot(): void {
  if (prev.length !== match.players.length * 4) prev = new Float32Array(match.players.length * 4);
  for (const p of match.players) keep(p);
}
/** Remember where `p` is now, as the start of the next step's in-between drawing. */
function keep(p: Match["players"][number]): void {
  const k = p.id * 4;
  prev[k] = p.x;
  prev[k + 1] = p.y;
  prev[k + 2] = p.z;
  prev[k + 3] = p.heading;
}
/** The drawn position of `p` this frame. */
function drawn(p: Match["players"][number]): typeof ip {
  const at = drawnFlat(p);
  // Out toward the horizon the drawn sea swells (see World.swellAt): an animal in the water far off rides it.
  if (p.medium === "water") at.y += world.swellAt(at.x, at.z, camera.position);
  return at;
}
/**
 * Picking a rider, yours is drawn on your base's pad (where nothing stands in the way, as on the title), on the left
 * of the screen with its face to you. Null any other time.
 */
let riderStage: { match: Match; stage: TitleStage } | null = null;
function riderSpot(): TitleStage | null {
  if (phase !== "select" || ds || !hud.pickingRider) return null;
  if (riderStage?.match !== match) riderStage = { match, stage: titleStage(match) };
  return riderStage.stage;
}
/** On a phone held sideways the name and numbers cover more of the picture: stand back, and lift the rider over them. */
const riderLow = (): boolean => camera.aspect > 1.8;
const riderDist = (): number => (riderLow() ? 7.1 : 6.2);
/** How far right of your rider the camera stands, so the tiles have the rest of the screen. */
const riderSide = (): number => 0.6 * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * riderDist();
function drawnFlat(p: Match["players"][number]): typeof ip {
  const spot = p.id === myId() ? riderSpot() : null;
  if (spot) {
    ip.x = spot.x;
    ip.z = spot.z;
    ip.y = podiumGround(spot.x, spot.z) + (flies(p.def) ? 0.7 : 0);
    // Turned a little toward the tiles, looking about.
    ip.h = Math.atan2(spot.dx, spot.dz) + Math.atan2(riderSide(), riderDist()) + 0.12 + (settings.reduceMotion ? 0 : Math.sin(performance.now() * 0.0007) * 0.25);
    return ip;
  }
  const k = p.id * 4;
  if (prev.length <= k || Math.abs(prev[k] - p.x) + Math.abs(prev[k + 2] - p.z) > 6) {
    ip.x = p.x;
    ip.y = p.y;
    ip.z = p.z;
    ip.h = p.heading;
    return ip;
  }
  ip.x = prev[k] + (p.x - prev[k]) * alpha;
  ip.y = prev[k + 1] + (p.y - prev[k + 1]) * alpha;
  ip.z = prev[k + 2] + (p.z - prev[k + 2]) * alpha;
  ip.h = prev[k + 3] + wrapAngle(p.heading - prev[k + 3]) * alpha;
  if (p.id === myId() && fix.lengthSq() > 0) {
    ip.x += fix.x;
    ip.y += fix.y;
    ip.z += fix.z;
  }
  return ip;
}
/**
 * Online, when the host's word moves your animal a little from where this phone had it, the difference is drawn
 * away over a moment instead of jumping. Zero offline.
 */
const fix = new THREE.Vector3();
/** Leaves an animal's drawn position where it is now: online, everyone else is placed straight from the host. */
function pin(p: Match["players"][number]): void {
  if (prev.length >= (p.id + 1) * 4) keep(p);
}
const flagViews: FlagRig[] = [];
/** Each flag's shade (see shadeToon) and its own copies of its materials, which carry it. */
const flagShades: ShadeUniform[] = [];
const flagMats: THREE.Material[] = [];
const controlFlagViews: ConquestFlagRig[] = [];
const towerViews = new Map<number, RocketTowerRig>();
let strykerView: StrykerRig | null = null;
const craterViews = new Map<number, CraterRig>();
const miniFishViews = new Map<number, AnimalRig>();
const healFlagViews = new Map<number, HealFlagRig>();
const healPickupViews = new Map<number, ReturnType<typeof buildHealPickup>>();
const healBeams: HealBeamRig[] = [];
const beamFrom = new THREE.Vector3();
const beamTo = new THREE.Vector3();
/** Seconds a broken heal beam takes to snap back into the helicopter, and a fresh one to reach its teammate. */
const BEAM_SNAP = 0.32;
const BEAM_REACH = 0.14;
/**
 * Each medic's beam as last drawn: who it's on and for how long, or, once it
 * breaks, where its end was as it snaps back into the helicopter.
 */
const beamLinks = new Map<number, { target: number; age: number; snapT: number; end: THREE.Vector3 }>();
/**
 * The lineup at the end of a match (see podium.ts and startPodium): the five
 * best players on the island they played, facing you. While it's up the
 * match's own animals, the flags on their backs, shots and beams are hidden
 * (`staged`), so only the five stand on the field.
 */
interface PodiumRun {
  phase: "replay" | "podium";
  replay: PlayOfThePopRunner<PlayerView> | null;
  bursts: PodiumBurstPool;
  stage: PodiumStage;
  /** Each place's player, its animal and a stand-in for it that animate() poses, best first. */
  cast: Array<{
    p: Match["players"][number];
    v: PlayerView;
    pose: Match["players"][number];
    landed: boolean;
    /** Whether the winner has done its celebration. */
    cheered: boolean;
    winner: boolean;
    taunt: PodiumTauntSlot | null;
  }>;
  overlay: PodiumOverlay | null;
  head: { title: string; color: string; line: string };
  cards: PodiumCard[];
  humanTop3Idx: number;
  /** Seconds the podium lineup has been up. */
  age: number;
  /** Extra wait seconds granted when the player celebrates on the stand. */
  bonusWait: number;
  /** What comes after it: the results card. */
  next: () => void;
}
let podium: PodiumRun | null = null;
const ANIMAL_INDEX = new Map<string, number>(ANIMAL_IDS.map((id, i) => [id, i]));
const replayRecorder = new MatchReplayRecorder();
const replayActorPool: Array<{
  id: number;
  animalIdx: number;
  team: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  steer: number;
  alive: boolean;
  hasFlag: boolean;
  boost: boolean;
  medic: boolean;
  craft: number;
}> = [];
const replayFlagPool: Array<{
  x: number;
  y: number;
  z: number;
  carrierId: number;
  team: 0 | 1;
  active: boolean;
}> = [];
function sampleReplayFrame(): void {
  const players = match.players;
  const n = Math.min(players.length, 24);
  while (replayActorPool.length < n) {
    replayActorPool.push({
      id: 0, animalIdx: 0, team: 0, x: 0, y: 0, z: 0,
      heading: 0, speed: 0, steer: 0, alive: false,
      hasFlag: false, boost: false, medic: false, craft: 0,
    });
  }
  replayActorPool.length = n;
  for (let i = 0; i < n; i++) {
    const p = players[i];
    const s = replayActorPool[i];
    s.id = p.id;
    s.animalIdx = ANIMAL_INDEX.get(p.def.id) ?? 0;
    s.team = visTeam(p.team);
    s.x = p.x;
    s.y = p.y;
    s.z = p.z;
    s.heading = p.heading;
    s.speed = p.speed;
    s.steer = 0;
    s.alive = p.out <= 0;
    s.hasFlag = p.carrying >= 0;
    s.boost = p.turboT > 0 || p.boostOn;
    s.medic = p.medic;
    s.craft = p.craft;
  }
  const flags = match.flags;
  const fn = Math.min(flags.length, 4);
  while (replayFlagPool.length < fn) {
    replayFlagPool.push({ x: 0, y: 0, z: 0, carrierId: -1, team: 0, active: false });
  }
  replayFlagPool.length = fn;
  for (let i = 0; i < fn; i++) {
    const f = flags[i];
    const s = replayFlagPool[i];
    s.x = f.x;
    s.y = f.y;
    s.z = f.z;
    s.carrierId = f.state === "carried" ? f.carrier : -1;
    s.team = visTeam(f.owner);
    s.active = true;
  }
  replayRecorder.sample(match.time, replayActorPool as readonly ReplayActorSample[], replayFlagPool as readonly ReplayFlagSample[]);
}
/** The animals up close on the title screen (see titlecast.ts); made on its first frame. */
let titleCast: TitleCast<PlayerView> | null = null;
let staged = false;
const crownMesh = buildCrown();
crownMesh.visible = false;
scene.add(crownMesh);
const fireGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.7, 10);
fireGeo.rotateX(Math.PI / 2);
const fireMat = toon("#e8455b");
const bombGeo = new THREE.SphereGeometry(0.38, 12, 8);
const bombMat = toon("#3b3550");
const healBombMat = toon("#3ee09c");
/** The red hot band round a Shark Carrier's shell. */
const shellBandGeo = new THREE.TorusGeometry(0.36, 0.07, 6, 18);
const shellGlowMat = new THREE.MeshBasicMaterial({ color: "#ff7a2f" });
/** Rolling grenades' fuse countdowns this frame (see hud.fuses). */
const fuseList: { x: number; y: number; left: number; near: number }[] = [];
/** A rolling grenade's fizzing fuse. */
const FUSE_SPARKS = ["#ffd166", "#ff9f1c", "#ffffff"];
/** The colors a grenade's BOOM! comes in. */
const BOOM_COLORS = ["#ffd166", "#ff9f1c", "#ff6b5b", "#ffffff", "#7ee36b"];
/** The Mammoth's grenades: small, olive drab. */
const grenadeMat = toon("#5f6b3a");
/** A grenade's BOOM! shows only when it goes off within this many meters of you (or of the camera, while you're out). */
const BOOM_NEAR = 16;
// Every missile (homing or lock-on) is drawn by missilelook.ts: team colored, glowing, with a streak behind it.
const MISSILE_LEN = 1.1;
const missileGeo = new THREE.ConeGeometry(0.3, MISSILE_LEN, 4);
missileGeo.rotateX(Math.PI / 2);
// A flyer's confetti: little paper squares in party colors.
const confettiGeo = new THREE.BoxGeometry(0.5, 0.08, 0.38);
const CONFETTI = ["#ff6b9a", "#ffd166", "#46b4e8", "#7ee36b", "#b3a9ff", "#ffffff"];
const confettiMats = CONFETTI.map((c) => toon(c));
// The Jet Raven's minigun rounds: long thin streaks of glowing confetti, laid along their flight.
// A unit streak with its front at the round: stretched back along the round's flight each frame.
const tracerGeo = new THREE.BoxGeometry(0.34, 0.34, 1);
tracerGeo.translate(0, 0, -0.5);
const TRACERS = ["#ffd166", "#ff6b9a", "#7fe8ff", "#fff4c2"];
const tracerMats = TRACERS.map((c) => new THREE.MeshBasicMaterial({ color: c }));
// The Tank Turtle's sniper round: a thin white-hot streak, longer than a minigun round's.
const sniperMat = new THREE.MeshBasicMaterial({ color: "#fff6d8" });
// The Night Bat's: its belly turret's tracers, hot red and orange, and the sniping gun's big shell.
/** The Stealth Eagle's mini gun: hot gold, burning out to orange. */
const gatlingMats = ["#fff0a8", "#ffd23d", "#ffb02e", "#ff8a2e"].map((c) => new THREE.MeshBasicMaterial({ color: c }));
const bellyMats = ["#ff5a2e", "#ff8a2e", "#ffd23d"].map((c) => new THREE.MeshBasicMaterial({ color: c }));
// The Dash Panther's pistols': lime from one, pink from the other.
const pistolMats = ["#d8ff5a", "#ff86bd"].map((c) => new THREE.MeshBasicMaterial({ color: c }));
// From the Sled Penguin's guns: cold and pale.
const sledMats = ["#dff8ff", "#7fe3ff"].map((c) => new THREE.MeshBasicMaterial({ color: c }));
// From the Patrol Python's side guns: bright brass.
const copMat = new THREE.MeshBasicMaterial({ color: "#ffe694" });
// Its snowball: packed by hand, so not quite round.
const snowballMat = new THREE.MeshToonMaterial({ color: "#d3dfe8", emissive: "#8fb4cc", emissiveIntensity: 0.18 });
const snowballGeo = new THREE.IcosahedronGeometry(0.34, 1);
const bigShotMat = new THREE.MeshBasicMaterial({ vertexColors: true });
// A white-hot round nose burning back to a thin red tail: down the scope you see it from right behind, end on, where a
// box like the tracers' would be a square.
const bigShotGeo = new THREE.LatheGeometry([[0, 0], [0.13, 0.008], [0.19, 0.03], [0.17, 0.18], [0.09, 0.6], [0, 1]].map(([r, back]) => new THREE.Vector2(r, back)), 12);
bigShotGeo.rotateX(-Math.PI / 2);
{
  const heat = ["#fffbe0", "#ffe08a", "#ffb03a", "#ff4f26", "#d92a1e", "#a81616"].map((c) => new THREE.Color(c));
  const at = bigShotGeo.getAttribute("position");
  bigShotGeo.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: at.count }, (_, i) => heat[i % heat.length].toArray()).flat(), 3));
}
const SHELL_EMBERS = ["#ffd166", "#ff6a2e", "#ffef9f"];
/** One of the side gun's shells, burning in a glow of its own fire; the big one's glow is wider. */
function buildShell(big: boolean): THREE.Mesh {
  const shell = new THREE.Mesh(bigShotGeo, bigShotMat);
  const glow = shellGlow();
  glow.scale.setScalar(big ? 1.5 : 1.15);
  shell.add(glow);
  return shell;
}
// Its close-in gun's heavy round: a short, fat, hot orange slug.
const heavyMat = new THREE.MeshBasicMaterial({ color: "#ffa23a" });
/** How long a close-in gun round flies (see stepCloseGun in sim.ts). */
const HEAVY_LIFE = tune.closeGunRange / tune.closeGunSpeed + 0.08;
// Helicopter capture net: expanding woven rope canopy with weighted corner buoys, plus wrap cage for trapped foes.
const netCanopyGeo = new THREE.SphereGeometry(0.95, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.58);
netCanopyGeo.rotateX(Math.PI / 2);
const netRimGeo = new THREE.TorusGeometry(0.91, 0.055, 6, 16);
const netWeightGeo = new THREE.SphereGeometry(0.12, 6, 6);
const netCageGeo = new THREE.IcosahedronGeometry(1.05, 1);
const netCinchGeo = new THREE.TorusGeometry(0.94, 0.045, 6, 14);
const netRopeMat = new THREE.MeshBasicMaterial({ color: "#f6e2b3", wireframe: true });
const netRimMat = toon("#e6c786");
const netWeightMat = toon("#2dd4bf");
const NET_SPARKS = ["#f6e2b3", "#2dd4bf", "#ffd166", "#ffffff"];
function buildThrownNet(): THREE.Group {
  const root = new THREE.Group();
  const spin = new THREE.Group();
  spin.name = "netSpin";
  const canopy = new THREE.Mesh(netCanopyGeo, netRopeMat);
  spin.add(canopy);
  const rim = new THREE.Mesh(netRimGeo, netRimMat);
  rim.position.z = -0.22;
  spin.add(rim);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const w = new THREE.Mesh(netWeightGeo, netWeightMat);
    w.position.set(Math.cos(a) * 0.91, Math.sin(a) * 0.91, -0.22);
    spin.add(w);
  }
  root.add(spin);
  return root;
}
const SMOKE = ["#ffffff", "#e8e4dc", "#ffd166"];
const fireMeshes = new Map<number, THREE.Object3D>();
/** The missiles among them (see missilelook.ts). */
const missileRigs = new Map<number, MissileRig>();
/** Thrown dynamite (plain firecrackers) in flight: where one comes to rest, a tree by it may catch fire. */
const dynamiteIds = new Set<number>();
const respawnViews = new Map<number, THREE.Group>();
const actionBuf = new ActionBuffer();
const grenadeTrigger = new GrenadeTrigger();
/** The last shot the GRENADE button asked for, kept for a press the action buffer holds a moment. */
let lastGrenadeShot: GrenadeShot = "all";
const specDedup = new SpeculativeDedup();
let lastFlushAt = 0;
let prevJumpSent = false;
const ringGeo = new THREE.CircleGeometry(1.2, 24);
ringGeo.rotateX(-Math.PI / 2);
// A solid team colored band round a soft fill, so red and blue read at a glance.
const bandGeo = new THREE.RingGeometry(1.0, 1.32, 32);
bandGeo.rotateX(-Math.PI / 2);
const haloGeo = new THREE.RingGeometry(1.45, 1.75, 32);
haloGeo.rotateX(-Math.PI / 2);
const arrowGeo = new THREE.ConeGeometry(0.42, 0.75, 4);
arrowGeo.rotateX(Math.PI);
// Shared so a crowd of rings costs four materials, not hundreds. Rings lie on the ground: decals (see decal.ts).
const ringMats = TEAMS.map((t) => decal(new THREE.MeshBasicMaterial({ color: t.color, transparent: true, opacity: 0.32, depthWrite: false })));
const bandMats = TEAMS.map((t) => decal(new THREE.MeshBasicMaterial({ color: t.color, transparent: true, opacity: 0.95, depthWrite: false })));
// Up to 520 slots per team so 128v128 Conquest and 500-enemy Horde fit cleanly.
const MAX_RING_SLOTS = 520;
const ringBatches = TEAMS.map((_, team) =>
  [new THREE.InstancedMesh(ringGeo, ringMats[team], MAX_RING_SLOTS), new THREE.InstancedMesh(bandGeo, bandMats[team], MAX_RING_SLOTS)].map((batch) => {
    batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    batch.count = 0;
    batch.frustumCulled = false;
    // After the sea, so a ring on the water stays bright.
    batch.renderOrder = 1;
    scene.add(batch);
    return batch;
  }),
);
// A soft shadow under every animal and every flag on the ground, at every level, in one draw (see capsule.ts).
const capsules = new CapsuleShadows(MAX_RING_SLOTS * 2 + 64);
scene.add(capsules.mesh);
capsules.groundAt = floorAt;
const shadeHere: Shade = { sun: 1, sky: 1 };
/**
 * What a shadow lies on at (x, z): the ground, or the top of a base's pad
 * (half a meter up; outposts' are shorter), which an animal walks over.
 */
function floorAt(x: number, z: number): number {
  let floor = surfaceHeight(x, z);
  for (const b of match.bases) {
    if (Math.hypot(b.x - x, b.z - z) < match.baseRadius) floor = Math.max(floor, surfaceHeight(b.x, b.z) + (b.main ? 0.45 : 0.315));
  }
  return floor;
}
/** How much of the sun reaches the ground at (x, z), from the island's baked shade. */
function sunAt(x: number, z: number): number {
  return world.shade ? world.shade.at(x, z, shadeHere).sun : 1;
}
const bakedAt = (x: number, z: number): Shade => world.shade!.at(x, z, shadeHere);
/** How much sun (x) and sky (y) reach something `height` tall standing at (x, z), into `out`. */
function shadeOf(x: number, z: number, height: number, out: THREE.Vector2): THREE.Vector2 {
  return world.shade ? shadeFor(bakedAt, x, z, height, out) : out.set(1, 1);
}
const tokenLight = new THREE.Vector2();

/**
 * Give the toon materials under `root` copies of their own, all sharing
 * `shade` (see shadeToon), so the thing steps into the shade on its own;
 * `glow` lights them up (your own animal). Returns the copies.
 */
function ownShade(root: THREE.Object3D, shade: ShadeUniform, glow?: THREE.ColorRepresentation): THREE.MeshToonMaterial[] {
  const copies = new Map<THREE.Material, THREE.MeshToonMaterial>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !(mesh.material instanceof THREE.MeshToonMaterial)) return;
    let copy = copies.get(mesh.material);
    if (!copy) {
      copy = mesh.material.clone();
      keepAnimalLook(copy, mesh.material);
      if (glow !== undefined) copy.emissive.set(glow);
      shadeToon(copy, shade);
      copies.set(mesh.material, copy);
    }
    mesh.material = copy;
  });
  return [...copies.values()];
}
const haloMat = decal(new THREE.MeshBasicMaterial({ color: ME_GLOW, transparent: true, opacity: 0.9, depthWrite: false }));
/** How much your own animal glows gold at the low point of its pulse (twice this at the top). */
const ME_WARMTH = 0.045;
const BOMBER_GLOW = new THREE.Color(ME_GLOW).multiplyScalar(0.2);
// Drawn over trees and hills, so you can always find yourself.
const arrowMat = new THREE.MeshBasicMaterial({ color: ME_GLOW, depthTest: false, transparent: true });
const shieldGeo = new THREE.SphereGeometry(1.7, 16, 12);
const shieldMat = new THREE.MeshBasicMaterial({ color: "#7fd8ff", transparent: true, opacity: 0.28, depthWrite: false });
const starMat = new THREE.MeshBasicMaterial({ color: "#ffd166", transparent: true, opacity: 0.4, depthWrite: false });
const boltGeo = new THREE.CylinderGeometry(0.18, 0.05, 1, 5);
boltGeo.translate(0, 0.5, 0);
// Opaque: at 0.95 the blend was invisible but still cost sorting and a blend per pixel.
const boltMat = new THREE.MeshBasicMaterial({ color: "#fff27a" });
const warnMat = decal(new THREE.MeshBasicMaterial({ color: "#fff27a", transparent: true, opacity: 0.2, depthWrite: false }));
const flashPool = {
  bolt: [] as THREE.Mesh[],
  blast: [] as THREE.Mesh[],
  warn: [] as THREE.Mesh[],
};
/** Lightning bolts and blast rings that fade out on their own. */
const flashes: Array<{ mesh: THREE.Mesh; pool: THREE.Mesh[]; life: number; max: number; grow: number; rise?: boolean }> = [];
const UP = new THREE.Vector3(0, 1, 0);
const starGeo = new THREE.OctahedronGeometry(0.16, 0);
const dizzyMat = new THREE.MeshBasicMaterial({ color: "#ffe066" });
const DUST = ["#ffffff", "#f2e6c8"];

/**
 * A boost flame: a cone from its base (the nozzle, at the origin) back to a point 1 m behind along -z, bright at the
 * base and fading to nothing at the tip (it's drawn adding light, so dark reads as see-through). Scaled to length.
 */
function flameGeometry(base: string, mid: string, tip: string, radius: number): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(radius, 1, 10, 3, true);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, -0.5);
  const pos = g.getAttribute("position");
  const cols = new Float32Array(pos.count * 3);
  const a = new THREE.Color(base);
  const b = new THREE.Color(mid);
  const c = new THREE.Color(tip);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const u = Math.min(1, -pos.getZ(i));
    if (u < 0.4) col.copy(a).lerp(b, u / 0.4);
    else col.copy(b).lerp(c, (u - 0.4) / 0.6);
    cols.set([col.r, col.g, col.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  return g;
}
/** The Jet Raven's afterburners, and the Glide Fish's water jet. */
const flameGeo = flameGeometry("#ffe08a", "#ff6a10", "#1a0300", 0.2);
const jetGeo = flameGeometry("#c8f6ff", "#2fa4e7", "#00070c", 0.16);
const flameMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
/** The streak a sword swing leaves: a flat crescent, brightest at the blade and fading out behind it. */
const swooshGeo = (() => {
  const N = 18;
  const [arc, inner, outer] = [1.5, 1.2, 3.1];
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    // It starts at the blade (straight ahead, +z) and trails off to its right (-x), narrowing.
    const a = -u * arc;
    const thin = 1 - u;
    for (const rad of [outer - (outer - inner) * thin, outer]) {
      pos.push(Math.sin(a) * rad, 0, Math.cos(a) * rad);
      col.push(1, 1, 1, 0.8 * thin * thin);
    }
    if (i < N) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(index);
  return g;
})();
const swooshMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false });
/** The Mech Frog's barrier: a ball of flat panels with gaps between, clearer in front of it than to the sides and top. */
const guardGeo = (() => {
  const ball = new THREE.IcosahedronGeometry(1.85, 2);
  const at = ball.getAttribute("position");
  const pos: number[] = [];
  const col: number[] = [];
  const mid = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < at.count; i += 3) {
    mid.set(0, 0, 0);
    for (let k = 0; k < 3; k++) mid.add(c.fromBufferAttribute(at, i + k));
    mid.multiplyScalar(1 / 3);
    if (mid.y < -1.15) continue;
    for (let k = 0; k < 3; k++) {
      c.fromBufferAttribute(at, i + k).sub(mid).multiplyScalar(0.88).add(mid);
      pos.push(c.x, c.y, c.z);
      // Each panel's brighter toward one corner, so they catch the eye as plates.
      col.push(1, 1, 1, k === 0 ? 0.55 : 0.16);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  ball.dispose();
  return g;
})();
const guardLook = (color: string, opacity: number) => new THREE.MeshBasicMaterial({ color, opacity, vertexColors: true, transparent: true, depthWrite: false });
const guardMat = guardLook("#c4fff0", 0.8);
const guardLowMat = guardLook("#ffb52e", 0.8);
const guardHitMat = guardLook("#ffffff", 1);
const GUARD_BITS = ["#8ff7c8", "#d6ff4f", "#c3ccd9", "#ffffff"];
/** Where each plane's boost shows, in its body's space: flame nozzles, and the points its trails stream from. */
const BOOST_LOOK: Record<string, { flames?: Array<[number, number, number]>; jet?: boolean; flameLen?: number; trails: Array<[number, number, number]>; colors: THREE.Color[] }> = {
  raven: { flames: [[-0.18, 0.705, -1.5], [0.18, 0.705, -1.5]], flameLen: 2, trails: [[-1.78, 0.69, -0.85], [1.78, 0.69, -0.85]], colors: [new THREE.Color("#ffffff"), new THREE.Color("#e6eefc")] },
  flyfish: { flames: [[0, 1.1, -1.05]], jet: true, flameLen: 1.3, trails: [[0, 1.1, -1.0], [-1.55, 1.18, -0.1], [1.55, 1.18, -0.1]], colors: [new THREE.Color("#7fe3ff"), new THREE.Color("#ffffff"), new THREE.Color("#b8f1ff")] },
  eagle: { flames: [[-0.72, 1.14, -0.92], [0.72, 1.14, -0.92]], flameLen: 1.7, trails: [[-2.5, 1.42, -0.75], [2.5, 1.42, -0.75]], colors: [new THREE.Color("#ffffff"), new THREE.Color("#ffc27a")] },
  sharkjet: { flames: [[0, 0.87, -1.1]], flameLen: 1.2, trails: [[-1.18, 0.9, -0.55], [1.18, 0.9, -0.55]], colors: [new THREE.Color("#ffffff"), new THREE.Color("#bfe6ff")] },
  bat: { flames: [[-0.84, 0.9, -0.66], [0.84, 0.9, -0.66]], flameLen: 1.5, trails: [[-2.55, 1.0, 0], [2.55, 1.0, 0]], colors: [new THREE.Color("#ffd9d2"), new THREE.Color("#ff6a5a")] },
};
/** The ring where a Shark Carrier's shell will land: your side's and theirs, and your gun's aim while it's loaded and while it isn't. */
const shellPaint = [ringPaint("#ffd166"), ringPaint("#ff4f5e")];
const aimPaint = ringPaint("#ffe28a", true);
const aimWaitPaint = ringPaint("#c3ccd9", true);
const shellRings: LandRing[] = [];
let aimRing: LandRing | null = null;
let aimDots: ShellDots | null = null;
/** Where each shell in the air comes down, worked out once. */
const shellLands = new Map<number, { x: number; z: number }>();
/** The view's work aboard and round a carrier (see deckcam.ts), its gun's aim off the stick, and that spot as shown, eased. */
const deckCam = new DeckCam();
const deckEye: DeckEye = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0 };
const deckAim = new DeckAim();
/** What FIRE does aboard the Shark Carrier, the bite or the deck gun; the view of your own bite, and the rings on the water round who one is for. */
const biteButton = new BiteButton();
const ownBite = new OwnBite();
const biteCam = new BiteCam();
const jawRings: LandRing[] = [];
const jawPaint = ringPaint("#ffc22e");
const deckSpot = new THREE.Vector3();
/** Seconds left of watching your own shell come down, from up over the spot (see WATCH in deckcam.ts). */
let watchShell = 0;
/** Whether the last of your aircraft was shot down, rather than flown home. */
let craftLost = false;
const trailAt = new THREE.Vector3();
const slope = new THREE.Vector3();
const mount = new THREE.Vector3();
const WAKE = ["#ffffff", "#d8f6f7"];
/** Bits of snow, and glints off ice. */
const SNOW_BITS = ["#ffffff", "#eaf7ff", "#d3ecfb"];
const ICE_BITS = ["#ffffff", "#bfeeff", "#7fdcff"];
const EMBERS = ["#ffb347", "#ff7a2f"];
// Animals beyond the fog are hidden, which matters with 128 of them.
const DRAW_RANGE = 230;
// Within this, the nearest NEAR_MAX animals get their full moving rig; the
// rest are drawn in batches (see crowd.ts).
const LOD_RANGE = 30;
const NEAR_MAX = 8;
// Animals this close to the camera cast the sun's shadows on High.
const SHADOW_RANGE = 24;
// And at most this many of them: each is up to a dozen more draws for the sun's pass.
const SHADOW_CASTERS = 6;

/** A match from the current picks. A daily passes no plans to avoid, so every phone plays the same match. */
function newMatch(seed: number, avoidPlans: readonly string[] = lastPlans, carryCrown = false): Match {
  const isConquest = mode === "conquest";
  const isHorde = mode === "horde";
  const map = presetFor(mode, isConquest ? 128 : isHorde ? hordeTeamSize : perTeam);
  // Hoard & Conquest end on points; Horde ends on wave clear or flag loss; Deathmatch is 10 min.
  const duration = mode === "hoard" || isConquest ? 1200 : isHorde ? 1800 : timeParam || (mode === "deathmatch" ? DEATHMATCH_TIME : map.duration);
  const flagsPerTeam = mode === "hoard" ? map.flagsPerTeam : 1;
  const effectivePerTeam = isConquest ? 128 : isHorde ? hordeTeamSize : perTeam;
  const effectiveWorld = isConquest && !worldById(worldId).conquest ? "timberlands" : worldId;
  const initialCrownHolder = carryCrown && sessionCrownMode === mode ? sessionCrownLeader : -1;
  return createMatch({
    seed,
    humanAnimal,
    perTeam: effectivePerTeam,
    duration,
    flagsPerTeam,
    mode,
    map,
    humanMedic,
    difficulty,
    world: effectiveWorld,
    avoidPlans,
    horde: mode === "horde" ? { maxWaves: hordeWaves, teamSize: hordeTeamSize, enemyCap: hordeMaxEnemies } : undefined,
    initialCrownHolder,
  });
}

function rebuildCrowdKinds(): void {
  const mineId = myId();
  // A batch for each kind and team among the others; you are always drawn in full.
  const kinds = new Map<string, { rig: AnimalRig; count: number }>();
  const add = (key: string, rig: AnimalRig, count: number) => {
    const k = kinds.get(key);
    if (k) k.count += count;
    else kinds.set(key, { rig, count });
  };
  for (let i = 0; i < views.length; i++) {
    const p = match.players[i];
    if (p && isCarrier(p)) {
      // Room for its ship and all it can have in the air, so launching never rebuilds the batches. (Yours too: from the
      // air your own ship is far off.)
      const team = visTeam(p.team);
      for (const model of FLEET_MODELS) add(`${model}:${team}`, prepareAnimal(model, TEAMS[team].color), model === "sharkjet" ? 3 : 1);
    }
    if (i === mineId) continue;
    const v = views[i];
    if (!v || FLEET_MODELS.has(v.animal)) continue;
    add(v.key, v.rig, 1);
  }
  crowd.rebuild(kinds);
}

/** Swap an individual player's 3D rig in place (e.g. when a bot changes animals between respawns). */
function swapPlayerView(id: number): void {
  const p = match.players[id];
  const old = views[id];
  if (!p || !old || old.animal === modelOf(p)) return;
  const mineId = myId();
  const existingTag = tags.get(id);
  if (existingTag) old.rig.root.remove(existingTag);
  if (FLEET_MODELS.has(old.animal) && FLEET_MODELS.has(modelOf(p))) {
    // From a carrier's ship to its aircraft or back: the one laid by for the other, nothing built or freed.
    const next = fleetView(p, modelOf(p));
    hangar.delete(`${id}:${next.animal}`);
    old.rig.root.visible = false;
    old.ring.visible = false;
    if (old.aura) old.aura.visible = false;
    hangar.set(`${id}:${old.animal}`, old);
    // It starts out from rest where it is now, rather than from where it was put away.
    next.bank = next.lean = next.squash = next.spin = next.boostK = 0;
    next.bankV = next.leanV = next.squashV = 0;
    next.ride?.reset();
    next.stunt = next.tumble = next.sink = next.truck = next.tip = undefined;
    next.lastSpeed = p.speed;
    next.rig.root.userData.lastHeading = p.heading;
    next.treads.fill(NaN);
    next.wakeAt?.fill(NaN);
    if (existingTag) {
      existingTag.position.y = 3.3 + tallOf(p);
      next.rig.root.add(existingTag);
    }
    views[id] = next;
    return;
  }
  scene.remove(old.rig.root);
  scene.remove(old.ring);
  if (old.aura) scene.remove(old.aura);
  if (old.dome) scene.remove(old.dome);
  old.bladeFace?.dispose();
  for (const m of old.mats) m.dispose();
  const laidBy = clearHangar(id);
  const next = makeView(modelOf(p), visTeam(p.team), id === mineId);
  if (existingTag) {
    existingTag.position.y = 3.3 + tallOf(p);
    next.rig.root.add(existingTag);
  }
  views[id] = next;
  rebuildCrowdKinds();
  freeUnused(old.aura ? [old.rig.root, old.ring, old.aura, ...laidBy] : [old.rig.root, old.ring, ...laidBy], [old.rig.far]);
}

/** A carrier's ship, jets or helicopter, from where it's laid by, or new. */
function fleetView(p: Player, model: string): PlayerView {
  const key = `${p.id}:${model}`;
  let v = hangar.get(key);
  if (!v) hangar.set(key, (v = makeView(model, visTeam(p.team), p.id === myId())));
  return v;
}

/** Takes everything laid by for player `id` (or everyone) off the island; returns it, to be freed (see freeUnused). */
function clearHangar(id?: number): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  for (const [key, v] of hangar) {
    if (id !== undefined && !key.startsWith(`${id}:`)) continue;
    for (const o of [v.rig.root, v.ring, v.aura]) {
      if (!o) continue;
      scene.remove(o);
      out.push(o);
    }
    for (const m of v.mats) m.dispose();
    hangar.delete(key);
  }
  for (const [who, w] of wingmen) {
    if (id !== undefined && who !== id) continue;
    for (const rig of w.rigs) {
      scene.remove(rig.root);
      out.push(rig.root);
    }
    for (const m of w.mats) m.dispose();
    wingmen.delete(who);
  }
  return out;
}

/** Everyone on the island, afresh. `warm` draws one of everything, so no shader is built mid match (opening the game does that in steps of its own: see openGame). */
function rebuildViews(warm = true): void {
  endTitleCast();
  // Everything taken off the island here; shapes and pictures nothing else uses any more are freed at the end.
  const dropped: THREE.Object3D[] = [];
  const farShapes: THREE.BufferGeometry[] = [];
  for (const v of views) {
    dropped.push(v.rig.root, v.ring);
    if (v.aura) dropped.push(v.aura);
    // The crowd draws far animals with this one.
    farShapes.push(v.rig.far);
    scene.remove(v.rig.root);
    scene.remove(v.ring);
    if (v.aura) scene.remove(v.aura);
    if (v.dome) scene.remove(v.dome);
    for (const m of v.mats) m.dispose();
  }
  dropped.push(...clearHangar());
  biteSplash.clear();
  afterClamp = [];
  const mineId = myId();
  views = match.players.map((p) => makeView(modelOf(p), visTeam(p.team), p.id === mineId));
  for (const t of tags.values()) {
    t.material.map?.dispose();
    t.material.dispose();
  }
  tags.clear();
  for (const [id, name] of names) addTag(id, name);
  rebuildCrowdKinds();
  for (const f of flagViews) {
    scene.remove(f.root);
    dropped.push(f.root);
  }
  flagViews.length = 0;
  for (const m of flagMats) m.dispose();
  flagMats.length = 0;
  flagShades.length = 0;
  for (const flag of match.flags) {
    const team = TEAMS[visTeam(flag.owner)];
    const f = buildFlag(team.color, team.light, team.shape);
    const shade: ShadeUniform = { value: new THREE.Vector2(1, 1) };
    flagMats.push(...ownShade(f.root, shade));
    flagShades.push(shade);
    f.root.traverse((o) => (o.castShadow = !(o as THREE.Sprite).isSprite));
    f.glow.castShadow = false;
    (f.marker.material as THREE.SpriteMaterial).sizeAttenuation = false;
    scene.add(f.root);
    flagViews.push(f);
  }
  for (const cf of controlFlagViews) {
    scene.remove(cf.root);
    dropped.push(cf.root);
  }
  controlFlagViews.length = 0;
  for (const cf of match.controlFlags) {
    const rig = buildConquestFlag(cf.capRadius);
    // The plinth and pole never change: one draw for them, not three.
    mergeStatic(rig.root);
    rig.root.position.set(cf.x, Math.max(groundHeight(cf.x, cf.z), SEA_Y), cf.z);
    scene.add(rig.root);
    controlFlagViews.push(rig);
  }
  for (const tw of towerViews.values()) {
    scene.remove(tw.root);
    dropped.push(tw.root);
  }
  towerViews.clear();
  if (strykerView) {
    scene.remove(strykerView.root);
    strykerView.dispose();
    strykerView = null;
  }
  for (const cr of craterViews.values()) {
    scene.remove(cr.root);
    cr.dispose();
  }
  craterViews.clear();
  for (const mesh of fireMeshes.values()) scene.remove(mesh);
  fireMeshes.clear();
  missileRigs.clear();
  dynamiteIds.clear();
  for (const g of respawnViews.values()) {
    scene.remove(g);
    dropped.push(g);
  }
  respawnViews.clear();
  for (const mf of miniFishViews.values()) {
    scene.remove(mf.root);
    dropped.push(mf.root);
  }
  miniFishViews.clear();
  for (const hf of healFlagViews.values()) {
    scene.remove(hf.root);
    hf.dispose();
  }
  healFlagViews.clear();
  for (const pk of healPickupViews.values()) {
    scene.remove(pk.root);
    pk.dispose();
  }
  healPickupViews.clear();
  snowFx.clear();
  patrolFx.clear();
  for (const b of healBeams) b.group.visible = false;
  beamLinks.clear();
  hideOverheadTags();
  // A new match has new bot names: last match's name pictures go, rather than sit on the graphics chip.
  for (const { tex } of overheadTexCache.values()) tex.dispose();
  overheadTexCache.clear();
  actionBuf.clear();
  specDedup.clear();
  ownBite.reset();
  freeUnused(dropped, farShapes);
  if (warm) warmShaders();
}


/**
 * Frees the GPU copies of shapes and pictures in `dropped` that nothing on the island still uses. Each restart used
 * to leave the last match's animals and flags behind on the GPU, and a phone that runs out of memory closes the page.
 * Many shapes are shared (models.ts caches them), so only the ones no longer in the scene go; one that comes back
 * later is simply sent to the GPU again.
 */
function freeUnused(dropped: THREE.Object3D[], shapes: THREE.BufferGeometry[] = []): void {
  const geos = new Set<THREE.BufferGeometry>(shapes);
  const texs = new Set<THREE.Texture>();
  const each = (o: THREE.Object3D, geo: (g: THREE.BufferGeometry) => void, tex: (t: THREE.Texture) => void) => {
    const m = o as THREE.Mesh;
    if (m.geometry) geo(m.geometry);
    for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) {
      for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) tex(v as THREE.Texture);
    }
  };
  for (const root of dropped) root.traverse((o) => each(o, (g) => geos.add(g), (t) => texs.add(t)));
  const keep = (o: THREE.Object3D) => each(o, (g) => geos.delete(g), (t) => texs.delete(t));
  scene.traverse(keep);
  warmers.traverse(keep);
  for (const g of geos) g.dispose();
  for (const t of texs) t.dispose();
}

/**
 * One of everything that only shows up mid match (shots, bubbles, bolts, dizzy
 * stars, respawn flags), so its shader is built now. A phone stalls for a
 * moment the first time it draws something new, which read as frame drops.
 */
const warmers = new THREE.Group();
/** The impact star's picture (see impact), made on first use. */
let impactTex: THREE.CanvasTexture | null = null;
/** A see-through 1x1 picture: a sprite's stand-in before it has its own. */
let blankTex: THREE.DataTexture | null = null;
let warmersMade = false;
/** Making them, in steps: spread over the title screen's quiet moments (see preload), or finished off by the first match that needs them. */
const makeWarmers = warmerSteps();
function* warmerSteps(): Steps<void> {
  const mats = [fireMat, bombMat, grenadeMat, ...tracerMats, ...bellyMats, ...gatlingMats, ...pistolMats, sniperMat, heavyMat, bigShotMat, ...Object.values(nukeMats), ...Object.values(rigMats), netRopeMat, netRimMat, netWeightMat, smokeScreens.material, ...coverPads.materials, ...snowFx.materials, ...patrolFx.materials, snowballMat, ...sledMats, copMat, ...confettiMats, shieldMat, starMat, boltMat, warnMat, dizzyMat, haloMat, arrowMat];
  for (const m of mats) warmers.add(new THREE.Mesh(starGeo, m));
  // Missiles: each side's paint, glow and streak.
  for (const o of missileWarmers(missileGeo, MISSILE_LEN)) warmers.add(o);
  warmers.add(buildShell(true));
  // The Stealth Eagle's laser, its flames and its streak.
  for (const o of lasers.warmers()) warmers.add(o);
  warmers.add(buildRespawnFlag(TEAMS[0].color));
  // A plane's boost flame first shows mid match.
  warmers.add(new THREE.Mesh(flameGeo, flameMat));
  warmers.add(new THREE.Mesh(swooshGeo, swooshMat));
  // Where a carrier's shells come down.
  const ring = new LandRing(shellPaint[0]);
  ring.lay(0, 0, 1, () => 0);
  warmers.add(ring.mesh, new THREE.Mesh(ring.mesh.geometry, aimPaint));
  warmers.add(new THREE.Mesh(guardGeo, guardMat));
  // The marks hits leave on a Mammoth's raised blade.
  const marks = new BladeFace().mesh;
  marks.visible = true;
  warmers.add(marks);
  // A medic's healing beam (instanced pieces) first shows mid match.
  warmers.add(buildHealBeam().group);
  // The name tags over animals and the impact star are sprites that first show mid match.
  warmers.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: blankTexture(), transparent: true, depthWrite: false })));
  warmers.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: impactTexture(), transparent: true, depthTest: false, depthWrite: false, fog: false })));
  // One of every animal, shaded as in a match: a bot or player that swaps to an
  // animal nobody else is playing would otherwise build its shaders mid match.
  const shade: ShadeUniform = { value: new THREE.Vector2(1, 1) };
  for (const id of ANIMAL_IDS) {
    yield* prepareSteps(id, TEAMS[0].color);
    const rig = buildAnimal(id, TEAMS[0].color);
    ownShade(rig.root, shade);
    if (id === "eagle" || id === "python") new Veil(rig.root).warm();
    warmers.add(rig.root);
    yield;
  }
  for (const id of FLEET_MODELS) {
    yield* prepareSteps(id, TEAMS[0].color);
    const rig = buildAnimal(id, TEAMS[0].color);
    ownShade(rig.root, shade);
    warmers.add(rig.root);
    yield;
  }
  // The Glide Fish's escorts are drawn with the plain materials.
  warmers.add(buildAnimal("flyfish", TEAMS[0].color).root);
  warmers.traverse((o) => (o.frustumCulled = false));
  warmersMade = true;
}

/** What's left of them, behind the loading screen of a match started before the title had time to make them all; null once they're made. */
function finishWarmers(): Promise<void> | null {
  return warmersMade ? null : inSlices(makeWarmers);
}

function warmShaders(): void {
  drain(makeWarmers);
  // Drawn once, not just compiled: the first draw is when the browser waits
  // for the shader to be ready. The next frame draws over it before it shows.
  // Hidden and off-screen things (flag markers, far animals) are drawn too,
  // since they would otherwise wait for the moment they first appear, and they
  // cast a shadow for this one draw, so their shadow shaders are ready too.
  // Only the first of each kind is switched on (see warm.ts): switching on all
  // of them drew the whole island in one frame, which crashed iPhones.
  scene.add(warmers);
  const undo = warmUp(scene);
  if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
  look.render(scene, camera);
  restoreWarm(undo);
  scene.remove(warmers);
}

/** Rides whose bodies move on springs over their wheels (see suspension.ts). A motorcycle and a snowmobile lean their own way. */
const sprung = (r: AnimalRig): boolean => r.wheels.length > 0 && !r.moto && !r.sled && r.style !== "fly";
const buildFor = (r: AnimalRig): Readonly<Build> => (!sprung(r) ? KART : r.semi ? { ...HEAVY, long: 1.2 } : buildOf(r.wheels, r.patrol ? PATROLLER : r.treads ? HEAVY : KART));
/** How high over its feet a medic's red cross floats. */
const BADGE_UP = 2.95;
function makeView(animal: string, team: number, me: boolean): PlayerView {
  const rig = buildAnimal(animal, TEAMS[team].color);
  const casters: THREE.Object3D[] = [];
  rig.root.traverse((o) => (o as THREE.Mesh).isMesh && !o.userData.fur && casters.push(o));
  scene.add(rig.root);
  const ring = new THREE.Group();
  // Only your ring carries anything (its halo); the others just hold a place for ringBatches.
  if (me) scene.add(ring);
  const badge = buildMedicBadge();
  badge.position.y = BADGE_UP;
  rig.root.add(badge);
  // Its own copies of the toon materials, so it steps into the shade on its
  // own, and so only your animal lights up.
  const shade: ShadeUniform = { value: new THREE.Vector2(1, 1) };
  // The bomber's paint is so dark that the usual warmth turned it from gunmetal to gold, so it gets a fifth of it (as
  // do the Stealth Eagle's charcoal, the Shark Carrier's gray, the Big Rig Duck's armor and the Dash Panther's motorcycle).
  const mats = ownShade(rig.root, shade, me ? (animal === "bat" || animal === "eagle" || animal === "bird" || animal === "panther" || animal === "penguin" || animal === "python" || FLEET_MODELS.has(animal) ? BOMBER_GLOW : ME_GLOW) : undefined);
  const view: PlayerView = { rig, ring, animal, bank: 0, spin: 0, badge, squash: 0, cheer: 0, grounded: true, fallVy: 0, lastSpeed: 0, lean: 0, turn: 0, accel: 0, treads: new Float32Array((rig.wheels.length || (animal === "sharkheli" || (ANIMALS[animal] && isHeli(ANIMALS[animal])) ? 1 : 0)) * 3).fill(NaN), coat: rig.wheels.length ? new TireCoat([...rig.wheels, ...(rig.axles ?? [])], TIRE_COLOR) : null, casters, casting: false, key: `${animal}:${team}`, shown: true, shade, mats: [...mats], ride: sprung(rig) ? new Suspension() : undefined, build: buildFor(rig) };
  if (me) {
    const halo = new THREE.Mesh(haloGeo, haloMat);
    ring.add(halo);
    const arrow = new THREE.Mesh(arrowGeo, arrowMat);
    arrow.renderOrder = 10;
    arrow.position.y = 3.4;
    rig.root.add(arrow);
    view.me = { halo, arrow, mats };
    // Your hat, from the wardrobe (see mastery.ts), on top of your head.
    // (There's nobody's head on the Shark Carrier's little aircraft.)
    const hat = animal === "sharkjet" || animal === "sharkheli" ? null : buildHat(myLook().hat);
    if (hat) {
      // The bomber's bat sits under glass: its hat goes on top of the dome.
      const dome = rig.body.getObjectByName("dome");
      if (dome) {
        hat.position.set(0, dome.position.y + dome.scale.y * 0.5 - 0.04, dome.position.z);
        rig.body.add(hat);
      } else seatHat(hat, rig.head);
      view.hat = hat;
      view.mats.push(...ownShade(hat, shade));
    }
  }
  if (animal === "eagle" || animal === "python") view.veil = new Veil(rig.root);
  return view;
}

/** Whether `p` is a rival whose cloak hides it from you: no name over it, no ring under it, no dot on the map. */
function veiledFromYou(p: Player): boolean {
  // (Whoever is in its talons goes with it.)
  return p.team !== myTeam() && ((views[p.id]?.veiled ?? 0) > 0.5 || (p.liftBy >= 0 && (views[p.liftBy]?.veiled ?? 0) > 0.5));
}

/** The look you wear: your picks, each falling back to the default if it isn't open on this save. */
function myLook(): { hat: string; trail: string; dance: string } {
  return wornLook(progress, { hat: settings.hat, trail: settings.trail, dance: settings.dance });
}

/** Online: the other real players' usernames by player id, and the name tags over their heads. */
const names = new Map<number, string>();
const tags = new Map<number, THREE.Sprite>();
function addTag(id: number, name: string): void {
  const v = views[id];
  if (!v || id === myId()) return;
  const team = visTeam(match.players[id].team);
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const font = "900 40px ui-rounded, 'Nunito', 'Trebuchet MS', system-ui, sans-serif";
  ctx.font = font;
  const w = Math.min(560, Math.ceil(ctx.measureText(name).width) + 44);
  c.width = w;
  c.height = 64;
  ctx.font = font;
  ctx.fillStyle = TEAMS[team].color;
  ctx.beginPath();
  ctx.roundRect(2, 2, w - 4, 60, 30);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(name, w / 2, 34, w - 30);
  const tex = flatTexture(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true }));
  tag.material.sizeAttenuation = false;
  tag.center.set(0.5, 0);
  tag.renderOrder = 19;
  tag.scale.set((0.05 * w) / 64, 0.05, 1);
  tag.position.y = 3.3 + tallOf(match.players[id]);
  v.rig.root.add(tag);
  tags.set(id, tag);
}

/**
 * Subtle pooled overhead character nametags for bots & teammates:
 * - Unboxed softly shadowed typography (no solid pills)
 * - Depth-tested so terrain, walls, and buildings naturally occlude them
 * - Smooth distance + camera-cone fade, hard-capped to the 10 clearest nearby characters
 * - Zero impact on full-rig LOD or instanced crowd batching
 */
const OVERHEAD_MAX = 10;
const overheadPool: THREE.Sprite[] = [];
const nemesisBadges = new NemesisBadgePool();
const activeNemesisIds: number[] = [];
const overheadTexCache = new Map<string, { tex: THREE.CanvasTexture; aspect: number }>();
/**
 * Name pictures kept for reuse. Only 10 show at once; each kept one stays on the graphics chip, and with fresh bot
 * names every match 280 of them (about 11 MB) built up over a session. 64 covers a big fight's turnover.
 */
const OVERHEAD_CACHE_MAX = 64;
const camFwd = new THREE.Vector3();

function ensureOverheadPool(): void {
  if (overheadPool.length) return;
  for (let i = 0; i < OVERHEAD_MAX; i++) {
    const mat = new THREE.SpriteMaterial({
      // Always with a picture, so swapping names never needs a new shader.
      map: blankTexture(),
      transparent: true,
      opacity: 0,
      depthTest: true,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const sp = new THREE.Sprite(mat);
    sp.center.set(0.5, 0);
    sp.renderOrder = 11;
    sp.visible = false;
    scene.add(sp);
    overheadPool.push(sp);
  }
}

function hideOverheadTags(): void {
  for (const sp of overheadPool) {
    sp.visible = false;
    sp.material.opacity = 0;
  }
  nemesisBadges.hideAll();
}

function updateNemesisBadges(cx: number, cz: number, t: number): void {
  nemesisBadges.ensure(scene);
  if (phase !== "play" || match.over) {
    nemesisBadges.hideAll();
    return;
  }
  const mineId = myId();
  const count = fillActiveNemeses(match.nemesis, mineId, activeNemesisIds);
  if (count === 0) {
    nemesisBadges.hideAll();
    return;
  }
  nemesisBadges.beginFrame();
  for (let i = 0; i < count; i++) {
    const p = match.players[activeNemesisIds[i]];
    if (!p || p.id === mineId || (p.out > 0 && !p.downed)) continue;
    const v = views[p.id];
    if (!v || !v.shown || v.tumble || veiledFromYou(p)) continue;
    const at = drawn(p);
    const dx = at.x - cx;
    const dz = at.z - cz;
    const dist = Math.hypot(dx, dz);
    if (dist > 52) continue;
    const headY =
      (flies(p.def) ? 3.25 : 2.55) +
      (p.carrying >= 0 ? 0.45 : 0) +
      (p.medic ? 0.35 : 0) +
      (p.id === match.crownHolder ? 0.48 : 0) +
      tallOf(p) * 1.2;
    const hasNametag = tags.has(p.id) || (settings.overheadNames && dist >= 4.2 && dist <= 28);
    const { extraY, size } = nemesisBadgeLayout(dist, hasNametag, t, p.id);
    const wy = at.y + headY + extraY - dip(dx, dz);
    nemesisBadges.place(at.x, wy, at.z, size);
  }
  nemesisBadges.endFrame();
}

function getOverheadTex(label: string, team: 0 | 1, crowned: boolean): { tex: THREE.CanvasTexture; aspect: number } | null {
  const key = `${label}:${team}:${crowned ? 1 : 0}`;
  const hit = overheadTexCache.get(key);
  if (hit) {
    // Refresh LRU order.
    overheadTexCache.delete(key);
    overheadTexCache.set(key, hit);
    return hit;
  }
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const font = "600 28px 'Plus Jakarta Sans', 'Nunito', ui-rounded, system-ui, sans-serif";
  ctx.font = font;
  const prefix = crowned ? "♛ " : "";
  const fullText = prefix + label;
  const textW = Math.ceil(ctx.measureText(fullText).width);
  const w = Math.min(440, Math.max(72, textW + 28));
  const h = 52;
  c.width = w;
  c.height = h;
  ctx.font = font;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const prefixW = crowned ? ctx.measureText(prefix).width : 0;
  const drawnW = Math.min(textW, w - 24);
  const startX = (w - drawnW) * 0.5;
  const midY = h * 0.52;

  // Soft dark halo so unboxed light text reads cleanly over bright sky, snow, or water.
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = "rgba(12, 16, 28, 0.58)";
  ctx.shadowColor = "rgba(10, 14, 26, 0.9)";
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 1;
  ctx.strokeText(fullText, startX, midY, w - 24);
  ctx.restore();

  if (crowned) {
    ctx.fillStyle = "#ffd166";
    ctx.fillText(prefix, startX, midY);
  }
  ctx.fillStyle = team === 0 ? "#dcebff" : "#ffd9da";
  ctx.fillText(label, startX + prefixW, midY, Math.max(32, w - 24 - prefixW));

  // A label: no mipmaps (they'd blur the text and cost memory for up to OVERHEAD_CACHE_MAX names).
  const tex = flatTexture(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace;
  const entry = { tex, aspect: w / h };
  overheadTexCache.set(key, entry);
  if (overheadTexCache.size > OVERHEAD_CACHE_MAX) {
    const oldestKey = overheadTexCache.keys().next().value;
    if (oldestKey !== undefined) {
      overheadTexCache.get(oldestKey)?.tex.dispose();
      overheadTexCache.delete(oldestKey);
    }
  }
  return entry;
}

interface OverheadCandidate {
  id: number;
  x: number;
  y: number;
  z: number;
  dist: number;
  opacity: number;
  score: number;
  team: 0 | 1;
  crowned: boolean;
  label: string;
}
const overheadCandidates: OverheadCandidate[] = [];

function smooth01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function updateOverheadTags(cx: number, cz: number): void {
  ensureOverheadPool();
  if (!settings.overheadNames || phase !== "play") {
    hideOverheadTags();
    return;
  }
  const mineId = myId();
  const cy = camera.position.y;
  camera.getWorldDirection(camFwd);
  overheadCandidates.length = 0;

  for (const p of match.players) {
    if (p.id === mineId || tags.has(p.id)) continue;
    const v = views[p.id];
    if (!v || !v.shown || v.tumble || veiledFromYou(p)) continue;
    if (p.out > 0 && !p.downed) continue;
    const at = drawn(p);
    const dx = at.x - cx;
    const dz = at.z - cz;
    const dist = Math.hypot(dx, dz);
    if (dist < 4.2 || dist > 28) continue;

    const headY =
      (flies(p.def) ? 3.25 : 2.55) +
      (p.carrying >= 0 ? 0.45 : 0) +
      (p.medic ? 0.35 : 0) +
      (p.id === match.crownHolder ? 0.48 : 0) +
      tallOf(p) * 1.2;
    const wy = at.y + headY - dip(dx, dz);
    const vx = at.x - cx;
    const vy = wy - cy;
    const vz = at.z - cz;
    const vLen = Math.hypot(vx, vy, vz) || 1;
    const dot = (vx * camFwd.x + vy * camFwd.y + vz * camFwd.z) / vLen;
    if (dot < 0.42) continue;

    const nearFade = smooth01((dist - 4.2) / 3.0);
    const farFade = 1 - smooth01((dist - 19) / 9.0);
    const edgeFade = 0.5 + 0.5 * smooth01((dot - 0.42) / 0.28);
    const vt = visTeam(p.team);
    const crowned = p.id === match.crownHolder;
    const priorityBoost = p.carrying >= 0 || (p.downed && vt === 0);
    const peak = priorityBoost ? 0.84 : vt === 0 ? 0.74 : 0.68;
    const opacity = peak * nearFade * farFade * edgeFade;
    if (opacity < 0.05) continue;

    const score =
      dist -
      (p.carrying >= 0 ? 7 : 0) -
      (crowned ? 5 : 0) -
      (p.downed && vt === 0 ? 6 : 0) -
      dot * 4.5;
    overheadCandidates.push({
      id: p.id,
      x: at.x,
      y: wy,
      z: at.z,
      dist,
      opacity,
      score,
      team: vt,
      crowned,
      label: nameOf(p.id),
    });
  }

  overheadCandidates.sort((a, b) => a.score - b.score);
  const count = Math.min(OVERHEAD_MAX, overheadCandidates.length);
  for (let i = 0; i < OVERHEAD_MAX; i++) {
    const sp = overheadPool[i];
    if (i >= count) {
      sp.visible = false;
      continue;
    }
    const c = overheadCandidates[i];
    const texEntry = getOverheadTex(c.label, c.team, c.crowned);
    if (!texEntry) {
      sp.visible = false;
      continue;
    }
    // Same kind of picture every time: no shader rebuild, just a new texture.
    if (sp.material.map !== texEntry.tex) sp.material.map = texEntry.tex;
    sp.material.opacity = c.opacity;
    // Perspective-calibrated world scale: gentle at close range, subtle at distance.
    const worldH = 0.42 + Math.min(c.dist, 26) * 0.015;
    sp.scale.set(worldH * texEntry.aspect, worldH, 1);
    sp.position.set(c.x, c.y, c.z);
    sp.visible = true;
  }
}

function swapAnimal(id: string): void {
  const mineId = myId();
  humanAnimal = id;
  humanMedic = isMedicAnimal(id);
  if (id === views[mineId]?.animal) return;
  setAnimal(match.players[mineId], id);
  // Frees the last pick's own materials and shapes, takes off its bubble and moves your name tag over: each pick on
  // the pick screen used to leave the last animal's copies behind (and, online, kept the whole rig alive by its tag).
  swapPlayerView(mineId);
}
rebuildViews(false);

// Camera follows behind the heading with a little lag, lifts when airborne.
let camYaw = myPlayer().heading;
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
/** How far the camera is into its low, close driving view, 0 to 1 (see chaseRun). */
let chase = 0;
/** How far the camera has slid over in a hard turn, in metres (above 0 to its left). */
let swing = 0;
/** The low, close view of a dogfight, which keeps its eyes on your rival (see dogcam.ts). */
const dogCam = new DogCam();
/** The look back at your own nuke going off behind you (see blastview.ts). */
const blastView = new BlastView();
const blastEye: BlastEye = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0 };
/** The camera's kick as Turbo starts (see surgeStep). */
const surge: Spring = { x: 0, v: 0 };
let wasTurbo = false;
let shake = 0;
let hitStop = 0;
/** Seconds of slow motion left after your knockout (offline only; the match runs at a third of the speed). */
let slowMo = 0;
/** A quick widening of the view when you score. */
let fovKick = 0;
/** Your side gun's kick in the sights: 1 as the big shell goes, less for the others, gone in a moment. */
let scopeKick = 0;
/** The camera's springy push from hits and landings (see feel.ts). */
const kick = new Kick();
/** The camera on your own landings: it hangs back as you fall, then comes down after you and dips (see feel.ts). */
const landing = new Landing();
/** Not for what flies, a ship, or the frog form's bounds, which have views of their own. */
const landsWithView = (p: Player): boolean => !flies(p.def) && !p.leaping && !p.def.ship;
const shakeOut: ShakeOffset = { x: 0, y: 0, roll: 0 };
/** Where the camera looks, relative to you: it leads into turns. */
const lead = new THREE.Vector2();
let lastLand = landOf(myPlayer().z);
const camWant = new THREE.Vector3();
const camTarget = new THREE.Vector3();
/** How far into the Tank Turtle's sniper view the camera is, 0 to 1. */
let scopeK = 0;
/** Where your Night Bat's side gun is aimed (see sideaim.ts), and that place as shown, eased after it. */
const sideAim = new SideAim();
const sideSpot = new THREE.Vector3();
/** Who has been hitting you while you look down the Night Bat's scope (see underfire.ts). */
const underFire = new UnderFire();
/** Looking down the Night Bat's scope, where the view holds still and hits show as arrows round the rim. */
const inBomberScope = () => scopeK > 0.3 && myPlayer().def.weapon === "belly";
/** How much of the dogfight camera's lean is in the picture. Down the sniper's sights the horizon stays level, as it does looking back at your nuke. */
const leanShown = () => (1 - scopeK) * (1 - blastView.k);
/** How far up (or down) the sniper barrel is shown pointing, eased after the sim's aimPitch. */
let scopePitch = 0;
const scopePos = new THREE.Vector3();
const scopeLook = new THREE.Vector3();
placeCamera(1);

function placeCamera(blend: number): void {
  const me = myPlayer();
  const p = { ...drawn(me), speed: me.speed };
  let air = Math.max(0, p.y - surfaceHeight(p.x, p.z));
  if (me.leaping && air > 0) {
    // The frog form's bounds would bob the whole view twice a second: it rides nearly level over them, and follows
    // you up only in a real leap.
    const u = Math.max(0, Math.min(1, (air - 1) / 1.5));
    const up = air * (0.15 + 0.85 * u * u * (3 - 2 * u));
    p.y += up - air;
    air = up;
  }
  const z = hud.camScale;
  // Driving, it comes in low and close and looks up the road (see chaseRun); it eases there, so a bump can't jerk it.
  // Reduce motion keeps it at its standing distance throughout.
  // (Not aboard a ship: there's ten meters of it to see round.)
  const runTo = settings.reduceMotion || me.def.ship ? 0 : chaseRun(p.speed, air);
  chase += (runTo - chase) * (blend >= 1 ? 1 : blend * 0.35);
  const mix = (k: keyof typeof CHASE_REST) => CHASE_REST[k] + (CHASE_FAST[k] - CHASE_REST[k]) * chase;
  const curve = chase * chaseTurn(wrapAngle(p.h - camYaw));
  // The Shark Carrier: well back from the ship, and in close on the little aircraft it launches (see deckcam.ts).
  // (Held upright a phone is too narrow for that: back a little, so the whole flight is in the picture.)
  const close = 1 - (1 - (camera.aspect < 1 ? 1.12 : CRAFT_NEAR)) * deckCam.near;
  const dist = ((mix("back") + CHASE_TURN.back * curve + SURGE.back * surge.x + Math.min(5, air * 0.4)) * close + SHIP_VIEW.back * deckCam.ship + RAIN_VIEW.back * rainView) * z;
  const height = ((mix("up") + CHASE_TURN.up * curve + SURGE.up * surge.x + Math.min(7, air * 0.5)) * close + SHIP_VIEW.up * deckCam.ship + RAIN_VIEW.up * rainView) * z;
  const fx = Math.sin(camYaw);
  const fz = Math.cos(camYaw);
  camWant.set(p.x - fx * dist, p.y + height, p.z - fz * dist);
  // A dogfight has its own view, which it eases over to.
  const duel = dogCam.k;
  if (duel > 0) {
    dogCam.place(p.x, p.y, p.z, camYaw + dogCam.yaw, z);
    camWant.lerp(dogCam.eye, duel);
  }
  // Never dip under the ground or the sea.
  camWant.y = Math.max(camWant.y, surfaceHeight(camWant.x, camWant.z) + 1.5);
  // Punching in for a barrel roll it moves twice as fast again, to be there as you go over.
  const quick = Math.min(1, blend * (1 + 2 * Math.max(dogCam.punch, dogCam.braced) * duel));
  camPos.lerp(camWant, quick);
  // Climbing and diving in a dogfight, the lag would let you slide up over your rival or out of the bottom of the view.
  if (duel > 0) camPos.y += (camWant.y - camPos.y) * Math.min(1, blend * 2) * duel;
  // Look ahead: lead toward where you're heading, further the faster you go,
  // so a turn shows what's round it before the camera swings after you.
  const reach = 4 + Math.min(3, Math.max(0, p.speed) * 0.2);
  const lx = Math.sin(p.h) * reach;
  const lz = Math.cos(p.h) * reach;
  if (blend >= 1) {
    lead.set(lx, lz);
    kick.reset();
    landing.reset();
  } else if (me.stun <= 0) {
    const k = Math.min(1, blend * 0.45);
    lead.x += (lx - lead.x) * k;
    lead.y += (lz - lead.y) * k;
  }
  // High up, look down a little more, so what's on the ground below stays in view for a swoop.
  const ahead = mix("ahead");
  camTarget.set(p.x + lead.x + fx * ahead, p.y + mix("look") + SHIP_VIEW.look * deckCam.ship - Math.min(3, Math.max(0, air - 3) * 0.3), p.z + lead.y + fz * ahead);
  if (rainView > 0) camTarget.set(camTarget.x - fx * RAIN_VIEW.lookBack * rainView, camTarget.y - RAIN_VIEW.lookDown * rainView, camTarget.z - fz * RAIN_VIEW.lookBack * rainView);
  if (duel > 0) camTarget.lerp(dogCam.at, duel);
  camLook.lerp(camTarget, Math.min(1, quick * 1.6));
  if (duel > 0) camLook.y += (camTarget.y - camLook.y) * Math.min(1, blend * 2) * duel;
  camera.position.copy(camPos);
  scopeLook.copy(camLook);
  // In a hard turn you swing out toward the outside of the view and ease back as you straighten up. The camera slides
  // over without turning (camYaw is left alone), so steering is exactly as it was. Nothing with Reduce motion (chase is 0).
  const outTo = curve * Math.sign(wrapAngle(p.h - camYaw)) * CHASE_SWING;
  swing += (outTo - swing) * (blend >= 1 ? 1 : blend * 0.4);
  camera.position.x += fz * swing;
  camera.position.z -= fx * swing;
  scopeLook.x += fz * swing;
  scopeLook.z -= fx * swing;
  // Falling, you drop through the picture; then the camera comes down after you. It slides without turning, like the swing.
  const over = landing.up.x * Math.min(1, settings.shake);
  camera.position.y += over;
  scopeLook.y += over;
  if (scopeK > 0) {
    if (me.def.weapon === "belly") {
      // Out of the bomber's side, past the muzzle, looking down at the place on the ground it's aimed at (where that is
      // drawn: the ground curves away with distance, see dip).
      const at = sightDir(p);
      const [mx, my, mz] = snipeMuzzle(p, p.h, wrapAngle(at.yaw - p.h), at.pitch);
      scopePos.set(mx, Math.max(my, surfaceHeight(mx, mz) + 0.6), mz);
      camera.position.lerp(scopePos, scopeK);
      scopeLook.lerp(camTarget.set(sideSpot.x, sideSpot.y - dip(sideSpot.x - scopePos.x, sideSpot.z - scopePos.z), sideSpot.z), scopeK);
    } else {
      // Out past the muzzle, looking straight down the barrel's line: round and up or down as it's aimed, so the
      // middle of the view is where the round goes.
      const [ux, uy, uz] = barrelDir(p.h, scopePitch);
      const [mx, my, mz] = muzzle(p, p.h, scopePitch);
      scopePos.set(mx + ux * 0.25, my + uy * 0.25, mz + uz * 0.25);
      scopePos.y = Math.max(scopePos.y, surfaceHeight(scopePos.x, scopePos.z) + 0.6);
      camera.position.lerp(scopePos, scopeK);
      // On the way in it swings up over the turtle's helmet rather than through it.
      camera.position.y += Math.sin(Math.PI * scopeK) * 1.4;
      scopeLook.lerp(camTarget.set(scopePos.x + ux * 60, scopePos.y + uy * 60, scopePos.z + uz * 60), scopeK);
    }
  }
  if (deckCam.gun > 0 || deckCam.sweeping) {
    const e = deckEye;
    e.x = camera.position.x;
    e.y = camera.position.y;
    e.z = camera.position.z;
    e.tx = scopeLook.x;
    e.ty = scopeLook.y;
    e.tz = scopeLook.z;
    // (Where the ring is drawn: the ground curves away with distance, see dip.)
    deckCam.aim(e, p.x, p.z, deckSpot.x, deckSpot.y - dip(deckSpot.x - e.x, deckSpot.z - e.z), deckSpot.z, z);
    deckCam.sweep(e);
    camera.position.set(e.x, Math.max(e.y, surfaceHeight(e.x, e.z) + 1.5), e.z);
    scopeLook.set(e.tx, e.ty, e.tz);
  }
  if (biteCam.k > 0) {
    const e = deckEye;
    e.x = camera.position.x;
    e.y = camera.position.y;
    e.z = camera.position.z;
    e.tx = scopeLook.x;
    e.ty = scopeLook.y;
    e.tz = scopeLook.z;
    biteCam.place(e, p.y, z, Math.tan((camera.fov * Math.PI) / 360) * camera.aspect, settings.leftHanded ? -1 : 1);
    camera.position.set(e.x, Math.max(e.y, surfaceHeight(e.x, e.z) + 1.5), e.z);
    scopeLook.set(e.tx, e.ty, e.tz);
  }
  if (blastView.k > 0) {
    const e = blastEye;
    e.x = camera.position.x;
    e.y = camera.position.y;
    e.z = camera.position.z;
    e.tx = scopeLook.x;
    e.ty = scopeLook.y;
    e.tz = scopeLook.z;
    blastView.place(e, p.x, p.y, p.z);
    camera.position.set(e.x, Math.max(e.y, surfaceHeight(e.x, e.z) + 1.5), e.z);
    scopeLook.set(e.tx, e.ty, e.tz);
  }
  // Trauma shake (smooth, squared, with a little roll) and the springy kick from hits and landings.
  shakeAt(Math.min(1, shake * 1.25) * settings.shake, performance.now() / 1000, shakeOut);
  // Reduce motion keeps the shake you chose but drops the springy kick and the roll.
  const sway = settings.reduceMotion ? 0 : 1;
  // Down the Night Bat's scope, zoomed in and still flying, a shake loses you what you're aiming at: hardly any.
  if (me.def.weapon === "belly" && scopeK > 0) {
    const still = 1 - 0.88 * scopeK;
    shakeOut.x *= still;
    shakeOut.y *= still;
    shakeOut.roll *= still;
    for (const s of [kick.x, kick.y, kick.z]) s.x *= still;
  }
  camera.position.x += -fz * shakeOut.x + kick.x.x * sway;
  camera.position.y += shakeOut.y + kick.y.x * sway;
  camera.position.z += fx * shakeOut.x + kick.z.x * sway;
  camera.lookAt(scopeLook);
  const tip = shakeOut.roll * sway + dogCam.roll * duel * leanShown();
  if (tip) camera.rotateZ(tip);
}

/** Which side of your ship to see it bite from (see viewSide), with the ring of it at `ring`. */
function biteFrom(at: { x: number; z: number; h: number }, ring: { x: number; z: number }): number {
  const sea = seaRoom(match.field);
  const [sx, sz] = [Math.cos(at.h) * 10, -Math.sin(at.h) * 10];
  return viewSide(wrapAngle(Math.atan2(ring.x - at.x, ring.z - at.z) - camYaw), sea.room(at.x + sx, at.z + sz), sea.room(at.x - sx, at.z - sz));
}

/** The way the view faces: behind you, and turned to show you and your rival in a dogfight (not down the sniper's sights). */
function viewYaw(): number {
  // Out of the Night Bat's side it faces the way its gun does.
  const aside = scopeK > 0 && myPlayer().def.weapon === "belly" ? wrapAngle(sightDir(drawn(myPlayer())).yaw - camYaw) * scopeK : 0;
  // Over a carrier's deck gun it faces the way the gun does.
  if (deckCam.gun > 0) return camYaw + wrapAngle(Math.atan2(deckSpot.x - myPlayer().x, deckSpot.z - myPlayer().z) - camYaw) * deckCam.gun;
  return camYaw + wrapAngle(dogCam.looks - camYaw) * dogCam.k * (1 - scopeK) + aside;
}

/** Which way your Night Bat's side gun looks from where the bomber is drawn at `at`: to the place it's aimed at. */
function sightDir(at: { x: number; y: number; z: number; h: number }): { yaw: number; pitch: number; d: number } {
  const [x, y, z] = snipeMount(at, at.h, sideAim.side || snipeSide(myPlayer()));
  const flat = Math.hypot(sideSpot.x - x, sideSpot.z - z);
  return { yaw: Math.atan2(sideSpot.x - x, sideSpot.z - z), pitch: Math.atan2(sideSpot.y - y, Math.max(0.1, flat)), d: Math.hypot(flat, sideSpot.y - y) };
}

/** Whether you're holding your Night Bat in its sniping position (as sim.ts has it, ahead of the host on another phone). */
function holdingSide(me: Player): boolean {
  return me.def.weapon === "belly" && me.gunMode === 1 && me.out <= 0 && me.stun <= 0 && controls.fire && !controls.boost && !controls.dive && me.rollT <= 0 && me.loopT <= 0;
}

/** The side to snipe out of: the way the stick leans, or with it level the side the nearest rival it could reach is on. */
function pickSide(me: Player): 1 | -1 {
  if (Math.abs(controls.steerX) > 0.3) return controls.steerX > 0 ? -1 : 1;
  const near = snipeSights(match, me, 0)[0];
  return near && wrapAngle(Math.atan2(near.x - me.x, near.z - me.z) - me.heading) < 0 ? -1 : 1;
}

function humanInput(): Input {
  if (phase !== "play" || match.over) return NO_INPUT;
  const me = myPlayer();
  const relayed = net?.role === "guest" ? net.room.relayed : false;
  const prof = latencyProfile(settings.responsiveness, relayed);
  actionBuf.tick(STEP);

  const rawJump = controls.jumpQueued;
  // Aboard the Shark Carrier a press of FIRE is its jaws' or its deck gun's (see bitebutton.ts).
  const firing = biteButton.step(match, me, controls.throwQueued, controls.fire, STEP);
  const rawThrow = firing.shoots;
  const rawItem = controls.itemQueued;
  const rawPlant = controls.plantQueued;
  // The Mammoth's GRENADE: a tap fires one when you let go, a hold fires every grenade loaded (grenadetrigger.ts).
  const grenadeShot = me.def.ability === "grenade" ? grenadeTrigger.step(controls.specialQueued, controls.specialDown, STEP) : null;
  if (me.def.ability !== "grenade") grenadeTrigger.reset();
  if (grenadeShot) lastGrenadeShot = grenadeShot;
  // The Mech Frog's SHIELD goes up while it's held; the bash is a slide up from there (or FIRE, see sim.ts swingSword).
  const shielder = me.def.ability === "shieldbash";
  // The Dash Panther's sticky BOMB goes on while it's held, beside a rival (moto.ts): there's no press to it.
  const sticker = me.def.ability === "stickybomb";
  // So does the Patrol Python's grapple, in pursuit; in cruiser mode the same button lays spikes, at a press (patrol.ts).
  const grappler = isPatrol(me) && me.pursuit;
  const rawSpecial = me.def.ability === "grenade" ? grenadeShot !== null : shielder ? controls.bashQueued : !sticker && !grappler && controls.specialQueued;
  const rawTower = controls.towerQueued;
  const rawDiveEdge = controls.diveQueued;
  const rawFlagToss = controls.flagTossQueued;
  const rawCarrierSprint = controls.carrierSprintQueued;
  controls.jumpQueued = false;
  controls.throwQueued = false;
  controls.itemQueued = false;
  controls.plantQueued = false;
  controls.specialQueued = false;
  controls.bashQueued = false;
  controls.towerQueued = false;
  controls.diveQueued = false;
  controls.flagTossQueued = false;
  controls.carrierSprintQueued = false;

  // Up in a Stealth Eagle's talons: all there is to do is let go (JUMP).
  if (me.liftBy >= 0 && me.out <= 0) {
    actionBuf.clear();
    grenadeTrigger.reset();
    sideAim.stop();
    deckAim.stop();
    scopeAiming = false;
    controls.rollQueued = 0;
    controls.loopQueued = false;
    return { ...NO_INPUT, jump: controls.jump || rawJump };
  }

  const isAxolotl = me.def.id === "axolotl";
  // The Dive button drops the Axolotl's heal bomb, lays the Tank Turtle's smoke, and fires the Big Rig Duck's rocket.
  const diveBomb = isAxolotl || !!me.def.smoke || !!me.def.bigRig;
  const planeBoost = canBoost(me.def);
  if (me.out > 0) {
    actionBuf.clear();
  } else {
    if (rawJump) actionBuf.record("jump", prof.jumpBuffer);
    if (rawThrow) actionBuf.record("throwPressed", prof.actionBuffer);
    if (rawItem) actionBuf.record("useItem", prof.actionBuffer);
    if (rawPlant) actionBuf.record("plant", prof.actionBuffer);
    if (rawSpecial) actionBuf.record("special", prof.actionBuffer);
    if (rawTower) actionBuf.record("tower", prof.actionBuffer);
    if (diveBomb && rawDiveEdge) actionBuf.record("bomb", prof.actionBuffer);
    // Its horn is on the Loop key and button: nothing on wheels loops.
    if (me.def.bigRig && controls.loopQueued) actionBuf.record("horn", prof.actionBuffer);
  }

  const canAct = me.out <= 0 && me.stun <= 0 && me.spunT <= 0;
  const canJump =
    canAct &&
    (me.onSurface ||
      me.def.cls === "air" ||
      me.medium === "water" ||
      (prof.coyoteTime > 0 && me.def.cls === "land" && me.vy <= 0 && me.y - surfaceHeight(me.x, me.z) <= 0.65));
  const jumpPressed = rawJump || (canJump && actionBuf.consume("jump"));
  const throwPressed =
    prof.actionBuffer > 0
      ? canAct && me.throwCd <= 0 && (actionBuf.consume("throwPressed") || rawThrow)
      : rawThrow;
  const useItem =
    prof.actionBuffer > 0
      ? canAct && me.item !== null && (actionBuf.consume("useItem") || rawItem)
      : rawItem;
  // The medic flag's button is GRAB (and DROP) on the Stealth Eagle.
  const canPlant = me.medic ? me.medicCd <= 0 : me.def.weapon === "gatling" && me.carrying < 0 && (me.liftCd <= 0 || lifting(match, me));
  const plant =
    prof.actionBuffer > 0
      ? canAct && canPlant && (actionBuf.consume("plant") || rawPlant)
      : rawPlant;
  const special =
    prof.actionBuffer > 0
      ? canAct && !!me.def.ability && specialReady(me) && (actionBuf.consume("special") || rawSpecial)
      : rawSpecial;
  const tower =
    prof.actionBuffer > 0
      ? canAct && match.mode === "conquest" && me.towerCd <= 0 && (actionBuf.consume("tower") || rawTower)
      : rawTower;
  const bomb =
    diveBomb &&
    (prof.actionBuffer > 0
      ? canAct && me.bombCd <= 0 && (actionBuf.consume("bomb") || rawDiveEdge)
      : rawDiveEdge);

  const fx = Math.sin(camYaw);
  const fz = Math.cos(camYaw);
  // Screen right is forward x up: (-fz, fx).
  let dirX = fx * controls.steerY - fz * controls.steerX;
  let dirZ = fz * controls.steerY + fx * controls.steerX;
  // Flyers steer like a plane: always flying forward, the stick's up and down climbs and dives, left and right turns.
  const flyer = flies(me.def) && me.out <= 0;
  let climb = 0;
  let roll = 0;
  let loop = !!me.def.bigRig && canAct && me.hornCd <= 0 && (actionBuf.consume("horn") || controls.loopQueued);
  // On your way out of a flinch, the stunt you asked for during it (see StuntPress).
  const { roll: rollAsk, loop: loopAsk } = stuntPress.step(STEP, flyer && me.stun > 0, controls.rollQueued, controls.loopQueued);
  controls.rollQueued = 0;
  controls.loopQueued = false;
  // A helicopter flies like one: stick up forward, down back, left and right spin it round, let go and it hovers;
  // UP and DOWN (held) set its height.
  const heli = flyer && isHeli(me.def);
  let heliBack = false;
  if (heli) {
    [dirX, dirZ, heliBack] = heliStick(controls.steerX, controls.steerY, me.heading, heliYawRate(me) * STEP, settings.invertFly);
    climb = controls.lift;
  } else if (flyer) {
    const stuntTurn = me.rollT > 0 ? 1.8 : me.loopT > 0 ? 1.65 : 1;
    [dirX, dirZ, climb] = flyStick(controls.steerX, controls.steerY, me.heading, me.def.turnRate * stuntTurn * STEP, settings.invertFly);
    // Barrel roll the way the stick leans; with it level, the other way from last time.
    if (rollAsk === 2) roll = controls.steerX > 0.15 ? 1 : controls.steerX < -0.15 ? -1 : (lastRoll = -lastRoll);
    else roll = rollAsk;
    if (roll) lastRoll = roll;
    loop = loopAsk;
  } else if (rollAsk && me.out <= 0) {
    // On the ground the ROLL key and button are COVER: round behind a teammate's raised blade.
    roll = 1;
  }
  // The Night Bat sniping (FIRE held on that gun): it flies itself, and the stick moves the sights over the ground.
  let sidePitch: number | undefined;
  if (holdingSide(me)) {
    if (!sideAim.side) sideAim.start(me, pickSide(me), surfaceHeight);
    // Not till the view is out of its side: the stick was still flying the bomber.
    const live = me.scopeT >= tune.snipeSet;
    const [yaw, pitch] = sideAim.step(me, live ? controls.steerX : 0, live ? controls.steerY : 0, STEP, surfaceHeight);
    dirX = Math.sin(yaw);
    dirZ = Math.cos(yaw);
    sidePitch = pitch;
    climb = 0;
  } else sideAim.stop();
  // The Shark Carrier's deck gun (FIRE held): the ship coasts, and the stick moves the ring where its shell will land.
  // Let go and it fires, if it's loaded.
  if (firing.aims && me.stun <= 0) {
    if (!deckAim.on) {
      deckAim.start(match, me);
      deckSpot.set(deckAim.x, surfaceHeight(deckAim.x, deckAim.z), deckAim.z);
    }
    // Not till the view is up over it: the stick was still steering the ship.
    const live = deckCam.gun > 0.5;
    const [yaw, far] = deckAim.step(me, live ? controls.steerX : 0, live ? controls.steerY : 0, STEP);
    dirX = Math.sin(yaw);
    dirZ = Math.cos(yaw);
    sidePitch = far;
  } else deckAim.stop();
  // The Tank Turtle aiming its cannon (FIRE held): the stick looks round instead of driving. Left and right swing the
  // barrel round, up and down tilt it. Let go of FIRE and it holds still where it was aimed till the shot is off.
  let aimPitch = sidePitch;
  if (me.def.weapon === "sniper" && me.out <= 0) {
    if (controls.fire && me.stun <= 0) {
      if (!scopeAiming) {
        scopeAiming = true;
        aimWant = me.aimPitch;
        // Pushing up or down to drive as FIRE goes down, the tilt waits for the stick to come back to the middle.
        aimArmed = Math.abs(controls.steerY) < 0.35;
      } else if (!aimArmed && Math.abs(controls.steerY) < 0.35) aimArmed = true;
      let tilt: number;
      [dirX, dirZ, tilt] = scopeStick(controls.steerX, aimArmed ? controls.steerY : 0, me.heading, me.def.turnRate * tune.sniperAimTurn * STEP);
      aimWant = Math.max(-tune.sniperPitchDown, Math.min(tune.sniperPitchUp, aimWant + tilt * tune.sniperPitchRate * STEP));
      aimPitch = aimWant;
    } else {
      scopeAiming = false;
      if (me.snipeQueued) {
        dirX = Math.sin(me.heading);
        dirZ = Math.cos(me.heading);
        aimPitch = me.aimPitch;
      }
    }
  }
  return {
    dirX,
    dirZ,
    jump: controls.jump || jumpPressed,
    // A buffered press counts as held for the first step, so it's never cut to a hop at once.
    jumpHeld: controls.jump || rawJump,
    aim: settings.aimAssist,
    throwPressed,
    // A plane has nothing to dive with: the Dive key and button boost it (and so does its own BOOST button).
    // The Mech Frog changes form, and the Patrol Python its mode, on a press, however short.
    dive: !diveBomb && !planeBoost && (controls.dive || ((!!me.def.leapForm || !!me.def.beat) && rawDiveEdge)),
    // Held: the Mech Frog's shield, the Dash Panther's bomb, the Stealth Eagle's laser and the Patrol Python's grapple.
    guard: (shielder || sticker || grappler || me.def.ability === "laser") && controls.specialDown,
    bomb,
    useItem,
    plant,
    fire: firing.fire,
    bite: firing.bite,
    special,
    specialOne: special && me.def.ability === "grenade" && lastGrenadeShot === "one" ? true : undefined,
    tower,
    coyoteTime: prof.coyoteTime,
    back: deckAim.on ? false : heli ? heliBack : (reversing = !flyer && !scopeAiming && reverseStick(controls.steerX, controls.steerY, reversing)),
    climb,
    roll,
    loop,
    boost: planeBoost && (controls.boost || controls.dive),
    aimPitch,
    flagToss: canAct && me.carrying >= 0 && rawFlagToss,
    carrierSprint: canAct && me.carrying >= 0 && me.carrierSprintCd <= 0 && rawCarrierSprint,
  };
}

/** A nuke on its way down shows everyone how far it will hit: a red dome over the spot (yours in your team's color). */
function nukeWarning(t: number): void {
  const f = phase === "play" ? match.fires.find((x) => x.style === "nuke") : undefined;
  if (!f) {
    nukes.warn(null, t);
    return;
  }
  let { x, y, z, vy } = f;
  for (let i = 0; i < 400; i++) {
    x += f.vx * STEP * 2;
    z += f.vz * STEP * 2;
    vy -= tune.gravity * tune.nukeFall * STEP * 2;
    y += vy * STEP * 2;
    if (y <= surfaceHeight(x, z)) break;
  }
  nukes.warn({ x, y: surfaceHeight(x, z), z }, t, f.team === myTeam() ? TEAMS[0].color : TEAMS[1].color);
}

/** Holding FIRE on the Tank Turtle: aiming, where the stick has the barrel pointing, and whether the tilt is live yet. */
let scopeAiming = false;
let aimWant = 0;
let aimArmed = false;

/** Holds on to a ROLL or LOOP pressed while a hit has you flinching. */
const stuntPress = new StuntPress();

/** Which way the last barrel roll went, so a roll with the stick level goes the other way. */
let lastRoll = -1;

/** Backing up: the stick is pulled straight back (see reverseStick). */
let reversing = false;

let stats: MatchStats = freshStats();
function freshStats(): MatchStats {
  return { steals: 0, banks: 0, hits: 0, knockouts: 0, bestStreak: 0, saves: 0, items: 0 };
}

/** Whether Today's Flag drop-down notification already fired during this run. */
let dailyRunNotified = false;
/** Daily Flag payout already credited live mid-match (so results displays it without double-paying). */
let dailyClearedLive: progressStore.DailyAward | null = null;
/** Recent Conquest control-flag ids the player actively stood inside (flagId -> match.time). */
const recentCapFlags = new Map<number, number>();

/** Fires a celebratory golden sparkle burst around the player's animal when a daily challenge completes live. */
function celebrateChallengeInWorld(): void {
  const me = myPlayer();
  if (me && me.out <= 0) {
    fx.burst(me.x, me.y + 1.8, me.z, ["#ffd166", "#fff3a6", "#ff9f1c", "#7ee36b", "#46b4e8", "#ffffff"], 36, 9, 13, 0.26);
  }
}

/** Fires the live in-game drop-down notification for Today's Flag the instant its goal is achieved. */
function notifyDailyFlagLive(d: Daily): void {
  if (dailyRunNotified) return;
  dailyRunNotified = true;
  if (!net && !timeParam && !nukeParam && !params.has("per")) {
    dailyClearedLive = progressStore.clearDaily(progress, d.key, device);
    if (dailyClearedLive.first) {
      progressStore.save(store, progress);
      cloud.push();
    }
  }
  celebrateChallengeInWorld();
  sfx.challengeComplete();
  buzz([25, 35, 55]);
  const bonus = dailyClearedLive?.first ? dailyClearedLive.bonus : 0;
  const streak = progress.daily.streak;
  hud.notifyChallenge({
    id: "dailyflag",
    title: goalText(d),
    description: "Today's Flag objective achieved!",
    mode: "daily",
    points: bonus,
    mastery: 0,
    unlockedCosmetic: null,
    opened: dailyClearedLive?.opened ?? [],
    badgeText: streak > 1 ? `${streak} DAY STREAK!` : bonus > 0 ? "DAILY BONUS PAID" : "GOAL COMPLETED!",
  });
}

/** Today's Flag goal under the score, counting up as you go ("GRAB 2 FLAGS 1/2"). */
function showGoal(d: Daily): void {
  const mt = myTeam();
  const { have, done } = goalProgress(d.goal, stats, match.over && match.scores[mt] > match.scores[1 - mt]);
  hud.setGoal(d.goal.kind === "win" ? `DAILY: ${goalText(d)}` : `DAILY: ${goalText(d)} ${have}/${d.goal.n}`, done);
  if (done && phase === "play") notifyDailyFlagLive(d);
}

/** Counts what you did, for the results card. */
function countStats(): void {
  const id = myId();
  for (const e of match.events) {
    if (e.kind === "grab" && e.player === id) stats.steals++;
    else if (e.kind === "bank" && e.player === id) stats.banks++;
    else if (e.kind === "hit" && e.by === id) stats.hits++;
    else if (e.kind === "pop" && e.by === id) stats.knockouts++;
    else if (e.kind === "return" && e.player === id) stats.saves++;
    else if (e.kind === "item" && e.player === id) stats.items++;
  }
  stats.bestStreak = Math.max(stats.bestStreak, myPlayer().bestStreak ?? 0);
}

/** Commits daily challenge deltas, saves immediately, and fires the delicious drop-down notification + chime! */
function commitDailyChallengeDeltas(deltas: progressStore.ChallengeDeltas): void {
  if (match.mode !== "capture" && match.mode !== "conquest") return;
  const me = myPlayer();
  const res = progressStore.recordChallengeProgress(progress, new Date(), match.mode, deltas, {
    device,
    animal: me?.def.id,
  });
  if (!res.changed) return;
  progressStore.save(store, progress);
  if (res.completed.length > 0) {
    cloud.push();
    celebrateChallengeInWorld();
    const hasSweep = res.completed.some((c) => c.mode === "sweep");
    if (hasSweep) sfx.dailySweep();
    else sfx.challengeComplete();
    buzz([25, 35, 55]);
    for (const item of res.completed) hud.notifyChallenge(item);
  }
}

/** Tracks live Capture-the-Flag and Conquest Control events toward today's Daily Challenges. */
function trackLiveDailyChallenges(): void {
  if (phase !== "play") return;
  if (match.mode !== "capture" && match.mode !== "conquest") return;
  const id = myId();
  const mt = myTeam();
  const me = myPlayer();
  const deltas: progressStore.ChallengeDeltas = {};
  let any = false;
  const bump = (k: keyof progressStore.ChallengeDeltas, n = 1) => {
    deltas[k] = (deltas[k] ?? 0) + n;
    any = true;
  };
  if (me && me.streak > 0) {
    deltas.streak = Math.max(deltas.streak ?? 0, me.streak);
    any = true;
  }
  for (const e of match.events) {
    if (e.kind === "grab" && e.player === id) bump("steals");
    else if (e.kind === "bank" && e.player === id) bump("banks");
    else if (e.kind === "return" && e.player === id) bump("saves");
    else if (e.kind === "pop" && e.by === id) {
      bump("knockouts");
      bump("takedowns");
    } else if (e.kind === "revengePop" && e.player === id) {
      bump("revengePops");
      bump("knockouts");
      bump("takedowns");
    } else if (e.kind === "assist" && e.player === id) {
      bump("assists");
      bump("takedowns");
      bump("support");
    } else if (e.kind === "revive" && e.by === id) {
      bump("support");
    } else if (e.kind === "hit" && e.by === id) {
      bump("hits");
    } else if (e.kind === "item" && e.player === id) {
      bump("items");
    } else if (e.kind === "streak" && e.player === id && e.n > 0) {
      deltas.streak = Math.max(deltas.streak ?? 0, e.n);
      any = true;
    } else if (e.kind === "flagCap" && e.team === mt && me) {
      const cf = match.controlFlags.find((c) => c.id === e.flag) ?? match.controlFlags[e.flag];
      const capR = (cf?.capRadius ?? 10) + 14;
      const inZoneNow = me.out <= 0 && Math.hypot(me.x - e.x, me.z - e.z) <= capR;
      const helpedRecently = match.time - (recentCapFlags.get(e.flag) ?? -999) <= 8;
      if (inZoneNow || helpedRecently) bump("flagCaps");
    }
  }
  if (any) commitDailyChallengeDeltas(deltas);
}

/** Your run of knockouts as of the last batch of events, so a knockout of you can say what it cost. */
let myStreak = 0;
/** Knockouts this batch, shown in the feed once any streak or shutdown that came with them has tagged them. */
const feedLines = new Map<number, FeedLine>();
const nameOf = (id: number) => {
  if (id === myId()) return "YOU";
  const onlineName = names.get(id);
  if (onlineName) return onlineName;
  const p = match.players[id];
  return p?.mind?.handle || (p ? shortName(p.def.name) : "PLAYER");
};
hud.setNameResolver(nameOf);
const QUICK_LABELS: Record<"push" | "medic" | "defend" | "nice", string> = {
  push: "Push up with me!",
  medic: "Need a medic here!",
  defend: "Watch our flags!",
  nice: "Nice play!",
};
hud.setQuickChat((kind) => {
  if (phase !== "play" || match.over) return;
  if (!net) {
    sendHumanQuickChat(match, kind);
    handleEvents(false);
    match.events.length = 0;
  } else {
    const me = myPlayer();
    if (settings.comms) {
      hud.comms({ who: "YOU", team: 0, text: QUICK_LABELS[kind], mine: true });
      hud.pingMap(me.x, me.z, kind === "medic" ? "#4bf2a7" : TEAMS[0].light);
      sfx.ping(kind === "medic");
    }
  }
});

/** Text that pops up from a spot in the world, like hit / KNOCKOUT / streak / SHUTDOWN over the rival. */
const popAt = new THREE.Vector3();
function floatAt(x: number, y: number, z: number, text: string, color: string, variant?: "hit" | "ko" | "streak" | "shutdown" | "points" | "boom", scale?: number): void {
  popAt.set(x, y - dip(x - camera.position.x, z - camera.position.z), z).project(camera);
  if (popAt.z > 1) return;
  hud.floatText(viewRect.left + (popAt.x * 0.5 + 0.5) * viewRect.width, viewRect.top + (-popAt.y * 0.5 + 0.5) * viewRect.height, text, color, variant, scale);
}

/** What an animal does, or has done to it, that means it's in a fight. */
const FIGHTS: ReadonlySet<string> = new Set([
  "throw", "spray", "netThrow", "netCatch", "sting", "hit", "pop", "zap", "block", "stunt", "use", "dive", "morph", "bash", "slash", "smash", "shieldBash", "rigGun", "ram", "tip", "rigRocket",
  "grenade", "shotgun", "roar", "smg", "minigun", "dualMg", "groundMissile", "flares", "belly", "snipe", "nukeRun", "laserLock", "laser", "rain", "jetMissile", "sniper", "closeGun", "pistol", "stick", "sledGun", "copShot", "grapple", "tug", "spun",
  "missiles", "mortar", "bite", "chomp", "craft", "towerPlant",
]);
/** When each player last celebrated, in match time. */
const partied = new Map<number, number>();
/**
 * Something big for `id`: a flag brought home, five or eight knockouts in a row, three in quick succession, the boss
 * truck turned. It celebrates its own way (see celebrate.ts), unless it did a little while ago, so it stays rare.
 */
function bigMoment(id: number): void {
  const v = views[id];
  if (!v || v.party || staged || phase !== "play" || match.time - (partied.get(id) ?? -Infinity) < PARTY_REST) return;
  v.party = newParty(celebrationOf(v));
}
/** Its own celebration; or on your animal, an earned dance you've put on from the wardrobe. */
function celebrationOf(v: PlayerView): Celebration {
  return (v.me && wornDance(myLook().dance)) || CELEBRATIONS[v.animal] || CELEBRATIONS.lion;
}
/** Whether a rival is close enough (m) to be about to fight `p`: no time to celebrate. */
const PARTY_ROOM = 16;
function rivalNear(p: Player): boolean {
  return match.players.some((o) => o.team !== p.team && o.out <= 0 && Math.abs(o.x - p.x) < PARTY_ROOM && Math.hypot(o.x - p.x, o.z - p.z) < PARTY_ROOM);
}
/** Whether `p` has nothing else on: no fight, no flag on its back, nothing that takes its whole body. */
function atPeace(v: PlayerView, p: Player): boolean {
  return (v.peace ?? 9) > 0.5 && p.out <= 0 && p.stun <= 0 && p.tipT <= 0 && !v.stunt && !v.tip && p.carrying < 0 && !p.guardOn && !p.bladeOn && p.bashT <= 0 && !p.boostOn && !p.leaping && !p.diving && p.launchT <= 0 && p.nukeT <= 0 && p.scopeT <= 0 && p.liftBy < 0 && p.hookBy < 0 && p.hookOn < 0 && p.spunT <= 0 && !lifting(match, p) && !cloaked(p) && !raining(p);
}

/** A throw's kick back on the thrower's body, springing forward again. */
function recoil(id: number, power: number): void {
  const v = views[id];
  if (!v) return;
  v.recoil ??= { x: 0, v: 0 };
  v.recoil.v -= power;
}

/**
 * A hit landing, layered: the struck animal holds its pose and shakes in place
 * for a beat, a white star flashes on the spot, and if it's your hit you get a
 * thwack, a tick of vibration, a nudge of the camera and (offline) a hair of
 * hit stop; if it's you that's hit, the camera is knocked away from the attacker.
 */
function hitLanded(e: { x: number; y: number; z: number; player: number; by: number }, pan: number, big: boolean): void {
  const mineId = myId();
  const near = Math.hypot(e.x - camera.position.x, e.z - camera.position.z) < 45;
  if (!near && e.by !== mineId && e.player !== mineId) return;
  const v = views[e.player];
  if (v) v.freeze = HIT_FREEZE * (big ? 1.5 : 1);
  // (Nothing flashes in front of a shark's jaws as they shut.)
  if (!biteOn(e)) impact(e.x, e.y + 0.9, e.z, big);
  const calm = settings.calm ? 0.5 : 1;
  if (e.by === mineId && e.player !== mineId) {
    sfx.confirm(pan, big);
    buzz(big ? 24 : 12);
    if (!net) hitStop = Math.max(hitStop, big ? HIT_STOP_BIG : HIT_STOP);
    const me = match.players[mineId];
    if (me) kick.push(e.x - me.x, 0, e.z - me.z, (big ? 1.4 : 0.8) * calm * settings.shake);
  } else if (e.player === mineId) {
    const by = e.by >= 0 ? match.players[e.by] : undefined;
    if (by) kick.push(e.x - by.x, 0.35, e.z - by.z, (big ? 3 : 2.2) * calm * settings.shake);
  }
}

/** The bite it was, if they were in a Shark Carrier's jaws and those have only just shut (see bitelook.ts): you see that first, and nothing in front of it. */
function biteOn(e: { x: number; z: number; by: number }): BiteLook | undefined {
  const b = e.by >= 0 ? views[e.by]?.bite : undefined;
  return inJaws(b, e.x, e.z, net?.role === "guest" && e.by === myId()) ? b : undefined;
}

function stepClamp(dt: number): void {
  if (!afterClamp.length) return;
  const due = afterClamp.filter((a) => (a.t -= dt) <= 0);
  afterClamp = afterClamp.filter((a) => a.t > 0);
  for (const a of due) a.run();
}

/** The impact frame: a white star that flashes for a few frames where a hit lands. */
const impacts: Array<{ s: THREE.Sprite; life: number; max: number; size: number }> = [];
const impactPool: THREE.Sprite[] = [];
function blankTexture(): THREE.DataTexture {
  if (!blankTex) {
    blankTex = flatTexture(new THREE.DataTexture(new Uint8Array([255, 255, 255, 0]), 1, 1));
    blankTex.colorSpace = THREE.SRGBColorSpace;
    blankTex.needsUpdate = true;
  }
  return blankTex;
}
function impactTexture(): THREE.CanvasTexture {
  if (!impactTex) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    if (g) {
      g.translate(32, 32);
      g.fillStyle = "#ffffff";
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const r = i % 2 ? 9 : 30;
        const a = (i / 16) * Math.PI * 2;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      g.fill();
    }
    impactTex = worldTexture(new THREE.CanvasTexture(c));
    impactTex.colorSpace = THREE.SRGBColorSpace;
  }
  return impactTex;
}
function impact(x: number, y: number, z: number, big: boolean): void {
  const impactTex = impactTexture();
  const s = impactPool.pop() ?? new THREE.Sprite(new THREE.SpriteMaterial({ map: impactTex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  s.position.set(x, y, z);
  s.material.rotation = Math.random() * Math.PI;
  s.material.opacity = 1;
  s.renderOrder = 10;
  scene.add(s);
  impacts.push({ s, life: 0.1, max: 0.1, size: big ? 2.6 : 1.7 });
}

function stepImpacts(dt: number): void {
  for (let i = impacts.length - 1; i >= 0; i--) {
    const f = impacts[i];
    f.life -= dt;
    const k = Math.max(0, f.life / f.max);
    f.s.scale.setScalar(f.size * (1.3 - 0.5 * k));
    f.s.material.opacity = k;
    if (f.life <= 0) {
      scene.remove(f.s);
      impactPool.push(f.s);
      impacts.splice(i, 1);
    }
  }
}

/** A knocked-out animal tumbles away from the hit, bounces once, then bursts: a fake ragdoll, for looks only. */
function startTumble(e: { x: number; y: number; z: number; player: number; by: number }): void {
  const v = views[e.player];
  const p = match.players[e.player];
  if (v && p?.def.ship) {
    // Not off its feet: down with all hands.
    const away = Math.hypot(e.x - camera.position.x, e.z - camera.position.z);
    if (away < 160) {
      v.sink = { t: 0, x: p.x, z: p.z, h: p.heading };
      sfx.sinking(0, e.player === myId() ? 1 : Math.max(0, 1 - away / 90));
    }
    return;
  }
  if (!v || !p || Math.hypot(e.x - camera.position.x, e.z - camera.position.z) > 45) return;
  const by = e.by >= 0 ? match.players[e.by] : undefined;
  let dx = by ? e.x - by.x : -Math.sin(p.heading);
  let dz = by ? e.z - by.z : -Math.cos(p.heading);
  const l = Math.hypot(dx, dz) || 1;
  dx /= l;
  dz /= l;
  const spin = (Math.random() < 0.5 ? -1 : 1) * (9 + Math.random() * 4);
  const bite = biteOn(e);
  if (bite?.spot) {
    const { spot } = bite;
    // Gulped down, and out of the jaws again with the water. In Conquest a ride lies where it was knocked out, for a medic
    // to get to, so that's where it comes down.
    const out = p.downed ? 0 : 4.5;
    const toss = { from: { x: e.x, y: e.y, z: e.z }, jaws: { x: spot.x, y: SEA_Y + 2.6, z: spot.z }, to: { x: e.x + dx * out, y: p.downed ? e.y : SEA_Y, z: e.z + dz * out } };
    v.tumble = { t: Math.min(CLAMP, bite.shut), x: e.x, y: e.y, z: e.z, vx: 0, vy: 0, vz: 0, spin, bounced: false, toss };
    return;
  }
  if (p.downed) return;
  v.tumble = { t: 0, x: e.x, y: e.y, z: e.z, vx: dx * 6, vy: 8, vz: dz * 6, spin, bounced: false };
}

function stepTumble(v: PlayerView, dt: number): void {
  const k = v.tumble;
  if (!k) return;
  const r = v.rig;
  k.t += dt;
  if (k.toss) {
    const at = tossed(k.t, k.toss.from, k.toss.jaws, k.toss.to);
    if (at.down) {
      fx.burst(at.x, at.y + 0.2, at.z, surfaceHeight(at.x, at.z) <= SEA_Y ? WAKE : DUST, 12, 4, 7, 0.24);
      v.tumble = undefined;
      r.root.visible = false;
      return;
    }
    r.root.position.set(at.x, at.y, at.z);
    r.body.position.y = 0.4;
    if (k.t > CLAMP) {
      r.body.rotation.x += k.spin * dt;
      r.body.rotation.z += k.spin * 0.6 * dt;
    }
    r.body.scale.setScalar(Math.max(1e-3, at.size));
    r.root.visible = at.size > 0;
    return;
  }
  k.vy -= 26 * dt;
  k.x += k.vx * dt;
  k.y += k.vy * dt;
  k.z += k.vz * dt;
  const ground = surfaceHeight(k.x, k.z);
  if (k.y < ground) {
    k.y = ground;
    if (!k.bounced) {
      k.bounced = true;
      k.vy = Math.abs(k.vy) * 0.4;
      k.vx *= 0.6;
      k.vz *= 0.6;
      fx.burst(k.x, ground + 0.1, k.z, DUST, 8, 3, 5, 0.24);
    } else {
      k.vy = 0;
      k.vx *= 0.8;
      k.vz *= 0.8;
    }
  }
  r.root.position.set(k.x, k.y, k.z);
  r.body.position.y = 0.4;
  r.body.rotation.x += k.spin * dt;
  r.body.rotation.z += k.spin * 0.6 * dt;
  r.body.scale.setScalar(1);
  if (k.t > 0.9) {
    fx.burst(k.x, k.y + 0.6, k.z, ["#ffffff", "#ffd166", "#ff6b5b"], 18, 6, 9, 0.24);
    v.tumble = undefined;
    r.root.visible = false;
  }
}

/** Your knockout, made to land: a beat of freeze then slow motion, a shockwave, a punch of sound and attacker-only KNOCKOUT popup. */
function knockoutPunch(e: { x: number; y: number; z: number; player: number; by: number }, pan: number): void {
  const calm = settings.calm;
  const victim = match.players[e.player];
  const bite = biteOn(e);
  if (!bite) shake = Math.max(shake, calm ? 0.2 : 0.45);
  hitStop = Math.max(hitStop, 0.1);
  if (!calm) slowMo = 0.32;
  fovKick = Math.max(fovKick, 4);
  sfx.ko(pan, 1);
  lastKoByMePos = { x: e.x, y: e.y, z: e.z };
  const popUp = () => {
    floatAt(e.x, e.y + 1.9, e.z, "KNOCKOUT", "#ffd166", "ko");
    hud.flash("rgba(255,209,102,.6)", 0.55);
  };
  // (A bite has its own water and confetti, once you've seen the jaws shut: see bitesplash.ts.)
  if (bite) afterClamp.push({ t: CLAMP - bite.shut, run: popUp });
  else {
    flash(e.x, e.y - 0.4, e.z, "blast");
    fx.burst(e.x, e.y + 0.4, e.z, ["#ffd166", "#ffffff", "#ff9f1c", TEAMS[visTeam(victim.team)].color], calm ? 24 : 48, 13, 14, 0.3);
    if (views[e.player]) views[e.player].squash = 0.4;
    popUp();
  }
  cue("knockout");
  buzz([30, 30, 60]);
}

function handleEvents(silent = false): void {
  if (!silent) {
    countStats();
    trackLiveDailyChallenges();
    if (dailyRun && phase === "play" && !match.over) showGoal(dailyRun);
  }
  const mineId = myId();
  const mt = myTeam();
  const right = new THREE.Vector3(-Math.cos(camYaw), 0, Math.sin(camYaw));
  for (const e of match.events) {
    if (!silent && phase === "play") coachSaw(e, mineId, mt);
    if ("player" in e && FIGHTS.has(e.kind) && views[e.player]) views[e.player].peace = 0;
    if (e.kind === "end") {
      if (!silent) sfx.end();
      continue;
    }
    if (e.kind === "overtime") {
      if (!silent) {
        cue("overtime");
        hud.call("OVERTIME!", "#ffd166");
      }
      continue;
    }
    if (e.kind === "jump") {
      if (!silent && e.player === mineId) sfx.jump(0, 1);
      // Anticipation: a quick crouch that springs into the stretch of the leap.
      const jv = views[e.player];
      if (jv && !silent) {
        jv.squash = Math.max(jv.squash, 0.38);
        jv.squashV = 0;
      }
      continue;
    }
    if (e.kind === "wave") {
      if (!silent) {
        sfx.whistle();
        hud.call(`WAVE ${e.wave} / ${e.maxWaves}`, "#ffd166");
      }
      continue;
    }
    if (e.kind === "dominance") {
      if (!silent) {
        if (e.active && (e.team === 0 || e.team === 1)) {
          const vt = visTeam(e.team);
          sfx.streak(4);
          hud.call(`${TEAMS[vt].name.toUpperCase()} DOMINANCE! 60s`, TEAMS[vt].color);
        } else {
          hud.call("DOMINANCE HALTED!", "#7fd8ff");
        }
      }
      continue;
    }
    if (e.kind === "assist") {
      if (!silent && e.player === mineId) {
        const me = myPlayer();
        floatAt(me.x, me.y + 2.6, me.z, "ASSIST +4", "#7fd8ff", "points");
      }
      continue;
    }
    const ex = "x" in e ? e.x : 0;
    const ez = "z" in e ? e.z : 0;
    const dx = ex - camera.position.x;
    const dz = ez - camera.position.z;
    const dist = Math.hypot(dx, dz) || 1;
    const pan = (dx * right.x + dz * right.z) / dist;
    const near = silent ? 0 : distanceGain(dist);
    const mine = !silent && "player" in e && e.player === mineId;
    const talk = (id: number, mood: Mood) => {
      if (!silent && id !== mineId && near > 0.35 && match.players[id]) moodTone(match.players[id].def.id, mood, pan, near);
    };
    switch (e.kind) {
      case "throw":
        if (near > 0.01) sfx.throw(pan, near);
        recoil(e.player, 3.2);
        break;
      case "shotgun":
        if (near > 0.01) sfx.shotgun(pan, mine ? 1 : near);
        recoil(e.player, 4.5);
        fx.muzzle(e.x, e.y, e.z, e.heading, 1);
        fx.burst(e.x + Math.sin(e.heading) * 1.4, e.y + 0.2, e.z + Math.cos(e.heading) * 1.4, CONFETTI, 8, 7, 8, 0.13);
        break;
      case "roar":
        if (near > 0.01) sfx.roar(pan, mine ? 1 : near);
        flash(e.x, e.y + 0.3, e.z, "blast");
        fx.burst(e.x, e.y + 1.0, e.z, ["#ffd166", "#ff9f1c", "#ffffff"], 28, 10, 10, 0.28);
        if (mine) {
          shake = Math.max(shake, 0.25);
          hud.call("ROAR! TEAM +50% DMG", "#ffd166");
        }
        break;
      case "mortar": {
        if (near > 0.01) sfx.mortar(pan, mine ? 1 : near);
        const ship = views[e.player];
        // The way it went, off the shell itself: another phone isn't told how the gun is laid.
        const shell = match.fires.filter((f) => f.style === "mortar" && f.owner === e.player).pop();
        const by = match.players[e.player];
        const way = shell ? Math.atan2(shell.vx, shell.vz) : (by?.heading ?? 0);
        if (ship && by) {
          ship.closeKick = 1;
          if (shell) {
            ship.deckYaw = wrapAngle(way - by.heading);
            ship.deckTilt = Math.atan2(shell.vy, Math.hypot(shell.vx, shell.vz));
          }
        }
        recoil(e.player, 9);
        const mx = e.x + Math.sin(way) * 0.9;
        const mz = e.z + Math.cos(way) * 0.9;
        fx.muzzle(mx, e.y + 0.9, mz, way, 2.2);
        fx.burst(mx, e.y + 0.9, mz, ["#ffd166", "#ff8a2e", "#ffffff"], 14, 7, 6, 0.24);
        for (let i = 0; i < 7; i++) {
          puffColor.set(i % 2 ? "#d9d4cc" : "#a9a4a6");
          dustPuffs.add(mx, e.y + 1, mz, Math.sin(way) * (2 + i * 0.6) + (Math.random() - 0.5) * 2.4, 1.6 + Math.random() * 1.6, Math.cos(way) * (2 + i * 0.6) + (Math.random() - 0.5) * 2.4, 0.8, 3 + Math.random(), 1.3, 0.6, puffColor);
        }
        if (mine) {
          if (shell) watchShell = shellTime(Math.hypot(deckSpot.x - e.x, deckSpot.z - e.z)) + WATCH;
          shake = Math.max(shake, 0.34);
          kick.push(-Math.sin(way), 0.2, -Math.cos(way), 2.2 * settings.shake);
          buzz(60);
        } else if (near > 0.4) shake = Math.max(shake, 0.12);
        break;
      }
      case "bite": {
        // The jaws come open: a moment to get out of their way. No words for it: the ring on the water round you, the
        // noise and the shark's mouth say it.
        const v = views[e.player];
        if (v) v.bite = startBite(e.target);
        if (near > 0.01) sfx.jaws(pan, mine ? 1 : near);
        if (silent) break;
        if (mine) buzz(20);
        else if (e.target === mineId && match.players[e.player]?.team !== mt) {
          sfx.incoming(0);
          buzz([25, 30, 25]);
        }
        break;
      }
      case "chomp": {
        const v = views[e.player];
        const p = match.players[e.player];
        if (v) {
          v.bite ??= { ...startBite(), t: BITE.gape };
          v.bite.spot = { x: e.x, z: e.z };
          shutJaws(v.bite, e.n > 0);
        }
        if (near > 0.01) sfx.chomp(pan, mine ? 1 : near, e.n > 0);
        if (silent || dist > 120) break;
        if (p) biteSplash.snap(drawn(p), e.x, e.z, fx.amount * Math.max(0.25, 1 - dist / 110));
        // You feel your own, and one that shuts right by you: the teeth first, then the bow coming down.
        const jolt = (settings.calm ? 0.5 : 1) * (mine ? (e.n ? 0.62 : 0.42) : 0.5 * Math.max(0, 1 - dist / 42));
        shake = Math.max(shake, jolt * 0.35);
        afterClamp.push({ t: CLAMP, run: () => (shake = Math.max(shake, jolt)) });
        if (!mine) break;
        fovKick = Math.max(fovKick, 3);
        buzz(e.n ? [30, 110, 70] : 35);
        break;
      }
      case "craft": {
        const by = match.players[e.player];
        if (e.how === "launch") {
          if (near > 0.01) sfx.catapult(pan, mine ? 1 : near, e.craft === HELI);
          // Steam off the catapult, blown back along the deck.
          const h = by?.shipH ?? 0;
          for (let i = 0; i < 9; i++) {
            const back = Math.random() * 3;
            puffColor.set("#f4f7fb");
            dustPuffs.add(e.x - Math.sin(h) * back, e.y + 0.4, e.z - Math.cos(h) * back, -Math.sin(h) * 2 + (Math.random() - 0.5) * 2, 0.7 + Math.random(), -Math.cos(h) * 2 + (Math.random() - 0.5) * 2, 0.5, 2.4, 1, 0.5, puffColor);
          }
          if (mine) {
            hud.call(e.craft === JETS ? "JETS AWAY!" : "HELI AWAY!", "#7fd8ff");
            if (!settings.reduceMotion) fovKick = Math.max(fovKick, 6);
            buzz([20, 30, 50]);
          }
        } else if (e.how === "home") {
          if (near > 0.01) sfx.jetMissile(pan, (mine ? 1 : near) * 0.5);
          fx.burst(e.x, e.y + 0.8, e.z, ["#ffffff", "#7fd8ff"], 12, 5, 4, 0.18);
          if (mine) {
            sfx.horn(0, 1);
            hud.call("BACK ABOARD", "#7fd8ff");
          }
        } else {
          // Shot down: it goes up in the air where it was.
          if (near > 0.01) sfx.pop(pan, near);
          if (near > 0.01) sfx.boom(pan, near * 0.8);
          fx.blast(e.x, e.y + 0.4, e.z, false, 3);
          fx.burst(e.x, e.y + 0.7, e.z, ["#4a3d3a", "#ffb347", "#ff6a2e", "#6a7c96", "#ffffff"], 34, 10, 13, 0.3);
          if (mine) {
            craftLost = true;
            shake = Math.max(shake, 0.5);
            hud.call(e.craft === JETS ? "JETS DOWN! BACK TO THE SHIP" : "HELI DOWN! BACK TO THE SHIP", "#ff6b5b");
            hud.flash("rgba(255,79,94,.7)", 0.8);
            buzz(120);
          } else if (!silent && e.by === mineId) {
            hud.hitMarker("ko");
            sfx.koPunch(myPlayer().combo, pan);
            floatAt(e.x, e.y + 1.6, e.z, "SHOT DOWN!", "#ffd166", "ko");
            buzz([20, 20, 40]);
          }
        }
        break;
      }
      case "hull":
        // A ship at anchor hit with its captain away flying.
        if (near > 0.01) sfx.block(pan, near);
        fx.blast(e.x, e.y, e.z, true);
        fx.burst(e.x, e.y + 0.4, e.z, ["#ffb347", "#6a7c96", "#c3ccd9", "#ff6a2e"], 12, 7, 11, 0.22);
        if (mine) {
          sfx.klaxon();
          hud.call(e.hp <= 1.5 ? "YOUR SHIP IS SINKING! GO BACK" : "YOUR SHIP IS UNDER FIRE!", "#ff6b5b");
          buzz([40, 40, 40]);
        } else if (!silent && e.by === mineId) {
          hud.hitMarker("hit");
          sfx.hitConfirm(myPlayer().combo, pan);
          floatAt(e.x, e.y + 1.4, e.z, "hit", "#fff6d6", "hit");
        }
        break;
      case "minigun":
        if (match.players[e.player]?.def.weapon === "gatling") {
          if (near > 0.01) sfx.gatling(pan, mine ? 0.9 : near);
          if (near > 0.01) fx.muzzle(e.x, e.y, e.z, match.players[e.player].heading, 0.55);
          const v = views[e.player];
          if (v) v.gunSpin = 1;
          break;
        }
        if (near > 0.01) sfx.minigun(pan, mine ? 0.9 : near);
        // (One diving on you has guns that flash like it.)
        if (near > 0.01) fx.muzzle(e.x, e.y, e.z, match.players[e.player]?.heading ?? 0, 0.4 + (match.players[e.player] === dogCam.raider ? 0.5 * dogCam.braced : 0));
        break;
      case "dualMg": {
        if (near > 0.01) sfx.dualMg(pan, mine ? 0.9 : near);
        const shooter = match.players[e.player];
        if (shooter && (mine || near > 0.05)) {
          const fxDir = Math.sin(shooter.heading);
          const fzDir = Math.cos(shooter.heading);
          for (const side of [-1, 1]) {
            fx.muzzle(
              shooter.x + fxDir * 1.2 + fzDir * side * tune.dualMgOffset,
              shooter.y + 0.58,
              shooter.z + fzDir * 1.2 - fxDir * side * tune.dualMgOffset,
              shooter.heading,
              0.35,
            );
          }
        }
        break;
      }
      case "rigGun": {
        if (near > 0.01) sfx.rigGun(pan, mine ? 0.9 : near);
        const by = match.players[e.player];
        const truck = views[e.player]?.truck;
        if (truck) truck.kick = 1;
        if (by && (mine || near > 0.05)) {
          const sinH = Math.sin(by.heading);
          const cosH = Math.cos(by.heading);
          for (const side of [-1, 1]) {
            fx.muzzle(e.x + cosH * side * RIG.gunSide, e.y, e.z - sinH * side * RIG.gunSide, by.heading, 0.5);
            // A spent case, flicked out to its side.
            if (Math.random() < 0.6) {
              sprayColor.set("#ffcf5a");
              const bx = by.x + sinH * 1.2 + cosH * side * 0.95;
              const bz = by.z + cosH * 1.2 - sinH * side * 0.95;
              fx.spray(bx, by.y + 1.35, bz, cosH * side * 3 + by.sx * 0.6, 3.2, -sinH * side * 3 + by.sz * 0.6, 0.8, sprayColor, 0.11, 16, 0.2, 0.7, surfaceHeight(bx, bz));
            }
          }
        }
        if (mine) recoil(e.player, 0.25);
        break;
      }
      case "ram": {
        if (near > 0.01) sfx.ram(pan, mine ? 1 : near);
        const v = views[e.player];
        if (v) (v.truck ??= truckLook()).bashAt = 0;
        recoil(e.player, -1.6);
        fx.burst(e.x, e.y - 0.6, e.z, ["#e6d4b3", "#ffd166", "#ffffff"], 14, 7, 8, 0.24);
        if (mine) {
          fovKick = Math.max(fovKick, 5);
          shake = Math.max(shake, 0.16);
        }
        break;
      }
      case "tip": {
        // Knocked clean over, and off down the road on their side.
        if (near > 0.01) sfx.tip(pan, mine || e.by === mineId ? 1 : near);
        const v = views[e.player];
        const down = match.players[e.player];
        const by = match.players[e.by];
        if (v && down) {
          const way = by?.heading ?? down.heading;
          const side = tipSide(down.heading, Math.sin(way), Math.cos(way), e.player);
          if (v.tip) v.tip.side = v.tip.k > 0.3 ? v.tip.side : side;
          else v.tip = { k: 0, v: 0, side };
        }
        fx.burst(e.x, e.y, e.z, ["#ffd166", "#ffffff", "#ff9f1c"], 18, 10, 12, 0.22);
        fx.burst(e.x, e.y - 0.5, e.z, DUST, 12, 7, 5, 0.3);
        if (silent) break;
        if (mine) {
          shake = Math.max(shake, 0.6);
          hud.call(`KNOCKED OVER! ${RIG.bashStun}s STUN`, "#ff9f1c");
          buzz([70, 30, 50]);
        } else if (e.by === mineId) {
          shake = Math.max(shake, 0.4);
          floatAt(e.x, e.y + 1.5, e.z, "KNOCKED OVER!", "#ffb347", "boom", 0.95);
          buzz(60);
        } else if (near > 0.5) shake = Math.max(shake, 0.18);
        break;
      }
      case "rigRocket": {
        if (near > 0.01) sfx.rigRocket(pan, mine ? 1 : near);
        const v = views[e.player];
        if (v) (v.truck ??= truckLook()).wait = RIG.rocketReload;
        fx.burst(e.x, e.y, e.z, ["#ff9f1c", "#fff27a", "#ff595e"], 12, 5, 4, 0.2);
        // Its blast comes back out of the tube and rolls off the trailer all round.
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          puffColor.set(i % 2 ? "#e4dfd6" : "#b9b3b3");
          dustPuffs.add(e.x, e.y - 0.3, e.z, Math.cos(a) * 3.4, 0.5 + Math.random(), Math.sin(a) * 3.4, 0.7, 2.6, 1.2, 0.6, puffColor);
        }
        if (mine) {
          hud.call("ROCKET AWAY!", "#ffd166");
          shake = Math.max(shake, 0.28);
          kick.push(0, -1, 0, 1.4 * settings.shake);
          buzz(55);
        }
        break;
      }
      case "cluster":
        if (near > 0.01) sfx.cluster(pan, mine ? Math.max(near, 0.6) : near);
        flash(e.x, e.y, e.z, "blast");
        fx.burst(e.x, e.y, e.z, ["#ffd166", "#ff7a2f", "#ffffff"], 18, 9, 8, 0.22);
        for (let i = 0; i < 6; i++) {
          puffColor.set("#8d8791");
          dustPuffs.add(e.x, e.y, e.z, (Math.random() - 0.5) * 5, (Math.random() - 0.3) * 3, (Math.random() - 0.5) * 5, 0.8, 2.6, 0.9, 0.55, puffColor);
        }
        break;
      case "bomblet": {
        const wet = isWater(e.x, e.z);
        if (near > 0.01) sfx.bomblet(pan, mine ? Math.max(near, 0.5) : near);
        fx.bomblet(e.x, e.y, e.z, RIG.bombletRadius);
        if (wet) fx.burst(e.x, e.y + 0.2, e.z, ["#ffffff", "#bff0f5"], 14, 5, 16, 0.24);
        if (silent) break;
        const close = Math.max(0, 1 - dist / 60);
        shake = Math.max(shake, (settings.calm ? 0.2 : 0.34) * close);
        if (mine || close > 0.6) buzz(22);
        break;
      }
      case "rigHorn": {
        if (near > 0.01) sfx.rigHorn(pan, mine ? 1 : near);
        const by = match.players[e.player];
        // A wave of it rolls out to exactly as far as it reaches, and steam jumps out of both stacks.
        hornWaves.push({ x: e.x, z: e.z, t: 0, team: by ? visTeam(by.team) : 0 });
        if (by) {
          for (const side of [-0.6, 0.6]) {
            const sx = by.x + Math.cos(by.heading) * side - Math.sin(by.heading) * 0.7;
            const sz = by.z - Math.sin(by.heading) * side - Math.cos(by.heading) * 0.7;
            for (let i = 0; i < 4; i++) exhaust.puff(sx, by.y + 2.8, sz, by.sx * 0.4 + (Math.random() - 0.5), 4 + i * 1.3, by.sz * 0.4 + (Math.random() - 0.5), 0.2);
          }
        }
        if (silent) break;
        const me = myPlayer();
        const lifted = by && by.team === me.team && me.out <= 0 && Math.hypot(me.x - e.x, me.z - e.z) <= RIG.hornRadius + 0.5;
        if (mine) {
          hud.call(e.n > 1 ? `HONK! ${e.n} RIDERS +50% ATTACK` : "HONK! +50% ATTACK", "#ffd166");
          shake = Math.max(shake, 0.16);
          buzz([40, 30, 90]);
        } else if (lifted) {
          hud.call("HONK! +50% ATTACK", "#ffd166");
          buzz(50);
        }
        break;
      }
      case "groundMissile":
        if (near > 0.01) sfx.groundMissile(pan, mine ? 1 : near);
        fx.burst(e.x, e.y, e.z, SMOKE, mine ? 12 : 6, 3, 6, 0.24);
        fx.burst(e.x, e.y, e.z, ["#ff9f1c", "#fff27a", "#ff595e"], mine ? 8 : 4, 5, 3, 0.18);
        if (mine) {
          buzz(35);
          recoil(e.player, 1.2);
        }
        break;
      case "flares":
        if (near > 0.01) sfx.flares(pan, mine ? 1 : near);
        // Dramatic glowing magnesium flares + shimmering silver chaff bursts flanking the helicopter.
        fx.burst(e.x, e.y, e.z, ["#ffffff", "#fff59d", "#ffb347", "#ff6b35"], mine ? 22 : 12, 9, 4, 0.55);
        fx.burst(e.x, e.y + 0.3, e.z, ["#e6eefc", "#cfe2ff", "#ffffff", "#9fb3c8"], mine ? 20 : 10, 8, 5, 0.65);
        if (mine) {
          hud.call("FLARES & CHAFF! LOCKS BROKEN", "#ffb347");
          buzz([35, 30, 35]);
        }
        break;
      case "jetMissile":
        if (near > 0.01 && !e.salvo) sfx.jetMissile(pan, mine ? 1 : near);
        fx.burst(e.x, e.y, e.z, SMOKE, mine ? 14 : 6, 3, 8, 0.24);
        // A SALVO's missiles get one call of their own (with the turret folding away), not one each.
        if (mine && !e.salvo) {
          hud.call(myPlayer().def.ability === "aaturret" ? "TURRET MISSILE AWAY!" : e.target >= 0 ? "FOX TWO! MISSILE AWAY" : "MISSILE AWAY!", "#e8455b");
          buzz(45);
          if (myPlayer().def.ability !== "aaturret") recoil(e.player, 1.6);
        }
        break;
      case "lockOn":
        if (mine) {
          sfx.lockBeep(true);
          buzz(25);
        }
        break;
      case "closeGun": {
        // A heavy round from a Tank Turtle's close-in gun: a deep thump, a flash at the muzzle and the gun kicking.
        if (near > 0.01) sfx.closeGun(pan, mine ? 0.85 : near);
        if (near > 0.01 || mine) {
          // A hot flash out of the muzzle, a puff, and a spent case flicked out of the side.
          const at = match.players[e.target];
          fx.muzzle(e.x, e.y, e.z, at ? Math.atan2(at.x - e.x, at.z - e.z) : (match.players[e.player]?.heading ?? 0), 0.7);
          fx.burst(e.x, e.y - 0.1, e.z, ["#e0b13c", "#c9962a"], 1, 3, 5, 0.3);
        }
        const gunner = views[e.player];
        if (gunner) gunner.closeKick = 1;
        break;
      }
      case "sniper":
        if (near > 0.01) sfx.sniper(pan, mine ? 1 : near);
        fx.muzzle(e.x, e.y, e.z, match.players[e.player]?.heading ?? 0, 1.4);
        recoil(e.player, 5);
        if (mine) {
          shake = Math.max(shake, 0.3);
          buzz(40);
        }
        break;
      case "belly": {
        // Out of the turret under it, the way it's pointing, with the turret kicking and a spent case dropping away.
        if (near > 0.01) sfx.belly(pan, mine ? 0.9 : near);
        const bomber = match.players[e.player];
        if (bomber && (mine || near > 0.05)) {
          const [bx, , bz] = bellyMount(bomber);
          fx.muzzle(e.x, e.y, e.z, Math.hypot(e.x - bx, e.z - bz) > 0.15 ? Math.atan2(e.x - bx, e.z - bz) : bomber.heading, 0.5);
          if (Math.random() < 0.5) fx.burst(bx, bomber.y + 0.1, bz, ["#e0b13c", "#c9962a"], 1, 2.5, 14, 0.2);
        }
        const gunner = views[e.player];
        if (gunner) gunner.closeKick = 1;
        break;
      }
      case "snipe": {
        const big = e.n >= 4;
        if (near > 0.01) sfx.snipe(pan, mine ? 1 : near, e.n);
        const by = match.players[e.player];
        const way = by ? by.heading + by.closeYaw : 0;
        const [wx, wy, wz] = barrelDir(way, by ? by.aimPitch : 0);
        const down = mine && inBomberScope();
        fx.cannon(e.x, e.y, e.z, wx, wy, wz, big ? 1.5 : 1, down);
        const gunner = views[e.player];
        if (gunner) gunner.gunKick = big ? 1.8 : 1.2;
        recoil(e.player, big ? 9 : 4);
        if (mine) {
          shake = Math.max(shake, big ? 0.45 : 0.22);
          if (big) fovKick = Math.max(fovKick, 4);
          // Down the sights the whole gun jumps back and settles: the view opens out from the middle, so what it's aimed
          // at stays put.
          scopeKick = big ? 1 : 0.5;
          buzz(big ? [90, 30, 50] : 35);
        }
        break;
      }
      case "gunSwap":
        if (near > 0.01) sfx.gunSwap(pan, mine ? 1 : near * 0.6, e.n === 1);
        if (mine) {
          hud.call(e.n === 1 ? "SNIPER: HOLD FIRE AND AIM" : "BELLY GUN", e.n === 1 ? "#ff8fa3" : "#ffb347");
          buzz(20);
        }
        break;
      case "nukeReady":
        if (silent) break;
        if (mine) {
          sfx.nukeReady();
          hud.call(`${tune.nukeKills} KNOCKOUTS! NUKE READY`, "#ff4f5e");
          hud.flash("rgba(255,45,85,.7)", 1);
          buzz([60, 40, 60, 40, 140]);
        } else if (match.players[e.player]?.team !== mt) hud.call("A RIVAL BOMBER HAS A NUKE!", TEAMS[1].light);
        break;
      case "laserLock":
        // The host keeps the lock's count; on another phone this one runs its own from here (see laserFrame).
        if (net?.role === "guest" && !mine && match.players[e.player]) {
          match.players[e.player].lockTarget = e.target;
          match.players[e.player].lockT = 0;
          match.players[e.player].lockHoldT = STEALTH.laserTap;
        }
        if (mine || (!silent && e.target === mineId)) sfx.laserCharge(mine ? 0.6 : 1);
        break;
      case "laserDrop":
        endLock(e.player);
        if (!silent && e.target === mineId) hud.call("LOCK LOST", "#8ce99a");
        break;
      case "laser": {
        endLock(e.player);
        lasers.shoot(e.player, e.x, e.y, e.z);
        if (silent) break;
        const hot = mine || e.target === mineId;
        if (hot || near > 0.01) sfx.laser(pan, hot ? 1 : near);
        fx.burst(e.x, e.y, e.z, ["#ffffff", "#ff8a5c", "#ff3b2a"], hot ? 30 : 16, 11, 9, 0.2);
        if (e.hit) flash(e.x, e.y, e.z, "blast");
        if (mine) {
          recoil(e.player, 5);
          fovKick = Math.max(fovKick, 5);
          buzz([30, 20, 60]);
          if (!e.hit) hud.call("THEY DODGED IT!", "#b8c0c8");
        } else if (e.target === mineId && !e.hit) {
          hud.call("LASER DODGED!", "#8ce99a");
          sfx.item(0, 0.8);
        }
        if (hot) shake = Math.max(shake, settings.calm ? 0.2 : 0.45);
        break;
      }
      case "laserLine": {
        lasers.burn(e.player, e.x, e.z, e.tx, e.tz);
        if (silent) break;
        const mid = distanceGain(Math.hypot((e.x + e.tx) / 2 - camera.position.x, (e.z + e.tz) / 2 - camera.position.z));
        if (mine || mid > 0.01) sfx.laserLine(pan, mine ? 1 : mid);
        if (mine) {
          fovKick = Math.max(fovKick, 4);
          shake = Math.max(shake, settings.calm ? 0.15 : 0.3);
          buzz(60);
        }
        break;
      }
      case "rain":
        if (silent) break;
        sfx.bayDoors(pan, mine ? 1 : near);
        if (mine) {
          sfx.siren(0.55);
          hud.call("BRINGING THE RAIN!", "#ffb627");
          fovKick = Math.max(fovKick, 7);
          buzz([40, 40, 80]);
        } else if (dist < 70) {
          sfx.siren(0.7);
          if (match.players[e.player]?.team !== mt) {
            hud.call("BOMBS INCOMING! GET CLEAR", TEAMS[1].color);
            hud.flash("rgba(255,120,45,.6)", 0.8);
            buzz([60, 40, 60]);
          } else hud.call("FRIENDLY BOMB RUN!", TEAMS[0].light);
        }
        break;
      case "cloak": {
        if (silent) break;
        const rival = match.players[e.player]?.team !== mt;
        // A rival going is a whisper; one coming back is the warning that it's about to fire.
        const heard = mine ? 1 : near * (rival && e.on ? 0.35 : 1);
        if (heard > 0.01) sfx.cloak(pan, heard, e.on);
        if (mine) {
          if (e.on) hud.call("CLOAKED", "#a5e4ff");
          buzz(e.on ? [15, 40, 15] : 30);
        } else if (rival && !e.on && dist < 40) hud.call("STEALTH EAGLE UNCLOAKING!", TEAMS[1].light);
        if (!e.on && dist < 60) fx.burst(e.x, e.y + 1, e.z, ["#ffffff", "#a5e4ff", "#54c8ff"], mine ? 10 : 22, 6, 1, 0.16);
        break;
      }
      case "lift": {
        const up = e.how === "up";
        const riding = e.target === mineId;
        const heard = mine || riding ? 1 : near;
        if (heard > 0.01) sfx.talons(pan, heard, up);
        // A joining phone hears of it as the picture gets there; the snapshots have who's up.
        if (dist < 60) fx.burst(e.x, e.y + 1.4, e.z, up ? ["#ffc22e", "#ffffff", "#ffe066"] : ["#ffffff", "#cdd6f4"], up ? 12 : 8, 4.5, up ? 5 : 1, 0.16);
        const who = ANIMALS[match.players[e.target]?.def.id]?.name.toUpperCase() ?? "TEAMMATE";
        if (riding) {
          hud.call(up ? "YOU'VE GOT A LIFT! JUMP TO LET GO" : e.how === "lost" ? "YOUR RIDE WENT DOWN!" : e.how === "down" ? "SET DOWN" : "HERE WE GO!", "#ffc22e");
          buzz(up ? [20, 30, 40] : 25);
        } else if (mine) {
          if (up) hud.call(lifted(match, match.players[mineId]).length > 1 ? "2 TEAMMATES ABOARD!" : `GOT ${who}!`, "#ffc22e");
          else if (e.how === "off") hud.call(`${who} LET GO`, "#ffffff");
          buzz(up ? [20, 30, 40] : 25);
        }
        break;
      }
      case "rainDrop":
        if (near > 0.01) sfx.bombAway(pan, mine ? 1 : near);
        if (mine) {
          recoil(e.player, 1.6);
          buzz(12);
        }
        break;
      case "nukeRun":
        if (silent) break;
        // Everyone hears the siren: rivals to get clear, teammates to look up.
        sfx.siren(mine ? 0.8 : 1);
        if (mine) {
          hud.call("CLIMBING! BOMB BAY OPEN", "#ff4f5e");
          fovKick = Math.max(fovKick, 8);
          buzz(60);
        } else if (match.players[e.player]?.team !== mt) {
          hud.call("NUKE INCOMING! GET CLEAR", TEAMS[1].color);
          hud.flash("rgba(255,45,60,.75)", 1);
          buzz([80, 50, 80, 50, 80]);
        } else hud.call("FRIENDLY NUKE!", TEAMS[0].light);
        break;
      case "nuke": {
        // Seen, heard and felt wherever you are on the map, most of all close by.
        const close = Math.max(0, 1 - dist / 150);
        nukes.spawn(e.x, e.y, e.z);
        fx.blast(e.x, e.y, e.z, false);
        fx.burst(e.x, e.y + 1, e.z, ["#4a3d3a", "#6b5646", "#ffb347", "#ffd166"], 60, 26, 16, 0.5);
        if (silent) break;
        sfx.nuke(pan * 0.5, 0.45 + 0.55 * close);
        hud.flash("rgba(255,214,150,.95)", 0.5 + 0.5 * close);
        shake = Math.max(shake, (settings.calm ? 0.3 : 0.55) + (settings.calm ? 0.2 : 0.45) * close);
        fovKick = Math.max(fovKick, 4 + 8 * close);
        buzz([200, 60, 160, 60, 120]);
        if (mine) {
          hud.call("KABOOM!", "#ffd166");
          blastView.start(e.x, e.y, e.z);
        }
        break;
      }
      case "sledOut":
        if (views[e.player]) views[e.player].gunsT = SLED.gunStay;
        break;
      case "sledGun": {
        // The Sled Penguin's guns: a flash at each muzzle, and both barrels kick back.
        if (near > 0.01) sfx.sledGun(pan, mine ? 0.85 : near);
        const v = views[e.player];
        const by = match.players[e.player];
        if (v?.rig.sled) (v.sled ??= new SledBody()).shot();
        if (v) v.gunsT = SLED.gunStay;
        if (by && (mine || near > 0.05)) {
          for (const side of [-1, 1]) fx.muzzle(e.x + Math.cos(by.heading) * side * SLED.gunSide, e.y, e.z - Math.sin(by.heading) * side * SLED.gunSide, by.heading, 0.4);
        }
        if (mine) recoil(e.player, 0.16);
        break;
      }
      case "sledTuck":
        if (silent) break;
        if (near > 0.01) sfx.sledTuck(pan, mine ? 1 : near * 0.8);
        if (mine) buzz([12, 30, 12]);
        if (dist < 45) {
          const by = match.players[e.player];
          const [s, c] = by ? [Math.sin(by.heading), Math.cos(by.heading)] : [0, 1];
          for (let k = 0; k < 14; k++) snowFx.loose(e.x - s * 1.6, e.y + 0.5, e.z - c * 1.6, -s * (3 + Math.random() * 5) + (Math.random() - 0.5) * 5, 1.5 + Math.random() * 3, -c * (3 + Math.random() * 5) + (Math.random() - 0.5) * 5, 0.42, 1.1);
        }
        break;
      case "snowball":
        if (views[e.player]?.rig.sled) (views[e.player].sled ??= new SledBody()).toss();
        if (near > 0.01) sfx.snowball(pan, mine ? 1 : near);
        fx.burst(e.x, e.y, e.z, SNOW_BITS, 6, 2.5, 8, 0.15);
        break;
      case "ice":
        if (near > 0.01) sfx.iceBurst(pan, near);
        if (dist < 90) snowBurst(e.x, e.y, e.z, mine ? 1 : 0.7);
        if (mine) buzz(35);
        break;
      case "iceMelt":
        if (near > 0.01) sfx.iceMelt(pan, near);
        fx.burst(e.x, e.y + 0.4, e.z, ["#ffffff", "#e8f8ff", "#ffb38a"], 16, 4, -2, 0.35);
        if (mine) hud.call("MELTED! TRY DRY LAND", "#ff9f1c");
        break;
      case "iceRush": {
        const v = views[e.player];
        if (v) v.rushT = SLED.rushTime;
        if (near > 0.01) sfx.iceRush(pan, mine ? 1 : near * 0.6);
        if (dist < 60) fx.burst(e.x, e.y + 0.3, e.z, ICE_BITS, mine ? 16 : 9, 5, 6, 0.18);
        if (mine) {
          floatAt(e.x, e.y + 2.4, e.z, "+25% SPEED", "#8fe8ff", "points");
          fovKick = Math.max(fovKick, 4);
          buzz([15, 25, 15]);
        }
        break;
      }
      case "iceSlip":
        if (near > 0.01) sfx.iceSlip(pan, mine ? 1 : near * 0.7);
        if (dist < 60) fx.burst(e.x, e.y + 0.15, e.z, ICE_BITS, 10, 4.5, 9, 0.16);
        if (mine && !silent) {
          hud.call("SLIPPERY!", "#8fe8ff");
          buzz(45);
        }
        break;
      case "flake": {
        const v = views[e.player];
        if (near > 0.01 || mine) sfx.flake(e.heals, pan, mine ? 1 : near * 0.7);
        fx.burst(e.x, e.y + 0.7, e.z, e.heals ? ["#5ef2b0", "#ffffff", "#bfeeff"] : ICE_BITS, 14, 5, 6, 0.18);
        if (e.heals) {
          if (mine) floatAt(e.x, e.y + 2.2, e.z, "+½ ♥", "#5ef2b0", "points");
          else if (e.by === mineId) floatAt(e.x, e.y + 2.2, e.z, "HEALED ½ ♥", "#5ef2b0", "points");
        } else {
          if (v) v.chillT = SLED.chillTime;
          if (mine) {
            hud.call("FROSTED! SLOWED", "#8fe8ff");
            hud.flash("rgba(143,232,255,.45)", 0.5);
            buzz([30, 30, 30]);
          } else if (e.by === mineId) floatAt(e.x, e.y + 2.2, e.z, "FROSTED!", "#8fe8ff", "points");
        }
        break;
      }
      case "patrolMode": {
        // The Patrol Python changes over: a whoop of its siren and its lights come on, or it all goes quiet again.
        if (silent) break;
        if (near > 0.01) sfx.copSiren(e.pursuit, pan, mine ? 0.9 : near * 0.8);
        if (dist < 60) fx.burst(e.x, e.y + 2, e.z, e.pursuit ? ["#ff3b52", "#3b7bff", "#ffffff"] : ["#dff3ff", "#ffffff"], e.pursuit ? 14 : 6, 5, 4, 0.2);
        if (mine) {
          hud.call(e.pursuit ? "PURSUIT MODE" : "CRUISER MODE", e.pursuit ? "#ff5566" : "#8fd0ff");
          buzz(e.pursuit ? [18, 24, 18] : 14);
        }
        break;
      }
      case "copShot": {
        if (near > 0.01) sfx.copShot(pan, mine ? 0.9 : near);
        const by = match.players[e.player];
        const v = views[e.player];
        if (v?.rig.patrol) (v.patrol ??= new PatrolBody()).shot(e.side);
        if (by && (mine || near > 0.05)) {
          fx.muzzle(e.x, e.y, e.z, by.heading, 0.62);
          // The empty case, out to the side.
          fx.burst(e.x - Math.sin(by.heading) * 0.7, e.y + 0.1, e.z - Math.cos(by.heading) * 0.7, ["#ffc83d"], 1, 2, 7, 0.14);
        }
        if (mine) {
          recoil(e.player, 0.3);
          buzz(10);
        }
        break;
      }
      case "grabReady":
        if (near > 0.01) sfx.grabReady(pan, mine ? 1 : near);
        break;
      case "grapple": {
        // It has `player` by the wheel.
        const by = match.players[e.by];
        if (near > 0.01 || mine) sfx.grapple(pan, mine || e.by === mineId ? 1 : near);
        if (views[e.player]) views[e.player].hookedT = 0;
        if (views[e.by]) views[e.by].peace = 0;
        fx.burst(e.x, e.y + 0.4, e.z, ["#ff8a1f", "#ffd166", "#ffffff"], 16, 6, 6, 0.2);
        if (mine) {
          hud.call("GRAPPLED! MASH JUMP", "#ff9f1c");
          hud.flash("rgba(255,138,31,.45)", 0.5);
          shake = Math.max(shake, settings.calm ? 0.12 : 0.3);
          buzz([60, 40, 60]);
        } else if (e.by === mineId) {
          floatAt(e.x, e.y + 2.3, e.z, "GOT THEM!", "#ffb02e", "points");
          buzz([30, 30, 50]);
          shake = Math.max(shake, 0.12);
        } else if (by && by.team === mt && dist < 70) floatAt(e.x, e.y + 2.3, e.z, "HELD! HIT THEM", "#ffb02e", "points");
        break;
      }
      case "tug":
        if (near > 0.01 && (mine || dist < 30)) sfx.tug(pan, mine ? 1 : near * 0.6);
        if (mine) buzz(8);
        break;
      case "grappleEnd":
        if (near > 0.01 || mine) sfx.grappleEnd(pan, mine || e.by === mineId ? 1 : near);
        fx.burst(e.x, e.y + 0.4, e.z, ["#ff8a1f", "#ffffff"], 8, 5, 6, 0.16);
        if (mine) hud.call(e.broke ? "BROKE FREE!" : "FREE!", "#7ee36b");
        else if (e.by === mineId && e.broke) floatAt(e.x, e.y + 2.3, e.z, "BROKE FREE", "#b8c0c8", "points");
        break;
      case "cruise":
        if (near > 0.01) sfx.cruise(e.on, pan, mine ? 1 : near * 0.6);
        if (mine) floatAt(e.x, e.y + 3.1, e.z, e.on ? "CRUISING: TEAM, FOLLOW ME" : "CRUISE OFF", "#8fd0ff", "points");
        break;
      case "draft":
        if (near > 0.01 || mine) sfx.draft(pan, mine ? 1 : near * 0.5);
        if (dist < 50) fx.burst(e.x, e.y + 0.6, e.z, ["#dff3ff", "#8fd0ff", "#ffffff"], 8, 4, 3, 0.16);
        if (mine) {
          floatAt(e.x, e.y + 2.4, e.z, `SLIPSTREAM +${Math.round((COP.draft - 1) * 100)}%`, "#8fd0ff", "points");
          fovKick = Math.max(fovKick, 4);
          buzz([12, 20, 12]);
        }
        break;
      case "camo":
        // (Nobody on the other side hears it go: one moment it's there.)
        if (match.players[e.player]?.team === mt && (near > 0.01 || mine)) sfx.camo(e.on, pan, mine ? 1 : near * 0.6);
        if (mine && !silent) {
          if (e.on) hud.call("HIDDEN! SCANNING", "#9fe3b4");
          buzz(e.on ? [10, 30, 10] : 12);
        }
        break;
      case "ripple":
        patrolFx.ripple(e.x, e.y, e.z);
        if (near > 0.01 || mine) sfx.ripple(pan, mine ? 1 : near);
        break;
      case "mark":
        // (Only the team that marked them: nobody is told that they're marked.)
        if (match.players[e.by]?.team !== mt) break;
        if (near > 0.01 || e.by === mineId) sfx.mark(pan, e.by === mineId ? 1 : near * 0.6);
        if (dist < 90) floatAt(e.x, e.y + 2.6, e.z, "MARKED!", "#ff4d5e", "points");
        if (e.by === mineId) buzz([14, 20, 14]);
        break;
      case "spikes":
        if (near > 0.01) sfx.spikes(pan, mine ? 1 : near);
        if (dist < 60) fx.burst(e.x, e.y + 0.2, e.z, ["#dfe6f2", "#ffffff"], 8, 3.5, 5, 0.14);
        if (mine) buzz(18);
        break;
      case "spikesNo":
        if (mine) {
          sfx.nope();
          hud.call("SPIKES NEED DRY LAND", "#ff9f1c");
        }
        break;
      case "spun": {
        // Its tires go on a strip, and round it goes in its own smoke.
        if (near > 0.01 || mine) sfx.spinOut(pan, mine ? 1 : near);
        if (dist < 70) {
          fx.burst(e.x, e.y + 0.3, e.z, ["#dfe6f2", "#ffd166", "#2b2f3b"], 16, 7, 9, 0.2);
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * Math.PI * 2;
            puffColor.set(k % 2 ? "#cfcad6" : "#f1edf2");
            dustPuffs.add(e.x + Math.cos(a) * 0.9, e.y + 0.3, e.z + Math.sin(a) * 0.9, Math.cos(a) * 3, 0.8 + Math.random(), Math.sin(a) * 3, 0.6, 2.1, 1, 0.7, puffColor);
          }
        }
        if (mine) {
          hud.call("SPUN OUT!", "#ff9f1c");
          shake = Math.max(shake, settings.calm ? 0.12 : 0.3);
          buzz([80, 30, 60]);
        } else if (e.by === mineId) {
          floatAt(e.x, e.y + 2.3, e.z, "SPUN OUT!", "#ffd166", "points");
          buzz(24);
        }
        break;
      }
      case "smoke":
        if (near > 0.01) sfx.smoke(pan, mine ? 1 : near);
        fx.burst(e.x, e.y + 1, e.z, SMOKE, mine ? 10 : 5, 5, 2, 0.4);
        if (mine) hud.call("SMOKE! LOCKS BROKEN", "#b8c0c8");
        break;
      case "turret":
        if (e.salvo && near > 0.01) sfx.salvo(pan, mine ? 1 : near);
        if (near > 0.01) sfx.turret(pan, mine ? 1 : near, e.up);
        if (e.salvo) {
          fx.burst(e.x, e.y + 2.2, e.z, SMOKE, mine ? 22 : 10, 5, 7, 0.4);
          fx.burst(e.x, e.y + 2.2, e.z, ["#ffd166", "#ff9f1c", "#ffffff"], 12, 6, 9, 0.2);
        }
        if (mine) {
          hud.call(e.salvo ? "SALVO! ALL MISSILES AWAY" : e.up ? "TURRET UP! HUNTING FLYERS" : "TURRET RELOADING", e.salvo ? "#e8455b" : e.up ? "#8fca6a" : "#b8c0c8");
          if (e.salvo) {
            shake = Math.max(shake, 0.35);
            buzz(70);
          }
        }
        break;
      case "smg":
        if (near > 0.01) sfx.smg(pan, mine ? 0.95 : near);
        recoil(e.player, 1.2);
        fx.muzzle(e.x, e.y, e.z, match.players[e.player]?.heading ?? 0, 0.55);
        break;
      case "pistol": {
        // The Dash Panther's pistols: a flash at the muzzle, the arm kicked up, and a spent case flicked out.
        if (near > 0.01) sfx.pistol(pan, mine ? 0.8 : near, e.hand > 0);
        const rider = views[e.player];
        if (rider?.rig.moto) (rider.moto ??= new MotoBody()).shot(e.hand, e.yaw, 0.02);
        if (near > 0.01 || mine) {
          // (Shown at the end of the barrel, a little further out than the round starts.)
          fx.muzzle(e.x + Math.sin(e.yaw) * 0.45, e.y, e.z + Math.cos(e.yaw) * 0.45, e.yaw, 0.55);
          if (Math.random() < 0.6) fx.burst(e.x - Math.sin(e.yaw) * 0.4, e.y + 0.1, e.z - Math.cos(e.yaw) * 0.4, ["#e0b13c", "#c9962a"], 1, 2.5, 6, 0.16);
        }
        break;
      }
      case "reload":
        if (near > 0.01) sfx.pistolLoad(pan, mine ? 1 : near * 0.7);
        // Two empty clips drop away.
        if (near > 0.05 || mine) fx.burst(e.x, e.y, e.z, ["#343a4c", "#8d96aa"], 2, 1.6, 9, 0.24);
        break;
      case "stick": {
        const foe = match.players[e.player];
        // (Another phone isn't told how long it has to burn: it starts its own count.)
        if (net?.role === "guest" && foe) foe.stickyT = MOTO.stickFuse;
        if (near > 0.01) sfx.bombStick(pan, mine || e.by === mineId ? 1 : near);
        fx.burst(e.x, e.y + 0.3, e.z, ["#ff5fa2", "#c9f25c", "#ffffff"], 12, 5, 6, 0.18);
        if (silent) break;
        if (e.by === mineId) {
          hud.call("BOMB'S ON! GET CLEAR", "#c9f25c");
          buzz([25, 25, 40]);
        } else if (mine) {
          hud.call("STICKY BOMB ON YOU!", "#ff4f5e");
          hud.flash("rgba(255,79,94,.6)", 0.6);
          buzz([60, 40, 60]);
        }
        break;
      }
      case "stickBoom": {
        const foe = match.players[e.player];
        if (net?.role === "guest" && foe) foe.stickyT = 0;
        if (near > 0.01) sfx.bombBlow(pan, mine || e.by === mineId ? 1 : near);
        fx.blast(e.x, e.y, e.z, false, 2.2);
        fx.burst(e.x, e.y + 0.3, e.z, ["#ff5fa2", "#c9f25c", "#ffd166", "#ff6a2e", "#ffffff"], 30, 10, 11, 0.28);
        if (mine) {
          shake = Math.max(shake, 0.5);
          buzz(140);
        } else if (!silent && e.by === mineId) {
          shake = Math.max(shake, 0.22);
          floatAt(e.x, e.y + 1.7, e.z, foe?.def.ship ? "BOOM!" : "STUNNED!", "#c9f25c", "ko");
          buzz([20, 20, 50]);
        } else if (near > 0.4) shake = Math.max(shake, 0.12);
        break;
      }
      case "bash":
        if (near > 0.01) sfx.bash(pan, mine ? 1 : near);
        fx.burst(e.x, e.y + 0.5, e.z, ["#e6d4b3", "#ffd166", "#ffffff"], 22, 9, 10, 0.26);
        if (mine) shake = Math.max(shake, 0.22);
        break;
      case "slash": {
        // One swing comes across from its right, the next back the other way, and the third spins up into a smash.
        if (near > 0.01) e.n === 2 ? sfx.smashSpin(pan, mine ? 1 : near) : sfx.slash(pan, mine ? 1 : near);
        if (views[e.player]) views[e.player].slash = { t: 0, n: e.n };
        break;
      }
      case "smash":
        if (near > 0.01) sfx.smash(pan, mine ? 1 : near);
        fx.burst(e.x, e.y + 0.15, e.z, DUST, 18, 8, 5, 0.3);
        fx.burst(e.x, e.y + 0.3, e.z, ["#d6ff4f", "#ffffff"], 12, 7, 8, 0.18);
        if (near > 0.1) shake = Math.max(shake, mine ? 0.3 : 0.14 * near);
        break;
      case "shieldBash":
        if (near > 0.01) sfx.shieldBash(pan, mine ? 1 : near);
        if (views[e.player]) views[e.player].bashAt = 0;
        fx.burst(e.x, e.y - 0.5, e.z, ["#e6d4b3", "#ffffff"], 12, 6, 4, 0.24);
        if (mine) {
          shake = Math.max(shake, 0.18);
          fovKick = Math.max(fovKick, 4);
        }
        break;
      case "morph":
        if (near > 0.01) sfx.morph(e.frog, pan, mine ? 1 : near);
        fx.burst(e.x, e.y, e.z, ["#ffffff", "#d6ff4f", "#ffc94d"], 12, 4, 6, 0.16);
        break;
      case "grenade":
        // Out of the launcher on the dozer's roof: a puff of smoke and a kick.
        if (near > 0.01) sfx.grenade(pan, mine ? 1 : near);
        fx.burst(e.x, e.y + 0.2, e.z, SMOKE, 8, 2.5, 4, 0.24);
        fx.burst(e.x, e.y + 0.2, e.z, ["#ffd166", "#ffffff"], 5, 4, 6, 0.14);
        recoil(e.player, 0.8);
        break;
      case "hopBoost":
        if (near > 0.01) sfx.hopBoost(pan, mine ? 1 : near, e.chain);
        fx.burst(e.x, e.y + 0.2, e.z, e.chain === 2 ? ["#ffd166", "#7ee36b", "#ffffff"] : ["#7fd8ff", "#ffffff"], e.chain === 2 ? 14 : 8, 5, 8, 0.2);
        if (mine && e.chain === 2) floatAt(e.x, e.y + 2.2, e.z, "HOP BOOST x2!", "#7ee36b", "points");
        break;
      case "towerPlant":
        if (near > 0.01) sfx.item(pan, mine ? 1 : near);
        fx.burst(e.x, e.y + 1, e.z, ["#ffd166", "#ffffff", TEAMS[visTeam(e.team)].color], 18, 6, 9, 0.22);
        if (mine) hud.call("ROCKET TOWER DEPLOYED!", "#ffd166");
        break;
      case "towerFire":
        if (near > 0.01) sfx.towerFire(pan, near);
        fx.burst(e.x, e.y, e.z, ["#ffd166", "#ff6b5b", "#ffffff"], 8, 4, 6, 0.18);
        break;
      case "towerDestroy":
        if (near > 0.01) sfx.pop(pan, near);
        fx.burst(e.x, e.y + 1, e.z, ["#ffd166", "#ff6b5b", "#4c5468"], 22, 8, 11, 0.26);
        break;
      case "buildingHit":
        if (near > 0.01) sfx.block(pan, near);
        fx.burst(e.x, e.y + 1.5, e.z, ["#c8a67c", "#7c6552", "#ffffff"], 12, 6, 9, 0.22);
        break;
      case "buildingDestroy":
        if (near > 0.01) sfx.boom(pan, near);
        fx.burst(e.x, e.y + 2, e.z, ["#c8a67c", "#7c6552", "#ffd166", "#4b4a56"], 44, 12, 14, 0.34);
        if (near > 0.4) shake = Math.max(shake, 0.28);
        break;
      case "revive":
        if (near > 0.01) sfx.revive(pan, mine || e.by === mineId ? 1 : near);
        fx.burst(e.x, e.y + 1, e.z, ["#5ef27b", "#ffffff", "#ffd166"], 24, 7, 10, 0.24);
        if (mine) {
          if (lastDeathPos) {
            deathMarks.push({ x: lastDeathPos.x, z: lastDeathPos.z, expiresAt: match.time + 5 });
            lastDeathPos = null;
          }
          hud.call("REVIVED BY MEDIC!", "#5ef27b");
        } else if (!silent && e.by === mineId) {
          hud.call("TEAMMATE REVIVED!", "#5ef27b");
        }
        break;
      case "flagCap": {
        const vt = visTeam(e.team);
        if (near > 0.01) sfx.bank(pan, near);
        fx.burst(e.x, e.y + 2.5, e.z, [TEAMS[vt].color, "#ffffff", "#ffd166"], 36, 10, 12, 0.28);
        if (!silent) {
          hud.call(`${e.name.toUpperCase()} CAPTURED!`, TEAMS[vt].color);
        }
        break;
      }
      case "crater":
        if (near > 0.01) sfx.zap(pan, near);
        fx.burst(e.x, e.y + 0.5, e.z, ["#4b3f39", "#fff27a", "#ffffff"], 20, 7, 10, 0.25);
        break;
      case "pop": {
        if (near > 0.01) sfx.pop(pan, near);
        if (!silent) {
          hitLanded(e, pan, true);
          startTumble(e);
        }
        const p = match.players[e.player];
        const bite = biteOn(e);
        if (bite?.spot && !silent) {
          bite.caught = true;
          if (dist < 120) biteSplash.toss(drawn(match.players[e.by]), bite.spot.x, bite.spot.z, fx.amount * Math.max(0.25, 1 - dist / 110), bite.shut);
        } else if (p) {
          const color = TEAMS[visTeam(p.team)].color;
          fx.knockout(e.x, e.y, e.z, color);
          fx.burst(e.x, e.y + 0.7, e.z, ["#ffd166", "#ffffff", color], 14, 9);
        }
        talk(e.player, mine ? "sad" : "ouch");
        if (mine) {
          lastDeathPos = { x: e.x, z: e.z };
          shake = 0.6;
          hitStop = 0.08;
          hud.call(myStreak >= 2 ? `POPPED! ${myStreak} STREAK LOST` : "POPPED!", "#ff6b5b");
          hud.flash("rgba(255,79,94,.75)", 1);
          cue("popped");
          buzz(140);
        } else if (!silent && e.by === mineId) {
          hud.hitMarker("ko");
          sfx.koPunch(myPlayer().combo, pan);
          knockoutPunch(e, pan);
        }
        break;
      }
      case "ko": {
        const by = e.by >= 0 ? match.players[e.by] : undefined;
        const victim = match.players[e.player];
        if (by && !match.over) {
          replayRecorder.recordEvent(
            match.time,
            REPLAY_EVT_KO,
            by.id,
            victim ? victim.id : -1,
            e.x,
            e.y,
            e.z,
            visTeam(by.team),
            {
              carrierPop: victim ? victim.carrying >= 0 : false,
              buzzer: match.timeLeft <= 10 || match.overtime,
              isHuman: by.id === mineId,
            },
          );
        }
        if (silent) break;
        const big = match.players.length <= 16;
        if (by && victim && (big || e.player === mineId || e.by === mineId)) {
          feedLines.set(e.by, { a: nameOf(e.by), aTeam: visTeam(by.team), b: nameOf(e.player), bTeam: visTeam(victim.team), mine: e.player === mineId || e.by === mineId });
        }
        break;
      }
      case "streak": {
        if (e.n === 5 || e.n === 8 || e.multi === 3) bigMoment(e.player);
        if (silent) break;
        const line = feedLines.get(e.player);
        if (e.n >= 3 || e.multi >= 2) {
          const tag = e.multi >= 2 ? `x${e.multi}` : `${e.n} STREAK`;
          if (line) line.tag = tag;
          else if (e.n >= 3) feedLines.set(e.player, { ...feedOf(e.player), tag });
        }
        if (mine) {
          const t = streakTitle(e.n, e.multi);
          const anchor = lastKoByMePos ?? { x: e.x, y: e.y, z: e.z };
          floatAt(anchor.x, anchor.y + 2.55, anchor.z, t.title, t.color, "streak");
          cue(t.level >= 3 ? "rampage" : "streak");
          sfx.streak(e.n + e.multi);
          fx.burst(e.x, e.y + 1, e.z, ["#ffd166", "#ff9f1c", "#ff6b5b", "#ffffff"], settings.calm ? 16 : 30 + t.level * 12, 10, 14, 0.26);
          shake = Math.max(shake, settings.calm ? 0.2 : 0.25 + t.level * 0.1);
          fovKick = Math.max(fovKick, 3 + t.level * 2);
          hud.flash(t.level >= 3 ? "rgba(255,107,91,.7)" : "rgba(255,159,28,.65)", 0.5 + t.level * 0.15);
          buzz(t.level >= 3 ? [40, 30, 40, 30, 90] : [30, 30, 70]);
        } else if (e.n === 5 || e.n === 8) {
          const p = match.players[e.player];
          if (p) hud.call(`${nameOf(e.player)} IS ${e.n === 5 ? "UNSTOPPABLE" : "LEGENDARY"}!`, TEAMS[visTeam(p.team)].light);
        }
        break;
      }
      case "shutdown": {
        if (silent) break;
        const line = feedLines.get(e.by);
        if (line) line.tag = "SHUTDOWN";
        if (e.by === mineId) {
          floatAt(e.x, e.y + 2.75, e.z, "SHUTDOWN", "#7fd8ff", "shutdown");
          cue("shutdown");
          sfx.streak(6);
        }
        break;
      }
      case "missiles":
        if (near > 0.01) sfx.missiles(pan, mine ? 1 : near);
        fx.burst(e.x, e.y, e.z, ["#ffffff", "#e8455b", "#ffd166"], mine ? 18 : 8, 5, 10, 0.2);
        if (mine) {
          hud.call("MISSILES AWAY!", "#e8455b");
          buzz(40);
        }
        break;
      case "fizzle":
        if (near > 0.01) sfx.fizzle(pan, near);
        fx.burst(e.x, e.y, e.z, ["#ffd166", "#ffffff"], 6, 3, 6, 0.18);
        break;
      case "grab": {
        if (near > 0.01) sfx.grab(pan, near);
        const thief = match.players[e.player];
        if (thief) fx.flagGrab(e.x, e.y, e.z, TEAMS[visTeam(thief.team === 0 ? 1 : 0)].color);
        talk(e.player, "happy");
        if (mine) {
          hud.call("GOT ONE! RUN HOME!", FLAG_FREE);
          hud.flash("rgba(126,227,107,.7)", 0.7);
          cue("grab");
          buzz(30);
        } else if (!silent && thief && thief.team !== mt) {
          hud.call("THEY TOOK A FLAG!", FLAG_ENEMY);
          cue("theyGrab");
        }
        break;
      }
      case "return":
        if (near > 0.01) sfx.grab(pan, near);
        fx.burst(e.x, e.y + 1, e.z, [TEAMS[visTeam(e.team)].color, "#ffffff"], 16, 6, 12, 0.22);
        if (mine) {
          hud.call("SAVED!", TEAMS[0].color);
          cue("save");
        } else if (!silent && e.team === mt && e.player >= 0) hud.call("FLAG SAVED", TEAMS[0].light);
        break;
      case "drop": {
        if (e.player >= 0 && !match.over) {
          const dropper = match.players[e.player];
          if (dropper) {
            replayRecorder.recordEvent(
              match.time,
              REPLAY_EVT_FLAG_BURST,
              dropper.id,
              -1,
              e.x,
              e.y,
              e.z,
              visTeam(dropper.team),
              { buzzer: match.timeLeft <= 10 || match.overtime, isHuman: dropper.id === mineId },
            );
          }
        }
        if (near > 0.01) sfx.drop(pan, near);
        break;
      }
      case "bank": {
        if (views[e.player]) views[e.player].cheer = 1.1;
        if (e.player >= 0) {
          const scorer = match.players[e.player];
          if (scorer) {
            replayRecorder.recordEvent(
              match.time,
              REPLAY_EVT_CAPTURE,
              scorer.id,
              -1,
              e.x,
              e.y,
              e.z,
              visTeam(scorer.team),
              { buzzer: match.timeLeft <= 10 || match.overtime || match.over, isHuman: scorer.id === mineId },
            );
          }
        }
        if (near > 0.01) sfx.bank(pan, near);
        fx.burst(e.x, e.y + 1, e.z, ["#ffd166", "#ff6b5b", "#46b4e8", "#7ee36b", "#b3a9ff"], 60, 12, 14, 0.3);
        const hoard = match.mode === "hoard";
        talk(e.player, "cheer");
        bigMoment(e.player);
        if (mine) {
          hud.call(hoard ? "FLAG BANKED!" : "YOU SCORED!", TEAMS[0].color);
          hud.flash("rgba(255,209,102,.85)", 1);
          cue("score");
          buzz([40, 60, 40]);
          fovKick = 7;
          shake = Math.max(shake, 0.2);
        } else if (!silent && e.team === mt) {
          hud.call(hoard ? "TEAM BANKED A FLAG!" : "TEAM SCORED!", TEAMS[0].color);
          cue("teamScore");
        } else if (!silent) {
          hud.call(hoard ? "THEY BANKED ONE" : "THEY SCORED", TEAMS[1].light);
          cue("theyScore");
        }
        break;
      }
      case "splash":
        if (near > 0.01) sfx.splash(pan, near);
        fx.burst(e.x, 0.2, e.z, ["#ffffff", "#bff0f5"], 14, 5, 16, 0.2);
        break;
      case "dive":
      case "surface":
        if (near > 0.01) sfx.splash(pan, near * 0.6);
        fx.burst(e.x, 0.2, e.z, ["#ffffff", "#bff0f5"], 10, 3.5, 14, 0.18);
        break;
      case "boom":
        if (e.mini) {
          miniNuke(e.x, e.y, e.z, e.reach ?? 6, pan, near, silent, mine);
          break;
        }
        if (e.reach === FLEET.gunRadius) {
          shellBurst(e.x, e.y, e.z, pan, near, silent, mine);
          break;
        }
        // A grenade's is a smaller bang than a bomb's.
        // Only the Night Bat's side gun says how far its shells reach.
        if (e.reach) {
          const big = e.reach >= tune.bigShotRadius;
          fx.shell(e.x, e.y, e.z, e.reach, big);
          // The gunner hears and feels each one land, however far down it is.
          const heard = e.player === mineId ? Math.max(near, 0.6) : near;
          if (heard > 0.01) sfx.shell(pan, heard, big);
          if (e.player === mineId && !silent) buzz(big ? 60 : 15);
        } else {
          if (near > 0.01) sfx.boom(pan, near * (e.small ? 0.75 : 1));
          // From close by, on a long lens, a missile's fireball would hide the pair of you.
          const fit = dogCam.k > 0.5 && !e.small ? fitBurst(Math.hypot(dx, e.y - camera.position.y, dz), camera.fov) : 1;
          fx.blast(e.x, e.y, e.z, !!e.small, fit < 1 ? 6 * fit * fit : undefined);
        }
        if (!silent && near > 0.45) shake = Math.max(shake, (e.player === mineId ? 0.35 : 0.2) * (e.small ? 0.7 : 1));
        // A grenade's: a playful BOOM! pops up just over the blast, a different spot (and tilt) each time, and only
        // when it's close to you, so far-off fights don't fill the screen with words.
        if (e.small && !silent) {
          const me = myPlayer();
          const ox = me.out > 0 ? camera.position.x : me.x;
          const oz = me.out > 0 ? camera.position.z : me.z;
          const dist = Math.hypot(e.x - ox, e.z - oz);
          if (dist <= BOOM_NEAR) {
            const a = Math.random() * Math.PI * 2;
            const r = 0.3 + Math.random() * 0.8;
            const scale = 1 - 0.25 * (dist / BOOM_NEAR);
            floatAt(e.x + Math.cos(a) * r, e.y + 0.9 + Math.random(), e.z + Math.sin(a) * r, "BOOM!", BOOM_COLORS[Math.floor(Math.random() * BOOM_COLORS.length)], "boom", scale);
          }
        }
        break;
      case "strykerSpawn": {
        sfx.strykerSpawn();
        const vt = visTeam(e.team);
        fx.burst(e.x, e.y + 1, e.z, [TEAMS[vt].color, "#fde68a", "#ffffff"], 42, 10, 14, 0.34);
        if (!silent) {
          hud.call(vt === 0 ? "COW STRYKER DEPLOYED!" : "ENEMY COW STRYKER INBOUND!", TEAMS[vt].color);
          shake = Math.max(shake, 0.16);
        }
        break;
      }
      case "strykerDeploy":
        if (near > 0.01) sfx.strykerDeploy(pan, near, e.up);
        fx.burst(e.x, e.y - 1.2, e.z, ["#cbd5e1", "#f59e0b", "#ffffff"], 14, 4.5, 9, 0.22);
        break;
      case "strykerSalvo":
        if (near > 0.01) sfx.strykerSalvo(pan, near);
        fx.burst(e.x, e.y + 0.5, e.z, ["#fde047", "#f97316", "#ef4444", "#ffffff"], 26, 8, 12, 0.3);
        if (!silent && near > 0.25) shake = Math.max(shake, 0.18);
        break;
      case "strykerMg":
        if (near > 0.02) sfx.strykerMg(pan, near);
        if (strykerView) {
          strykerView.mgRecoil = 1;
          strykerView.mgFlashT = 0.07;
        }
        break;
      case "strykerHit":
        if (near > 0.02) sfx.confirm(pan, e.dmg >= 2);
        fx.burst(e.x, e.y, e.z, ["#fde047", "#fb923c", "#ffffff"], 8, 5, 8, 0.18);
        if (e.by === mineId && !silent) {
          hud.hitMarker("hit");
        }
        break;
      case "strykerFlip": {
        sfx.strykerFlip();
        if (e.by >= 0) bigMoment(e.by);
        const vt = visTeam(e.team);
        fx.burst(e.x, e.y + 1, e.z, [TEAMS[vt].color, TEAMS[vt].light, "#ffd166", "#ffffff"], 65, 13, 16, 0.38);
        if (!silent) {
          hud.call(vt === 0 ? "STRYKER CAPTURED! ESCORTING YOUR TEAM!" : "RIVALS FLIPPED THE STRYKER!", TEAMS[vt].color);
          hud.flash(vt === 0 ? "rgba(70,180,232,.45)" : "rgba(232,69,91,.45)", 0.7);
          shake = Math.max(shake, 0.32);
        }
        break;
      }
      case "spray":
        if (near > 0.03) sfx.spray(pan, mine ? 1 : near);
        fx.burst(e.x, e.y, e.z, CONFETTI, 2, 3, 6, 0.2);
        break;
      case "netThrow":
        if (near > 0.01) sfx.netThrow(pan, mine ? 1 : near);
        fx.burst(e.x, e.y, e.z, NET_SPARKS, 8, 3.5, 6, 0.22);
        recoil(e.player, -0.14);
        break;
      case "netCatch": {
        if (near > 0.01) sfx.netCatch(pan, mine || e.by === mineId ? 1 : near);
        fx.burst(e.x, e.y + 0.4, e.z, NET_SPARKS, 24, 6.5, 9, 0.26);
        const caughtView = views[e.player];
        if (caughtView) {
          caughtView.squash = Math.max(caughtView.squash, 1);
          caughtView.netHoldT = tune.netStun;
        }
        if (!silent && e.by === mineId) {
          hud.hitMarker("hit");
          hud.call("NETTED! 3s STUN", "#2dd4bf");
          floatAt(e.x, e.y + 1.5, e.z, "NETTED!", "#2dd4bf", "boom", 0.95);
        } else if (!silent && mine) {
          shake = Math.max(shake, 0.28);
          hud.call("CAPTURED IN NET! 3s", "#ffd166");
        }
        break;
      }
      case "sting": {
        fx.burst(e.x, e.y, e.z, CONFETTI, 12, 5, 8, 0.18);
        if (views[e.player]) views[e.player].squash = Math.max(views[e.player].squash, 0.85);
        if (!silent && e.by === mineId) sfx.sting(pan, 1);
        else if (mine) sfx.sting(pan, 0.6);
        else if (near > 0.04) sfx.sting(pan, near * 0.5);
        break;
      }
      case "bombReady":
        if (mine) {
          sfx.item(0, 0.7);
          const sp = myPlayer().def.special;
          hud.call(myPlayer().def.bigRig ? "ROCKET READY!" : myPlayer().def.smoke ? "SMOKE READY!" : sp === "missiles" ? "MISSILES READY!" : sp === "jetmissile" ? "MISSILE READY!" : sp === "groundmissile" ? "ROCKETS READY!" : sp === "rain" ? "READY TO BRING THE RAIN!" : "BOMB READY!", "#ffd166");
        }
        break;
      case "stunt": {
        const sv = views[e.player];
        if (sv) sv.stunt = { move: e.move, dir: e.dir, t: 0 };
        if (near > 0.01) sfx.jump(pan, mine ? 1 : near);
        fx.burst(e.x, e.y + 0.4, e.z, ["#ffffff", "#bfe6ff"], e.move === "loop" ? 10 : 6, 4, 6, 0.18);
        // One that shook someone off says that instead (see "shake").
        if (mine && !match.events.some((o) => o.kind === "shake" && o.player === e.player)) hud.call(e.move === "loop" ? "LOOP!" : "BARREL ROLL!", "#7fd8ff");
        break;
      }
      case "shake":
        // You lost whoever was on your tail.
        if (mine) {
          sfx.item(0, 0.8);
          hud.call(e.how === "gaveup" ? "THEY GAVE UP!" : e.how === "outrun" ? "OUTRAN THEM!" : "SHOOK THEM OFF!", "#8ce99a");
        }
        break;
      case "overheat":
        if (mine) {
          sfx.fizzle(0, 1);
          hud.call("TOO HOT! COOLING", "#ff9f1c");
          buzz(60);
        }
        break;
      case "item":
        if (mine) {
          sfx.item(0, 1);
          hud.call(`GOT ${ITEMS[e.item].name}!`, "#ff6b9a");
          cue("powerUp");
        }
        if (near > 0.01 || mine) fx.pickup(e.x, match.players[e.player]?.y ?? surfaceHeight(e.x, e.z), e.z, "#ff6b9a");
        break;
      case "use":
        if (near > 0.01) sfx.use(pan, near);
        if (e.item === "blast") {
          if (near > 0.01) sfx.pop(pan, near);
          flash(e.x, e.y + 0.4, e.z, "blast");
          if (mine) shake = Math.max(shake, 0.35);
        } else if (e.item === "superjump") {
          fx.burst(e.x, e.y, e.z, ["#ffffff", "#bff0f5", "#ffd166"], 24, 7, 12, 0.22);
        } else if (e.item === "star" || e.item === "shield" || e.item === "turbo") {
          fx.burst(e.x, e.y + 1, e.z, e.item === "shield" ? ["#7fd8ff", "#ffffff"] : ["#ffd166", "#ff6b9a", "#ffffff"], 20, 5, 10, 0.2);
        }
        if (mine && e.item === "lightning") shake = Math.max(shake, 0.3);
        break;
      case "zap":
        if (near > 0.01) sfx.zap(pan, near);
        flash(e.x, e.y, e.z, "bolt");
        break;
      case "strike_warn":
        warnRing(e.x, e.z, e.t);
        break;
      case "strike":
        if (near > 0.01) sfx.zap(pan, near);
        flash(e.x, e.y, e.z, "bolt");
        if (!silent && !settings.calm) world.flash();
        if (!silent && near > 0.5) shake = Math.max(shake, 0.35);
        break;
      case "burn":
        if (near > 0.01) sfx.fizzle(pan, near);
        fx.burst(e.x, e.y + 0.4, e.z, ["#ff7a2f", "#ffd166", "#3a2f36"], 18, 6, 10, 0.24);
        talk(e.player, "ouch");
        if (mine) {
          hud.call("HOT HOT LAVA!", "#ff7a2f");
          hud.flash("rgba(255,122,47,.75)", 0.8);
          buzz(80);
        }
        break;
      case "hit": {
        if (near > 0.01) sfx.block(pan, near);
        // Down the scope the lens is at your own muzzle: the star and scraps of a hit on you would only blind you, so
        // the arrows round the rim tell you instead.
        if (mine && inBomberScope()) {
          if (e.by >= 0) underFire.note(e.by, match.time);
          if (!silent) {
            hud.flash("rgba(255,79,94,.6)", e.hp <= 1 ? 0.6 : 0.3);
            buzz(50);
          }
          break;
        }
        if (!silent) hitLanded(e, pan, (e.dmg ?? 1) >= 2);
        const p = match.players[e.player];
        if (p) {
          const by = e.by >= 0 ? match.players[e.by] : undefined;
          fx.hit(e.x, e.y + 0.8, e.z, by ? e.x - by.x : 0, by ? e.z - by.z : 0, TEAMS[visTeam(p.team)].color, (e.dmg ?? 1) >= 2);
          fx.burst(e.x, e.y + 0.4, e.z, ["#ffd166", "#ffffff", TEAMS[visTeam(p.team)].color], 5, 5, 8, 0.14);
        }
        if (views[e.player]) views[e.player].squash = Math.max(views[e.player].squash, 0.7);
        talk(e.player, "ouch");
        if (mine) {
          shake = Math.max(shake, 0.3);
          hud.call(e.hp <= 1 ? "LOW HEALTH!" : "HIT!", "#ff6b5b");
          hud.flash("rgba(255,79,94,.6)", e.hp <= 1 ? 0.9 : 0.5);
          if (e.fromX !== undefined && e.fromZ !== undefined) {
            const ang = Math.atan2(e.fromX - e.x, e.fromZ - e.z) - viewYaw();
            hud.damageDir(-ang);
          }
          buzz(50);
        } else if (!silent && e.by === mineId) {
          hud.hitMarker("hit");
          sfx.hitConfirm(myPlayer().combo, pan);
          floatAt(e.x, e.y + 1.45, e.z, "hit", "#fff6d6", "hit");
        }
        break;
      }
      case "respawn": {
        const p = match.players[e.player];
        if (p) fx.burst(e.x, e.y + 0.8, e.z, ["#ffffff", "#7ee36b", TEAMS[visTeam(p.team)].light], 18, 5, 9, 0.2);
        if (mine) {
          if (lastDeathPos) {
            deathMarks.push({ x: lastDeathPos.x, z: lastDeathPos.z, expiresAt: match.time + 5 });
            lastDeathPos = null;
          }
          hud.call("BACK IN!", "#7ee36b");
        }
        break;
      }
      case "plant": {
        const team = visTeam(match.players[e.player]?.team ?? 0);
        if (near > 0.01) sfx.item(pan, near);
        fx.burst(e.x, 1.5, e.z, ["#ffffff", "#3cbf7a", TEAMS[team].color], 20, 5, 9, 0.2);
        if (mine) hud.call("RESPAWN FLAG UP!", "#3cbf7a");
        break;
      }
      case "unplant":
        if (near > 0.01) sfx.pop(pan, near);
        fx.burst(e.x, 1.5, e.z, ["#ffffff", "#e8455b", "#ffd166"], 20, 6, 10, 0.2);
        if (!silent && e.by === mineId) hud.call("KNOCKED DOWN THEIR FLAG!", "#ffd166");
        else if (!silent && match.players[e.by]?.team !== mt) hud.call("OUR RESPAWN FLAG FELL", TEAMS[1].light);
        break;
      case "block":
        if (match.players[e.player]?.def.blade && e.dmg !== undefined) {
          bladeBlocked(e, pan, near, silent);
          break;
        }
        if (near > 0.01) sfx.block(pan, near);
        fx.burst(e.x, e.y, e.z, ["#7fd8ff", "#ffffff", "#ffd166"], 12, 5, 8, 0.18);
        if (mine) hud.call("BLOCKED!", "#7fd8ff");
        if (views[e.player] && match.players[e.player].def.leapForm) {
          views[e.player].domeHit = 1;
          views[e.player].domeHurt = tune.guardRegen;
        }
        break;
      case "bladeBreak":
        // The blade wall gives way: a clang and a shower of yellow and steel bits.
        if (near > 0.01) {
          sfx.block(pan, near);
          sfx.bash(pan, near * 0.7);
        }
        fx.burst(e.x, e.y, e.z, match.players[e.player]?.def.leapForm ? GUARD_BITS : BLADE_BITS, 26, 7, 14, 0.24);
        if (match.players[e.player]?.def.blade) {
          // All along it, not only in the middle.
          const w = match.players[e.player];
          for (const side of [-2.4, 2.4]) {
            const [x, z] = wallSpot(w, 0, side);
            fx.burst(x, e.y, z, BLADE_BITS, 18, 7, 14, 0.24);
          }
          const v = views[e.player];
          if (v) {
            v.bladeLeft = 0;
            v.bladeMend = tune.bladeRegen;
          }
          if (!mine && !silent && inCoverOf === e.player) {
            hud.call("SHIELD DOWN!", "#ff9f1c");
            shake = Math.max(shake, 0.15);
          }
        }
        if (mine) {
          hud.call(myPlayer().def.leapForm ? "SHIELD DOWN!" : "BLADE BROKEN!", "#ff9f1c");
          shake = Math.max(shake, 0.2);
        }
        break;
      case "escortSpawn":
        if (near > 0.01) sfx.escort(pan, mine ? 1 : near);
        fx.burst(e.x, e.y + 0.8, e.z, ["#68e1fd", "#ffd166", "#ffffff"], 22, 6, 9, 0.22);
        if (mine) hud.call("MINI-FISH ESCORT!", "#68e1fd");
        break;
      case "escortFire":
        if (near > 0.01) sfx.missiles(pan, near * 0.55);
        fx.burst(e.x, e.y, e.z, ["#68e1fd", "#ffffff", "#ffd166"], 6, 3.5, 6, 0.15);
        break;
      case "escortDown":
        if (near > 0.01) sfx.pop(pan, near * 0.65);
        fx.burst(e.x, e.y, e.z, ["#68e1fd", "#ffffff", "#ffb4d0"], 12, 5, 8, 0.18);
        break;
      case "healBeam": {
        const involved = mine || (!silent && e.target === mineId);
        if (near > 0.01 || involved) sfx.healTick(pan, involved ? 0.9 : near * 0.65);
        fx.burst(e.x, e.y + 1.1, e.z, ["#5ef2b0", "#fff8c4", "#ffffff"], 12, 4, 7, 0.18);
        if (involved) floatAt(e.x, e.y + 2.0, e.z, "+1 ♥", "#5ef2b0", "points");
        break;
      }
      case "healFlagPlant":
        if (near > 0.01) sfx.healFlag(pan, mine ? 1 : near);
        fx.burst(e.x, e.y + 1.2, e.z, ["#4bf2a7", "#ffffff", TEAMS[visTeam(e.team)].color], 26, 8, 10, 0.24);
        if (mine) hud.call("HEALING FLAG PLANTED!", "#4bf2a7");
        break;
      case "healFlagBreak":
        if (near > 0.01) sfx.pop(pan, near);
        fx.burst(e.x, e.y + 1.2, e.z, ["#4bf2a7", "#ffffff", "#ffd166"], 22, 7, 10, 0.24);
        break;
      case "healBombBoom":
        if (near > 0.01) sfx.boom(pan, near * 0.85);
        fx.burst(e.x, e.y + 0.5, e.z, ["#4bf2a7", "#fff8c4", "#ffffff", "#ffd166"], 44, 11, 13, 0.32);
        flash(e.x, e.y + 0.3, e.z, "blast");
        if (!silent && near > 0.45) shake = Math.max(shake, e.player === mineId ? 0.22 : 0.14);
        break;
      case "healPickup":
        if (near > 0.01 || mine) sfx.healPickup(pan, mine ? 1 : near * 0.7);
        fx.burst(e.x, e.y + 0.8, e.z, ["#5ef2b0", "#ffd166", "#ffffff"], 16, 5, 8, 0.2);
        if (mine) floatAt(e.x, e.y + 2.2, e.z, "+1 ♥", "#5ef2b0", "points");
        break;
      case "crownSlay":
        if (near > 0.01 || mine) sfx.crownSlay();
        fx.burst(e.x, e.y + 1.2, e.z, ["#ffd166", "#fff8c4", "#ff9f1c", "#ffffff"], 32, 9, 12, 0.28);
        if (mine) {
          hud.call("CROWN SURGE! SPEED + RAPID FIRE", "#ffd166");
          floatAt(e.x, e.y + 2.4, e.z, "CROWN SURGE!", "#ffd166", "streak");
          fovKick = Math.max(fovKick, 5);
        }
        break;
      case "revengePop":
        if (!silent && e.player === mineId) {
          const line = feedLines.get(e.player);
          if (line) line.tag = "REVENGE";
          sfx.revengePop();
          fx.burst(e.x, e.y + 1.1, e.z, ["#ff2e4c", "#ffd166", "#fff4b8", "#ffffff"], settings.calm ? 16 : 34, 9, 13, 0.28);
          floatAt(e.x, e.y + 3.05, e.z, "REVENGE!", "#ff4f5e", "streak");
          fovKick = Math.max(fovKick, 4.5);
          hud.flash("rgba(255,46,76,.48)", 0.45);
          buzz([20, 20, 45]);
        }
        break;
      case "swap":
        swapPlayerView(e.player);
        // Your own "Change character" ride, taken on respawn: it's your pick from now on.
        if (e.player === mineId) {
          humanAnimal = e.to;
          humanMedic = isMedicAnimal(e.to);
          saveAnimal(e.to);
          hud.call(`NOW RIDING ${ANIMALS[e.to].name.toUpperCase()}`, "#ffd166");
        }
        if (near > 0.05 && match.players[e.player]) {
          fx.burst(e.x, e.y + 0.9, e.z, [TEAMS[visTeam(match.players[e.player].team)].light, "#ffffff"], 12, 5, 7, 0.18);
        }
        break;
      case "callout":
        if (!silent && settings.comms) {
          const vt = visTeam(e.team);
          const isMedicCall = e.kindTag === "medic_need" || e.kindTag === "medic_omw" || e.kindTag === "medic_flag";
          hud.comms({ who: nameOf(e.player), team: vt, text: e.text, mine: e.player === mineId });
          if (e.ping) {
            const pingColor = isMedicCall ? "#4bf2a7" : TEAMS[vt].light;
            hud.pingMap(e.x, e.z, pingColor);
          }
          if (e.player === mineId || (e.ping && e.team === mt)) {
            sfx.ping(isMedicCall);
          }
        }
        break;
      case "carrierSprint":
        fx.burst(e.x, e.y + 0.3, e.z, ["#ffd166", "#27c785", "#ffffff"], 20, 7, 10, 0.2);
        if (near > 0.01) sfx.carrierSprint(pan, mine ? 1 : near);
        if (!silent && mine) {
          fovKick = Math.max(fovKick, 5);
          hud.call("SPRINT BURST!", "#27c785");
          buzz(30);
        }
        break;
      case "flagToss":
        fx.burst(e.x, e.y + 0.4, e.z, ["#27c785", "#ffd166", "#ffffff"], 18, 6, 9, 0.2);
        if (near > 0.01) sfx.flagToss(pan, mine ? 1 : near);
        if (!silent && mine) {
          hud.call(e.target >= 0 ? "PASS AWAY!" : "FLAG TOSSED!", "#27c785");
          buzz(25);
        }
        break;
      case "flagPass": {
        fx.burst(e.x, e.y + 0.6, e.z, ["#ffd166", "#27c785", "#ffffff"], 34, 9, 12, 0.26);
        const involved = !silent && (e.passer === mineId || e.catcher === mineId);
        if (near > 0.01 || involved) sfx.flagCatch(pan, involved ? 1 : near);
        if (involved) {
          sfx.clutch();
          hud.call("CLUTCH PASS! +15", "#ffd166");
          hud.flash("rgba(39,199,133,.7)", 0.7);
          floatAt(e.x, e.y + 2.2, e.z, "CLUTCH PASS!", "#ffd166", "streak");
          fovKick = Math.max(fovKick, 5);
          buzz([25, 25, 55]);
        }
        break;
      }
      case "hotZoneWarn":
        if (!silent) {
          sfx.hotZone(false);
          hud.pingMap(e.x, e.z, "#ffd166");
          hud.call(
            e.kindTag === "sector" ? `HOT ZONE INBOUND: ${(e.name ?? "FLAG").toUpperCase()}!` : "GOLDEN DROP INBOUND!",
            "#ffd166",
          );
        }
        break;
      case "hotZoneStart":
        fx.burst(e.x, surfaceHeight(e.x, e.z) + 1.5, e.z, ["#ffd166", "#ff9f1c", "#ffffff"], 36, 10, 14, 0.28);
        if (!silent) {
          sfx.hotZone(true);
          hud.pingMap(e.x, e.z, "#ffd166");
          hud.call(
            e.kindTag === "sector" ? `2× HOT ZONE: ${(e.name ?? "FLAG").toUpperCase()}!` : "GOLDEN SUPPLY CRATE LIVE!",
            "#ffd166",
          );
        }
        break;
      case "hotZoneClaim":
        fx.burst(e.x, e.y, e.z, ["#ffd166", "#ff9f1c", "#ffffff", "#27c785"], 44, 12, 14, 0.3);
        if (!silent && e.player === mineId) {
          sfx.clutch();
          hud.call(
            e.kindTag === "sector" ? "HOT ZONE CAPTURED! +25" : "GOLDEN CRATE CLAIMED!",
            "#ffd166",
          );
          hud.flash("rgba(255,209,102,.85)", 0.85);
          fovKick = Math.max(fovKick, 6);
          buzz([35, 35, 70]);
        } else if (!silent && e.team === mt) {
          hud.call("TEAM CLAIMED HOT ZONE!", "#ffd166");
        }
        break;
      case "clutch": {
        if (!silent && (e.player === mineId || e.team === mt)) {
          const label =
            e.tag === "intercept" ? "FLAG INTERCEPTED!" : e.tag === "save" ? "LAST-SECOND SAVE!" : "COMEBACK SURGE!";
          sfx.clutch();
          hud.call(label, e.tag === "comeback" ? "#ff9f1c" : "#ffd166");
          hud.flash("rgba(255,209,102,.7)", 0.65);
        }
        break;
      }
    }
  }
  if (!silent) {
    for (const line of feedLines.values()) hud.feed(line);
    feedLines.clear();
    myStreak = myPlayer().streak ?? 0;
  } else {
    feedLines.clear();
  }
}

/** A feed line for a streak whose knockout wasn't in the feed (a big match): who's on it. */
function feedOf(id: number): FeedLine {
  const p = match.players[id];
  const vt = visTeam(p.team);
  return { a: nameOf(id), aTeam: vt, b: "", bTeam: (1 - vt) as 0 | 1, mine: id === myId() };
}

/** Storm Spire: a glowing ring where lightning is about to land. */
/**
 * A Shark Carrier's shell going off: the biggest bang there is short of a nuke. On land a fountain of earth and fire; at
 * sea a column of white water thrown up and coming down again. A ring rolls out over everything it reached.
 */
/**
 * One of the Stealth Eagle's little fat bombs going off, `reach` meters wide: a blast, and a mushroom cloud of its own,
 * the size of a house rather than a hill.
 */
function miniNuke(x: number, y: number, z: number, reach: number, pan: number, near: number, silent: boolean, mine: boolean): void {
  const wet = isWater(x, z);
  if (near > 0.01) sfx.miniNuke(pan, near);
  fx.blast(x, y, z, false, reach);
  flash(x, y + 0.3, z, "blast");
  const dist = Math.hypot(x - camera.position.x, z - camera.position.z);
  const amount = fx.amount * Math.max(0.35, 1 - dist / 130);
  miniNukes.spawn(x, y, z, reach);
  fx.burst(x, y + 0.6, z, wet ? ["#ffffff", "#bfe9f2"] : ["#5b4636", "#ffb347", "#ff6a2e", "#ffd166"], Math.round(14 * amount), 14, 20, 0.26);
  if (silent) return;
  const close = Math.max(0, 1 - dist / 70);
  shake = Math.max(shake, (settings.calm ? 0.25 : 0.5) * close + (mine ? 0.12 : 0));
  if (mine || close > 0.6) buzz(25);
}

function shellBurst(x: number, y: number, z: number, pan: number, near: number, silent: boolean, mine: boolean): void {
  const wet = isWater(x, z);
  if (near > 0.01) sfx.shellBurst(pan, near, wet);
  fx.mortar(x, y, z, FLEET.gunRadius);
  flash(x, surfaceHeight(x, z) + 0.3, z, "blast");
  const dist = Math.hypot(x - camera.position.x, z - camera.position.z);
  const amount = fx.amount * Math.max(0.25, 1 - dist / 140);
  // Thrown straight up in the middle, and lower and wider toward the edge.
  const dirt = wet ? ["#ffffff", "#dff7fb", "#a8e2ee"] : ["#5b4636", "#7c6552", "#3d322d", "#ffb347", "#ff6a2e"];
  for (let i = Math.round(46 * amount); i > 0; i--) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random();
    const out = 2 + 7.5 * r;
    const up = (wet ? 21 : 17) * (1 - 0.7 * r) * (0.7 + Math.random() * 0.5);
    sprayColor.set(dirt[(Math.random() * dirt.length) | 0]);
    fx.spray(x + Math.cos(a) * r * 2, y + 0.2, z + Math.sin(a) * r * 2, Math.cos(a) * out, up, Math.sin(a) * out, 1, sprayColor, wet ? 0.34 : 0.3, 19, 0.35, 1.7, surfaceHeight(x + Math.cos(a) * r * 6, z + Math.sin(a) * r * 6) - (wet ? 0.4 : 0));
  }
  for (let i = Math.round(20 * amount); i > 0; i--) {
    const a = (i / 20) * Math.PI * 2 + Math.random();
    const out = 5 + Math.random() * 4;
    if (wet) puffColor.copy(WAKE_COLOR);
    else puffColor.set(i % 3 ? "#6f6158" : "#40383a");
    // A skirt of it rolling out along the ground, and a pillar standing over the middle.
    if (i % 3) dustPuffs.add(x + Math.cos(a) * 1.5, y + 0.4, z + Math.sin(a) * 1.5, Math.cos(a) * out, 0.6 + Math.random(), Math.sin(a) * out, 1.4, 4.4, 1.5 + Math.random() * 0.6, 0.62, puffColor);
    else dustPuffs.add(x + (Math.random() - 0.5) * 1.6, y + 1 + Math.random() * 3, z + (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.5, 4 + Math.random() * 4, (Math.random() - 0.5) * 1.5, 2, 5.5, 2 + Math.random(), 0.6, puffColor);
  }
  if (silent) return;
  const close = Math.max(0, 1 - dist / 90);
  shake = Math.max(shake, (settings.calm ? 0.45 : 0.75) * close * close + (mine ? 0.12 : 0));
  if (close > 0.5) fovKick = Math.max(fovKick, 4 * close);
  if (mine || close > 0.6) buzz([50, 30, 70]);
}

function warnRing(x: number, z: number, life: number): void {
  const mesh = flashPool.warn.pop() ?? new THREE.Mesh(ringGeo, warnMat.clone());
  (mesh.material as THREE.MeshBasicMaterial).opacity = 0.2;
  mesh.position.set(x, surfaceHeight(x, z) + 0.15, z);
  mesh.scale.setScalar(2.9);
  scene.add(mesh);
  flashes.push({ mesh, pool: flashPool.warn, life, max: life, grow: 0, rise: true });
}

/** A lightning bolt down onto a spot, or a blast ring spreading from one. */
function flash(x: number, y: number, z: number, kind: "bolt" | "blast"): void {
  const pool = kind === "bolt" ? flashPool.bolt : flashPool.blast;
  const mesh = pool.pop() ?? (kind === "bolt" ? new THREE.Mesh(boltGeo, boltMat.clone()) : new THREE.Mesh(ringGeo, starMat.clone()));
  (mesh.material as THREE.MeshBasicMaterial).opacity = kind === "bolt" ? 0.95 : 0.4;
  if (kind === "bolt") {
    mesh.position.set(x, y, z);
    mesh.scale.set(1, 40, 1);
    fx.burst(x, y + 0.6, z, ["#fff27a", "#ffffff", "#7fd8ff"], 18, 6, 10, 0.2);
  } else {
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(1);
  }
  scene.add(mesh);
  flashes.push({ mesh, pool, life: kind === "bolt" ? 0.3 : 0.45, max: kind === "bolt" ? 0.3 : 0.45, grow: kind === "bolt" ? 0 : 5.5 });
}

function stepFlashes(dt: number): void {
  for (let i = flashes.length - 1; i >= 0; i--) {
    const f = flashes[i];
    f.life -= dt;
    const k = Math.max(0, f.life / f.max);
    (f.mesh.material as THREE.MeshBasicMaterial).opacity = f.rise ? 0.2 + (1 - k) * 0.6 + Math.sin(f.life * 30) * 0.12 : k * 0.9;
    if (f.grow) f.mesh.scale.setScalar(1 + (1 - k) * f.grow);
    if (f.life <= 0) {
      scene.remove(f.mesh);
      f.pool.push(f.mesh);
      flashes.splice(i, 1);
    }
  }
}

/** How far from the camera each animal is this frame, sorted, to find the nearest casters. */
let castDists = new Float32Array(0);
/** Trees falling and catching fire: a crack, a thud that shakes the camera when close, a whoosh of flame. */
function treeNews(focus: THREE.Vector3): void {
  for (const e of world.trees()) {
    const dx = e.x - camera.position.x;
    const dz = e.z - camera.position.z;
    const dist = Math.hypot(dx, dz) || 1;
    const right = { x: -Math.cos(camYaw), z: Math.sin(camYaw) };
    const pan = (dx * right.x + dz * right.z) / dist;
    const near = distanceGain(dist);
    if (e.kind === "fall") {
      if (near > 0.01) sfx.treeCrack(pan, near);
    } else if (e.kind === "land") {
      if (near > 0.01) sfx.treeThud(pan, near);
      const ground = Math.max(SEA_Y, surfaceHeight(e.x, e.z));
      if (dist < 70) fx.burst(e.x, ground + 0.3, e.z, ["#c9a77a", "#a98b63", "#e6d3b1"], settings.calm ? 8 : 16, 4, 6, 0.3);
      const fromYou = Math.hypot(e.x - focus.x, e.z - focus.z);
      if (fromYou < 16 && !settings.reduceMotion) shake = Math.max(shake, (settings.calm ? 0.12 : 0.28) * (1 - fromYou / 16));
    } else if (e.kind === "ignite") {
      if (near > 0.01) sfx.treeFire(pan, near);
      if (dist < 80) fx.burst(e.x, e.y, e.z, ["#ffd166", "#ff9f1c", "#ff6b2b", "#ffffff"], settings.calm ? 10 : 22, 6, 4, 0.22);
    }
  }
}

// Mid-Match Hot-Zone 3D Golden Beacon Pillar + Floating Supply Crate (reused across matches).
const hotZoneGroup = new THREE.Group();
hotZoneGroup.visible = false;
const hzBeamMat = new THREE.MeshBasicMaterial({
  color: 0xffd166,
  transparent: true,
  opacity: 0.24,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
});
const hzBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 2.1, 44, 16, 1, true), hzBeamMat);
hzBeam.position.y = 22;
hotZoneGroup.add(hzBeam);
const hzRingMat = new THREE.MeshBasicMaterial({
  color: 0xffd166,
  transparent: true,
  opacity: 0.65,
  depthWrite: false,
  side: THREE.DoubleSide,
});
const hzRing = new THREE.Mesh(new THREE.RingGeometry(2.8, 3.8, 28), hzRingMat);
hzRing.rotation.x = -Math.PI / 2;
hzRing.position.y = 0.16;
hotZoneGroup.add(hzRing);
const hzCrate = new THREE.Group();
const hzBox = new THREE.Mesh(
  new THREE.BoxGeometry(1.55, 1.55, 1.55),
  new THREE.MeshStandardMaterial({ color: 0xffc83d, emissive: 0xff9f1c, emissiveIntensity: 0.45, roughness: 0.25, metalness: 0.4 }),
);
const hzRibbonMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const hzRibbonA = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.26, 1.64), hzRibbonMat);
const hzRibbonB = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.64, 1.64), hzRibbonMat);
hzCrate.add(hzBox, hzRibbonA, hzRibbonB);
hzCrate.position.y = 1.65;
hotZoneGroup.add(hzCrate);
scene.add(hotZoneGroup);

function syncViews(t: number, dt: number): void {
  // Update 3D Mid-Match Hot-Zone Beacon & Golden Supply Crate.
  const hz = match.hotZone;
  const hzVis = !staged && phase === "play" && !!hz && (hz.active || hz.warnT > 0);
  hotZoneGroup.visible = hzVis;
  if (hzVis) {
    const gy = surfaceHeight(hz.x, hz.z);
    hotZoneGroup.position.set(hz.x, gy, hz.z);
    const pulse = 0.5 + 0.5 * Math.sin(t * (hz.active ? 5.2 : 9.0));
    hzBeamMat.opacity = hz.active ? 0.18 + pulse * 0.14 : 0.08 + pulse * 0.1;
    hzRingMat.opacity = hz.active ? 0.55 + pulse * 0.35 : 0.3 + pulse * 0.3;
    const rs = hz.kind === "sector" ? 2.4 + pulse * 0.25 : 0.95 + pulse * 0.18;
    hzRing.scale.setScalar(rs);
    hzCrate.visible = hz.active && hz.kind === "crate";
    if (hzCrate.visible) {
      hzCrate.position.y = 1.65 + Math.sin(t * 3.4) * 0.32;
      hzCrate.rotation.y = t * 1.9;
      hzCrate.rotation.z = Math.sin(t * 2.2) * 0.12;
    }
  }
  const cx = camera.position.x;
  const cz = camera.position.z;
  // Only the nearest few animals cast shadows: a crowd at a base would
  // otherwise cost the sun's pass a draw for every part of every animal.
  if (castDists.length !== match.players.length) castDists = new Float32Array(match.players.length);
  match.players.forEach((p, i) => (castDists[i] = Math.hypot(p.x - cx, p.z - cz)));
  castDists.sort();
  const nth = (n: number) => castDists[Math.min(castDists.length - 1, n - 1)] ?? 0;
  const castReach = Math.min(SHADOW_RANGE, nth(SHADOW_CASTERS));
  const nearReach = Math.min(LOD_RANGE, nth(NEAR_MAX));
  const eyeY = camera.position.y;
  const mineId = myId();
  const spot = riderSpot();
  const mt = myTeam();
  capsules.strength = 0.55 + 0.45 * world.sunPower;
  capsules.begin();
  crowd.begin();
  // Blown dust takes the scene's light: dim and blue at night, warm at sunset.
  world.light(dustLight);
  // Dust hangs in the air and scatters what light there is, so in dim light it reads a touch paler than the ground.
  dustLight.setRGB(dustLight.r ** 0.8, dustLight.g ** 0.8, dustLight.b ** 0.8, THREE.LinearSRGBColorSpace);
  dustRings.light.copy(dustLight);
  dustPuffs.light.copy(dustLight);
  wakes.light.copy(dustLight);
  dustRings.begin();
  driveGlow.begin(camera);
  smokeList.length = 0;
  coverPads.light.copy(dustLight);
  const lit = Math.max(dustLight.r, dustLight.g, dustLight.b);
  snowLight.copy(dustLight).lerp(sprayColor.setRGB(lit, lit, lit, THREE.LinearSRGBColorSpace), 0.65);
  snowPuff.setRGB(snowLight.r / Math.max(0.05, dustLight.r), snowLight.g / Math.max(0.05, dustLight.g), snowLight.b / Math.max(0.05, dustLight.b), THREE.LinearSRGBColorSpace);
  snowFx.light.copy(snowLight);
  biteSplash.light.copy(snowLight);
  coverList.length = 0;
  const meNow = match.players[mineId];
  const myCover = meNow ? coverOf(match, meNow) : null;
  inCoverOf = myCover ? myCover.id : -1;
  for (const p of match.players) {
    if (views[p.id] && views[p.id].animal !== modelOf(p)) swapPlayerView(p.id);
    const v = views[p.id];
    const r = v.rig;
    if (p.craft > 0) shipAtAnchor(p, t, dt, eyeY);
    if (p.smokeT > 0) {
      // A guest hears only that the smoke is up, so it times the cloud itself from when it first saw it.
      v.smokeAt ??= t;
      const age = t - v.smokeAt;
      const left = net?.role === "guest" ? Math.max(0.3, tune.smokeTime - age) : p.smokeT;
      smokeList.push({ x: p.smokeX, y: surfaceHeight(p.smokeX, p.smokeZ), z: p.smokeZ, age: net?.role === "guest" ? age : tune.smokeTime - p.smokeT, left, radius: tune.smokeRadius });
    } else v.smokeAt = undefined;
    if (p.flareT > 0 && p.out <= 0) {
      // Continuous burning magnesium flares & glittering metallic chaff streaming behind the Apache Parrot.
      const bx = p.x - Math.sin(p.heading) * 1.1;
      const bz = p.z - Math.cos(p.heading) * 1.1;
      if (Math.random() < 0.55) {
        const side = Math.random() < 0.5 ? -1 : 1;
        fx.burst(
          bx + Math.cos(p.heading) * side * 0.8,
          p.y + 0.45,
          bz - Math.sin(p.heading) * side * 0.8,
          ["#ffffff", "#fff59d", "#ffb347", "#ff6b35"],
          2,
          5.5,
          -2,
          0.42,
        );
      }
      if (Math.random() < 0.5) {
        fx.burst(bx, p.y + 0.55, bz, ["#e6eefc", "#ffffff", "#b8cde0"], 2, 6, 1.5, 0.5);
      }
    }
    if (p.bladeOn && p.out <= 0 && p.team === mt) {
      const at = drawn(p);
      coverList.push({ id: p.id, x: at.x, z: at.z, heading: at.h, ahead: tune.bladeAhead, half: COVER_HALF, deep: tune.coverDeep, mine: myCover === p });
    }
    const dist = Math.hypot(p.x - cx, p.z - cz);
    // A Stealth Eagle's cloak coming on, or off. A rival's leaves a shimmer to be seen close up, and nothing beyond.
    if (v.veil) v.veiled = Math.max(0, Math.min(1, p.out > 0 ? 0 : (v.veiled ?? 0) + (cloaked(p) ? dt / VEIL_ON : -dt / VEIL_OFF)));
    const veiled = v.veiled ?? 0;
    const unseen = veiled > 0.5 && p.team !== mt;
    // Another animal right at the lens is just a blur of fur: leave it out
    // (and on the pick screen, those near you, so your animal has the stage).
    const atLens = p.id !== mineId && dist < (phase === "select" ? 9 : 1.7);
    // Knocked out animals are off the field until they respawn, EXCEPT downed Conquest rides waiting for a medic!
    const brokenDown = p.out > 0 && p.downed;
    const hiddenOut = p.out > 0 && !brokenDown;
    // Just knocked out: it tumbles away before it's gone.
    if (!hiddenOut && !(brokenDown && v.tumble?.toss)) v.tumble = v.sink = undefined;
    const tumbling = !!v.tumble || !!v.sink;
    const far = staged || (p.liftBy >= 0 && veiledFromYou(p)) || (veiled >= 1 && unseen && (dist > VEIL_SEEN || isPatrol(p))) || titleCast?.crowds(p.x, p.z) || (spot && p.id !== mineId && Math.hypot(p.x - spot.x, p.z - spot.z) < 13) || (!tumbling && (dist > DRAW_RANGE || hiddenOut || atLens || overHorizon(eyeY, dist, p.y + r.size.y + 0.5)));
    // A broken-down ride waiting for a medic is drawn in its kind's batch like
    // any other (its tilt is in its body's pose), unless it's one of the nearest:
    // a crowd of them round a flag each cost a full rig's dozen draws.
    const full = tumbling || p.id === mineId || veiled > 0 || dist <= nearReach || ((p.carrying >= 0 || p.liftBy >= 0 || p.bladeOn || p.hookBy >= 0 || (p.markT > 0 && p.team !== mt)) && dist < LOD_RANGE) || tags.has(p.id) || (!!v.bite && dist < 110);
    // (A ship is too big for a stand-in till it's a long way off.)
    const token = !full && dist > (p.def.ship ? SHIP_DRAWN : TOKEN_RANGE) && p.carrying < 0;
    v.shown = !far;
    if (far || token) v.bite = undefined;
    // The view goes down into the Night Bat's sights through its own cockpit: the plane steps aside for it.
    r.root.visible = !far && full && !(p.id === mineId && p.def.weapon === "belly" && scopeK > 0.45);
    // (Under a ship that rears up to bite, its ring would be a flat patch on the water by its jaws.)
    v.ring.visible = !far && !tumbling && !unseen && p.liftBy < 0 && !(p.def.ship && v.bite);
    if (v.badge) v.badge.visible = p.medic && !unseen;
    if (v.veil && v.hat) v.hat.visible = veiled < 0.5;
    if (v.veil && tags.has(p.id)) tags.get(p.id)!.visible = !unseen;
    // Shield bubble or Star glow while one runs.
    // (Or the slide into cover, with a teammate's wall already taking its hits.)
    const powered = p.shieldT > 0 || p.starT > 0 || coverShielded(match, p);
    if (powered && !v.aura) {
      v.aura = new THREE.Mesh(shieldGeo, shieldMat);
      scene.add(v.aura);
    }
    if (v.aura) {
      v.aura.visible = powered && !far;
      if (powered) {
        v.aura.material = p.starT > 0 ? starMat : shieldMat;
        const wide = p.def.ship ? 3.3 : p.craft === JETS ? 1.7 : 1;
        v.aura.position.set(p.x, p.y + 1.1, p.z);
        const blink = (p.shieldT > 0 || p.starT > 0) && Math.min(p.shieldT, p.starT > 0 ? p.starT : Infinity) < 1.5 && Math.sin(t * 30) > 0;
        v.aura.scale.setScalar(blink ? 0.01 : wide * (1 + Math.sin(t * 8 + p.id) * 0.05));
      }
    }
    if (p.out > 0) v.party = undefined;
    if (v.dome || p.guardOn) guardDome(v, p, !far && !tumbling, dt, mineId);
    if (v.stuck || p.stickyT > 0) stuckBomb(v, p, !far && !tumbling, dt);
    if (far) continue;
    if (tumbling) {
      if (v.aura) v.aura.visible = false;
      if (v.sink) stepSink(v, dt);
      else stepTumble(v, dt);
      continue;
    }
    const at = drawn(p);
    const hung = p.liftBy >= 0 && full ? hangFrom(p, r.size.y, at, t) : null;
    if (flies(p.def)) trailTips(v, p, at, full, dt);
    if (token) {
      const lit = shadeOf(at.x, at.z, r.size.y, tokenLight);
      crowd.token(r, at.x, at.y, at.z, at.h, lit.x, lit.y);
      const ground = surfaceHeight(at.x, at.z);
      v.ring.position.set(at.x, ground + 0.1, at.z);
      v.ring.quaternion.identity();
      if (p.craft === JETS) flyWingmen(p, v, at, dist, false, t, dt);
      capsules.add(at.x, floorAt(at.x, at.z), at.z, UP, at.h, r.size.y, r.size.x, r.size.z, at.y - ground, sunAt(at.x + SHADOW_X * r.size.y * 0.3, at.z + SHADOW_Z * r.size.y * 0.3), 0);
      continue;
    }
    // Shadows from the animals round you; farther ones are too small to miss.
    const cast = full && dist <= castReach && veiled < 0.5;
    if (cast !== v.casting) {
      v.casting = cast;
      for (const o of v.casters) o.castShadow = cast;
    }
    if (p.starT > 0 && Math.random() < 0.5) fx.burst(p.x, p.y + 1, p.z, ["#ffd166", "#ff6b9a", "#7fd8ff", "#7ee36b"], 1, 3, 4, 0.16);
    // Rides on wheels have flames instead (see wheelSpray).
    if (p.turboT > 0 && p.speed > 4 && !views[p.id]?.rig.wheels.length && Math.random() < 0.6) fx.burst(p.x, p.y + 0.4, p.z, ["#ff6b5b", "#ffd166"], 1, 1.5, 3, 0.14);
    if (p.buffT > 0 && Math.random() < 0.25) fx.burst(p.x, p.y + 1.2, p.z, ["#ffd166", "#ff9f1c"], 1, 2, 3, 0.14);
    if (p.crownBuffT > 0 && Math.random() < 0.45) fx.burst(p.x, p.y + 1.0, p.z, ["#ffd166", "#fff8c4", "#ff9f1c"], 1, 2.5, 4, 0.16);
    if (p.revengeBuffT > 0 && Math.random() < 0.55) fx.burst(p.x, p.y + 0.85, p.z, ["#ff2e4c", "#ffd166", "#fff4b8"], 1, 2.6, 4.2, 0.17);
    if (p.carrierSprintT > 0 && Math.random() < 0.6) fx.burst(p.x, p.y + 0.45, p.z, ["#27c785", "#ffd166", "#ffffff"], 1, 2.4, 3.5, 0.16);
    if (p.glideDiveT > 0 && Math.random() < 0.55) fx.burst(p.x, SEA_Y + 0.25, p.z, ["#68e1fd", "#ffffff", "#bff0f5"], 1, 2.2, 4, 0.18);
    r.root.position.set(at.x, at.y, at.z);
    if (hung) r.root.quaternion.copy(hung);
    else if (v.hung) r.root.rotation.set(0, at.h, 0);
    else r.root.rotation.y = at.h;
    v.hung = !!hung;
    // A landed hit holds the pose a beat, shaking in place (hit stop you see, online too).
    const frozen = (v.freeze ?? 0) > 0;
    if (frozen) {
      v.freeze = (v.freeze ?? 0) - dt;
      r.root.position.x += (Math.random() - 0.5) * 0.2;
      r.root.position.z += (Math.random() - 0.5) * 0.2;
      r.root.userData.lastHeading = p.heading;
      v.lastSpeed = p.speed;
    }
    if (brokenDown) {
      // Broken-down Conquest ride tilted on the field smoking while waiting for a medic.
      if (v.ride?.pitch.x) {
        v.ride.reset();
        holdWheels(v, 0);
      }
      r.body.position.set(0, -0.15, 0);
      r.body.rotation.set(0.18, 0, 0.48 + Math.sin(t * 22 + p.id) * 0.03);
      r.body.scale.set(1, 0.92, 1);
      if (dist < 50 && Math.random() < dt * 8) {
        fx.burst(at.x, at.y + 0.9, at.z, p.reviveT > 0 ? ["#5ef27b", "#ffffff"] : ["#666d7c", "#9da5b5", "#ffd166"], 1, 2, 4, 0.22);
      }
    } else if (!frozen) {
      // (Held up, it doesn't lean into the turns: the plane does.)
      if (hung) r.root.userData.lastHeading = p.heading;
      animate(v, p, t, dt);
    }
    if (p.craft > 0) {
      // Off the deck at the size they stand there, and full size by the time they're clear of it.
      r.root.scale.setScalar(craftSize(p));
      if (p.craft === JETS) flyWingmen(p, v, at, dist, full, t, dt);
    }
    boostLook(v, p, t, dt, dist, unseen);
    // (Best seen from half as far off as it's seen at all.)
    v.veil?.set(veiled, at.x, at.y, at.z, at.h, t, p.team === mt, isPatrol(p) ? 0 : Math.max(0, Math.min(1, 2 - (2 * Math.hypot(at.x - camera.position.x, at.y - camera.position.y, at.z - camera.position.z)) / VEIL_SEEN)), world.sunPower);
    // Into the shade under a tree or a cliff, and out into the sun again,
    // over a tenth of a second or so, as a body passes through a shadow's soft edge.
    const lit = v.shade.value.lerp(shadeOf(at.x, at.z, r.size.y, tokenLight), 1 - Math.exp(-dt * 14));
    if (full) dizzy(v, p, t, dt);
    else crowd.body(v.key, r, lit.x, lit.y);
    const surf = surfaceHeight(p.x, p.z);
    // Tilt the ring to the slope so it never sinks into a hillside.
    slope.set(surfaceHeight(p.x - 0.8, p.z) - surfaceHeight(p.x + 0.8, p.z), 1.6, surfaceHeight(p.x, p.z - 0.8) - surfaceHeight(p.x, p.z + 0.8)).normalize();
    v.ring.quaternion.setFromUnitVectors(UP, slope);
    const near = dist < 45;
    // Close by, no higher than the ground under it needs, so it doesn't hide the foot of every wheel.
    const float = near && p.medium !== "water" ? ringLift(surfaceHeight, at.x, at.z, slope, 1.25, 0.1) : 0.1;
    v.ringUp = float + ((v.ringUp ?? float) - float) * Math.exp(-dt * 10);
    v.ring.position.set(at.x, surfaceHeight(at.x, at.z) + v.ringUp + (p.medium === "water" ? world.swellAt(at.x, at.z, camera.position) : 0), at.z);
    // Wheels throw up what they roll on and press tracks into it (see spray.ts);
    // other animals kick dust behind them on land and a white wake on the water.
    if (isHeli(p.def)) {
      // A helicopter's downwash blasts the ground under it (see rotorWash).
      if (near && !brokenDown && p.out <= 0) rotorWash(v, p, at, dist, dt);
      else {
        v.treads.fill(NaN);
        v.wakeAt?.fill(NaN);
      }
    } else if (flies(p.def)) {
      // A plane skimming the sea roughs it up under it and leaves a wake (see jetWash).
      if (near && !brokenDown && p.out <= 0 && !unseen) jetWash(v, p, at, dist, dt);
      else v.wakeAt?.fill(NaN);
    } else if (p.def.hover && p.medium === "water" && match.world.liquid !== "lava") {
      // On its folded wheels, the motorcycle blows the water flat under it (see hoverWash).
      v.treads.fill(NaN);
      if (near && !brokenDown && p.out <= 0) hoverWash(v, p, at, dist, dt);
    } else if (r.wheels.length) {
      if (near && !brokenDown) wheelSpray(v, p, at, dist, dt);
      else v.treads.fill(NaN);
      if (r.sled) sledSnow(v, p, at, dist, brokenDown, dt);
      if (r.exhaust && dist < 60 && !brokenDown && p.out <= 0) dozerSmoke(v, p, at, dist, dt);
    } else if (near && !brokenDown && !p.def.ship && p.onSurface && p.speed > 6 && p.y > SEA_Y - 0.3 && Math.random() < dt * p.speed * 1.4) {
      const bx = p.x - Math.sin(p.heading) * 1.1 + (Math.random() - 0.5) * 0.8;
      const bz = p.z - Math.cos(p.heading) * 1.1 + (Math.random() - 0.5) * 0.8;
      const ground = groundHeight(bx, bz);
      const P = match.world.palette;
      const colors = ground <= SEA_Y ? (match.world.liquid === "lava" ? EMBERS : WAKE) : ground < 0.9 ? [P.sand, P.foam] : [P.grassLow, P.sand];
      fx.burst(bx, surf + 0.15, bz, colors, 1, 1.6, 3, 0.24);
    }
    if (!isHeli(p.def) && !flies(p.def)) {
      // On the water a rider leaves a wake behind it, as a boat does (see swimWake).
      if (p.def.ship) {
        if (dist < 90 && !brokenDown && p.out <= 0) shipWake(v, p, at, dist, dt);
        else v.wakeAt?.fill(NaN);
      } else if (near && !brokenDown && p.out <= 0 && p.medium === "water" && match.world.liquid !== "lava") swimWake(v, p, at);
      else v.wakeAt?.fill(NaN);
    }
    const air = p.y - surf;
    v.ring.scale.setScalar(Math.max(0.4, 1 - air * 0.06));
    if (p.def.ship) {
      // A rim round the whole hull.
      v.ring.quaternion.setFromAxisAngle(UP, at.h);
      v.ring.scale.set(1.75, 1, 4.25);
    }
    // Its soft shadow: just the contact patch if it casts a real one (High, close by).
    const reach = (r.size.y * 0.55 + Math.max(0, air)) * SHADOW_RUN * 0.5;
    const ground = floorAt(at.x, at.z);
    if (veiled < 0.5) capsules.add(at.x, ground, at.z, slope, at.h, r.size.y, r.size.x, r.size.z, at.y - ground, sunAt(at.x + SHADOW_X * reach, at.z + SHADOW_Z * reach), v.casting ? world.realShadow(at.x, at.y, at.z) : 0);
    if (v.me) {
      // A gentle pulse: the halo breathes, the arrow bobs, the animal warms a
      // touch. Only a touch: the halo and arrow already find you, and a strong
      // glow washed your animal gold, worst at night when all else is dim.
      const pulse = 0.5 + 0.5 * Math.sin(t * 4);
      v.me.halo.scale.setScalar(1 + pulse * 0.12);
      // (Stretched round a ship it would be a road.)
      v.me.halo.visible = !p.def.ship;
      haloMat.opacity = 0.55 + pulse * 0.4;
      // Hunting a rival flyer you're big in the view, and the arrow would stand right where they are; in a barrel roll
      // it's close enough to fill the corner of the picture.
      v.me.arrow.visible = phase !== "select" && !partying(v) && dogCam.tight < 0.5 && dogCam.punch < 0.2;
      v.me.arrow.position.y = 3.4 + tallOf(p) + pulse * 0.35;
      v.me.arrow.rotation.y = t * 2;
      for (const mat of v.me.mats) mat.emissiveIntensity = ME_WARMTH + pulse * ME_WARMTH;
    }
  }

  if (podium) {
    if (podium.phase === "replay") podium.replay?.update(dt, t);
    else posePodium(podium, t, dt);
  }
  if (phase !== "title") endTitleCast();
  else (titleCast ??= new TitleCast(titleHost, match, humanAnimal)).update(t, dt, camera.fov, camera.aspect, ds !== null, settings.reduceMotion);

  // Floating golden crown above the kill leader (carries into the next round).
  const leader = match.crownHolder >= 0 ? match.players[match.crownHolder] : undefined;
  if (leader && leader.out <= 0 && views[leader.id]?.shown && !veiledFromYou(leader)) {
    const at = drawn(leader);
    crownMesh.visible = true;
    crownMesh.position.set(at.x, at.y + (leader.id === mineId ? 4.1 : 3.2) + tallOf(leader) + Math.sin(t * 3.5) * 0.18, at.z);
    crownMesh.rotation.y = t * 1.8;
  } else {
    crownMesh.visible = false;
  }

  groundWingmen();
  shellMarks(t);
  liftMarks(t);
  jawMarks(t);
  hornRingsOut(dt);
  crowd.end();
  dustRings.end();
  smokeScreens.update(smokeList, camera);
  coverPads.update(coverList, surfaceHeight, dt);
  snowFrame(t, dt);
  patrolFrame(t, dt);
  updateOverheadTags(cx, cz);
  updateNemesisBadges(cx, cz, t);

  const rings = [0, 0];
  for (const p of match.players) {
    const ring = views[p.id].ring;
    const vt = visTeam(p.team);
    if (!ring.visible || rings[vt] >= MAX_RING_SLOTS) continue;
    ring.updateMatrix();
    for (const batch of ringBatches[vt]) batch.setMatrixAt(rings[vt], ring.matrix);
    rings[vt]++;
  }
  ringBatches.forEach((batches, team) => {
    for (const batch of batches) {
      batch.count = rings[team];
      batch.instanceMatrix.needsUpdate = true;
    }
  });

  // Each flag wears its own team's color wherever it goes. One flag a side
  // means big flags; Hoard's piles use smaller ones so a base doesn't crowd.
  const big = match.flagsPerTeam === 1;
  match.flags.forEach((f, i) => {
    const v = flagViews[i];
    const glow = v.glow.material as THREE.MeshBasicMaterial;
    const team = TEAMS[visTeam(f.owner)];
    let size = big ? 1 : 0.62;
    let flutter = 0.45;
    if (f.state === "carried") {
      // Worn on the carrier's back, riding the animal as it leans and bounces.
      const c = match.players[f.carrier];
      const rig = views[f.carrier].rig;
      rig.flagMount.getWorldPosition(mount);
      size = big ? 0.72 : 0.5;
      v.root.position.set(mount.x, mount.y - 0.5 * size, mount.z);
      v.root.rotation.set(0, drawn(c).h + Math.PI / 2, 0);
      v.root.visible = views[f.carrier].shown;
      v.glow.visible = false;
      flutter = Math.min(1, 0.35 + Math.abs(c.speed) / 12);
      // A thin trail of sparkles so a carrier is easy to spot and chase.
      if (Math.random() < 0.3) fx.burst(mount.x, mount.y + 2.4 * size, mount.z, [team.light, "#ffffff"], 1, 1.2, 1.5, 0.14);
    } else if (f.state === "dropped") {
      // A dropped flag bobs and pulses so both teams spot it.
      v.root.position.set(f.x, f.y + Math.sin(t * 5 + i) * 0.2, f.z);
      v.root.rotation.set(0, t * 1.6 + i, 0);
      size *= 1.1;
      v.root.visible = true;
      v.glow.visible = true;
      glow.opacity = 0.45 + 0.35 * Math.sin(t * 8 + i);
      flutter = 0.3;
    } else {
      v.root.position.set(f.x, f.y + 0.3, f.z);
      v.root.rotation.set(0, Math.sin(t * 1.2 + i) * 0.4 + (big ? t * 0.25 : Math.atan2(f.x - match.bases[f.base].x, f.z - match.bases[f.base].z)), 0);
      v.root.visible = true;
      v.glow.visible = true;
      glow.opacity = 0.3 + (big ? 0.12 * Math.sin(t * 3) : 0);
    }
    v.root.scale.setScalar(size);
    if (v.root.visible) shadeOf(v.root.position.x, v.root.position.z, 3.4 * size, flagShades[i].value);
    // A flag on the ground (not on someone's back) gets a soft shadow too: on the pad, or under it as it bobs.
    if (v.root.visible && f.state !== "carried") {
      const ground = floorAt(f.x, f.z);
      const tall = 3.4 * size;
      const reach = tall * 0.55 * SHADOW_RUN * 0.5;
      capsules.add(f.x, ground, f.z, UP, v.root.rotation.y, tall, 0.8 * size, 0.8 * size, v.root.position.y - ground, FLAG_DARK * sunAt(f.x + SHADOW_X * reach, f.z + SHADOW_Z * reach), world.realShadow(f.x, ground + 1, f.z));
    }
    // On the title a flag by the cast would stand in the picture.
    if (titleCast?.crowds(v.root.position.x, v.root.position.z)) v.root.visible = false;
    if (v.root.visible) waveFlag(v, dt, flutter);
    else restFlag(v);
    // The pin over a big flag always shows; in Hoard only over one on the move.
    v.marker.visible = !titleCast && (big || f.state !== "home");
    if (v.marker.visible) {
      const pin = big ? 0.085 : 0.065;
      v.marker.scale.set(pin / size, (pin * 1.25) / size, 1);
      // Pins are drawn flat on the screen, so they dip with the globe here
      // (but stop at the horizon, so you can still see where a far flag is).
      const pinAt = v.root.position.y + 4.5 * size;
      const sink = pinDip(eyeY, Math.hypot(v.root.position.x - cx, v.root.position.z - cz), pinAt);
      v.marker.position.y = 4.5 + (Math.sin(t * 3 + i) * 0.25 - sink) / size;
    }
  });

  capsules.end();

  // Respawn flags come and go as medics plant them and enemies knock them down.
  const planted = new Set<number>();
  for (const f of match.respawns) {
    planted.add(f.id);
    let g = respawnViews.get(f.id);
    if (!g) {
      g = buildRespawnFlag(TEAMS[visTeam(f.team)].color);
      g.position.set(f.x, surfaceHeight(f.x, f.z), f.z);
      scene.add(g);
      respawnViews.set(f.id, g);
    }
    g.rotation.y = Math.sin(t * 1.5 + f.id) * 0.3;
  }
  for (const [id, g] of respawnViews) {
    if (planted.has(id)) continue;
    scene.remove(g);
    respawnViews.delete(id);
    // Each flag has its own pad and ring shapes: freed, or every flag ever planted stayed on the graphics chip.
    freeUnused([g]);
  }

  // Conquest Control flags (3 capturable zones).
  match.controlFlags.forEach((cf, i) => {
    const rig = controlFlagViews[i];
    if (!rig) return;
    const vo = cf.owner === -1 ? -1 : visTeam(cf.owner);
    const vp = mt === 1 ? -cf.progress : cf.progress;
    rig.setOwner(vo, vp, [TEAMS[0].color, TEAMS[1].color], cf.contested, t);
    flyCloth(rig.cloth, rig.sim, dt, cf.contested ? 1 : 0.5);
  });

  // Mini Rocket Towers in Conquest Control.
  const activeTowers = new Set<number>();
  for (const tw of match.towers) {
    activeTowers.add(tw.id);
    let rig = towerViews.get(tw.id);
    if (!rig) {
      const vt = visTeam(tw.team);
      rig = buildRocketTower(TEAMS[vt].color, TEAMS[vt].light);
      // Nine pieces, two draws: the launcher swivels as one, the stand never moves.
      mergeStatic(rig.turret);
      mergeStatic(rig.root, new Set([rig.turret]));
      rig.root.position.set(tw.x, Math.max(groundHeight(tw.x, tw.z), SEA_Y), tw.z);
      scene.add(rig.root);
      towerViews.set(tw.id, rig);
    }
    rig.turret.rotation.y = tw.yaw;
  }
  for (const [id, rig] of towerViews) {
    if (activeTowers.has(id)) continue;
    scene.remove(rig.root);
    towerViews.delete(id);
    // Each tower has its own base, ring and merged shapes: freed, or every tower ever built stayed on the graphics chip.
    freeUnused([rig.root]);
  }

  // Cow-Piloted Stryker Juggernaut Boss (Conquest / Horde).
  if (match.stryker && match.stryker.active) {
    const st = match.stryker;
    const vt = visTeam(st.team);
    if (!strykerView) {
      strykerView = buildStrykerRig(TEAMS[vt].color, TEAMS[vt].light);
      scene.add(strykerView.root);
    } else {
      setStrykerTeamColors(strykerView, TEAMS[vt].color, TEAMS[vt].light);
    }
    updateStrykerRig(strykerView, st, match, dt, t);
  } else if (strykerView) {
    scene.remove(strykerView.root);
    strykerView.dispose();
    strykerView = null;
  }

  // Lightning craters & unearthed power-up crystals.
  const activeCraters = new Set<number>();
  for (const cr of match.craters) {
    activeCraters.add(cr.id);
    let rig = craterViews.get(cr.id);
    if (!rig) {
      rig = buildCrater(cr.r);
      // (Lightning only scorches dry ground; the tide may cover it later.)
      rig.root.position.set(cr.x, groundHeight(cr.x, cr.z) + 0.03, cr.z);
      scene.add(rig.root);
      craterViews.set(cr.id, rig);
    }
    if (rig.crystal) {
      rig.crystal.visible = cr.item !== null;
      rig.crystal.rotation.y = t * 2.6 + cr.id;
      rig.crystal.position.y = 1.0 + Math.sin(t * 3.4 + cr.id) * 0.18;
    }
  }
  for (const [id, rig] of craterViews) {
    if (activeCraters.has(id)) continue;
    scene.remove(rig.root);
    craterViews.delete(id);
    // Each crater has its own scorch, rim and crystal: freed, or every lightning strike stayed on the graphics chip.
    rig.dispose();
  }

  // Glide Fish orbiting mini-fish escorts.
  const activeMiniFish = new Set<number>();
  for (const mf of match.miniFish) {
    activeMiniFish.add(mf.id);
    let rig = miniFishViews.get(mf.id);
    if (!rig) {
      rig = buildAnimal("flyfish", TEAMS[visTeam(mf.team)].color);
      rig.root.scale.setScalar(0.42);
      scene.add(rig.root);
      miniFishViews.set(mf.id, rig);
    }
    rig.root.position.set(mf.x, mf.y, mf.z);
    const owner = match.players[mf.owner];
    rig.root.rotation.y = owner ? Math.atan2(mf.x - owner.x, mf.z - owner.z) + Math.PI / 2 : t * 2;
    rig.body.position.y = Math.sin(t * 7 + mf.id) * 0.08;
    const mFlap = Math.sin(t * 16 + mf.id) * 0.55;
    rig.wings.forEach((w, idx) => (w.rotation.z = (idx % 2 === 0 ? 1 : -1) * mFlap));
  }
  for (const [id, rig] of miniFishViews) {
    if (activeMiniFish.has(id)) continue;
    scene.remove(rig.root);
    miniFishViews.delete(id);
  }

  // Axolotl special 16-unit Healing Flags.
  const activeHealFlags = new Set<number>();
  for (const hf of match.healFlags) {
    activeHealFlags.add(hf.id);
    let rig = healFlagViews.get(hf.id);
    if (!rig) {
      rig = buildHealFlag(TEAMS[visTeam(hf.team)].color, hf.radius);
      scene.add(rig.root);
      healFlagViews.set(hf.id, rig);
    }
    // Planted on the water, it floats on the tide.
    rig.root.position.set(hf.x, Math.max(groundHeight(hf.x, hf.z), SEA_Y), hf.z);
    rig.update(t, hf.shieldT, hf.hitsLeft, hf.life);
  }
  for (const [id, rig] of healFlagViews) {
    if (activeHealFlags.has(id)) continue;
    scene.remove(rig.root);
    rig.dispose();
    healFlagViews.delete(id);
  }

  // Axolotl Heal Cluster Bomb gift-box-with-wrench pickups.
  const activeHealPickups = new Set<number>();
  for (const pk of match.healPickups) {
    activeHealPickups.add(pk.id);
    let rig = healPickupViews.get(pk.id);
    if (!rig) {
      rig = buildHealPickup();
      scene.add(rig.root);
      healPickupViews.set(pk.id, rig);
    }
    rig.root.position.set(pk.x, Math.max(groundHeight(pk.x, pk.z), SEA_Y), pk.z);
    rig.spin.rotation.y = t * 2.2 + pk.id;
    rig.spin.position.y = 0.45 + Math.sin(t * 4.2 + pk.id) * 0.1;
  }
  for (const [id, rig] of healPickupViews) {
    if (activeHealPickups.has(id)) continue;
    scene.remove(rig.root);
    rig.dispose();
    healPickupViews.delete(id);
  }

  // Axolotl hold-to-heal beams: they shoot out to the teammate they grab, and
  // when they break (let go, or too far apart) snap back into the helicopter.
  let beamCount = 0;
  const drawBeam = (from: THREE.Vector3, to: THREE.Vector3, optimal: boolean, strength: number) => {
    let rig = healBeams[beamCount];
    if (!rig) {
      rig = buildHealBeam();
      scene.add(rig.group);
      healBeams.push(rig);
    }
    rig.group.visible = true;
    rig.update(from, to, t, optimal, strength);
    beamCount++;
  };
  for (const p of match.players) {
    if (staged || p.def.special !== "healbeam") continue;
    let link = beamLinks.get(p.id);
    if (p.out > 0) {
      if (link) beamLinks.delete(p.id);
      continue;
    }
    const fromP = drawn(p);
    beamFrom.set(fromP.x, fromP.y + 1.15, fromP.z);
    const tgt = p.healTarget >= 0 ? match.players[p.healTarget] : undefined;
    if (tgt && tgt.out <= 0) {
      if (!link || link.target !== tgt.id) {
        link = { target: tgt.id, age: 0, snapT: 0, end: new THREE.Vector3() };
        beamLinks.set(p.id, link);
      }
      link.age += dt;
      link.snapT = 0;
      const toP = drawn(tgt);
      link.end.set(toP.x, toP.y + 1.05, toP.z);
      const dist = Math.hypot(toP.x - fromP.x, toP.z - fromP.z);
      // It reaches out over its first moments, easing in.
      const reach = Math.min(1, link.age / BEAM_REACH);
      beamTo.copy(beamFrom).lerp(link.end, 1 - (1 - reach) * (1 - reach));
      drawBeam(beamFrom, beamTo, dist >= tune.healBeamSweetMin && dist <= tune.healBeamSweetMax, 1);
      continue;
    }
    if (!link) continue;
    if (link.target >= 0) {
      // Just broke: a spark where it let go, then it whips back to the helicopter.
      link.target = -1;
      link.snapT = BEAM_SNAP;
      if (Math.hypot(link.end.x - camera.position.x, link.end.z - camera.position.z) < 70) {
        fx.burst(link.end.x, link.end.y, link.end.z, ["#4bf2a7", "#fff8c4", "#7ce8ff"], 10, 4, 6, 0.14);
      }
    }
    link.snapT -= dt;
    if (link.snapT <= 0) {
      beamLinks.delete(p.id);
      continue;
    }
    const k = link.snapT / BEAM_SNAP;
    beamTo.copy(beamFrom).lerp(link.end, k * k);
    drawBeam(beamFrom, beamTo, false, k);
  }
  for (let i = beamCount; i < healBeams.length; i++) healBeams[i].group.visible = false;

  const alive = new Set<number>();
  missileFrame(t);
  const meId = myId();
  const meTeam = myTeam();
  const meP = myPlayer();
  let shookOff = false;
  incoming.clear();
  const tall = 2 * Math.tan((camera.fov * Math.PI) / 360);
  for (const f of match.fires) {
    alive.add(f.id);
    let mesh = fireMeshes.get(f.id);
    const isMiniRocket = f.style === "minirocket";
    const sniper = f.style === "sniper";
    const heavy = f.style === "heavy";
    const bigShot = f.style === "bigshot";
    const nuke = f.style === "nuke";
    const tracer = f.style === "tracer" || sniper || heavy || bigShot;
    // From the Big Rig Duck's machine guns: fat and hot, and only as far as they fly.
    const truckGun = tracer && !!match.players[f.owner]?.def.bigRig;
    // From the Night Bat's bomber: its rounds look their own.
    const bomber = tracer && match.players[f.owner]?.def.weapon === "belly";
    const gatling = tracer && match.players[f.owner]?.def.weapon === "gatling";
    const rain = f.style === "rain";
    // From the Sled Penguin's guns: cold ones.
    const sledGun = tracer && match.players[f.owner]?.def.weapon === "sledguns";
    // From the Patrol Python's side guns: one fat bright round at a time.
    const copGun = tracer && match.players[f.owner]?.def.weapon === "sideguns";
    // From the Dash Panther's pistols: short bright slugs.
    const pistol = tracer && match.players[f.owner]?.def.weapon === "pistols";
    const jet = f.style === "jetmissile";
    const groundMissile = f.style === "groundmissile";
    const net = f.style === "net";
    const missile = !net && (jet || groundMissile || isMiniRocket || (f.homing !== undefined && f.homing !== -1));
    const grenade = f.style === "grenade";
    if (!mesh) {
      if (missile) {
        const rig = buildMissileRig(missileGeo, MISSILE_LEN, missileSide(f.team, f.homing, meTeam, meId), isMiniRocket ? 0.58 : groundMissile ? 0.85 : 1, jet || groundMissile);
        missileRigs.set(f.id, rig);
        mesh = rig.root;
      } else if (net) {
        mesh = buildThrownNet();
      } else if (f.style === "rigrocket") {
        mesh = buildRigRocket();
      } else if (f.style === "bomblet") {
        mesh = buildBomblet();
      } else if (f.style === "snowball") {
        mesh = new THREE.Mesh(snowballGeo, snowballMat);
      } else if (nuke) {
        mesh = buildNuke();
        if (!staged && f.vy > -12) sfx.nukeFall(0, 0.4 + 0.6 * distanceGain(Math.hypot(f.x - camera.position.x, f.z - camera.position.z)));
      } else if (rain) {
        // A little fat one, off the same drawing board.
        mesh = buildNuke();
        mesh.scale.setScalar(0.4);
        if (!staged) sfx.shellFall(0, 0.55 * distanceGain(Math.hypot(f.x - camera.position.x, f.z - camera.position.z)), 0.8);
      } else {
        const m = sniper && bomber
          ? buildShell(false)
          : sniper
          ? new THREE.Mesh(tracerGeo, sniperMat)
          : heavy
          ? new THREE.Mesh(tracerGeo, heavyMat)
          : bigShot
          ? buildShell(true)
          : bomber
          ? new THREE.Mesh(tracerGeo, bellyMats[f.id % bellyMats.length])
          : gatling
          ? new THREE.Mesh(tracerGeo, gatlingMats[f.id % gatlingMats.length])
          : truckGun
          ? new THREE.Mesh(tracerGeo, heavyMat)
          : sledGun
          ? new THREE.Mesh(tracerGeo, sledMats[f.id % sledMats.length])
          : copGun
          ? new THREE.Mesh(tracerGeo, copMat)
          : pistol
          ? new THREE.Mesh(tracerGeo, pistolMats[f.id % pistolMats.length])
          : tracer
          ? new THREE.Mesh(tracerGeo, tracerMats[f.id % tracerMats.length])
          : f.confetti
          ? new THREE.Mesh(confettiGeo, confettiMats[f.id % confettiMats.length])
          : new THREE.Mesh(f.bomb ? bombGeo : fireGeo, f.healCluster ? healBombMat : grenade ? grenadeMat : f.bomb ? bombMat : fireMat);
        if (grenade) m.scale.set(0.7, 0.7, 0.85);
        if (f.style === "mortar") {
          m.scale.setScalar(1.45);
          m.add(new THREE.Mesh(shellBandGeo, shellGlowMat));
        }
        if (sniper && !bomber) m.scale.set(0.45, 0.45, 1);
        if (heavy) m.scale.set(0.75, 0.75, 1);
        if (gatling) m.scale.set(0.62, 0.62, 1);
        if (truckGun || sledGun) m.scale.set(0.28, 0.28, 1);
        if (copGun) m.scale.set(0.5, 0.5, 1);
        if (pistol) {
          m.scale.set(0.4, 0.4, 1);
          m.userData.life = f.life;
        }
        mesh = m;
      }
      const from = match.players[f.owner];
      if (f.style === "tracer" && f.team !== meTeam && !meP.onSurface && meP.out <= 0 && flies(meP.def) && from && flies(from.def)) {
        const way = Math.sin(meP.heading) * meP.speed;
        const on = Math.cos(meP.heading) * meP.speed;
        mesh.userData.hot = passes(f.x - meP.x, f.y - meP.y - 0.9, f.z - meP.z, f.vx - way, f.vy, f.vz - on) < INCOMING.aim;
      }
      scene.add(mesh);
      fireMeshes.set(f.id, mesh);
      if (!f.confetti && !f.bomb && !missile && !f.style && !f.healCluster) dynamiteIds.add(f.id);
    }
    mesh.position.set(f.x, f.y, f.z);
    mesh.visible = !staged;
    if (staged) continue;
    const rig = missileRigs.get(f.id);
    if (rig) {
      // A paper missile can pick a new target as it flies. One that was after you and isn't any more: your barrel
      // roll, loop, or flares shook it off (or smoke did).
      const side = missileSide(f.team, f.homing, meTeam, meId);
      if (side !== rig.side) {
        if (rig.side === "me" && (meP.rollT > 0 || meP.loopT > 0 || meP.flareT > 0)) shookOff = true;
        setMissileSide(rig, side);
      }
      // Never smaller than a few pixels on screen, however far off (a phone's small view most of all).
      // (Nor does one going right by the lens in a dogfight fill the picture.)
      const gap = mesh.position.distanceTo(camera.position);
      const grow = missileGrow(gap, camera.fov, viewRect.height, rig.len) * (dogCam.k > 0.5 ? fitBurst(gap, camera.fov) : 1);
      updateMissile(rig, f.x, f.y, f.z, f.vx, f.vy, f.vz, grow, t, dt);
      // Smoke of its color all along its path, lingering a moment.
      rig.owed = fx.trail(f.x, f.y, f.z, f.vx, f.vy, f.vz, dt, MISSILE_COLORS[rig.side].trail, rig.base * Math.min(grow, 2), rig.owed);
      continue;
    }
    if (f.style === "mortar") {
      // A great black shell tumbling over, red hot at one end, dragging a thick rope of smoke.
      mesh.rotation.x += dt * 5;
      mesh.rotation.z += dt * 3;
      mesh.userData.owed = fx.trail(f.x, f.y, f.z, f.vx, f.vy, f.vz, dt, "#8d8791", 0.8, mesh.userData.owed ?? 0);
      if (Math.random() < 0.7) fx.burst(f.x, f.y, f.z, ["#ffd166", "#ff7a2f"], 1, 1.4, 3, 0.2);
      // Its whistle, over the last of its way down.
      if (!mesh.userData.heard && f.vy < -4) {
        mesh.userData.heard = true;
        const near = distanceGain(Math.hypot(f.x - camera.position.x, f.z - camera.position.z));
        if (near > 0.02) sfx.shellFall(0, near, 0.75);
      }
      continue;
    }
    if (f.style === "rigrocket") {
      // Nose first, up on its flame and then over the top and down, turning slowly, with a rope of smoke behind it.
      const over = Math.max(0, Math.min(1, (4 - f.vy) / 8));
      mesh.rotation.set(over * Math.PI, t * 2.2, 0);
      const flame = mesh.getObjectByName("flame");
      if (flame) {
        flame.visible = f.vy > 1;
        flame.scale.setScalar(0.8 + Math.random() * 0.5);
      }
      mesh.userData.owed = fx.trail(f.x, f.y, f.z, f.vx, f.vy, f.vz, dt, "#f3efe8", 0.75, mesh.userData.owed ?? 0);
      if (f.vy > 1 && Math.random() < 0.8) fx.burst(f.x, f.y - 1.1, f.z, ["#ffd166", "#ff7a2f"], 1, 1.4, 4, 0.2);
      if (!mesh.userData.heard && f.vy < -2) {
        mesh.userData.heard = true;
        const near = distanceGain(Math.hypot(f.x - camera.position.x, f.z - camera.position.z));
        if (near > 0.02) sfx.shellFall(0, near, 0.8);
      }
      continue;
    }
    if (f.style === "snowball") {
      // Tumbling over as it goes, shedding powder.
      mesh.rotation.set(t * 9, f.id, t * 5);
      if (Math.random() < 0.85) fx.burst(f.x, f.y, f.z, SNOW_BITS, 1, 1, 3, 0.16);
      if (Math.random() < 0.4) snowFx.loose(f.x, f.y, f.z, f.vx * 0.2, 0.4, f.vz * 0.2, 0.28, 0.7);
      continue;
    }
    if (f.style === "bomblet") {
      // Tipped the way it's thrown, tumbling a little, on a thread of smoke.
      mesh.rotation.set(f.vz * 0.05, t * 9 + f.id, -f.vx * 0.05);
      if (Math.random() < 0.7) fx.burst(f.x, f.y + 0.3, f.z, ["#ffd166", "#ff9f1c", "#b9b3b3"], 1, 0.9, 2, 0.15);
      continue;
    }
    if (nuke) {
      // Nose down, turning slowly, trailing smoke, its warning light blinking.
      mesh.rotation.set(0, t * 0.7, 0);
      const lamp = mesh.getObjectByName("lamp");
      if (lamp) lamp.visible = Math.sin(t * 22) > 0;
      if (Math.random() < 0.8) fx.burst(f.x, f.y + 1.6, f.z, SMOKE, 1, 0.8, -1, 0.5);
      continue;
    }
    if (rain) {
      // Tips nose down as it falls, spinning a little, with a wisp of smoke off its tail.
      const down = Math.min(1, Math.max(0, (-f.vy - 2) / 14));
      mesh.rotation.set((1 - down) * -1.25, Math.atan2(f.vx, f.vz), 0, "YXZ");
      mesh.rotateY(t * 3 + f.id);
      const lamp = mesh.getObjectByName("lamp");
      if (lamp) lamp.visible = Math.sin(t * 26 + f.id) > 0;
      if (Math.random() < 0.5) fx.burst(f.x, f.y + 0.7, f.z, SMOKE, 1, 0.5, -0.5, 0.2);
      continue;
    }
    if (net) {
      // Thrown capture net blooms open wide as it sails forward and spins gently on its flight axis.
      lookAhead.set(f.x + f.vx, f.y + f.vy, f.z + f.vz);
      mesh.lookAt(lookAhead);
      const flown = Math.max(0, tune.netLife - f.life);
      const spread = 0.5 + Math.min(1, flown / 0.28) * 1.15;
      mesh.scale.set(spread, spread, 0.75 + Math.min(1, flown / 0.28) * 0.45);
      const spin = mesh.children[0];
      if (spin) spin.rotation.z += dt * 7;
      if (Math.random() < 0.45) fx.burst(f.x, f.y, f.z, NET_SPARKS, 1, 1.1, 2.2, 0.16);
      continue;
    }
    if (tracer) {
      // Laid along its flight, so a stream fired through a turn shows its curve.
      lookAhead.set(f.x + f.vx, f.y + f.vy, f.z + f.vz);
      mesh.lookAt(lookAhead);
      if (tracer) {
        // A streak as long as the round goes in a tenth of a second, so the stream reads as lines of fire.
        // (No longer than it has flown, so a fresh one doesn't poke back through the jet.)
        const flown = (bigShot || (sniper && bomber) ? tune.snipeLife : sniper ? tune.sniperLife : heavy ? HEAVY_LIFE : truckGun ? RIG.gunLife : sledGun ? SLED.gunLife : copGun ? COP.gunLife : bomber ? tune.bellyLife : gatling ? STEALTH.gunLife : pistol ? (mesh.userData.life as number) + 0.02 : tune.minigunLife) - f.life;
        if (mesh.userData.hot) {
          // Coming at you: a line of fire along its path, not a block of its own. And it cracks past your ear if it only just misses.
          mesh.visible = false;
          mesh.userData.shot = f;
          mesh.userData.flown = Math.hypot(f.vx, f.vy, f.vz) * flown;
          incoming.add(camera.position, tall, f.x, f.y, f.z, f.vx, f.vy, f.vz, mesh.userData.flown, settings.calm ? 0.6 : 1);
          const [hx, hy, hz] = [f.x - meP.x, f.y - meP.y - 0.9, f.z - meP.z];
          if (!mesh.userData.gone && hx * f.vx + hy * f.vy + hz * f.vz > 0) {
            mesh.userData.gone = true;
            const miss = Math.hypot(hx, hy, hz);
            if (miss < INCOMING.miss) sfx.zip(panTo(f.x, f.z), 1 - 0.6 * (miss / INCOMING.miss));
          }
          continue;
        }
        const shell = bigShot || (sniper && bomber);
        mesh.scale.z = Math.max(0.3, Math.min(bigShot ? 13 : sniper ? 9 : heavy ? 2.2 : gatling || truckGun || sledGun ? 2.6 : copGun ? 2.2 : pistol ? 1.9 : 6, Math.hypot(f.vx, f.vy, f.vz) * Math.min(heavy ? 0.05 : bigShot ? 0.16 : 0.1, flown)));
        // A side gun's shell is a burning thing you can follow all the way down: never less than a few pixels across.
        if (shell) {
          const wide = bigShot ? 1.7 : 1.15;
          mesh.userData.wide = wide * missileGrow(mesh.position.distanceTo(camera.position), camera.fov, viewRect.height, wide * 0.7, bigShot ? 13 : 9, 3);
          // Your own leaves from right at your eye down the sights: it comes up to its size as it draws away.
          const near = f.owner === meId && inBomberScope() ? Math.min(1, mesh.position.distanceTo(camera.position) / 14) : 1;
          mesh.scale.x = mesh.scale.y = mesh.userData.wide * (0.25 + 0.75 * near);
        }
        // Someone else's, going by close to the lens, is drawn thinner, so it's a streak and not a slab over the picture.
        if (f.owner !== meId) mesh.scale.x = mesh.scale.y = (mesh.userData.wide ??= mesh.scale.x) * slimShot(camera.position, f.x, f.y, f.z, f.vx, f.vy, f.vz, mesh.scale.z);
        // Your own are thinner too with a rival diving on you, so theirs are the ones you see.
        else if (bomber && !shell) mesh.scale.x = mesh.scale.y = 1 - 0.6 * dogCam.braced;
        // Your own, down the scope: its tail stops short of the lens rather than filling the view.
        if (bomber && scopeK > 0.3 && f.owner === meId) {
          mesh.scale.z = Math.max(0.3, Math.min(mesh.scale.z, mesh.position.distanceTo(camera.position) - 7));
        }
        if (shell) {
          // Smoke lit by its own fire rolls off it all the way, and embers: thicker behind the one long one.
          // (Thin behind your own down the sights: it hangs right over what you're aiming at.)
          const thin = f.owner === meId && inBomberScope() ? 0.45 : 1;
          mesh.userData.owed = fx.trail(f.x, f.y, f.z, f.vx, f.vy, f.vz, dt, bigShot ? "#ff7a4a" : "#ffb070", (bigShot ? 0.8 : 0.45) * thin, mesh.userData.owed ?? 0);
          // (Nor embers by your own eye, where each is a block across the view.)
          if (thin === 1 && Math.random() < (bigShot ? 0.9 : 0.4)) fx.burst(f.x, f.y, f.z, SHELL_EMBERS, 1, bigShot ? 2.2 : 1.4, 5, bigShot ? 0.18 : 0.12);
        } else if (bomber && !sniper) {
          if (Math.random() < 0.06) fx.burst(f.x, f.y, f.z, SMOKE, 1, 0.3, 0.4, 0.12);
        } else if (sniper) {
          if (Math.random() < 0.5) fx.burst(f.x, f.y, f.z, SMOKE, 1, 0.4, 0.5, 0.18);
        } else if (heavy) {
          if (Math.random() < 0.25) fx.burst(f.x, f.y, f.z, SMOKE, 1, 0.3, 0.6, 0.14);
        } else if (gatling) {
          if (Math.random() < 0.05) fx.burst(f.x, f.y, f.z, SHELL_EMBERS, 1, 1, 3, 0.1);
        } else if (Math.random() < 0.12) fx.burst(f.x, f.y, f.z, CONFETTI, 1, 1, 3, 0.16);
      }
      continue;
    }
    if (f.confetti) {
      // Confetti tumbles as it flies.
      if (f.owner !== meId) mesh.scale.setScalar(slimShot(camera.position, f.x, f.y, f.z, f.vx, f.vy, f.vz, 0));
      mesh.rotation.x += dt * 17;
      mesh.rotation.z += dt * 11;
      if (Math.random() < 0.5) fx.burst(f.x, f.y, f.z, CONFETTI, 1, 1.2, 3, 0.2);
      continue;
    }
    mesh.rotation.y = Math.atan2(f.vx, f.vz);
    mesh.rotation.x += dt * 12;
    if (Math.random() < 0.5) {
      fx.burst(f.x, f.y + 0.2, f.z, f.healCluster ? ["#4bf2a7", "#fff8c4"] : grenade ? (f.skidding ? FUSE_SPARKS : SMOKE) : ["#ffd166", "#ff9f1c"], 1, 1.5, 2, 0.14);
    }
  }
  if (shookOff && !staged) hud.call("MISSILE SHAKEN!", "#7fd8ff");
  // Fuse countdowns over grenades rolling on the ground.
  fuseList.length = 0;
  if (!staged && phase === "play") {
    for (const f of match.fires) {
      if (f.style !== "grenade" || !f.skidding || fuseList.length >= 12) continue;
      const dist = Math.hypot(f.x - camera.position.x, f.z - camera.position.z);
      if (dist > 45) continue;
      popAt.set(f.x, f.y + 0.55 - dip(f.x - camera.position.x, f.z - camera.position.z), f.z).project(camera);
      if (popAt.z > 1 || Math.abs(popAt.x) > 1.1 || Math.abs(popAt.y) > 1.1) continue;
      fuseList.push({
        x: viewRect.left + (popAt.x * 0.5 + 0.5) * viewRect.width,
        y: viewRect.top + (-popAt.y * 0.5 + 0.5) * viewRect.height,
        left: f.life,
        near: Math.max(0, Math.min(1, 1 - (dist - 6) / 30)),
      });
    }
  }
  hud.fuses(fuseList);
  for (const [id, mesh] of fireMeshes) {
    if (!alive.has(id)) {
      const shot = mesh.userData.shot as (typeof match.fires)[number] | undefined;
      if (shot && !staged) incoming.land(shot.x, shot.y, shot.z, shot.vx, shot.vy, shot.vz, mesh.userData.flown);
      scene.remove(mesh);
      fireMeshes.delete(id);
      missileRigs.delete(id);
      if (dynamiteIds.delete(id)) world.dynamite(mesh.position.x, mesh.position.z, id);
    }
  }
  incoming.fade(camera.position, tall, dt, settings.calm ? 0.6 : 1);
  incoming.show();
}

/** Scratch for trailTips(). */
const tipAt = new Float32Array(6);
const tipV = new THREE.Vector3();
const tipRot = new THREE.Euler();

/**
 * A plane-like flyer's wingtips trail white up high, and not lower down (see contrail.ts). Its tips follow the body's
 * bank, rolls and loops, so a barrel roll leaves a spiral.
 */
function trailTips(v: PlayerView, p: Match["players"][number], at: { x: number; y: number; z: number; h: number }, full: boolean, dt: number): void {
  const f = contrails.flight(p.id, at.y, at.h, dt);
  const tip = WINGTIPS[lookOf(p.def)];
  if (!tip) return;
  stepSky(f, at.y, surfaceHeight(at.x, at.z), p.out <= 0 && !p.onSurface, dt);
  // Cloaked, a Stealth Eagle's would give it away: only its own side sees them then, fainter, like the rest of it.
  const veil = 1 - (v.veiled ?? 0) * (p.team === myTeam() ? 0.5 : 1);
  const strength = contrailStrength(f) * (settings.calm ? 0.7 : 1) * veil;
  const body = v.rig.body;
  // A crowd stand-in far off isn't posed: level wings.
  if (full) tipRot.copy(body.rotation);
  else tipRot.set(0, 0, v.bank);
  const sinH = Math.sin(at.h);
  const cosH = Math.cos(at.h);
  for (let s = 0; s < 2; s++) {
    tipV.set(s === 0 ? tip[0] : -tip[0], tip[1], tip[2]);
    if (full) flexTip(v, tipV);
    tipV.applyEuler(tipRot);
    const lx = tipV.x + (full ? body.position.x : 0);
    const ly = tipV.y + (full ? body.position.y : 0);
    const lz = tipV.z + (full ? body.position.z : 0);
    tipAt[s * 3] = at.x + lx * cosH + lz * sinH;
    tipAt[s * 3 + 1] = at.y + ly;
    tipAt[s * 3 + 2] = at.z - lx * sinH + lz * cosH;
  }
  contrails.feed(p.id, tipAt, strength, v.me ? OWN : Math.hypot(at.x - camera.position.x, at.z - camera.position.z));
}

/** Moves a spot at one of a Stealth Eagle's wingtips, in its body's space, with the way that tip is bent and tipped. */
function flexTip(v: PlayerView, at: THREE.Vector3): void {
  if (!v.flex) return;
  const w = v.rig.wings[at.x < 0 ? 0 : 1];
  at.sub(w.position).applyEuler(w.rotation).add(w.position);
}

/**
 * The air this frame: wingtip trails age and turn to the camera, and while you dive the wind rushes past (streaks,
 * a roar, the view stretching a little). Up high at speed a softer wind hums.
 */
function airFx(dt: number, me: Match["players"][number]): void {
  const lit = 0.42 + 0.58 * world.sunPower;
  contrails.tint.setRGB(lit, lit, Math.min(1, lit * 1.04));
  // Smoke is darker stuff than a contrail's ice: at night it dims further, to a soft haze.
  const dim = 0.25 + 0.75 * world.sunPower;
  exhaust.tint.setRGB(dim, dim, Math.min(1, dim * 1.05));
  rush.tint.setRGB(lit, lit, Math.min(1, lit * 1.04));
  // (Shorter still with one diving on you: they'd hang in knots all over the picture.)
  contrails.update(dt, camera, Math.max(dogCam.chase, dogCam.rush, 1.45 * dogCam.braced));
  tearBy(dt, me);
  const f = contrails.peek(me.id);
  const flying = phase === "play" && !hud.paused && !photo && flies(me.def) && me.out <= 0 && !me.onSurface && !!f;
  let dive = 0;
  let wind = 0;
  if (flying && f) {
    const at = drawn(me);
    const speed = Math.abs(me.speed) / me.def.airSpeed;
    // Pulled along on a rival's tail it streaks past too, if not so thickly, and with one diving on you.
    dive = Math.max(diveRush(f.vy, speed), 0.55 * dogCam.chase * smooth(1, 1.3, speed), 0.7 * dogCam.braced);
    const height = at.y - surfaceHeight(at.x, at.z);
    wind = Math.max(dive, 0.16 * smooth(8, 14, height) * speed);
    const fwd = me.speed;
    rush.update(dt, camera, dive, Math.sin(at.h) * fwd, f.vy, Math.cos(at.h) * fwd, settings.calm || settings.reduceMotion);
  } else {
    // Driving flat out, the air streaks past too, fainter; Turbo brings it on full.
    const run = phase === "play" && !hud.paused && !photo && me.out <= 0 && me.stun <= 0;
    const at = drawn(me);
    const fast = run ? groundRush(me.speed, me.medium === "water" ? me.def.waterSpeed : me.def.landSpeed, me.turboT > 0) : 0;
    // The ground close by rushes past too. Not with Reduce motion, and half as strong with Calm effects.
    const ground = run && me.onSurface && me.medium !== "water" && !settings.reduceMotion && me.speed > 0 ? groundStreak(me.speed, me.def.landSpeed, me.turboT > 0) : 0;
    driveGlow.rushGround(at.x, at.z, Math.sin(at.h) * me.speed, Math.cos(at.h) * me.speed, ground * (settings.calm ? 0.5 : 1), surfaceHeight);
    rush.update(dt, camera, Math.min(1, fast * (1 + surge.x)), Math.sin(at.h) * me.speed, 0, Math.cos(at.h) * me.speed, settings.calm || settings.reduceMotion);
  }
  setRushWind(wind);
}

/** Whether something at x, z is to your left (below 0) or right (above 0) in the picture, for where its sound comes from. */
function panTo(x: number, z: number): number {
  const dx = x - camera.position.x;
  const dz = z - camera.position.z;
  const e = camera.matrixWorld.elements;
  return (dx * e[0] + dz * e[2]) / (Math.hypot(dx, dz) || 1);
}

/** A rival flyer tearing by the lens: the howl of it, and the view is knocked off them, less with Calm effects and not at all with Reduce motion. */
function tearBy(dt: number, me: Match["players"][number]): void {
  const up = phase === "play" && !photo && flies(me.def) && me.out <= 0 && !me.onSurface;
  for (const o of match.players) {
    if (o.team === me.team || !flies(o.def)) continue;
    if (!up || o.out > 0 || o.onSurface || cloaked(o)) {
      flyBys.forget(o.id);
      continue;
    }
    const at = drawn(o);
    const dx = at.x - camera.position.x;
    const dy = at.y + 0.9 - camera.position.y;
    const dz = at.z - camera.position.z;
    const gap = Math.hypot(dx, dy, dz) || 1;
    const hard = flyBys.see(o.id, gap, dt);
    if (hard <= 0) continue;
    sfx.flyBy(panTo(at.x, at.z), hard);
    if (settings.reduceMotion) continue;
    const calm = settings.calm ? 0.5 : 1;
    shake = Math.max(shake, 0.5 * hard * calm);
    const push = (-2.4 * hard * calm * settings.shake) / gap;
    kick.push(dx * push, dy * push, dz * push, 1);
  }
}

/** Scratch for wheelSpray(). */
const throwV = { x: 0, y: 0, z: 0 };
const sprayColor = new THREE.Color();
const groundColor = new THREE.Color();
const WAKE_COLOR = new THREE.Color("#eaf9fb");

/**
 * What a wheeled ride's tires throw up and leave behind (see spray.ts): dirt
 * clods, mud, sand or snow puffs off each wheel, thrown back off the tread and
 * out away from a turn, and short tracks pressed into soft ground. Fewer bits
 * farther from the camera, on Low graphics and with Calm effects.
 */
function wheelSpray(v: PlayerView, p: Match["players"][number], at: { x: number; y: number; z: number; h: number }, dist: number, dt: number): void {
  const r = v.rig;
  const speed = p.speed;
  const moving = Math.abs(speed);
  const lifted = !p.onSurface || p.y - surfaceHeight(at.x, at.z) > 0.5;
  if (lifted || moving < 1.2) {
    if (lifted) v.treads.fill(NaN);
    return;
  }
  const sinH = Math.sin(at.h);
  const cosH = Math.cos(at.h);
  const back = speed >= 0 ? -1 : 1;
  const wet = match.weather.rain > 0.15 && match.world.liquid !== "lava";
  // Thinner far off, and as the effect pool fills up in a crowd.
  const amount = fx.amount * Math.max(0, 1 - dist / 45) * Math.max(0, 1 - fx.load * 0.8);
  const marks = dist < 40;
  // Dry ground (and snow, as powder) also comes up as soft dust off the back wheels: a haze driving along, billowing as you pull away or
  // throw it into a turn (see wheelDust). The bits thrown with it thin out, so it reads as dust rather than confetti.
  const dusty = wheelDust(moving, v.accel, v.turn);
  const heat = p.out > 0 ? 0 : trailHeat(speed, p.medium === "water" ? p.def.waterSpeed : p.def.landSpeed, v.turn, p.turboT > 0);
  const turbo = p.turboT > 0 && p.out <= 0;
  const sparks = sparkRate(heat, turbo, v.turn) * fx.amount * Math.max(0, 1 - dist / 40);
  let tail = 0;
  const haze = dusty * fx.amount * Math.max(0, 1 - dist / 45) * Math.max(0, 1 - dustPuffs.load);
  for (let i = 0; i < r.wheels.length; i++) {
    const w = r.wheels[i];
    const stood = homeOf(w);
    const lx = stood.x;
    const lz = stood.z;
    const rad = (w.userData.radius as number | undefined) ?? 0.3;
    const wx = at.x + lx * cosH + lz * sinH;
    const wz = at.z - lx * sinH + lz * cosH;
    const water = isWater(wx, wz);
    const kind = water ? (match.world.liquid === "lava" ? "lava" : "water") : world.surface(wx, wz, groundColor);
    const style = sprayStyle(kind, wet);
    const gy = surfaceHeight(wx, wz);
    if (lz * back > 0) {
      driveTrails.feed(p.id * 16 + i, wx, gy + 0.09, wz, heat, TRAIL_COLORS[p.team]);
      tail = Math.min(tail, lz - rad - 0.35);
      if (!water && Math.random() < sparks * dt) {
        // Thrown back and out, away from the way it's turning.
        const out = -Math.sign(v.turn) * (1.5 + Math.random() * 3);
        driveGlow.spark(wx, gy + 0.1, wz, -sinH * (2 + Math.random() * 4) + p.sx * 0.45 + cosH * out, 1.8 + Math.random() * 3, -cosH * (2 + Math.random() * 3) + p.sz * 0.45 - sinH * out);
      }
    }
    // What it rolls through sticks to the tire (or washes off in water).
    if (v.coat) v.coat.step(style, sprayColor.setHex(style.color).lerp(groundColor, water ? 0 : style.ground), moving, dt / r.wheels.length);
    // Tracks: a strip from the last mark to here every meter or so.
    const k = i * 3;
    if (marks && style.track !== null) {
      if (Number.isNaN(v.treads[k])) {
        v.treads[k] = wx;
        v.treads[k + 1] = gy;
        v.treads[k + 2] = wz;
      } else {
        const dx = wx - v.treads[k];
        const dz = wz - v.treads[k + 2];
        const d2 = dx * dx + dz * dz;
        if (d2 > 1.1 * 1.1) {
          if (d2 < 16) tracks.stamp(v.treads[k], v.treads[k + 1], v.treads[k + 2], wx, gy, wz, (w.userData.tread as number | undefined) ?? 0.25, style.track);
          v.treads[k] = wx;
          v.treads[k + 1] = gy;
          v.treads[k + 2] = wz;
        }
      }
    } else v.treads[k] = NaN;
    if (style.rate <= 0) continue;
    const share = wheelThrow(throwV, lx, lz, at.h, speed, v.turn, v.accel, style.lift);
    const dry = !water && style.rate > 0 && (!wet || kind === Surface.Snow);
    if (dry && lz * back > 0 && Math.random() < haze * 45 * dt) {
      puffColor.setHex(style.color).lerp(groundColor, style.ground * 0.6).lerp(DUST_PALE, 0.45);
      dustPuffs.add(wx + back * sinH * rad, gy + 0.12, wz + back * cosH * rad, throwV.x * 0.15 + p.sx * 0.35, 0.5 + Math.random() * 0.5, throwV.z * 0.15 + p.sz * 0.35, 0.7, 1.5 + dusty * 1.6, 0.7 + Math.random() * 0.4, 0.5 + 0.4 * dusty, puffColor);
    }
    const want = style.rate * (moving / 10) * share * amount * dt * (dry ? 0.12 : 1);
    let n = Math.floor(want) + (Math.random() < want % 1 ? 1 : 0);
    // Off the back of the tire (the front when reversing), a little above the ground.
    const ox = wx + back * sinH * rad * 0.8;
    const oz = wz + back * cosH * rad * 0.8;
    const size = style.size * (0.7 + rad * 0.8);
    for (; n > 0; n--) {
      if (water) sprayColor.copy(WAKE_COLOR);
      else sprayColor.setHex(style.color).lerp(groundColor, style.ground);
      sprayColor.multiplyScalar(0.88 + Math.random() * 0.24);
      fx.spray(ox, gy + rad * 0.35, oz, throwV.x, throwV.y, throwV.z, 0.8 + moving * 0.05, sprayColor, size, style.gravity, style.drag, style.life, water ? gy - 0.4 : gy + size * 0.3);
    }
  }
  if (turbo && tail < 0 && dist < 60 && speed > 0) {
    // Two flames out of the back, bursting out as Turbo catches.
    const burst = 1 + 0.9 * Math.min(1, Math.max(0, 1 - (tune.turboTime - p.turboT) / 0.45));
    for (const sx of [-0.3, 0.3]) driveGlow.flame(at.x + sinH * tail + cosH * sx, at.y + 0.78, at.z + cosH * tail - sinH * sx, -sinH, -cosH, 1.15 * burst, TRAIL_COLORS[p.team], burst);
  }
  if (v.coat && r.root.visible) v.coat.paint();
}

/** A set-down helicopter's rotor idles at this share of its flying power. */
const HELI_IDLE = 0.3;
const approach = (from: number, to: number, step: number) => (from < to ? Math.min(to, from + step) : Math.max(to, from - step));

/** Downwash reaches the ground from this high (m over it); nearer, it blasts harder and wider. */
const WASH_REACH = 10;
/** The scorch of blown ground under a helicopter is stamped each time it moves this far (m). */
const WASH_STEP = 0.7;

/**
 * A helicopter's rotor downwash on the ground under it: a ring of dust (sand, snow, spray off water) blown out
 * from the spot below it, wider and thicker the lower it flies and dying away as it climbs, and a trail of blown
 * ground pressed along exactly where it has flown low, from liftoff to touchdown, fading back as the tracks do.
 * Fewer bits farther from the camera, on Low graphics and with Calm effects.
 */
function rotorWash(v: PlayerView, p: Match["players"][number], at: { x: number; y: number; z: number; h: number }, dist: number, dt: number): void {
  const water = isWater(at.x, at.z);
  const gy = water ? SEA_Y : surfaceHeight(at.x, at.z);
  const over = at.y - gy;
  // 1 at the lowest a flyer cruises, 0 at the wash's reach, a little more still coming in to land; all of it scaled
  // by how hard the rotor is turning (an idling rotor on the ground barely stirs the dust).
  const s = Math.max(0, Math.min(1.25, (WASH_REACH - over) / (WASH_REACH - tune.flyHeight))) * (v.rotorPow ?? 1);
  const touchdown = p.onSurface && !v.washLanded;
  v.washLanded = p.onSurface;
  if (s <= 0.02) {
    v.treads.fill(NaN);
    v.wakeAt?.fill(NaN);
    return;
  }
  const wet = match.weather.rain > 0.15 && match.world.liquid !== "lava";
  const kind = water ? (match.world.liquid === "lava" ? "lava" : "water") : world.surface(at.x, at.z, groundColor);
  const style = sprayStyle(kind, wet);
  // The blown circle: about 1.5 m across high up, near 9 m right down low, wider still landing and lifting off.
  const radius = 0.8 + 3.6 * s * s;
  // The blown circle itself, tilted to the slope, its streaks wheeling round with the rotor.
  if (!water || match.world.liquid !== "lava") {
    if (water) washColor.copy(WAKE_COLOR);
    // Fine dust is paler than the ground it blows off, and shows by that in the sun; the shader lights it with the
    // scene, so at night it is only as pale as moonlight makes it.
    else washColor.setHex(style.rate > 0 ? style.color : 0xc9c2b4).lerp(groundColor, style.ground * 0.6).lerp(DUST_PALE, 0.5);
    washNormal.set(surfaceHeight(at.x - 1, at.z) - surfaceHeight(at.x + 1, at.z), 2, surfaceHeight(at.x, at.z - 1) - surfaceHeight(at.x, at.z + 1));
    if (water) washNormal.set(0, 1, 0);
    washNormal.normalize();
    v.washSpin = ((v.washSpin ?? 0) + dt * (3 + 5 * s)) % SPIN_WRAP;
    dustRings.add(at.x, gy, at.z, washNormal, radius * 1.25, s, v.washSpin, washColor);
    if (kind === Surface.Grass) {
      // The grass under it pressed flat and shining in bands that roll outward, a little wider than the dust.
      grassSheen.set(match.world.palette.grassLow).lerp(WHITE_SRGB, 0.3);
      dustRings.add(at.x, gy, at.z, washNormal, radius * 1.45, Math.min(1, s) * 0.9, v.washSpin, grassSheen, RingKind.Grass);
    }
    if (water) {
      // Ripples running out over the sea round the spray, and a wake behind it as it moves.
      dustRings.add(at.x, gy, at.z, washNormal, radius * 1.6, Math.min(1, s) * 0.85, v.washSpin, WAKE_COLOR, RingKind.Water);
      waterWake(v, at.x, at.z, radius * 0.9, Math.min(1, s) * Math.min(1, Math.hypot(p.sx, p.sz) / 3));
    }
  }
  if (!water || match.world.liquid === "lava") v.wakeAt?.fill(NaN);
  // The trail of blown ground: a strip as wide as the circle's middle, stronger the lower it flies.
  if (dist < 40 && style.track !== null) {
    if (Number.isNaN(v.treads[0])) {
      v.treads[0] = at.x;
      v.treads[1] = gy;
      v.treads[2] = at.z;
    } else {
      const dx = at.x - v.treads[0];
      const dz = at.z - v.treads[2];
      const d2 = dx * dx + dz * dz;
      if (d2 > WASH_STEP * WASH_STEP) {
        if (d2 < 16) {
          // Toward the ground's own color as it climbs, so the trail thins out where it rose away.
          sprayColor.setHex(style.track, THREE.LinearSRGBColorSpace).lerp(WHITE_LINEAR, 1 - s * 0.85);
          tracks.stamp(v.treads[0], v.treads[1], v.treads[2], at.x, gy, at.z, radius * 0.9, sprayColor.getHex(THREE.LinearSRGBColorSpace), washNormal);
        }
        v.treads[0] = at.x;
        v.treads[1] = gy;
        v.treads[2] = at.z;
      }
    }
  } else v.treads[0] = NaN;
  const lava = water && match.world.liquid === "lava";
  // Soft clouds of dust (spray over water) rolling out from under it, swelling and thinning as they go: thick off sand,
  // dirt and snow, light off rock and planks, thinner in the rain.
  const dusty = water ? 0.8 : Math.max(0.25, Math.min(1.2, style.rate / 7)) * (wet ? 0.6 : 1);
  const cloud = fx.amount * Math.max(0, 1 - dist / 60) * Math.max(0, 1 - dustPuffs.load * 0.7);
  const wantPuffs = (6 + 12 * s) * Math.min(1, s) * dusty * cloud * dt;
  let m = lava ? 0 : Math.floor(wantPuffs) + (Math.random() < wantPuffs % 1 ? 1 : 0);
  // Touching down, the last of the blast throws a ring of dust out round its skids.
  if (touchdown && !water) m += Math.round(10 * cloud * Math.min(1, dusty + 0.3));
  for (; m > 0; m--) {
    const a = Math.random() * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const r0 = radius * (0.3 + Math.random() * 0.35);
    const out = (1.5 + 4 * s) * (0.7 + Math.random() * 0.6);
    puffColor.copy(washColor).multiplyScalar(0.92 + Math.random() * 0.16);
    const grow = 1.6 + 2.2 * s * (0.7 + Math.random() * 0.6);
    dustPuffs.add(at.x + ca * r0, gy + 0.1, at.z + sa * r0, ca * out + p.sx * 0.3, 0.3 + Math.random() * 0.6 * s, sa * out + p.sz * 0.3, 0.6 + 0.6 * s, grow, 1.1 + Math.random() * 0.8, 0.75 * Math.min(1, 0.4 + 0.6 * s), puffColor);
  }
  if (style.rate <= 0 && !water) return;
  // Grit blown out along the ground in every direction from under it: a few bits, the clouds carry the dust.
  const amount = fx.amount * Math.max(0, 1 - dist / 45) * Math.max(0, 1 - fx.load * 0.8);
  const want = (water ? 24 : 10 + style.rate * 1.6) * s * amount * dt;
  let n = Math.floor(want) + (Math.random() < want % 1 ? 1 : 0);
  // Touching down, the last of the blast throws a handful out round its skids.
  if (touchdown && !water) n += Math.round(14 * amount);
  const size = (water ? 0.18 : Math.max(0.12, style.size)) * (0.8 + s * 0.5);
  for (; n > 0; n--) {
    const a = Math.random() * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    // Starts part way out and races outward, slowing in the air, so the dust piles up round the circle's edge.
    const r0 = radius * (0.25 + Math.random() * 0.35);
    const out = (3 + 7 * s) * (0.7 + Math.random() * 0.5);
    if (water) sprayColor.copy(WAKE_COLOR);
    else sprayColor.setHex(style.color).lerp(groundColor, style.ground).lerp(WHITE_SRGB, 0.1);
    // Lit like the ground it came off (the bits are drawn without the scene's lights).
    sprayColor.multiply(dustLight).multiplyScalar(0.9 + Math.random() * 0.2);
    fx.spray(at.x + ca * r0, gy + 0.12, at.z + sa * r0, ca * out + p.sx * 0.3, 0.6 + Math.random() * 1.2 * s, sa * out + p.sz * 0.3, 0.5, sprayColor, size, water ? 6 : 3, 2.2, water ? 0.55 : 0.7 + s * 0.3, gy - 0.4);
  }
}
/** A plane's jet wash reaches the water from this high (m over it): at its lowest cruise it is in full. */
const JET_REACH = 7;
/** A wake is laid in pieces this far apart (m). */
const WAKE_STEP = 1.2;

/** Lay the wake behind a flyer low over water: a piece from its last mark to (x, z) once it has moved far enough. */
function waterWake(v: PlayerView, x: number, z: number, width: number, strength: number, fan = false): void {
  // The last mark: x, z, when (the wake's clock), how strong, and how far along the wake (for its streaks).
  const w = (v.wakeAt ??= new Float32Array(5).fill(NaN));
  if (Number.isNaN(w[0])) {
    // A new wake starts its streaks anywhere in the pattern, so no two look alike.
    if (strength > 0.02) w.set([x, z, wakes.time, strength, Math.random() * WAKE_WRAP]);
    return;
  }
  const dx = x - w[0];
  const dz = z - w[1];
  const d2 = dx * dx + dz * dz;
  if (d2 < WAKE_STEP * WAKE_STEP) return;
  // A jump (respawn, a long frame) starts a new streak instead of drawing one across the sea.
  if (d2 >= 36 || strength <= 0.02) {
    w.fill(NaN);
    if (strength > 0.02) w.set([x, z, wakes.time, strength, Math.random() * WAKE_WRAP]);
    return;
  }
  const along = wakes.stamp(w[0], w[1], w[2], w[3], x, z, SEA_Y, width, strength, w[4], fan);
  w.set([x, z, wakes.time, strength, along]);
}

/** A rider moving through the water leaves a wake behind it: wider and whiter the faster it goes, none at a crawl. */
function swimWake(v: PlayerView, p: Match["players"][number], at: { x: number; z: number; h: number }): void {
  const pace = Math.min(1, Math.abs(p.speed) / Math.max(1, p.def.waterSpeed));
  const s = Math.max(0, (pace - 0.25) / 0.75);
  waterWake(v, at.x - Math.sin(at.h) * 0.6, at.z - Math.cos(at.h) * 0.6, 4 + 14 * s, s, true);
}

/**
 * The Dash Panther's motorcycle hovering: a rippling patch of blown water under it, a curtain of fine spray thrown out
 * from under both wheels, and droplets fanning out behind as it gets going.
 */
function hoverWash(v: PlayerView, p: Match["players"][number], at: { x: number; y: number; z: number; h: number }, dist: number, dt: number): void {
  if (at.y - SEA_Y > 1.2) return;
  const pace = Math.min(1, Math.abs(p.speed) / p.def.waterSpeed);
  const sinH = Math.sin(at.h);
  const cosH = Math.cos(at.h);
  v.washSpin = ((v.washSpin ?? 0) + dt * (4 + 5 * pace)) % SPIN_WRAP;
  dustRings.add(at.x, SEA_Y, at.z, UP, 1.7 + 0.5 * pace, 0.6 + 0.25 * pace, v.washSpin, WAKE_COLOR, RingKind.Water, at.h, 1 + 0.55 * pace);
  const cloud = fx.amount * Math.max(0, 1 - dist / 50) * Math.max(0, 1 - dustPuffs.load * 0.7);
  const wantMist = (7 + 15 * pace) * cloud * dt;
  for (let n = Math.floor(wantMist) + (Math.random() < wantMist % 1 ? 1 : 0); n > 0; n--) {
    const [side, wheel] = [Math.random() < 0.5 ? -1 : 1, Math.random() < 0.5 ? BIKE.front : BIKE.rear];
    const out = (1.8 + 1.6 * pace) * (0.8 + Math.random() * 0.5) * side;
    puffColor.copy(WAKE_COLOR).multiplyScalar(0.95 + Math.random() * 0.1);
    dustPuffs.add(at.x + sinH * wheel + cosH * side * 0.5, SEA_Y + 0.08, at.z + cosH * wheel - sinH * side * 0.5, p.sx * 0.3 + cosH * out, 0.5 + Math.random() * 0.6, p.sz * 0.3 - sinH * out, 0.4, 1.1 + 0.9 * pace, 0.7 + Math.random() * 0.4, 0.42, puffColor);
  }
  const amount = fx.amount * Math.max(0, 1 - dist / 45) * Math.max(0, 1 - fx.load * 0.8);
  const want = (6 + 34 * pace) * amount * dt;
  for (let n = Math.floor(want) + (Math.random() < want % 1 ? 1 : 0); n > 0; n--) {
    const side = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.5);
    const out = (1.4 + 2.2 * pace) * side;
    sprayColor.copy(WAKE_COLOR).multiply(dustLight).multiplyScalar(0.9 + Math.random() * 0.2);
    fx.spray(at.x - sinH * 1.1 + cosH * side * 0.55, SEA_Y + 0.1, at.z - cosH * 1.1 - sinH * side * 0.55, p.sx * 0.4 + cosH * out, 1.6 + 2.6 * pace * Math.random(), p.sz * 0.4 - sinH * out, 0.5, sprayColor, 0.17, 6, 1.6, 0.6, SEA_Y - 0.4);
  }
}

/**
 * A plane's jet wash on the sea as it skims low: a frothy, rippling patch blown out behind it, a long streaky wake of
 * churned white water along its path, a stream of mist hanging over it, two plumes of spray thrown out to the sides
 * and droplets kicked up behind. All of it stronger the lower and faster it
 * flies, gone by JET_REACH up. Fewer bits farther from the camera, on Low graphics and with Calm effects.
 */
function jetWash(v: PlayerView, p: Match["players"][number], at: { x: number; y: number; z: number; h: number }, dist: number, dt: number): void {
  if (match.world.liquid === "lava" || p.onSurface || !isWater(at.x, at.z)) {
    v.wakeAt?.fill(NaN);
    return;
  }
  const over = at.y - SEA_Y;
  const pace = Math.min(1, Math.abs(p.speed) / p.def.airSpeed);
  const s = Math.max(0, Math.min(1, (JET_REACH - over) / (JET_REACH - tune.flyHeight))) * (0.35 + 0.65 * pace);
  if (s <= 0.03) {
    v.wakeAt?.fill(NaN);
    return;
  }
  const sinH = Math.sin(at.h);
  const cosH = Math.cos(at.h);
  // The blown patch sits just behind it, longer the faster it goes, its ripples rolling out.
  const radius = 1 + 2.2 * s;
  v.washSpin = ((v.washSpin ?? 0) + dt * (3 + 5 * s)) % SPIN_WRAP;
  dustRings.add(at.x - sinH * radius * 0.2, SEA_Y, at.z - cosH * radius * 0.2, UP, radius, s * 0.9, v.washSpin, WAKE_COLOR, RingKind.Water, at.h, 1 + 0.8 * pace);
  waterWake(v, at.x - sinH * 0.5, at.z - cosH * 0.5, 1.4 + 3 * s, s);
  const cloud = fx.amount * Math.max(0, 1 - dist / 60) * Math.max(0, 1 - dustPuffs.load * 0.7);
  // A stream of mist left hanging over the wake: soft clouds laid behind it that barely move, swelling and slowly
  // rising as it flies on, so they string out into a misty trail.
  const wantMist = (10 + 16 * s) * s * cloud * dt;
  let m = Math.floor(wantMist) + (Math.random() < wantMist % 1 ? 1 : 0);
  for (; m > 0; m--) {
    const back = 0.5 + Math.random() * 2;
    const side = (Math.random() - 0.5) * radius;
    puffColor.copy(WAKE_COLOR).multiplyScalar(0.94 + Math.random() * 0.12);
    dustPuffs.add(at.x - sinH * back + cosH * side, SEA_Y + 0.05, at.z - cosH * back - sinH * side, p.sx * 0.2 + cosH * side * 0.6, 0.25 + Math.random() * 0.35, p.sz * 0.2 - sinH * side * 0.6, 0.8, 2.2 + 2.6 * s, 1.8 + Math.random(), 0.42 * s, puffColor);
  }
  // Two plumes of spray thrown out to either side and streaming away behind it, like a speedboat's.
  const wantPlume = (6 + 8 * s) * s * pace * cloud * dt;
  let q = Math.floor(wantPlume) + (Math.random() < wantPlume % 1 ? 1 : 0);
  for (; q > 0; q--) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const out = (2 + 2 * s) * (0.8 + Math.random() * 0.4) * side;
    const r0 = radius * 0.5 * side;
    puffColor.copy(WAKE_COLOR).multiplyScalar(0.96 + Math.random() * 0.08);
    dustPuffs.add(at.x - sinH * 0.8 + cosH * r0, SEA_Y + 0.1, at.z - cosH * 0.8 - sinH * r0, p.sx * 0.3 + cosH * out, 1.2 + s * Math.random(), p.sz * 0.3 - sinH * out, 0.5, 1.6 + 1.4 * s, 1 + Math.random() * 0.5, 0.55 * s, puffColor);
  }
  // Droplets kicked up behind and out to the sides.
  const amount = fx.amount * Math.max(0, 1 - dist / 45) * Math.max(0, 1 - fx.load * 0.8);
  const want = 36 * s * pace * amount * dt;
  let n = Math.floor(want) + (Math.random() < want % 1 ? 1 : 0);
  for (; n > 0; n--) {
    // Mostly out along the two plumes.
    const side = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.5);
    const out = (1.2 + 2 * s) * side;
    sprayColor.copy(WAKE_COLOR).multiply(dustLight).multiplyScalar(0.9 + Math.random() * 0.2);
    fx.spray(at.x - sinH * 1.2 + cosH * side * 0.6, SEA_Y + 0.1, at.z - cosH * 1.2 - sinH * side * 0.6, p.sx * 0.45 + cosH * out, 2.5 + 3.5 * s * Math.random(), p.sz * 0.45 - sinH * out, 0.5, sprayColor, 0.16 + 0.1 * s, 6, 1.6, 0.7, SEA_Y - 0.4);
  }
}

const WHITE_LINEAR = new THREE.Color().setHex(0xffffff, THREE.LinearSRGBColorSpace);
const washColor = new THREE.Color();
const puffColor = new THREE.Color();
const grassSheen = new THREE.Color();
const washNormal = new THREE.Vector3();
const WHITE_SRGB = new THREE.Color(0xffffff);
/** The pale tan fine dust turns toward, whatever it blew off. */
const DUST_PALE = new THREE.Color(0xeee2c8);

/** Track centers' distance from the middle (m) on the Dozer Mammoth. */
const TRACK_HALF = 0.8;
/** How far the blade's arms swing up (radians) with the wall up. */
const BLADE_LIFT = -0.06;
/** Yellow paint, steel and dark bits: what comes off a blade. */
const BLADE_BITS = ["#f2b42c", "#c9ced8", "#5a5370", "#ffffff"];
/** The dozer whose raised blade you're in cover behind, or -1; and when you last heard a hit on it, or on yours, called out. */
let inCoverOf = -1;
let blockCalledAt = -9;

/**
 * Something stops on a Mammoth's raised blade: the spot it hit flares on the wall itself and the wall is knocked back
 * (see bladeface.ts), with sparks off it and a clang, bigger the more it cost. Whoever it was for hears that it was
 * blocked: the driver, you in cover behind it or sliding in, and the one who fired.
 */
function bladeBlocked(e: Extract<SimEvent, { kind: "block" }>, pan: number, near: number, silent: boolean): void {
  const w = match.players[e.player];
  const v = views[e.player];
  const mineId = myId();
  const cost = e.dmg ?? 0;
  const power = cost <= 0 ? 0 : Math.min(1, 0.3 + cost * 0.35);
  if (near > 0.01) sfx.clang(pan, near, power);
  const [ahead, side] = wallLocal(w, e.x, e.z);
  // Sliding in, it's out on the rider that the hit lands, and the wall takes it.
  const away = Math.abs(ahead) > 0.8;
  if (v?.rig.blade) {
    v.bladeFace ??= new BladeFace();
    if (!v.bladeFace.mesh.parent) v.rig.blade.add(v.bladeFace.mesh);
    v.bladeFace.hit(away ? Math.max(-3, Math.min(3, side)) : side, away ? 1.1 : e.y - w.y - 0.62, power);
    v.bladeLeft = Math.max(0, (v.bladeLeft ?? tune.bladeHp) - cost);
    v.bladeMend = tune.bladeRegen;
  }
  const fx0 = Math.sin(w.heading);
  const fz0 = Math.cos(w.heading);
  if (power > 0) {
    fx.hit(e.x, e.y, e.z, fx0, fz0, "#ffd166", power > 0.85);
    fx.burst(e.x + fx0 * 0.15, e.y, e.z + fz0 * 0.15, BLADE_BITS, power > 0.85 ? 12 : 7, 5, 9, 0.13);
  } else fx.burst(e.x + fx0 * 0.15, e.y, e.z + fz0 * 0.15, ["#ffffff", "#ffd166"], 3, 5, 9, 0.1);
  if (silent) return;
  // One call at a time under a stream of small rounds.
  const since = match.time - blockCalledAt;
  const quiet = since >= 0 && since < (power > 0 ? 0.35 : 1.2);
  if (e.player === mineId || e.target === mineId || inCoverOf === e.player) {
    if (!quiet) {
      hud.call("BLOCKED!", "#7fd8ff");
      blockCalledAt = match.time;
    }
    if (power > 0) buzz(e.player === mineId || e.target === mineId ? 18 : 10);
    if (e.player === mineId && power > 0) shake = Math.max(shake, 0.05 + 0.1 * power);
  } else if (e.by === mineId && !quiet) {
    floatAt(e.x, e.y + 0.7, e.z, "BLOCKED", "#bfe9ff", "hit");
    blockCalledAt = match.time;
  }
}
/** The bash: how long the blade's ram takes (sim sets bashT to this), and how far it punches out (m). */
const BASH_TIME = 0.35;
const BASH_REACH = 0.6;

/**
 * A tank's or a bulldozer's two tracks roll, each at its own speed: the outside one runs faster through a turn, and they
 * run opposite ways spinning on the spot.
 */
function rollTracks(v: PlayerView, p: Match["players"][number], dt: number): void {
  // The turn adds to one side and takes from the other (left is +x, heading up is a left turn).
  const swing = Math.max(-4, Math.min(4, v.turn)) * TRACK_HALF;
  v.treadL = ((v.treadL ?? 0) + (p.speed - swing) * dt) % 1000;
  v.treadR = ((v.treadR ?? 0) + (p.speed + swing) * dt) % 1000;
  for (const g of v.rig.treads ?? []) rollTrack(g, g.userData.side === 1 ? v.treadL : v.treadR);
}

const motion: Motion = { speed: 0, turn: 0, y: 0, vy: 0, slope: 0, ground: true, turbo: false, limp: false };
/** Its wheels, axles or tracks stay on the ground under a body that's leaning, `up` off them. Only worth it up close. */
function holdWheels(v: PlayerView, up: number): void {
  const { rig: r, ride } = v;
  if (!ride || !r.root.visible) return;
  const pitch = ride.pitch.x;
  const roll = ride.roll.x;
  if (r.axles) {
    // The trailer doesn't nod with the cab: it stays level behind it, on its own wheels, carried by the hitch.
    const tow = r.semi?.trailer;
    if (tow) tow.rotation.x = -pitch;
    for (const a of r.axles) {
      if (a.parent === tow) plant(a, 0, roll, up - tow!.position.z * Math.sin(pitch), 0);
      else plant(a, pitch, roll, up, 0);
    }
  } else if (r.treads) {
    for (const g of r.treads) {
      plant(g, pitch, roll, up, 0);
      g.rotation.x = -pitch;
    }
  } else for (const w of r.wheels) plant(w, pitch, roll, up, homeOf(w).z > 0 ? ride.steer : 0);
}

const LEVEL: Readonly<Footing> = { pitch: 0, roll: 0, lift: 0 };
const lieTo: Footing = { ...LEVEL };
/**
 * A ride on wheels or tracks lies on the slope it's on, and settles onto each new one as it drives over it. What poses
 * itself (the motorcycle, the snowmobile, the Big Rig and its trailer) is left to it.
 */
function lieOnGround(v: PlayerView, p: Match["players"][number], dt: number): void {
  const r = v.rig;
  if (!r.wheels.length || r.moto || r.sled || r.semi || r.style === "fly") return;
  const on = p.onSurface && p.medium !== "water" && !v.tip && phase === "play" && !staged;
  const at = r.root.position;
  v.lie ??= { ...LEVEL };
  // (The patrol truck's wheels are further apart than most.)
  settle(v.lie, on ? footing(surfaceHeight, at.x, at.z, r.root.rotation.y, r.patrol ? PATROL.wheel[2] : 0.9, 0.8, lieTo) : LEVEL, 1 - Math.exp(-dt * 12));
  r.body.rotation.x += v.lie.pitch;
  r.body.rotation.z += v.lie.roll;
  r.body.position.y += v.lie.lift;
}

/**
 * The Dozer Mammoth's bulldozer comes alive: each track's cleats crawl round its belt, the blade grows into a
 * wide wall as BLADE is held (a panel up out of its top edge, then wings out to the sides) and folds away again, the bash
 * rams the blade out and back with the whole dozer lurching into it, and the engine shakes it a little at idle.
 * A heavy machine, it barely leans into its turns.
 */
function dozer(v: PlayerView, p: Match["players"][number], t: number, dt: number): void {
  const r = v.rig;
  rollTracks(v, p, dt);
  // Shield: up quick with a little overshoot as it locks, down a touch slower.
  const want = p.bladeOn && p.out <= 0 ? 1 : 0;
  spr.x = v.bladeK ?? 0;
  spr.v = v.bladeV ?? 0;
  springTo(spr, want, dt, want ? 260 : 140, want ? 0.45 : 0.8);
  v.bladeK = Math.max(-0.05, Math.min(1.12, spr.x));
  v.bladeV = spr.v;
  const k = v.bladeK;
  // The bash: the blade slams out fast, holds a beat at full reach and draws back.
  const u = p.bashT > 0 ? 1 - Math.min(1, p.bashT / BASH_TIME) : 1;
  const ram = u < 0.3 ? 1 - (1 - u / 0.3) ** 3 : u < 0.5 ? 1 : 1 - smooth(0.5, 1, u);
  const face = v.bladeFace;
  if (r.blade) {
    // Its arms keep the blade level over the ground while the body rocks behind it.
    r.blade.rotation.x = BLADE_LIFT * Math.max(0, k) - ram * 0.12 - (v.ride ? v.ride.pitch.x : 0);
    r.blade.rotation.z = v.ride ? -v.ride.roll.x : 0;
    // Hits knock the wall back, and round on its arms when they're out toward one end.
    r.blade.rotation.y = face ? face.twist : 0;
    r.blade.position.z = 0.3 + ram * BASH_REACH + (face ? face.push : 0);
  }
  // The wall: the center panel slides up out of the blade first, then the wings telescope out sideways and up.
  const up = Math.max(0, k);
  if (r.bladeTop) {
    r.bladeTop.visible = up > 0.01;
    r.bladeTop.scale.y = Math.max(0.01, Math.min(1.04, up / 0.6));
  }
  const out = Math.max(0, Math.min(1.06, (up - 0.25) / 0.75));
  for (const w of r.bladeWings ?? []) {
    w.visible = out > 0.01;
    w.scale.set(Math.max(0.01, out), Math.max(0.01, 0.3 + 0.7 * Math.min(1, up / 0.8)), 1);
  }
  // Its marks, and the bar for what it can still take.
  if (up > 0.3 && !v.bladeFace && r.blade) {
    v.bladeFace = new BladeFace();
    r.blade.add(v.bladeFace.mesh);
  }
  if ((v.bladeMend ?? 0) > 0) {
    v.bladeMend! -= dt;
    if (v.bladeMend! <= 0) {
      v.bladeLeft = tune.bladeHp;
      v.bladeFace?.clear();
    }
  }
  if (v.bladeFace) {
    const hearts = net?.role === "guest" && p.id !== myId() ? (v.bladeLeft ?? tune.bladeHp) : p.bladeHp;
    const lit = Math.max(0.12, Math.min(1, (dustLight.r + dustLight.g + dustLight.b) / 3));
    v.bladeFace.update(dt, Math.min(1, up), out, Math.max(0, Math.min(1, hearts / tune.bladeHp)), tune.bladeHp, lit);
  }
  // The whole dozer lurches into the ram, nose down.
  r.body.rotation.x += ram * 0.1;
  r.body.position.z = ram * 0.22 + (v.bladeFace ? v.bladeFace.push * 0.35 : 0);
  // Heavy: a third of the lean into turns, and an engine's shiver when it idles (more with the blade working).
  r.body.rotation.z *= 0.35;
  const idle = 1 - Math.min(1, Math.abs(p.speed) / 3);
  r.body.position.y += Math.sin(t * 47 + p.id) * 0.008 * (idle + k * 0.5);
}

/** The Mech Frog's barrier round it while its shield's up: it springs open, flashes white at a hit and glows amber on its last. */
function guardDome(v: PlayerView, p: Match["players"][number], show: boolean, dt: number, mineId: number): void {
  if (!v.dome) {
    v.dome = new THREE.Mesh(guardGeo, guardMat);
    v.dome.renderOrder = 6;
    v.domeUp = { x: 0, v: 0 };
    scene.add(v.dome);
  }
  const up = v.domeUp!;
  if (p.guardOn && up.x < 0.02 && up.v <= 0) {
    const near = p.id === mineId ? 1 : Math.max(0, 1 - Math.hypot(p.x - camera.position.x, p.z - camera.position.z) / 45);
    if (near > 0.01) sfx.guard(0, near);
  }
  springTo(up, p.guardOn && p.out <= 0 ? 1 : 0, dt, p.guardOn ? 320 : 420, p.guardOn ? 0.5 : 1);
  v.domeHit = Math.max(0, (v.domeHit ?? 0) - dt * 5);
  v.domeHurt = Math.max(0, (v.domeHurt ?? 0) - dt);
  v.dome.visible = show && up.x > 0.03;
  if (!v.dome.visible) return;
  const at = drawn(p);
  v.dome.material = v.domeHit > 0.35 ? guardHitMat : v.domeHurt > 0 ? guardLowMat : guardMat;
  v.dome.position.set(at.x, at.y + 1.05, at.z);
  v.dome.rotation.y = at.h;
  v.dome.scale.setScalar(Math.max(0.03, up.x) * (1 + v.domeHit * 0.07));
}

/** The Mech Frog's joints: its weight, stride, swings and charge, and folding between its two forms (see mechpose.ts). */
function mechFrog(v: PlayerView, p: Match["players"][number], t: number, dt: number): void {
  const mech = (v.mech ??= { body: new MechBody(), pose: { ...MECH_STILL } });
  const pose = mech.body.step({ turn: v.turn, speed: p.speed, accel: v.accel, vy: p.vy, ground: p.onSurface, frog: p.leaping && p.out <= 0, guard: p.guardOn && p.out <= 0 }, dt, mech.pose);
  if (v.slash) v.slash.t += dt;
  // A hit that makes it flinch breaks off the spin.
  if (v.slash?.n === 2 && (p.stun > 0 || p.leaping) && v.slash.t < SMASH_LOOK * SMASH_AT) v.slash = undefined;
  const spin = v.slash?.n === 2;
  const slash = v.slash && !spin && v.slash.t < SLASH_TIME ? v.slash.t / SLASH_TIME : -1;
  if (v.bashAt !== undefined && (v.bashAt += dt) >= BASH_LOOK) v.bashAt = undefined;
  pose.slash = slash;
  pose.side = v.slash?.n === 1 ? -1 : 1;
  pose.smash = v.slash && spin && v.slash.t < SMASH_LOOK ? v.slash.t / SMASH_LOOK : -1;
  pose.bash = v.bashAt === undefined ? -1 : v.bashAt / BASH_LOOK;
  pose.t = t + p.id;
  pose.robot = v.party ? partyAt.robot : undefined;
  // It's steel: its knees and chest take the landings and the leans, so its body squashes and tips far less than a toy's.
  const b = v.rig.body;
  b.scale.set(1 + (b.scale.x - 1) * 0.25, 1 + (b.scale.y - 1) * 0.25, 1 + (b.scale.z - 1) * 0.25);
  if (p.stun <= 0) b.rotation.x *= 0.35;
  mechPose(v.rig, pose);
  // Up off its feet and once round, then down.
  const { up, spin: round } = smashPath(pose.smash);
  b.position.y += up;
  b.rotation.y += round;
  // The blade's streak, sweeping round with it.
  const whirl = pose.smash > 0.1 && pose.smash < SMASH_AT;
  const on = (whirl || (slash > 0.2 && slash < 0.85)) && !p.leaping;
  if (on && !v.swoosh) {
    v.swoosh = new THREE.Mesh(swooshGeo, swooshMat);
    v.swoosh.position.y = 1.35;
    v.swoosh.renderOrder = 7;
    v.rig.root.add(v.swoosh);
  }
  if (!v.swoosh) return;
  v.swoosh.visible = on;
  if (!on || !v.slash) return;
  // (In the spin it goes round with the body, up where the blade is.)
  v.swoosh.position.y = whirl ? 1.9 + up : 1.35;
  v.swoosh.rotation.y = whirl ? round : pose.side * (-1.15 + 2.3 * Math.min(1, (slash - 0.2) / 0.4));
  const fade = whirl ? 0.7 : 1 - Math.max(0, (slash - 0.6) / 0.25);
  v.swoosh.scale.set(pose.side * (0.75 + 0.25 * fade), 1, 0.75 + 0.25 * fade);
}

/**
 * The Dash Panther on its motorcycle: which pistols are out and where they point, how it leans out to shoot, the bomb
 * held out at whoever it's beside, and its wheels folding flat over water (see motopose.ts).
 */
function motorcycle(v: PlayerView, p: Match["players"][number], t: number, dt: number): void {
  const body = (v.moto ??= new MotoBody());
  const up = p.out <= 0;
  // Over water, and on through a hop off it, till it comes down on land. (Lava it only ever falls in.)
  if (p.medium === "water") v.hovering = match.world.liquid !== "lava" && up;
  else if (p.medium === "land" && p.onSurface) v.hovering = false;
  const hover = !!v.hovering;
  if (hover !== body.hover) {
    body.hover = hover;
    const near = distanceGain(Math.hypot(p.x - camera.position.x, p.z - camera.position.z));
    if (phase === "play" && near > 0.05) sfx.hoverFold(hover, 0, v.me ? 1 : near);
  }
  const foe = p.lockTarget >= 0 && p.lockHoldT > 0 ? match.players[p.lockTarget] : undefined;
  body.step({
    heading: p.heading,
    speed: p.speed,
    dual: phase === "play" && up && dualWielding(p),
    reloadT: p.reloadT,
    reload: MOTO.reload,
    hover,
    bomb: foe && foe.out <= 0 ? Math.atan2(foe.x - p.x, foe.z - p.z) : null,
    bombed: Math.min(1, p.lockT / MOTO.stickTime),
    limp: !up || p.stun > 0,
    t,
  }, dt);
  body.cheer = v.party ? partyAt.arms : 0;
  body.twirl = partyAt.twirl;
  motoPose(v.rig, body, p.heading, t);
  // Folded flat, the wheels whirl like fans, moving or not.
  if (body.fold.x > 0.05) for (const w of v.rig.wheels) w.rotation.x += body.fold.x * 16 * dt;
}

/** The Sled Penguin on its snowmobile: tucked down or sat up swaying, its guns out of the hood or in it (see sledpose.ts). */
function snowmobile(v: PlayerView, p: Match["players"][number], turn: number, t: number, dt: number): void {
  const body = (v.sled ??= new SledBody());
  const up = p.out <= 0;
  v.gunsT = Math.max(0, (v.gunsT ?? 0) - dt);
  const guns = up && (v.gunsT > 0 || p.gunsT > 0);
  if (guns !== !!v.gunsOut) {
    v.gunsOut = guns;
    const near = distanceGain(Math.hypot(p.x - camera.position.x, p.z - camera.position.z));
    if (phase === "play" && up && near > 0.03) sfx.sledGuns(guns, 0, v.me ? 1 : near);
  }
  const on = v.party ? partyAt : null;
  body.leap = on ? on.leap : 0;
  body.whirl = on ? on.whirl : 0;
  body.arms = on ? on.flippers : 0;
  body.clap = on ? on.clap : 0;
  body.joy = on ? on.grin : 0;
  body.step({
    heading: p.heading,
    speed: p.speed,
    turn: on ? 0 : turn,
    hunch: !on && phase === "play" && hunched(p) && Math.abs(p.speed) > 3,
    guns,
    air: !p.onSurface,
    busy: guns || (v.peace ?? 9) < 2.5 || p.carrying >= 0,
    limp: !up || p.stun > 0,
    music: music.beat,
  }, dt);
  sledPose(v.rig, body, t);
  // Too hot, the guns steam.
  if (p.overheat > 0 && up && Math.random() < dt * 14) {
    const side = Math.random() < 0.5 ? -SLED.gunSide : SLED.gunSide;
    const [s, c] = [Math.sin(p.heading), Math.cos(p.heading)];
    exhaust.puff(p.x + s * SLED.gunAhead + c * side, p.y + SLED.gunUp + 0.1, p.z + c * SLED.gunAhead - s * side, 0, 1.2, 0, 0.1);
  }
}

/** The Patrol Python and its truck: lights, guns and grapple, and who the python has its eye on (see patrolpose.ts). */
function patrolling(v: PlayerView, p: Match["players"][number], turn: number, t: number, dt: number): void {
  const body = (v.patrol ??= new PatrolBody());
  const up = p.out <= 0;
  const on = v.party ? partyAt : null;
  body.tall = on ? on.tall : 0;
  body.charm = on ? on.charm : 0;
  body.capUp = on ? on.capUp : 0;
  body.capTurn = on ? on.capTurn : 0;
  body.beacon = on ? on.beacon : 0;
  // Whoever it has, is locking on to or is chasing. (Another phone isn't told who a hidden one is scanning.)
  let after = p.hookOn >= 0 ? match.players[p.hookOn] : p.lockTarget >= 0 && p.lockTarget < match.players.length ? match.players[p.lockTarget] : undefined;
  if (!after && up && p.pursuit && phase === "play") {
    let best = 22;
    for (const o of match.players) {
      if (o.team === p.team || o.out > 0 || veiledFromYou(o)) continue;
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      if (d < best && Math.abs(wrapAngle(Math.atan2(o.x - p.x, o.z - p.z) - p.heading)) < 1.7) [best, after] = [d, o];
    }
  }
  body.step({
    speed: p.speed,
    turn: on ? 0 : turn,
    pursuit: p.pursuit,
    reach: up && p.pursuit && (p.hookOn >= 0 || (p.lockHoldT > 0 && p.specialCd <= 0)),
    holding: p.hookOn >= 0,
    cruise: p.cruiseOn,
    hidden: camouflaged(p),
    look: after ? wrapAngle(Math.atan2(after.x - p.x, after.z - p.z) - p.heading) : null,
    limp: !up || p.stun > 0 || p.spunT > 0,
    air: !p.onSurface,
  }, dt, settings.calm || settings.reduceMotion);
  patrolPose(v.rig, body, t, settings.calm || settings.reduceMotion);
}

/** What a mark adds to a rider's paint. */
const MARK_RED = new THREE.Color("#ff1f33");

/** A rival your team's Patrol Python has marked glows red from nose to tail till the mark runs out. Their own team sees nothing of it. */
function markedRed(v: PlayerView, p: Match["players"][number], t: number, dt: number): void {
  const on = p.markT > 0 && p.out <= 0 && p.team !== myTeam() && !staged;
  if (!on && !v.markK) return;
  const k = (v.markK = Math.max(0, Math.min(1, (v.markK ?? 0) + (on ? dt * 5 : -dt * 4))));
  // (Frost has the paint while it lasts.)
  if (v.frost) return;
  const paint = (v.frostPaint ??= new Map(v.mats.filter((m): m is THREE.MeshToonMaterial => m instanceof THREE.MeshToonMaterial).map((m) => [m, m.emissive.clone()])));
  if (k <= 0) {
    paint.forEach((was, mat) => mat.emissive.copy(was));
    v.frostPaint = undefined;
    v.markK = undefined;
    return;
  }
  const beat = 0.72 + 0.28 * Math.sin(t * 7);
  paint.forEach((was, mat) => {
    const add = (0.95 * k * beat) / Math.max(0.02, mat.emissiveIntensity);
    mat.emissive.setRGB(was.r + MARK_RED.r * add, was.g + MARK_RED.g * add, was.b + MARK_RED.b * add, THREE.LinearSRGBColorSpace);
  });
}

const laneList: LaneSpot[] = [];
const stripList: StripSpot[] = [];
const strapList: StrapSpot[] = [];
const markList: MarkSpot[] = [];
const scanList: LockSpot[] = [];
const beaconList: BeaconSpot[] = [];

/** What the Patrol Pythons are up to, where it is this frame, and what you're to see of it. */
function patrolFrame(t: number, dt: number): void {
  for (const list of [laneList, stripList, strapList, markList, scanList, beaconList]) list.length = 0;
  if (!staged && (phase === "play" || phase === "title")) {
    const mt = myTeam();
    const mineId = myId();
    for (const s of match.spikes) {
      if (Math.hypot(s.x - camera.position.x, s.z - camera.position.z) < 110) stripList.push({ id: s.id, x: s.x, y: s.y, z: s.z, yaw: s.yaw, color: TEAMS[visTeam(s.team)].color, left: s.until - match.time });
    }
    for (const p of match.players) {
      if (p.out > 0) continue;
      const v = views[p.id];
      if (!v) continue;
      if (isPatrol(p)) {
        if (streaming(p) && Math.hypot(p.x - camera.position.x, p.z - camera.position.z) < 120) {
          const at = drawn(p);
          laneList.push({ x: at.x, z: at.z, h: at.h, color: TEAMS[visTeam(p.team)].light, ours: p.team === mt });
        }
        const roof = v.rig.patrol;
        if (roof && v.patrol?.lit && v.shown && Math.hypot(p.x - camera.position.x, p.z - camera.position.z) < 90) {
          const at = drawn(p);
          beaconList.push({ x: at.x, z: at.z, h: at.h, f: v.patrol.flash, red: roof.red.getWorldPosition(new THREE.Vector3()), blue: roof.blue.getWorldPosition(new THREE.Vector3()) });
        }
        const o = p.lockTarget >= 0 && p.team === mt ? match.players[p.lockTarget] : undefined;
        const scans = camouflaged(p);
        // (Your own grapple's sights are the game's usual ones: see showLock.)
        if (o && o.out <= 0 && p.lockT > 0 && (scans || (p.pursuit && p.id !== mineId))) {
          const tall = views[o.id]?.rig.size.y ?? 2;
          const bar = v.rig.body.localToWorld(new THREE.Vector3(PATROL.bar[0], PATROL.bar[1] + 0.1, PATROL.bar[2] + 0.1));
          const at = drawn(o);
          scanList.push({ x: at.x, y: at.y + tall * 0.5, z: at.z, size: Math.max(2, tall * 1.15), k: Math.min(1, p.lockT / (scans ? COP.scanTime : COP.grabLock)), grapple: !scans, from: scans ? bar : undefined });
        }
      }
      if (p.markT > 0 && p.team !== mt && !veiledFromYou(p)) {
        const at = drawn(p);
        markList.push({ x: at.x, y: at.y + v.rig.size.y, z: at.z, wide: Math.max(1.5, v.rig.size.z * 0.62), left: p.markT });
      }
      const car = held(p) ? views[p.hookBy] : undefined;
      const frame = car?.rig.patrol?.grab;
      if (!frame || !v.shown) continue;
      frame.updateWorldMatrix(true, false);
      const from = frame.localToWorld(new THREE.Vector3(0, 0, PATROL.reach));
      // The nearest of their wheels; or, with none, the back of them.
      let to: THREE.Vector3 | undefined;
      let size = 0.42;
      let best = Infinity;
      for (const w of v.rig.wheels) {
        const at = w.getWorldPosition(new THREE.Vector3());
        const d = at.distanceToSquared(from);
        if (d < best) [best, to, size] = [d, at, ((w.userData.radius as number) ?? 0.4) + 0.05];
      }
      if (!to) to = v.rig.body.localToWorld(new THREE.Vector3(0, v.rig.size.y * 0.3, -v.rig.size.z * 0.36));
      strapList.push({ from, to, r: Math.max(0.24, size), h: v.rig.root.rotation.y, age: v.hookedT ?? 1 });
    }
  }
  patrolFx.update(laneList, stripList, strapList, markList, scanList, beaconList, surfaceHeight, camera, t, dt);
}

/** Snow thrown up and out of a bursting snowball at (x, y, z). */
function snowBurst(x: number, y: number, z: number, k: number): void {
  fx.burst(x, y + 0.3, z, SNOW_BITS, Math.round(26 * k), 8, 15, 0.26);
  const R = SLED.iceRadius;
  for (let i = 0; i < 18 * k; i++) {
    const a = (i / 18 / k) * Math.PI * 2;
    puffColor.set(i % 3 ? "#ffffff" : "#d6f2ff").multiply(snowPuff);
    dustPuffs.add(x + Math.cos(a) * 0.7, y + 0.2, z + Math.sin(a) * 0.7, Math.cos(a) * R * 1.5, 0.9, Math.sin(a) * R * 1.5, 0.8, 2.1, 0.75, 0.75, puffColor);
    snowFx.loose(x, y + 0.5, z, Math.cos(a) * R, 3 + Math.random() * 4, Math.sin(a) * R, 0.4, 1.5);
  }
}

/**
 * The snow a snowmobile throws up: a strip of it laid on the ground behind and powder off the track, whatever it rides
 * over; and tucked down at a run, a rooster tail with snowflakes streaming out of the back of it.
 */
function sledSnow(v: PlayerView, p: Match["players"][number], at: { x: number; y: number; z: number; h: number }, dist: number, brokenDown: boolean, dt: number): void {
  const pace = Math.min(1.3, Math.abs(p.speed) / p.def.landSpeed);
  const wet = p.medium === "water";
  if (brokenDown || p.out > 0 || dist > 70 || pace < 0.15 || !p.onSurface || (wet && match.world.liquid === "lava")) {
    v.snowAt = undefined;
    return;
  }
  const flat = hunched(p);
  const [s, c] = [Math.sin(at.h), Math.cos(at.h)];
  const [bx, bz] = [at.x - s * 1.55, at.z - c * 1.55];
  const by = surfaceHeight(bx, bz);
  // The strip: on the ground only (snow doesn't lie on water).
  if (!wet && flat) {
    const was = v.snowAt;
    const far = was ? Math.hypot(bx - was[0], bz - was[2]) : 0;
    if (!was || far > 4) v.snowAt = [bx, by, bz];
    else if (far > 0.8) {
      snowFx.lay(was[0], was[1], was[2], bx, by, bz, STRIP_WIDE);
      v.snowAt = [bx, by, bz];
    }
  } else v.snowAt = undefined;
  const near = fx.amount * Math.max(0, 1 - dist / 70);
  const some = (rate: number) => {
    const want = rate * near * dt;
    return Math.floor(want) + (Math.random() < want % 1 ? 1 : 0);
  };
  // Powder off the track.
  for (let n = some((flat ? 34 : 9) * pace * (1 - dustPuffs.load * 0.7)); n > 0; n--) {
    const side = (Math.random() - 0.5) * 0.9;
    puffColor.copy(snowPuff).multiplyScalar(0.94 + Math.random() * 0.06);
    dustPuffs.add(bx + c * side, by + 0.18, bz - s * side, p.sx * 0.35 + c * side * 2.4, 0.9 + Math.random() * (flat ? 1.7 : 0.8), p.sz * 0.35 - s * side * 2.4, 0.45, flat ? 1.9 : 1.2, 0.6 + Math.random() * 0.45, flat ? 0.72 : 0.5, puffColor);
  }
  if (!flat) return;
  // A rooster tail of clumps, and snowflakes streaming out behind.
  for (let n = some(64 * pace * (1 - fx.load * 0.8)); n > 0; n--) {
    const side = (Math.random() - 0.5) * 0.7;
    sprayColor.copy(snowLight).multiplyScalar(0.92 + Math.random() * 0.08);
    fx.spray(bx + c * side, by + 0.25, bz - s * side, p.sx * 0.22 + c * side * 3, 3.4 + Math.random() * 2.6, p.sz * 0.22 - s * side * 3, 0.7, sprayColor, 0.095, 11, 0.9, 0.7, by - 0.2);
  }
  for (let n = some(26 * pace); n > 0; n--) {
    const side = (Math.random() - 0.5) * 1.5;
    snowFx.loose(bx + c * side * 0.5, by + 0.5 + Math.random() * 1.1, bz - s * side * 0.5, p.sx * 0.3 + c * side * 1.8, 1.4 + Math.random() * 2.2, p.sz * 0.3 - s * side * 1.8, 0.31, 1.25);
  }
}

/** What frost adds to a rider's paint. */
const FROST_PALE = new THREE.Color("#9fd8ff");

/** Somebody on their own team's ice, or off it with its speed on them, sheds glints; a rival frosted by a snowflake is crusted in ice. */
function frosted(v: PlayerView, p: Match["players"][number], t: number, dt: number): void {
  v.rushT = p.out > 0 ? 0 : Math.max(0, (v.rushT ?? 0) - dt, p.rushT);
  v.chillT = p.out > 0 ? 0 : Math.max(0, (v.chillT ?? 0) - dt, p.chillT);
  if (v.rushT > 0 && Math.abs(p.speed) > 3) {
    if (Math.random() < dt * 26) fx.burst(p.x - Math.sin(p.heading) * 0.8, p.y + 0.35, p.z - Math.cos(p.heading) * 0.8, ICE_BITS, 1, 1.6, 2, 0.16);
    if (Math.random() < dt * 7) snowFx.loose(p.x, p.y + 0.6 + Math.random(), p.z, p.sx * 0.4, 1, p.sz * 0.4, 0.26, 0.8);
  }
  const cold = v.chillT > 0;
  if (!cold && !v.frost) return;
  if (!v.frost) {
    v.frost = snowFx.frost(v.rig.size);
    v.frost.userData.k = 0;
    v.rig.body.add(v.frost);
  }
  const f = v.frost;
  const k = (f.userData.k = Math.max(0, Math.min(1, (f.userData.k as number) + (cold ? dt * 7 : -dt * 3))));
  if (k <= 0) {
    f.removeFromParent();
    v.frost = undefined;
    v.frostPaint?.forEach((was, mat) => mat.emissive.copy(was));
    v.frostPaint = undefined;
    return;
  }
  const paint = (v.frostPaint ??= new Map(v.mats.filter((m): m is THREE.MeshToonMaterial => m instanceof THREE.MeshToonMaterial).map((m) => [m, m.emissive.clone()])));
  paint.forEach((was, mat) => {
    const add = (0.24 * k) / Math.max(0.02, mat.emissiveIntensity);
    mat.emissive.setRGB(was.r + FROST_PALE.r * snowLight.r * add, was.g + FROST_PALE.g * snowLight.g * add, was.b + FROST_PALE.b * snowLight.b * add, THREE.LinearSRGBColorSpace);
  });
  f.scale.y = Math.max(0.01, (f.userData.full as number) * k * (1 + 0.04 * Math.sin(t * 23)));
  if (Math.random() < dt * 16 * k) snowFx.loose(p.x + (Math.random() - 0.5) * 1.4, p.y + 0.6 + Math.random() * 1.2, p.z + (Math.random() - 0.5) * 1.4, p.sx * 0.3, 0.6, p.sz * 0.3, 0.24, 0.8);
  if (Math.random() < dt * 9 * k) {
    puffColor.set("#d6f2ff").multiply(snowPuff);
    dustPuffs.add(p.x, p.y + 0.5, p.z, p.sx * 0.3 + (Math.random() - 0.5) * 2, 0.5, p.sz * 0.3 + (Math.random() - 0.5) * 2, 0.5, 1.3, 0.7, 0.45, puffColor);
  }
}

/** The ice and the snowflakes on the ground, where they are this frame. */
function snowFrame(t: number, dt: number): void {
  iceList.length = flakeList.length = 0;
  if (!staged) {
    const mt = myTeam();
    for (const c of match.ices) {
      if (Math.hypot(c.x - camera.position.x, c.z - camera.position.z) < 110) iceList.push({ id: c.id, x: c.x, z: c.z, left: c.until - match.time, color: TEAMS[visTeam(c.team)].color });
    }
    for (const f of match.flakes) flakeList.push({ id: f.id, x: f.x, y: surfaceHeight(f.x, f.z), z: f.z, left: f.until - match.time, heals: f.team === mt });
  }
  snowFx.update(iceList, flakeList, surfaceHeight, SEA_Y, camera.position, t, dt);
}

/** A sticky bomb riding on somebody: on their back where they (and whoever put it there) can see it, blinking faster and faster. */
function stuckBomb(v: PlayerView, p: Match["players"][number], show: boolean, dt: number): void {
  if (net?.role === "guest" && p.stickyT > 0) p.stickyT = Math.max(0, p.stickyT - dt);
  if (p.stickyT <= 0 || p.out > 0 || !show) {
    if (v.stuck) v.stuck.visible = false;
    return;
  }
  if (!v.stuck) {
    const by = match.players[p.stickyBy];
    v.stuck = prepareAnimal("panther", TEAMS[visTeam(by ? by.team : ((1 - p.team) as 0 | 1))].color).moto!.bomb.clone(true);
    // On its back; on the war semi, on the tail of the trailer (between that and the cab nobody would see it).
    const trailer = v.rig.semi?.trailer;
    if (trailer) v.stuck.position.set(0, 1.32, -2.02);
    else v.stuck.position.set(0, p.def.ship ? 2.6 : Math.min(1.5, v.rig.size.y * 0.52), p.def.ship ? -1.2 : -Math.min(0.85, v.rig.size.z * 0.42));
    v.stuck.rotation.set(-0.5, Math.PI, 0);
    (trailer ?? v.rig.body).add(v.stuck);
  }
  const k = 1 - p.stickyT / MOTO.stickFuse;
  v.stuckBlink = (v.stuckBlink ?? 0) - dt;
  if (v.stuckBlink <= 0) {
    v.stuckBlink = 0.15 - 0.09 * k;
    const at = drawn(p);
    fx.burst(at.x, at.y + 1.3, at.z, ["#ff3b3b", "#ffd166"], 1, 1.5, 4, 0.16);
  }
  v.stuck.visible = true;
  v.stuck.scale.setScalar(1.6 + k * 0.4 + Math.max(0, Math.sin(k * k * 45)) * 0.25);
}

/**
 * The Dozer Mammoth's exhaust: little grey puffs out of its stack while it drives, thicker as it pulls away or pushes
 * with the blade up, left hanging behind it to rise and thin out (see exhaust.ts). None while it sits still.
 */
function dozerSmoke(v: PlayerView, p: Match["players"][number], at: { x: number; y: number; z: number; h: number }, dist: number, dt: number): void {
  const r = v.rig;
  const pipe = r.exhaust;
  if (!pipe) return;
  const moving = Math.min(1, Math.abs(p.speed) / 9);
  if (moving < 0.08) {
    v.smoke = 0;
    return;
  }
  const work = Math.min(1, Math.max(0, v.accel) / 8 + (p.bladeOn ? 0.35 : 0));
  // Puffs a second: a steady chug, more when working; fewer far off.
  const rate = (5 + 7 * moving + 8 * work) * Math.max(0.25, 1 - dist / 60);
  v.smoke = (v.smoke ?? 0) + rate * dt;
  if (v.smoke < 1) return;
  const sinH = Math.sin(at.h);
  const cosH = Math.cos(at.h);
  const lx = pipe.position.x;
  const lz = pipe.position.z + r.body.position.z;
  const x = at.x + lx * cosH + lz * sinH;
  const z = at.z - lx * sinH + lz * cosH;
  const y = at.y + pipe.position.y * r.body.scale.y + r.body.position.y;
  // It leaves the pipe upward and a little back, and keeps a share of the dozer's way so it doesn't snap behind.
  const keep = p.speed * 0.35;
  while (v.smoke >= 1) {
    v.smoke -= 1;
    exhaust.puff(x, y, z, sinH * keep + (Math.random() - 0.5) * 0.4, 1.4 + Math.random() * 0.6 + work * 0.6, cosH * keep + (Math.random() - 0.5) * 0.4, 0.3 * moving + 0.7 * work);
  }
}

/** Scratch spring for animate(). */
const spr: Spring = { x: 0, v: 0 };
/** Scratch point a shot is turned to face. */
const lookAhead = new THREE.Vector3();

/** Where the celebration of whoever is being posed has everything. */
const partyAt = partyPose();
/** Whether it's celebrating now (and not only waiting to). */
const partying = (v: PlayerView): boolean => !!v.party && v.party.t >= 0;
/** Whether its celebration has its burners lit now (the Jet Raven stands on them). */
function partyBurns(v: PlayerView): boolean {
  return !!v.party && poseOf(v.party, burnAt).burn > 0.4;
}
const burnAt = partyPose();
/** Move `v`'s celebration on, if it has one, and work out its pose into partyAt. Everything it moved last frame is put back first. */
function party(v: PlayerView, p: Player, dt: number): void {
  const r = v.rig;
  if (v.moved) {
    r.body.position.x = r.body.position.z = 0;
    if (r.head.userData.home) r.head.position.copy(r.head.userData.home as THREE.Vector3);
    if (v.badge) v.badge.position.y = BADGE_UP;
    v.moved = false;
  }
  v.peace = (v.peace ?? 9) + dt;
  const on = v.party;
  if (!on) return;
  const began = on.t;
  // To begin, it wants room as well as peace; under way, only a fight stops it.
  const calm = staged || phase !== "play" || (atPeace(v, p) && (began >= 0 || !rivalNear(p)));
  if (!stepParty(on, calm, dt, (c) => partyCue(v, p, c))) {
    v.party = undefined;
    // Hardly begun, it doesn't count: the next big moment is still to celebrate.
    if (began >= 0 && on.t < on.move.time * 0.5) partied.delete(p.id);
  } else if (began < 0 && on.t >= 0) {
    partied.set(p.id, match.time);
    moodTone(p.def.id, "cheer", 0, v.me ? 1 : distanceGain(Math.hypot(p.x - camera.position.x, p.z - camera.position.z)));
  }
  if (v.party) poseOf(v.party, partyAt);
}

/**
 * The celebration itself, over the way the animal sits and drives: its body moved about, and up off the ground wherever
 * that would put any of it under; and its head, wings, wheels, trailer, blade or bay doors.
 */
function poseParty(v: PlayerView, p: Player, dt: number): void {
  const on = v.party;
  if (!on || on.t < 0) return;
  const r = v.rig;
  const o = partyAt;
  v.moved = true;
  celebrateBody(r, o, on.t, on.move.time, p.medium === "water", staged || phase !== "play" ? podiumGround : surfaceHeight);
  r.head.rotation.x += o.hx;
  // (The Sled Penguin's goes round with the rest of it: see sledPose.)
  const round = r.sled ? o.whirl : 0;
  r.head.rotation.y = (r.head.rotation.y - round) * 0.3 + round + o.hy;
  r.head.rotation.z += o.hz;
  // (Up over its rotor, however high it goes.)
  if (v.badge) v.badge.position.y = BADGE_UP + Math.max(0, r.body.position.y);
  if (o.hup) {
    r.head.userData.home ??= r.head.position.clone();
    r.head.position.y += o.hup;
  }
  if (o.wings > 0) r.wings.forEach((w, i) => (w.rotation.z += ((i % 2 === 0 ? 1 : -1) * (i % 2 === 0 ? o.right : o.left) - w.rotation.z) * o.wings));
  if (o.spin) for (const w of r.axles ?? r.wheels) w.rotation.x += o.spin * dt;
  if (o.wag && r.semi) r.semi.trailer.rotation.y += o.wag;
  if (o.wag && r.ship) r.ship.tail.rotation.y += o.wag;
  if (o.blade && r.blade) r.blade.rotation.x -= o.blade;
  if (o.bay && r.doors) r.doors.forEach((d, i) => (d.rotation.z = (i ? 1 : -1) * Math.max(v.bay ?? 0, o.bay) * 1.75));
  if (o.gun && r.ship && r.closeGun) {
    const g = r.closeGun.rotation;
    g.set(g.x + (-1.15 - g.x) * o.gun, g.y + (o.gunYaw - g.y) * o.gun, 0);
  }
}

const cueAt = new THREE.Vector3();
/** What goes off as an animal celebrates: tire smoke, gold, hearts, a blank round from the deck gun. */
function partyCue(v: PlayerView, p: Player, c: PartyCue): void {
  const r = v.rig;
  const at = r.root.position;
  const dist = Math.hypot(at.x - camera.position.x, at.z - camera.position.z);
  if (dist > 60 || !v.shown && !staged) return;
  const wet = p.medium === "water";
  const ground = staged || phase !== "play" ? podiumGround(at.x, at.z) : surfaceHeight(at.x, at.z);
  const [sinH, cosH] = [Math.sin(r.root.rotation.y), Math.cos(r.root.rotation.y)];
  /** A spot on its body, given where it is at rest. */
  const spot = (x: number, y: number, z: number): THREE.Vector3 => r.body.localToWorld(cueAt.set(x, y, z));
  const near = v.me ? 1 : distanceGain(dist);
  switch (c) {
    case "dust":
    case "slam":
    case "splash": {
      const big = c === "slam" ? 2 : 1;
      if (c === "splash" && !wet && !r.ship && v.animal !== "goldfish") c = "dust";
      if (flies(p.def)) return void fx.burst(at.x, at.y + 0.6, at.z, ["#ffffff", "#bff0f5"], 10, 4, 8, 0.18);
      if (v.animal === "goldfish") return void fx.burst(at.x, at.y + 1.9, at.z, ["#ffffff", "#9fe0ff", "#bff0f5"], 16, 4, 14, 0.16);
      fx.burst(at.x, ground + 0.15, at.z, wet ? WAKE : DUST, 10 * big, 3.5 + big, wet ? 13 : 5, 0.26);
      break;
    }
    case "tires":
      for (let k = 0; k < 6; k++) {
        puffColor.set(wet ? "#e8f8ff" : k % 2 ? "#cfcad6" : "#f1edf2");
        const w = spot(v.animal === "panther" ? 0 : (k % 2 ? 0.9 : -0.9), 0.2, v.animal === "panther" ? -0.93 : -0.8);
        dustPuffs.add(w.x, ground + 0.35, w.z, (Math.random() - 0.5) * 3.4, 0.7 + Math.random() * 0.9, (Math.random() - 0.5) * 3.4, 0.7, 2.3 + Math.random() * 0.6, 1.1, 0.75, puffColor);
      }
      break;
    case "gold":
      fx.burst(at.x, at.y + r.size.y * 0.8, at.z, ["#ffd166", "#fff3a6", "#ff9f1c"], 22, 7, 7, 0.22);
      break;
    case "goldrain":
      spot(0, 0.3, 0);
      fx.burst(cueAt.x, cueAt.y, cueAt.z, ["#ffd166", "#fff3a6", "#ffb31f"], 20, 4, 14, 0.32);
      break;
    case "moon":
      spot(0, 2.4, 0.2);
      fx.burst(cueAt.x, cueAt.y, cueAt.z, ["#dfe8ff", "#ffffff", "#a9c4ff"], 9, 3, -1.5, 0.2);
      break;
    case "hearts":
      fx.burst(at.x, at.y + 1.4, at.z, ["#ff6b9a", "#ff9fc2", "#ffffff"], 10, 4, 2, 0.24);
      break;
    case "bubbles":
      fx.burst(at.x, at.y + 1.3, at.z, ["#bfe9ff", "#e8f8ff", "#ffffff"], 12, 4, 3, 0.22);
      break;
    case "confetti":
      fx.burst(at.x, at.y + r.size.y * 0.7, at.z, CONFETTI, 26, 7, 9, 0.22);
      break;
    case "stacks":
      for (const s of r.exhaust ? [1] : [-1, 1]) {
        if (r.exhaust) spot(r.exhaust.position.x, r.exhaust.position.y, r.exhaust.position.z);
        else spot(s * 0.62, 2.7, -0.55);
        for (let k = 0; k < 3; k++) exhaust.puff(cueAt.x, cueAt.y + k * 0.15, cueAt.z, 0, 2 + Math.random(), 0, 1);
      }
      break;
    case "salute":
      // (closeKick is the deck gun slamming back.)
      v.closeKick = 1;
      if (r.closeGun) r.closeGun.localToWorld(cueAt.set(0, 0, 1.8));
      fx.burst(cueAt.x, cueAt.y, cueAt.z, [...CONFETTI, "#ffffff"], 44, r.size.z > 8 ? 13 : 8, 10, r.size.z > 8 ? 0.42 : 0.24);
      if (near > 0.01) sfx.pop(0, near * 0.7);
      break;
    case "pistols":
      for (const s of [-1, 1]) {
        spot(s * 0.6, 2.9, -0.3);
        fx.burst(cueAt.x, cueAt.y, cueAt.z, CONFETTI, 9, 6, 9, 0.18);
      }
      if (near > 0.01) sfx.pop(0, near * 0.4);
      break;
    case "flareL":
    case "flareR": {
      const s = c === "flareL" ? 1 : -1;
      const w = spot(s * 1.3, 1, -0.3);
      for (let k = 0; k < 14; k++) {
        sprayColor.set(CONFETTI[k % CONFETTI.length]);
        fx.spray(w.x, w.y, w.z, cosH * s * 6, 3 + Math.random() * 3, -sinH * s * 6, 2, sprayColor, 0.3, 9, 0.8, 1, ground);
      }
      break;
    }
    case "spark":
      spot(-0.7, 3.2, 0.2);
      fx.burst(cueAt.x, cueAt.y, cueAt.z, ["#ffffff", "#fff3a6", "#7ee36b"], 14, 5, 4, 0.18);
      break;
    case "horn":
      if (near > 0.05) sfx.horn(0, near * 0.45);
      break;
    case "clap":
      // Flippers together, out in front of it, wherever it has got round to.
      spot(Math.sin(partyAt.whirl) * 0.75, 1.75 + partyAt.leap, -0.5 + Math.cos(partyAt.whirl) * 0.75);
      fx.burst(cueAt.x, cueAt.y, cueAt.z, ["#ffffff", "#ffd166", "#8fe8ff"], 7, 3.5, 3, 0.15);
      if (near > 0.01) sfx.clap(0, near * 0.8);
      break;
    case "siren":
      if (near > 0.05) sfx.copSiren(true, 0, near * 0.5);
      break;
    case "powder":
    case "snow": {
      // Off its seat with a puff; back down on it with a great whoof of snow out of the sides.
      const land = c === "snow";
      for (let k = 0; k < (land ? 22 : 8); k++) {
        const a = Math.random() * Math.PI * 2;
        const go = (land ? 3.4 : 1.6) * (0.6 + Math.random() * 0.8);
        if (land && k < 12) {
          puffColor.copy(snowPuff);
          dustPuffs.add(at.x + Math.cos(a) * 0.8, ground + 0.15, at.z + Math.sin(a) * 0.8, Math.cos(a) * go, 0.7 + Math.random(), Math.sin(a) * go, 0.5, 1.6, 0.9, 0.7, puffColor);
        }
        snowFx.loose(at.x + Math.cos(a) * 0.5, at.y + (land ? 0.6 : 1.1), at.z + Math.sin(a) * 0.5, Math.cos(a) * go, 2 + Math.random() * 3, Math.sin(a) * go, 0.34, 1.4);
      }
      break;
    }
  }
}

/**
 * Bring an animal to life: lean into turns and against speeding up, bounce
 * over bumps, squash on landing, breathe when still, flap, spin when stunned,
 * and once in a while, after something big, celebrate its own way (see celebrate.ts).
 */
function animate(v: PlayerView, p: Match["players"][number], t: number, dt: number): void {
  const r = v.rig;
  const id = p.id;
  party(v, p, dt);
  if (r.ship) return poseShip(v, p, p.heading, p.speed, p.craft, t, dt);
  const turn = wrapAngle(p.heading - (r.root.userData.lastHeading ?? p.heading)) / dt;
  r.root.userData.lastHeading = p.heading;
  // Bank and lean ride springs: they swing a touch past and settle (overshoot).
  spr.x = v.bank;
  spr.v = v.bankV ?? 0;
  // The jet banks hard into its turns, and so does every plane: you see at a glance which way a rival is breaking.
  const jetBank = (p.def.id === "raven" || p.craft === JETS) && !p.onSurface;
  const plane = flies(p.def) && !p.onSurface;
  // A helicopter rolls a little into its turns and toward wherever it's drifting sideways.
  const heli = isHeli(p.def) && !p.onSurface;
  const slide = heli ? -Math.cos(p.heading) * p.sx + Math.sin(p.heading) * p.sz : 0;
  const bankTo = jetBank
    ? Math.max(-1.05, Math.min(1.05, -turn * 0.32))
    : heli
      ? Math.max(-0.42, Math.min(0.42, -turn * 0.05 + slide * 0.05))
      : plane
        ? Math.max(-0.85, Math.min(0.85, -turn * 0.26))
        : r.moto
          ? // A race bike goes right over into its turns.
            Math.max(-0.75, Math.min(0.75, -turn * 0.24))
          : Math.max(-0.45, Math.min(0.45, -turn * 0.15));
  springTo(spr, bankTo, dt, heli ? 30 : 70, 0.55);
  v.bank = spr.x;
  v.bankV = spr.v;
  const accel = (p.speed - v.lastSpeed) / dt;
  v.lastSpeed = p.speed;
  v.turn = turn;
  v.accel += (accel - v.accel) * Math.min(1, dt * 8);
  spr.x = v.lean;
  spr.v = v.leanV ?? 0;
  if (heli) {
    // A helicopter tips its nose down to fly forward (more the faster it goes, and more as it speeds up), and flares
    // nose up to stop or back up. Its spring is soft, so it sways a touch past and settles.
    const frac = p.speed / Math.max(1, p.def.airSpeed);
    springTo(spr, Math.max(-0.36, Math.min(0.42, frac * 0.3 + v.accel * 0.022)), dt, 26, 0.5);
  } else springTo(spr, Math.max(-LEAN_MAX, Math.min(LEAN_MAX, -accel * 0.014)), dt, 55, 0.42);
  v.lean = spr.x;
  v.leanV = spr.v;
  // Backing up (speed below 0) bobs along like walking forward.
  const moving = Math.min(1, Math.abs(p.speed) / 10);
  const still = 1 - moving;

  if (p.onSurface && !v.grounded && v.fallVy < -3) {
    v.squash = Math.min(1, -v.fallVy / 14);
    v.squashV = 0;
    // Your own hard landings dip the camera a little (see landing for what drives).
    if (v.me && !landsWithView(p) && v.fallVy < (p.leaping ? -11 : -6)) kick.push(0, -1, 0, v.squash * 2 * settings.shake);
    if (v.fallVy < -7 && p.medium !== "water" && Math.hypot(p.x - camera.position.x, p.z - camera.position.z) < 40) {
      fx.burst(p.x, surfaceHeight(p.x, p.z) + 0.1, p.z, DUST, Math.round(6 + v.squash * 8), 3.5, 5, 0.26);
    }
  }
  v.grounded = p.onSurface;
  v.fallVy = p.vy;
  // The squash springs back past round into a little stretch, then settles (follow-through).
  spr.x = v.squash;
  spr.v = v.squashV ?? 0;
  springTo(spr, 0, dt, 240, 0.32);
  v.squash = Math.max(-0.5, spr.x);
  v.squashV = spr.v;
  v.cheer = Math.max(0, v.cheer - dt);
  const ride = v.ride;
  if (ride) {
    motion.speed = p.speed;
    motion.turn = turn;
    motion.y = r.root.position.y;
    motion.vy = p.vy;
    motion.slope = v.lie?.pitch ?? 0;
    motion.ground = p.onSurface;
    motion.turbo = p.turboT > 0;
    motion.limp = p.stun > 0 || p.out > 0 || !!v.tip || partying(v);
    ride.step(motion, v.build, dt, settings.reduceMotion);
  }
  const stretch = p.onSurface ? 0 : Math.max(-0.08, Math.min(0.12, p.vy * 0.012));
  const breathe = Math.sin(t * 2.4 + id) * 0.025 * still;
  const sy = 1 - 0.24 * v.squash + stretch + breathe;
  const sxz = 1 + 0.13 * v.squash - stretch * 0.5;
  // Boosting, it stretches out long and lean.
  const dash = (v.boostK ?? 0) * 0.1;
  r.body.scale.set(sxz * (1 - dash * 0.4), sy * (1 - dash * 0.4), sxz * (1 + dash));
  if (r.turret) {
    // The anti-air pod rises out of the shell, sweeps round looking for flyers and swings onto the one it's locking.
    const up = p.aaShots > 0 ? 1 : 0;
    v.aaK = (v.aaK ?? 0) + (up - (v.aaK ?? 0)) * Math.min(1, dt / tune.aaRaise * 2.2);
    const k = v.aaK;
    r.turret.visible = k > 0.02;
    if (r.turret.visible) {
      r.turret.position.y = 0.45 + 0.75 * k;
      const lock = p.lockTarget >= 0 ? match.players[p.lockTarget] : undefined;
      const want = lock && lock.out <= 0 ? wrapAngle(Math.atan2(lock.x - p.x, lock.z - p.z) - p.heading) : Math.sin(t * 0.9 + id) * 2.6;
      v.aaYaw = (v.aaYaw ?? 0) + wrapAngle(want - (v.aaYaw ?? 0)) * Math.min(1, dt * (lock ? 9 : 2.5));
      r.turret.rotation.y = v.aaYaw;
    }
  }
  if (r.gun && p.def.weapon !== "belly") {
    // The sniper barrel tilts up and down as it's aimed.
    v.gunPitch = (v.gunPitch ?? 0) + (p.aimPitch - (v.gunPitch ?? 0)) * Math.min(1, dt * 14);
    // (From level, however the tank lies, but not down through its own nose.)
    r.gun.rotation.x = Math.min(tune.sniperPitchDown, -v.gunPitch - (v.lie?.pitch ?? 0) - (ride?.pitch.x ?? 0));
  }
  if (r.closeGun && p.def.closeGun) {
    // The close-in gun swings onto the rival it's on and kicks back with each round. Another phone isn't told where
    // it points, so it works that out the same way (sim.ts closeGunTarget).
    let yaw = p.closeYaw;
    let pitch = p.closePitch;
    if (net?.role === "guest" && (p.out > 0 || p.stun > 0)) {
      yaw = v.closeYaw ?? 0;
      pitch = v.closePitch ?? 0;
    } else if (net?.role === "guest") {
      const foe = closeGunTarget(match, p);
      yaw = pitch = 0;
      if (foe) {
        const [gx, gy, gz] = closeGunMount(p);
        yaw = wrapAngle(Math.atan2(foe.x - gx, foe.z - gz) - p.heading);
        pitch = Math.max(-0.4, Math.min(0.9, Math.atan2(foe.y + 0.8 - gy, Math.hypot(foe.x - gx, foe.z - gz))));
      }
    }
    v.closeYaw = wrapAngle((v.closeYaw ?? 0) + wrapAngle(yaw - (v.closeYaw ?? 0)) * Math.min(1, dt * 16));
    v.closePitch = (v.closePitch ?? 0) + (pitch - (v.closePitch ?? 0)) * Math.min(1, dt * 16);
    v.closeKick = Math.max(0, (v.closeKick ?? 0) - dt * 8);
    r.closeGun.rotation.set(-v.closePitch, v.closeYaw, 0);
    if (v.lie) {
      // That's from level: turn it back by however the tank lies.
      const [flat, yaw0] = [Math.cos(v.closePitch), v.closeYaw];
      bellyWay.set(Math.sin(yaw0) * flat, Math.sin(v.closePitch), Math.cos(yaw0) * flat).applyQuaternion(bellyTurn.setFromEuler(hangLean.set(v.lie.pitch + (ride?.pitch.x ?? 0), 0, v.lie.roll + (ride?.roll.x ?? 0))).invert());
      r.closeGun.rotation.set(-Math.asin(bellyWay.y), Math.atan2(bellyWay.x, bellyWay.z), 0);
    }
    const base = (r.closeGun.userData.base ??= r.closeGun.position.clone()) as THREE.Vector3;
    const kick = v.closeKick * 0.08;
    r.closeGun.position.set(base.x - Math.sin(v.closeYaw) * kick, base.y, base.z - Math.cos(v.closeYaw) * kick);
  }

  let y = 0;
  let roll = 0;
  if (r.mech) {
    // On its own legs: they do the bobbing (see mechpose.ts), but for a float on the water.
    if (p.medium === "water") y = Math.sin(t * 3 + id) * 0.07;
  } else if (r.style === "swim" && p.medium === "water") {
    y = Math.sin(t * 3 + id) * 0.07;
    roll = Math.sin(t * 2.1 + id) * 0.06;
  } else if (heli) {
    // Hovering, it bobs slowly on its rotor wash and sways a little, as a helicopter never sits quite still.
    y = Math.sin(t * 1.7 + id) * 0.11 + Math.sin(t * 2.9 + id * 2) * 0.04;
    roll = (Math.sin(t * 1.3 + id) * 0.045 + Math.sin(t * 2.3 + id * 3) * 0.02) * still;
  } else if (r.style === "fly" && !p.onSurface) {
    y = Math.sin(t * 3 + id) * 0.15;
  } else if (r.sled) {
    // It skips over the bumps on its skis, and planes over water with a chop to it.
    y = p.medium === "water" ? 0.05 + Math.abs(Math.sin(t * 11 + id)) * 0.09 * moving + Math.sin(t * 2.6 + id) * 0.05 * still : Math.abs(Math.sin(t * 15 + id)) * 0.045 * moving;
    roll = Math.sin(t * 8.3 + id) * 0.012 * moving;
  } else if (r.moto) {
    // Its tires and forks soak up the bumps; hovering, it bobs on its cushion of air.
    y = p.medium === "water" ? Math.sin(t * 3.1 + id) * 0.06 : Math.abs(Math.sin(t * 17 + id)) * 0.025 * moving;
  } else if (r.semi && p.onSurface) {
    // Heavy, and on a big engine: it shudders where it stands and barely bounces on the move.
    y = Math.sin(t * 41 + id) * 0.007 * (1 - 0.5 * moving) + Math.abs(Math.sin(t * 9 + id)) * 0.03 * moving;
    roll = Math.sin(t * 6.1 + id) * 0.008 * moving;
  } else if (r.treads && p.onSurface) {
    // On tracks it rolls over the bumps.
    y = Math.abs(Math.sin(t * 9 + id)) * 0.02 * moving;
  } else if (p.onSurface && !ride) {
    y = Math.abs(Math.sin(t * 14 + id)) * 0.07 * moving;
  }
  // How far its springs have it up off its wheels, with the road shaking it a little.
  const up = ride ? ride.up + (p.onSurface && !r.treads && !r.semi ? (Math.sin(t * 27 + id) * 0.6 + Math.sin(t * 43 + id * 2) * 0.4) * 0.011 * moving : 0) : 0;
  let celRx = 0;
  let celRz = 0;
  if (v.stunt) {
    // A barrel roll spins it once round its length; a loop flips it once nose up, over the top and round.
    v.stunt.t += dt;
    const dur = v.stunt.move === "roll" ? tune.rollTime : tune.loopTime;
    const u = Math.min(1, v.stunt.t / dur);
    const turn = u * u * (3 - 2 * u) * Math.PI * 2;
    if (v.stunt.move === "roll") celRz -= v.stunt.dir * turn;
    else {
      celRx -= turn;
      celRz += v.bank * Math.sin(Math.PI * u) * 1.4;
    }
    if (u >= 1 || p.out > 0) v.stunt = undefined;
  }

  // (Nosing up or down in the air, it's lifted so the low end of it clears the ground.)
  r.body.position.y = y + up + (ride ? Math.abs(Math.sin(ride.air)) * v.build.long : 0);
  r.body.rotation.z = (ride ? ride.roll.x : v.bank) + roll + celRz;
  if (v.me && p.def.weapon !== "belly") leanWith(v);
  const pitch = ride ? ride.pitch.x + ride.air : p.onSurface ? v.lean : Math.max(-0.4, Math.min(0.4, -p.vy * 0.04));
  let kickBack = 0;
  if (v.recoil) {
    springTo(v.recoil, 0, dt, 200, 0.4);
    kickBack = Math.max(-0.35, Math.min(0.35, v.recoil.x));
  }
  r.body.rotation.x = (heli ? v.lean + Math.sin(t * 1.1 + id) * 0.025 * still : r.style === "fly" && !p.onSurface ? pitch + 0.15 * moving : pitch) + celRx + kickBack;
  // Knocked over by the Big Rig Duck, it slides along on its side instead of spinning round.
  const tipped = p.tipT > 0 && p.out <= 0;
  if (spinning(p)) {
    // Spun out on spikes: three times round, slower and slower, and facing the way it was by the end.
    const left = Math.max(0, p.spunT / COP.spin);
    v.spin = (id % 2 ? 1 : -1) * Math.PI * 6 * left * left;
  } else if (p.stun > 0 && !tipped) v.spin += dt * 18;
  else v.spin *= 0.8;
  r.body.rotation.y = v.spin + (heli ? Math.sin(t * 0.8 + id) * 0.05 * still : 0);
  if (tipped || v.tip) {
    v.tip ??= { k: 0, v: 0, side: tipSide(p.heading, p.kx, p.kz, id) };
    if (!poseTipped(r, v.tip, tipped ? p.tipT : 0, dt)) v.tip = undefined;
    else if (p.onSurface && Math.hypot(p.kx, p.kz) > 3 && Math.random() < dt * 40) {
      // Sparks and dust off whatever is scraping along the ground.
      fx.burst(p.x, p.y + 0.15, p.z, p.medium === "water" ? WAKE : ["#ffd166", "#ffffff", ...DUST], 1, 3, 6, 0.18);
    }
  }
  if (v.hat) spinHat(v.hat, dt, p.speed);
  // Your trail: sparks shed behind you as you go.
  const trail = v.me ? TRAILS[myLook().trail] : undefined;
  if (trail && p.speed > 3 && Math.random() < trail.rate * dt * Math.min(1, p.speed / 12)) {
    const at = drawn(p);
    fx.burst(at.x, at.y + 0.6, at.z, trail.colors, 1, trail.rise, 1.5, trail.size);
  }

  // The head turns into corners, glances about when still and nods along.
  r.head.rotation.y = -v.bank * 0.8 + Math.sin(t * 0.6 + id * 1.7) * 0.45 * still;
  r.head.rotation.x = Math.sin(t * 14 + id) * 0.05 * moving + Math.sin(t * 1.3 + id) * 0.04 * still + (p.stun > 0 ? Math.sin(t * 20) * 0.2 : 0);
  r.head.rotation.z = p.stun > 0 ? Math.sin(t * 17) * 0.25 : 0;
  if (ride) {
    // The driver's goes along with the ride's lean, tipped about its neck.
    const at = homeOf(r.head);
    r.head.rotation.x += ride.nod.x;
    r.head.rotation.z += ride.sway.x;
    r.head.position.set(at.x - Math.sin(ride.sway.x) * 0.35, at.y, at.z + Math.sin(ride.nod.x) * 0.35);
  }
  // Expressions: a blink every few seconds (each animal on its own beat), and
  // happy squinting arcs while it celebrates, and for a moment after a knockout or a flag.
  // Shell fur only on High: it's the costliest part of a near animal.
  if (r.fur) r.fur.visible = look.level === "high";
  const face = r.face?.morphTargetInfluences;
  if (face) {
    const beat = 2.6 + (id % 5) * 0.45;
    const at = (t + id * 1.37) % beat;
    face[FACE_BLINK] = at < 0.14 ? Math.sin((at / 0.14) * Math.PI) : 0;
    // (The Sled Penguin can't help itself: waving, or off a jump, it squints with joy.)
    const glad = partying(v) || v.cheer > 0 || p.celebrateT > 0 || (v.sled && v.sled.grin.x > 0.85) ? 1 : 0;
    face[FACE_HAPPY] += (glad - face[FACE_HAPPY]) * Math.min(1, dt * 12);
    if (face[FACE_HAPPY] > 0.5) face[FACE_BLINK] = 0;
  }

  if (r.mech) mechFrog(v, p, t, dt);
  if (r.moto) motorcycle(v, p, t, dt);
  if (r.sled) snowmobile(v, p, turn, t, dt);
  if (r.patrol) patrolling(v, p, turn, t, dt);
  frosted(v, p, t, dt);
  markedRed(v, p, t, dt);
  if (p.hookBy >= 0) v.hookedT = (v.hookedT ?? 0) + dt;
  else v.hookedT = undefined;
  if (spinning(p) && p.onSurface && Math.random() < dt * 26) {
    puffColor.set(Math.random() < 0.5 ? "#cfcad6" : "#f1edf2");
    dustPuffs.add(p.x + (Math.random() - 0.5) * 1.6, p.y + 0.3, p.z + (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 3, 0.8, (Math.random() - 0.5) * 3, 0.6, 2, 0.9, 0.65, puffColor);
  }
  if (r.semi) {
    v.truck ??= truckLook();
    // Another phone isn't told how long till somebody else's rocket is loaded: it goes by when it saw the last one go.
    poseTruck(r, v.truck, p.speed, turn * dt, net?.role === "guest" && id !== myId() ? v.truck.wait : p.bombCd, dt);
    // Too hot, the guns smoke.
    if (p.overheat > 0 && p.out <= 0 && Math.random() < dt * 14) {
      const side = Math.random() < 0.5 ? -RIG.gunSide : RIG.gunSide;
      const sinH = Math.sin(p.heading);
      const cosH = Math.cos(p.heading);
      exhaust.puff(p.x + sinH * RIG.gunAhead + cosH * side, p.y + RIG.gunUp + 0.1, p.z + cosH * RIG.gunAhead - sinH * side, 0, 1.2, 0, 0.1);
    }
  }
  if (r.blade) dozer(v, p, t, dt);
  else if (r.treads) rollTracks(v, p, dt);
  // (On the end of a grapple its wheels spin and get it nowhere.)
  else for (const w of r.wheels) w.rotation.x += (held(p) ? 26 : p.speed * 2.5) * dt;
  holdWheels(v, up);
  lieOnGround(v, p, dt);
  if (r.rotors) {
    // Spun up in the air, harder as it pulls forward or climbs; set down, it spools down to an idle (and back up to
    // lift off), which rotorWash's dust follows.
    const pow = isHeli(p.def) ? (v.rotorPow = approach(v.rotorPow ?? 1, p.onSurface ? HELI_IDLE : 1, dt * 1.4)) : p.onSurface ? HELI_IDLE : 1;
    const spin = (32 + 8 * moving * pow + Math.max(0, Math.min(6, p.vy))) * pow;
    for (const rot of r.rotors) rot.rotation.y += dt * spin;
  }
  if (r.tailRotor) r.tailRotor.rotation.x += dt * 38;
  let flap: number;
  // Boosting, a flyer holds its wings out stiff and swept, with a fast flutter.
  if (r.style === "fly" && p.boostOn && !p.onSurface) flap = 0.12 + Math.sin(t * 38 + id) * 0.05;
  else if (r.style === "fly") flap = p.onSurface ? 0.35 + Math.sin(t * 3 + id) * 0.08 : Math.sin(t * 13 + id) * 0.7;
  else if (!p.onSurface) flap = -0.6 + Math.sin(t * 18 + id) * 0.3;
  else flap = Math.sin(t * 10 + id) * 0.3 * moving + Math.sin(t * 2.5 + id) * 0.08;
  if (p.def.weapon === "belly") flap = bomberPose(v, p, t, dt, flap);
  else if (p.def.weapon === "gatling") flap = stealthPose(v, p, t, dt, flap, moving);
  r.wings.forEach((w, i) => (w.rotation.z = (i % 2 === 0 ? 1 : -1) * flap));
  poseParty(v, p, dt);
}

/** Your own plane goes over with the view as that leans into your turns (see dogcam.ts). The bomber's, once it's over its belly turret. */
function leanWith(v: PlayerView): void {
  const turned = v.rig.body.rotation;
  turned.z = dogCam.bank(turned.z, !!v.stunt, leanShown());
}

const bellyWay = new THREE.Vector3();
const bellyTurn = new THREE.Quaternion();
const hangTurn = new THREE.Quaternion();
const hangSwing = new THREE.Quaternion();
const hangLean = new THREE.Euler();
const hangAt = new THREE.Vector3();
const hangDown = new THREE.Vector3();
/**
 * Someone in a Stealth Eagle's talons is drawn hanging from them: under the plane as it's drawn, over with it as it banks,
 * rolls and loops, trailing back a little and swaying. Moves `at` there, and answers how they're turned; null if the
 * plane isn't there to hang from. `tall` is how tall they are.
 */
function hangFrom(p: Player, tall: number, at: typeof ip, t: number): THREE.Quaternion | null {
  const plane = match.players[p.liftBy];
  const body = views[p.liftBy]?.rig.body;
  if (!plane || !body) return null;
  const { x, y, z, h } = at;
  // (The same scratch spot as `at`, so what was in it is kept above.)
  const on = drawn(plane);
  const k = Math.min(1, p.liftT / LIFT.hoist);
  const ease = k * k * (3 - 2 * k);
  const side = p.liftSeat === 0 ? LIFT.side : p.liftSeat === 1 ? -LIFT.side : 0;
  hangAt.set(side, TALON_HOLD.y, TALON_HOLD.z).applyQuaternion(body.quaternion).add(body.position).applyAxisAngle(UP, on.h);
  // Their own weight keeps them nearly level as the plane noses up and down (though not right over in a loop).
  const back = 0.04 + Math.min(1, Math.abs(plane.speed) / 14) * 0.08 - Math.max(-0.45, Math.min(0.45, body.rotation.x)) * 0.75;
  const sway = settings.reduceMotion ? 0 : 1;
  hangSwing.setFromEuler(hangLean.set(back + Math.sin(t * 2.7 + p.id) * 0.05 * sway, 0, Math.sin(t * 1.9 + p.id * 2) * 0.06 * sway));
  hangTurn.setFromAxisAngle(UP, on.h).multiply(body.quaternion).multiply(hangSwing);
  hangDown.set(0, HANG_GRIP * tall, 0).applyQuaternion(hangTurn);
  at.x = x + (on.x + hangAt.x - hangDown.x - x) * ease;
  at.y = y + (on.y + hangAt.y - hangDown.y - y) * ease;
  at.z = z + (on.z + hangAt.z - hangDown.z - z) * ease;
  at.h = h + wrapAngle(plane.heading - h) * ease;
  return hangTurn.slerp(hangSwing.setFromAxisAngle(UP, h), 1 - ease);
}
/** How far up them the talons have hold, as a share of how tall they are. */
const HANG_GRIP = 0.9;
/**
 * The Night Bat's bomber, over the way every flyer moves: it tilts over toward whoever its belly turret is on, nose
 * down, with the turret swinging onto them; banks over onto the side its sniping gun is out of; its propellers spin; and its bat wingtips
 * beat slow and heavy (harder as it climbs with its nuke). Returns how far they're flapped.
 */
function bomberPose(v: PlayerView, p: Player, t: number, dt: number, flap: number): number {
  const r = v.rig;
  const flying = !p.onSurface && p.out <= 0;
  const firing = flying && p.gunMode === 0 && p.tiltT > 0;
  const sniping = flying && p.gunMode === 1 && p.scopeT > 0;
  // (Sniping, closeYaw is the side gun's.)
  let yaw = p.gunMode === 1 ? 0 : p.closeYaw;
  let pitch = p.closePitch;
  if (net?.role === "guest" && p.id !== myId()) {
    const aim = firing ? bellyTarget(match, p) : null;
    const [bx, by, bz] = bellyMount(p);
    yaw = aim ? wrapAngle(Math.atan2(aim[0] - bx, aim[2] - bz) - p.heading) : 0;
    pitch = aim ? Math.max(-1.5, Math.min(0.12, Math.atan2(aim[1] - by, Math.hypot(aim[0] - bx, aim[2] - bz)))) : -0.35;
  }
  v.closeYaw = wrapAngle((v.closeYaw ?? 0) + wrapAngle(yaw - (v.closeYaw ?? 0)) * Math.min(1, dt * 16));
  v.closePitch = (v.closePitch ?? 0) + (pitch - (v.closePitch ?? 0)) * Math.min(1, dt * 16);
  v.tilt = (v.tilt ?? 0) + ((firing ? 1 : 0) - (v.tilt ?? 0)) * Math.min(1, dt * 7);
  // Over onto the side they're on; with them dead ahead it keeps the side it has.
  if (firing && Math.abs(v.closeYaw) > 0.12) v.tiltSide = (v.tiltSide ?? 1) + (Math.sign(v.closeYaw) - (v.tiltSide ?? 1)) * Math.min(1, dt * 6);
  if (!v.stunt) {
    r.body.rotation.z -= (v.tiltSide ?? 1) * v.tilt * 0.5;
    r.body.rotation.x += v.tilt * 0.26;
  }
  const side = snipeSide(p);
  v.sideBank = (v.sideBank ?? 0) + ((sniping ? side : 0) - (v.sideBank ?? 0)) * Math.min(1, dt * 6);
  if (!v.stunt) r.body.rotation.z -= v.sideBank * 0.5;
  if (v.me) leanWith(v);
  if (r.gun) sideGun(v, r.gun, r.body, p, side, sniping, dt);
  if (r.closeGun) {
    // Where it points in the world, turned into the tilted bomber's own terms.
    v.closeKick = Math.max(0, (v.closeKick ?? 0) - dt * 14);
    const c = Math.cos(v.closePitch);
    bellyWay.set(Math.sin(v.closeYaw) * c, Math.sin(v.closePitch), Math.cos(v.closeYaw) * c);
    bellyWay.applyQuaternion(bellyTurn.setFromEuler(r.body.rotation).invert());
    r.closeGun.rotation.set(-Math.asin(Math.max(-1, Math.min(1, bellyWay.y))), Math.atan2(bellyWay.x, bellyWay.z), 0);
    const base = (r.closeGun.userData.base ??= r.closeGun.position.clone()) as THREE.Vector3;
    r.closeGun.position.copy(base).addScaledVector(bellyWay, -v.closeKick * 0.07);
  }
  if (r.props) {
    const spin = (p.onSurface ? 7 : 30 + Math.min(14, Math.abs(p.speed))) * dt;
    r.props.forEach((o, i) => (o.rotation.z += i === 0 ? spin : -spin));
  }
  const climb = p.nukeT > tune.nukeRun - tune.nukeDropAt || p.vy > 4 ? 1 : 0;
  v.flapAt = (v.flapAt ?? p.id) + dt * (p.onSurface ? 2.6 : p.boostOn ? 20 : 6.5 + climb * 6);
  if (p.onSurface) return -0.16 + Math.sin(v.flapAt) * 0.12;
  if (p.boostOn) return 0.1 + Math.sin(v.flapAt) * 0.06;
  return -0.1 + Math.sin(v.flapAt) * (sniping ? 0.12 : firing ? 0.24 : 0.42 + climb * 0.16);
}

/**
 * The Night Bat's sniping gun: put away inside the bomber while it's on the belly turret; else out of the side it last
 * fired from, lying along it, and swung out and down at what it's aimed at to snipe. It kicks back with each round.
 */
function sideGun(v: PlayerView, gun: THREE.Object3D, body: THREE.Object3D, p: Player, side: 1 | -1, sniping: boolean, dt: number): void {
  const out = p.gunMode === 1 ? 1 : 0;
  // Changing sides it slides through to the other.
  v.gunOut = (v.gunOut ?? 0) + (out * side - (v.gunOut ?? 0)) * Math.min(1, dt * 12);
  const ease = Math.min(1, dt * 14);
  v.gunYaw = (v.gunYaw ?? 0) + ((sniping ? p.closeYaw : side * 0.22 * out) - (v.gunYaw ?? 0)) * ease;
  v.gunPitch = (v.gunPitch ?? 0) + ((sniping ? p.aimPitch : 0) - (v.gunPitch ?? 0)) * ease;
  v.gunKick = Math.max(0, (v.gunKick ?? 0) - dt * 5);
  const c = Math.cos(v.gunPitch);
  bellyWay.set(Math.sin(v.gunYaw) * c, Math.sin(v.gunPitch), Math.cos(v.gunYaw) * c);
  // Where it points in the world, turned into the banked bomber's own terms.
  if (sniping) bellyWay.applyQuaternion(bellyTurn.setFromEuler(body.rotation).invert());
  gun.rotation.set(-Math.asin(Math.max(-1, Math.min(1, bellyWay.y))), Math.atan2(bellyWay.x, bellyWay.z), 0);
  const base = (gun.userData.base ??= gun.position.clone()) as THREE.Vector3;
  gun.position.set(base.x * v.gunOut, base.y, base.z).addScaledVector(bellyWay, -v.gunKick * 0.22);
  gun.visible = Math.abs(v.gunOut) > 0.1;
}

/**
 * The Stealth Eagle, over the way every flyer moves: it soars rather than flaps, its wingtips working like a plane's;
 * the mini gun's barrels wind up and down; the bay doors swing open for its bombing run; and it looks at whoever its
 * laser is on. Returns how far its wingtips are bent.
 */
function stealthPose(v: PlayerView, p: Player, t: number, dt: number, flap: number, moving: number): number {
  const r = v.rig;
  // Every flyer leans into its flight a touch; a wing this flat shows its back better level.
  if (!p.onSurface && !v.stunt) r.body.rotation.x -= 0.1 * moving;
  v.gunSpin = Math.max(0, (v.gunSpin ?? 0) - dt * 1.1);
  if (r.props) for (const b of r.props) b.rotation.z += (v.gunSpin > 0 ? 6 + v.gunSpin * 34 : 0) * dt;
  const run = raining(p);
  v.bay = (v.bay ?? 0) + ((run ? 1 : 0) - (v.bay ?? 0)) * Math.min(1, dt * (run ? 9 : 5));
  r.doors?.forEach((d, i) => {
    d.rotation.z = (i ? 1 : -1) * v.bay! * 1.75;
    d.visible = true;
  });
  // Its talons reach down as it's about to take hold, and while it has someone: out to each side, or in on one between them.
  const held = lifted(match, p);
  const reach = held.length > 0 || p.liftAsk > 0 ? 1 : 0;
  v.clutch = (v.clutch ?? 0) + (reach - (v.clutch ?? 0)) * Math.min(1, dt * (reach ? 16 : 6));
  const splay = (v.splay ??= [0, 0]);
  r.talons?.forEach((leg, i) => {
    // (Right, then left; a teammate alone in one leaves the other tucked up.)
    const mine = held.find((h) => h.liftSeat === 2 || h.liftSeat === 1 - i);
    const to = mine ? (mine.liftSeat === 2 ? TALON_IN : TALON_OUT) : 0;
    splay[i] += (to - splay[i]) * Math.min(1, dt * 12);
    leg.scale.setScalar(1 + (TALON_REACH - 1) * (held.length === 0 || mine ? v.clutch! : 0));
    leg.rotation.z = (i ? 1 : -1) * splay[i];
  });
  // Head up onto its prey while the lock builds.
  const o = p.def.ability === "laser" && p.lockTarget >= 0 && p.lockHoldT > 0 ? match.players[p.lockTarget] : undefined;
  let yaw = 0;
  let nod = 0;
  if (o) {
    const me = drawn(p);
    const [mx, my, mz, mh] = [me.x, me.y, me.z, me.h];
    const at = drawn(o);
    yaw = Math.max(-0.7, Math.min(0.7, wrapAngle(Math.atan2(at.x - mx, at.z - mz) - mh)));
    nod = Math.max(-0.4, Math.min(0.6, Math.atan2(my + 0.6 - at.y, Math.hypot(at.x - mx, at.z - mz))));
  }
  v.lookYaw = (v.lookYaw ?? 0) + (yaw - (v.lookYaw ?? 0)) * Math.min(1, dt * 12);
  v.lookNod = (v.lookNod ?? 0) + (nod - (v.lookNod ?? 0)) * Math.min(1, dt * 12);
  r.head.rotation.y += v.lookYaw;
  r.head.rotation.x += v.lookNod;
  const flex = (v.flex ??= newFlex());
  stepFlex(flex, p.vy, p.onSurface, dt);
  // (Above 0 lifts their back edge.)
  for (const w of r.wings) w.rotation.x = flex.tilt.x;
  // Held out like a plane's, they answer its climbs and dives, with only the faintest give in level flight, and a
  // shiver on the boost.
  return -0.03 - flex.bend.x + Math.sin(t * 1.7 + p.id) * 0.015 + Math.sin(t * 34 + p.id) * 0.018 * (v.boostK ?? 0);
}

/** How far off a ship is still drawn as a ship, rather than a stand-in in its color. */
const SHIP_DRAWN = 150;
/** The size of an aircraft on its run off a carrier's deck: as parked there, growing to its own. */
function craftSize(p: Player): number {
  const u = p.launchT > 0 ? 1 - p.launchT / FLEET.launchTime : 1;
  return 0.6 + 0.4 * u * (2 - u);
}

/**
 * A Shark Carrier's ship (or the toy of one, on the podium): heavy and slow. It rides the swell, heels out of its turns
 * and lifts its bow as it gathers way; its tail sculls behind it and its radar goes round; the captain keeps a lookout,
 * and the deck gun swings and rises to what it's aimed at. The jets or the helicopter `craft` says are out aren't on
 * its deck.
 */
function poseShip(v: PlayerView, p: Player, heading: number, speed: number, craft: number, t: number, dt: number): void {
  const r = v.rig;
  const ship = r.ship!;
  const id = p.id;
  const turn = wrapAngle(heading - (r.root.userData.lastHeading ?? heading)) / dt;
  r.root.userData.lastHeading = heading;
  const accel = (speed - v.lastSpeed) / dt;
  v.lastSpeed = speed;
  v.turn = turn;
  v.accel += (accel - v.accel) * Math.min(1, dt * 4);
  const way = Math.min(1, Math.abs(speed) / 13);
  spr.x = v.bank;
  spr.v = v.bankV ?? 0;
  springTo(spr, Math.max(-0.13, Math.min(0.13, turn * 0.09)), dt, 9, 0.45);
  v.bank = spr.x;
  v.bankV = spr.v;
  spr.x = v.lean;
  spr.v = v.leanV ?? 0;
  springTo(spr, Math.max(-0.06, Math.min(0.05, -v.accel * 0.008 - way * 0.018)), dt, 8, 0.5);
  v.lean = spr.x;
  v.leanV = spr.v;
  spr.x = v.squash;
  spr.v = v.squashV ?? 0;
  springTo(spr, 0, dt, 120, 0.4);
  v.squash = spr.x;
  v.squashV = spr.v;
  v.cheer = Math.max(0, v.cheer - dt);
  let kickBack = 0;
  if (v.recoil) {
    springTo(v.recoil, 0, dt, 60, 0.35);
    kickBack = Math.max(-0.08, Math.min(0.08, v.recoil.x * 0.12));
  }
  const afloat = p.medium === "water" || craft > 0;
  const swell = afloat ? 1 : 0;
  // Its jaws: open and shut, the whole ship with them.
  if (v.bite && !stepBite(v.bite, dt)) v.bite = undefined;
  const bite = v.bite ? bitePose(v.bite) : JAWS_SHUT;
  if (r.jaws) openJaws(r.jaws, bite.open);
  r.body.position.y = swell * (Math.sin(t * 1.1 + id) * 0.07 + Math.sin(t * 0.63 + id * 2) * 0.05) - Math.max(0, v.squash) * 0.18 + bite.lift;
  r.body.position.z = bite.along;
  r.body.rotation.set(v.lean + kickBack + swell * Math.sin(t * 0.8 + id) * 0.013 - bite.pitch, 0, v.bank + swell * Math.sin(t * 0.95 + id * 1.7) * 0.018 + bite.roll);
  r.body.scale.setScalar(1);
  ship.tail.rotation.y = Math.sin(t * (1.6 + 4.6 * way) + id) * (0.16 + 0.22 * way) - Math.max(-0.4, Math.min(0.4, turn * 0.5));
  ship.radar.rotation.y = (ship.radar.rotation.y + dt * 1.7) % (Math.PI * 2);
  ship.jets.visible = craft !== JETS;
  ship.heli.visible = craft !== HELI;
  r.wings.forEach((w, i) => (w.rotation.z = (i % 2 === 0 ? 1 : -1) * (Math.sin(t * (1.2 + 2 * way) + id) * 0.09 - way * 0.12)));
  // The gun: laid on the aim while it's held up, and back to rest a while after.
  const aiming = craft === 0 && p.out <= 0 && p.scopeT > 0;
  const range = gunRange(p.aimPitch);
  const s = shellTime(range);
  const yawTo = aiming ? p.closeYaw : (v.closeKick ?? 0) > 0 ? (v.deckYaw ?? 0) : 0;
  const tiltTo = aiming ? Math.atan2((tune.gravity * s) / 2, range / s) : (v.closeKick ?? 0) > 0 ? (v.deckTilt ?? 0.75) : 0.75;
  v.deckYaw = wrapAngle((v.deckYaw ?? 0) + wrapAngle(yawTo - (v.deckYaw ?? 0)) * Math.min(1, dt * (aiming ? 14 : 2.5)));
  v.deckTilt = (v.deckTilt ?? 0.75) + (tiltTo - (v.deckTilt ?? 0.75)) * Math.min(1, dt * (aiming ? 14 : 2.5));
  // (closeKick runs down from 1 over most of a second: the barrel slams back and slides out again.)
  v.closeKick = Math.max(0, (v.closeKick ?? 0) - dt * 1.4);
  const gun = r.closeGun!;
  gun.rotation.set(-v.deckTilt, v.deckYaw, 0);
  const base = (gun.userData.base ??= gun.position.clone()) as THREE.Vector3;
  const slam = Math.max(0, v.closeKick - 0.4) * 0.75 * (r.size.z / 12);
  const flat = Math.cos(v.deckTilt) * slam;
  gun.position.set(base.x - Math.sin(v.deckYaw) * flat, base.y - Math.sin(v.deckTilt) * slam, base.z - Math.cos(v.deckYaw) * flat);
  // The captain looks where the gun does, or about.
  const lookTo = aiming ? Math.max(-1.3, Math.min(1.3, p.closeYaw)) : Math.sin(t * 0.5 + id * 1.7) * 0.6;
  r.head.rotation.y += (lookTo - r.head.rotation.y) * Math.min(1, dt * 5);
  r.head.rotation.x = Math.sin(t * 1.3 + id) * 0.04;
  r.head.rotation.z = 0;
  const face = r.face?.morphTargetInfluences;
  if (face) {
    const beat = 2.6 + (id % 5) * 0.45;
    const at = (t + id * 1.37) % beat;
    face[FACE_BLINK] = at < 0.14 ? Math.sin((at / 0.14) * Math.PI) : 0;
    face[FACE_HAPPY] += ((partying(v) || v.cheer > 0 || p.celebrateT > 0 ? 1 : 0) - face[FACE_HAPPY]) * Math.min(1, dt * 12);
    if (face[FACE_HAPPY] > 0.5) face[FACE_BLINK] = 0;
  }
  if (v.hat) spinHat(v.hat, dt, speed);
  poseParty(v, p, dt);
}

const JAWS_SHUT: BitePose = { open: 0, pitch: 0, lift: 0, along: 0, roll: 0 };
const shipWay = new THREE.Vector3();
/** Smoke off a ship that has taken a beating, thicker the worse it is, with flames in it near the end. */
function shipSmoke(v: PlayerView, p: Player, dist: number, dt: number): void {
  const { hp, max } = shipHearts(p);
  const hurt = max > 0 ? 1 - hp / max : 0;
  if (hurt < 0.35 || dist > 110 || Math.random() > dt * (6 + 16 * hurt) * Math.min(1, 60 / Math.max(20, dist))) return;
  v.rig.body.localToWorld(shipWay.set(-1.3 + Math.random() * 0.8, 2.1, -1.9 - Math.random() * 1.6));
  puffColor.set(hurt > 0.7 ? "#3d3a44" : "#77757f");
  dustPuffs.add(shipWay.x, shipWay.y, shipWay.z, (Math.random() - 0.5) * 0.8, 2.2 + Math.random(), (Math.random() - 0.5) * 0.8, 0.8, 2.6 + 1.5 * hurt, 2.2, 0.55, puffColor);
  if (hurt > 0.55) fx.burst(shipWay.x, shipWay.y - 0.2, shipWay.z, ["#ff7a2f", "#ffd166", "#ff4f26"], 2, 1.4, -3, 0.26);
}

/** A carrier's ship while its captain's off flying: at anchor where they left it, shown and hit like any other. */
function shipAtAnchor(p: Player, t: number, dt: number, eyeY: number): void {
  const v = fleetView(p, "sharkship");
  const r = v.rig;
  const dist = Math.hypot(p.shipX - camera.position.x, p.shipZ - camera.position.z);
  v.ring.visible = false;
  const gone = staged || titleCast?.crowds(p.shipX, p.shipZ) || dist > DRAW_RANGE || overHorizon(eyeY, dist, r.size.y);
  const full = dist < LOD_RANGE + 12;
  r.root.visible = !gone && full;
  v.shown = !gone;
  if (gone) return;
  const y = SEA_Y + world.swellAt(p.shipX, p.shipZ, camera.position);
  r.root.position.set(p.shipX, y, p.shipZ);
  r.root.rotation.y = p.shipH;
  if (v.me) v.me.arrow.visible = false;
  poseShip(v, p, p.shipH, 0, p.craft, t, dt);
  const cast = dist < SHADOW_RANGE + 8;
  if (cast !== v.casting) {
    v.casting = cast;
    for (const o of v.casters) o.castShadow = cast;
  }
  const lit = v.shade.value.lerp(shadeOf(p.shipX, p.shipZ, r.size.y, tokenLight), 1 - Math.exp(-dt * 14));
  if (!full) {
    if (dist > SHIP_DRAWN) crowd.token(r, p.shipX, y, p.shipZ, p.shipH, lit.x, lit.y);
    else crowd.body(v.key, r, lit.x, lit.y);
  }
  capsules.add(p.shipX, SEA_Y, p.shipZ, UP, p.shipH, r.size.y, r.size.x, r.size.z, 0, sunAt(p.shipX, p.shipZ), v.casting ? world.realShadow(p.shipX, y, p.shipZ) : 0);
  shipSmoke(v, p, dist, dt);
}

/**
 * A ship under way: a broad wake off its stern, the bow wave curling away on both sides, and spray thrown up at the stem
 * when it's going flat out.
 */
function shipWake(v: PlayerView, p: Player, at: { x: number; z: number; h: number }, dist: number, dt: number): void {
  const pace = Math.min(1, Math.abs(p.speed) / Math.max(1, p.def.waterSpeed));
  const sinH = Math.sin(at.h);
  const cosH = Math.cos(at.h);
  const s = Math.max(0, (pace - 0.12) / 0.88);
  waterWake(v, at.x - sinH * 4.4, at.z - cosH * 4.4, 6 + 18 * s, Math.min(1, s * 1.2), true);
  shipSmoke(v, p, dist, dt);
  if (v.bite) {
    biteSplash.frame(v.bite, at, dt, fx.amount * Math.max(0, 1 - dist / 95));
    // And away it goes.
    if (v.bite.shut < 0 && v.bite.t >= BITE.gape && v.bite.t - dt < BITE.gape) {
      const dx = at.x - camera.position.x;
      const dz = at.z - camera.position.z;
      const d = Math.hypot(dx, dz) || 1;
      sfx.lunge((dx * -Math.cos(camYaw) + dz * Math.sin(camYaw)) / d, v.me ? 1 : distanceGain(d));
      if (v.me && !settings.reduceMotion) fovKick = Math.max(fovKick, 4);
    }
  }
  if (s <= 0.05 || dist > 70) return;
  const fore = p.speed >= 0 ? 1 : -1;
  const want = 26 * s * fx.amount * Math.max(0, 1 - dist / 80) * dt;
  let n = Math.floor(want) + (Math.random() < want % 1 ? 1 : 0);
  for (; n > 0; n--) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const along = (5 - Math.random() * 1.6) * fore;
    const out = 0.35 + (5 - Math.abs(along)) * 0.55;
    const x = at.x + sinH * along + cosH * side * out;
    const z = at.z + cosH * along - sinH * side * out;
    const fling = (2.2 + 3.2 * s) * (0.7 + Math.random() * 0.6);
    puffColor.copy(WAKE_COLOR).multiplyScalar(0.95 + Math.random() * 0.08);
    dustPuffs.add(x, SEA_Y + 0.1, z, cosH * side * fling + p.sx * 0.35, 0.8 + 1.6 * s * Math.random(), -sinH * side * fling + p.sz * 0.35, 0.5, 1.4 + 1.2 * s, 0.9 + Math.random() * 0.5, 0.6 * s, puffColor);
    sprayColor.copy(WAKE_COLOR).multiply(dustLight);
    fx.spray(x, SEA_Y + 0.15, z, cosH * side * fling, 2.5 + 3 * s * Math.random(), -sinH * side * fling, 0.6, sprayColor, 0.2, 9, 1.2, 0.7, SEA_Y - 0.3);
  }
}

const wingAt = new THREE.Vector3();
/** The other jets of a flight, off their leader's wings and a little behind; each one lost goes up where it was. */
function flyWingmen(p: Player, v: PlayerView, at: { x: number; y: number; z: number; h: number }, dist: number, full: boolean, t: number, dt: number): void {
  let w = wingmen.get(p.id);
  if (!w) {
    const shade: ShadeUniform = { value: new THREE.Vector2(1, 1) };
    const rigs = [0, 1].map(() => buildAnimal("sharkjet", TEAMS[visTeam(p.team)].color));
    w = { rigs, mats: rigs.flatMap((rig) => ownShade(rig.root, shade)), shade, up: 0, at: [new THREE.Vector3(), new THREE.Vector3()] };
    for (const rig of rigs) scene.add(rig.root);
    wingmen.set(p.id, w);
  }
  const up = Math.max(0, jetsLeft(p) - 1);
  const u = p.launchT > 0 ? 1 - p.launchT / FLEET.launchTime : 1;
  const form = u * u * (3 - 2 * u);
  const sinH = Math.sin(at.h);
  const cosH = Math.cos(at.h);
  const bank = v.rig.body.rotation.z;
  const size = craftSize(p);
  w.shade.value.copy(v.shade.value);
  for (let i = 0; i < 2; i++) {
    const rig = w.rigs[i];
    if (i >= up) {
      rig.root.visible = false;
      if (i < w.up && dist < 120) {
        // Shot out of the formation.
        const c = w.at[i];
        fx.blast(c.x, c.y + 0.6, c.z, true);
        fx.burst(c.x, c.y + 0.7, c.z, ["#4a3d3a", "#ffb347", "#6a7c96", "#ff6a2e"], 22, 8, 12, 0.26);
      }
      continue;
    }
    const side = i === 0 ? 1 : -1;
    const back = 1.4 * (i + 1) * (1 - form) + FLEET.wingBack * form + Math.sin(t * 0.9 + i * 2 + p.id) * 0.12 * form;
    const out = side * (FLEET.wingSide + Math.sin(t * 0.7 + i * 3 + p.id) * 0.1) * form;
    // Banked over, the wing on the inside of the turn drops and the other rises.
    const lift = Math.sin(bank) * out * 0.7;
    wingAt.set(at.x - sinH * back + cosH * out, at.y + lift + Math.sin(t * 2.3 + i * 2.1 + p.id) * 0.08 * form, at.z - cosH * back - sinH * out);
    // Each lags the leader by a hair, so the flight breathes instead of moving as one.
    if (u < 1 || w.at[i].distanceToSquared(wingAt) > 16) w.at[i].copy(wingAt);
    else w.at[i].lerp(wingAt, Math.min(1, dt * 26));
    rig.root.position.copy(w.at[i]);
    rig.root.rotation.y = at.h;
    rig.root.scale.setScalar(size);
    rig.body.rotation.copy(v.rig.body.rotation);
    rig.body.position.y = v.rig.body.position.y;
    rig.root.visible = full && v.rig.root.visible;
    if (!full) {
      if (dist > TOKEN_RANGE) crowd.token(rig, w.at[i].x, w.at[i].y, w.at[i].z, at.h, w.shade.value.x, w.shade.value.y);
      else crowd.body(v.key, rig, w.shade.value.x, w.shade.value.y);
    }
  }
  w.up = up;
}

/** Keeps anything of a flight that isn't up this frame out of the picture. */
function groundWingmen(): void {
  for (const [id, w] of wingmen) {
    const p = match.players[id];
    if (p && p.craft === JETS && p.out <= 0 && views[id]?.shown && !staged) continue;
    w.up = 0;
    for (const rig of w.rigs) rig.root.visible = false;
  }
}

/** A sunk ship: fires all along it, over on its side and down by the bow, and the sea closes over it. */
function stepSink(v: PlayerView, dt: number): void {
  const k = v.sink;
  if (!k) return;
  const r = v.rig;
  k.t += dt;
  const u = Math.min(1, k.t / 3);
  const down = u * u;
  r.root.position.set(k.x, SEA_Y - down * 7.5, k.z);
  r.root.rotation.y = k.h;
  r.body.position.y = 0;
  r.body.rotation.set(0.5 * u, 0, -0.42 * u * (2 - u));
  const sinH = Math.sin(k.h);
  const cosH = Math.cos(k.h);
  if (Math.random() < dt * 9 * (1.2 - u)) {
    const along = (Math.random() - 0.5) * 8;
    const [x, z] = [k.x + sinH * along, k.z + cosH * along];
    fx.blast(x, SEA_Y + 1.4 - down * 2, z, true);
    if (Math.hypot(x - camera.position.x, z - camera.position.z) < 60) shake = Math.max(shake, 0.14);
  }
  if (Math.random() < dt * 40) {
    const along = (Math.random() - 0.5) * 9;
    const side = (Math.random() - 0.5) * 3.4;
    fx.burst(k.x + sinH * along + cosH * side, SEA_Y + 0.2, k.z + cosH * along - sinH * side, ["#ffffff", "#d8f6f7", "#9fe3f0"], 2, 2 + 3 * u, 9, 0.3);
  }
  if (k.t > 3) {
    for (let i = 0; i < 3; i++) fx.burst(k.x, SEA_Y + 0.2, k.z, ["#ffffff", "#d8f6f7", "#9fe3f0"], 14, 5 + i * 2, 12, 0.34);
    v.sink = undefined;
    r.root.visible = false;
  }
}

/** The Big Rig Duck's horn going out over the ground: a ring in its team's color that runs out to where it reaches. */
const hornWaves: Array<{ x: number; z: number; t: number; team: number }> = [];
const hornRings: Array<{ ring: LandRing; paint: THREE.MeshBasicMaterial }> = [];
const HORN_WAVE = 0.7;
function hornRingsOut(dt: number): void {
  for (let i = hornWaves.length - 1; i >= 0; i--) if ((hornWaves[i].t += dt) > HORN_WAVE || staged) hornWaves.splice(i, 1);
  hornWaves.length = Math.min(hornWaves.length, 6);
  hornWaves.forEach((w, i) => {
    let r = hornRings[i];
    if (!r) {
      const paint = ringPaint("#ffffff");
      hornRings.push((r = { paint, ring: new LandRing(paint) }));
    }
    if (!r.ring.mesh.parent) scene.add(r.ring.mesh);
    const k = w.t / HORN_WAVE;
    r.paint.color.set(TEAMS[w.team].light);
    r.paint.opacity = Math.min(1, (1 - k) * 2);
    r.ring.lay(w.x, w.z, RIG.hornRadius * Math.min(1, 0.25 + 1.5 * k), surfaceHeight);
  });
  for (let i = hornWaves.length; i < hornRings.length; i++) hornRings[i].ring.mesh.visible = false;
}
/** Rockets you've already been warned are coming down on you. */
const clusterTold = new Set<number>();

/** Flying the Stealth Eagle, a gold ring round each teammate a GRAB would take from about here: bright once they're in reach. */
const liftRings: LandRing[] = [];
const liftPaint = [1, 0.4].map((o) => {
  const paint = ringPaint("#ffc22e");
  paint.opacity = o;
  return paint;
});
/** How much farther than its reach the rings show (m). */
const LIFT_SHOWN = 16;
function liftMarks(t: number): void {
  const me = myPlayer();
  let n = 0;
  if (!staged && phase === "play" && me && !match.over && liftReady(match, me)) {
    const now = liftable(match, me);
    for (const o of now.length ? now : liftable(match, me, LIFT_SHOWN)) {
      const ring = (liftRings[n] ??= new LandRing(liftPaint[0]));
      if (!ring.mesh.parent) scene.add(ring.mesh);
      ring.mesh.material = liftPaint[now.length ? 0 : 1];
      const at = drawn(o);
      ring.lay(at.x, at.z, now.length ? 1.9 + Math.sin(t * 9) * 0.18 : 1.6, surfaceHeight);
      n++;
    }
  }
  for (let i = 0; i < liftRings.length; i++) liftRings[i].mesh.visible = i < n;
}

/**
 * The rings a Shark Carrier's bite puts on the water. Yours: gold round the rival FIRE would go for. And once anybody's
 * jaws are open, round who they're for and then where they'll shut: red for a rival's, which is the place to get out of.
 */
function jawMarks(t: number): void {
  const me = myPlayer();
  let n = 0;
  const ring = (paint: THREE.MeshBasicMaterial, x: number, z: number, r: number): void => {
    const mark = (jawRings[n++] ??= new LandRing(jawPaint));
    if (!mark.mesh.parent) scene.add(mark.mesh);
    mark.mesh.material = paint;
    mark.mesh.visible = true;
    mark.lay(x, z, r, surfaceHeight);
  };
  if (!staged && phase === "play" && !match.over) {
    const prey = me.def.ship && biteButton.on && !hud.paused ? bitePrey(match, me, 1.5) : null;
    if (prey) {
      const at = drawn(prey);
      ring(jawPaint, at.x, at.z, 2.3 + Math.sin(t * 9) * 0.2);
    }
    for (const p of match.players) {
      const v = views[p.id];
      if (!p.def.ship || !v?.bite || p.out > 0 || !v.shown || n >= 8) continue;
      const to = v.bite.to >= 0 ? match.players[v.bite.to] : undefined;
      const prey = to && to.out <= 0 ? { ...drawn(to) } : null;
      const spot = biteRing(v.bite, drawn(p), prey);
      if (spot) ring(shellPaint[p.team === myTeam() ? 0 : 1], spot.x, spot.z, spot.r);
    }
  }
  for (let i = n; i < jawRings.length; i++) jawRings[i].mesh.visible = false;
}

/** Where every shell in the air will come down, and your own deck gun's aim. */
function shellMarks(t: number): void {
  let n = 0;
  if (!staged && phase === "play") {
    for (const f of match.fires) {
      if (n >= 8) break;
      // The Big Rig Duck's rocket comes back down where it went up, and its cluster lands all round that: the bomblet
      // that drops straight on keeps the ring there till it's in.
      if (f.style === "rigrocket" || (f.style === "bomblet" && Math.abs(f.vx) + Math.abs(f.vz) < 0.3)) {
        if (f.style === "rigrocket" && !clusterTold.has(f.id)) {
          clusterTold.add(f.id);
          if (clusterTold.size > 60) clusterTold.delete(clusterTold.values().next().value!);
          const me = myPlayer();
          if (me.out <= 0 && f.team !== me.team && Math.hypot(f.x - me.x, f.z - me.z) < CLUSTER_REACH + 1) {
            hud.call("CLUSTER ROCKET! MOVE!", TEAMS[1].light);
            sfx.incoming(0);
          }
        }
        if (Math.hypot(f.x - camera.position.x, f.z - camera.position.z) > 110) continue;
        const ring = (shellRings[n] ??= new LandRing(shellPaint[0]));
        if (!ring.mesh.parent) scene.add(ring.mesh);
        ring.mesh.material = shellPaint[f.team === myTeam() ? 0 : 1];
        ring.lay(f.x, f.z, CLUSTER_REACH, surfaceHeight);
        n++;
        continue;
      }
      if (f.style !== "mortar") continue;
      let to = shellLands.get(f.id);
      if (!to) {
        let { x, y, z, vy } = f;
        for (let i = 0; i < 400 && (vy > 0 || y > surfaceHeight(x, z)); i++) {
          x += f.vx * STEP;
          z += f.vz * STEP;
          vy -= tune.gravity * STEP;
          y += vy * STEP;
        }
        shellLands.set(f.id, (to = { x, z }));
        if (shellLands.size > 80) shellLands.delete(shellLands.keys().next().value!);
        // Told as it's fired: whoever is under it has a second or two to move.
        const me = myPlayer();
        const under = me.out <= 0 && f.team !== me.team && Math.hypot(to.x - me.x, to.z - me.z) < FLEET.gunRadius + (me.def.ship ? FLEET.hullHalf : 1);
        if (under && (me.craft === 0 || me.y - surfaceHeight(me.x, me.z) < FLEET.gunTall)) {
          hud.call("SHELL INCOMING!", TEAMS[1].light);
          sfx.incoming(0);
        }
      }
      if (Math.hypot(to.x - camera.position.x, to.z - camera.position.z) > 110) continue;
      const ring = (shellRings[n] ??= new LandRing(shellPaint[0]));
      if (!ring.mesh.parent) scene.add(ring.mesh);
      ring.mesh.material = shellPaint[f.team === myTeam() ? 0 : 1];
      ring.lay(to.x, to.z, FLEET.gunRadius, surfaceHeight);
      n++;
    }
  }
  shellPaint[1].opacity = 0.65 + Math.sin(t * 13) * 0.3;
  for (let i = n; i < shellRings.length; i++) shellRings[i].mesh.visible = false;
  const me = myPlayer();
  const aiming = phase === "play" && !staged && !hud.paused && me.out <= 0 && !!me.def.ship && deckAim.on;
  if (!aiming) {
    if (aimRing) aimRing.mesh.visible = false;
    if (aimDots) aimDots.mesh.visible = false;
    return;
  }
  if (!aimRing || !aimDots) {
    aimRing = new LandRing(aimPaint);
    aimDots = new ShellDots("#ffe28a");
    scene.add(aimRing.mesh, aimDots.mesh);
  }
  const loaded = me.throwCd <= 0;
  aimRing.mesh.material = loaded ? aimPaint : aimWaitPaint;
  aimPaint.opacity = 0.82 + Math.sin(t * 9) * 0.16;
  aimRing.lay(deckSpot.x, deckSpot.z, FLEET.gunRadius, surfaceHeight);
  const at = { ...drawn(me) };
  (aimDots.mesh.material as THREE.MeshBasicMaterial).color.set(loaded ? "#ffe28a" : "#c3ccd9");
  aimDots.lay(shellPath({ x: at.x, y: at.y, z: at.z, heading: at.h }, deckSpot), tune.gravity, (t * 1.6) % 1);
}

/**
 * A plane boosting: the Jet Raven's afterburners light, the Glide Fish shoots a water jet and streams little trails
 * from its tail and fin tips, the Eagle and the Bat stream wind off their wing tips (and hold their wings out, see
 * animate). It kicks off with a whoosh and a puff, and your own boost widens the view.
 */
function boostLook(v: PlayerView, p: Match["players"][number], t: number, dt: number, dist: number, unseen = false): void {
  const on = p.boostOn && p.out <= 0 && !unseen;
  const look = BOOST_LOOK[lookOf(p.def)];
  const lit = on || (partying(v) && partyBurns(v));
  const k = (v.boostK = Math.max(0, Math.min(1, (v.boostK ?? 0) + (lit ? dt * 6 : -dt * 4))));
  if (on && !v.boosting) {
    const dx = p.x - camera.position.x;
    const dz = p.z - camera.position.z;
    const d = Math.hypot(dx, dz) || 1;
    const near = v.me ? 1 : distanceGain(d);
    if (near > 0.01) sfx.boost((dx * -Math.cos(camYaw) + dz * Math.sin(camYaw)) / d, near);
    if (dist < 60) {
      const bx = p.x - Math.sin(p.heading) * 1.4;
      const bz = p.z - Math.cos(p.heading) * 1.4;
      fx.burst(bx, p.y + 1, bz, look?.colors.map((c) => `#${c.getHexString()}`) ?? ["#ffffff"], 8, 3, 0, 0.2);
    }
    if (v.me) {
      fovKick = Math.max(fovKick, 6);
      buzz(25);
    }
  }
  v.boosting = on;
  if (!look) return;
  const r = v.rig;
  if (look.flames && (k > 0 || v.flames)) {
    if (!v.flames) {
      v.flames = look.flames.map(([x, y, z]) => {
        const f = new THREE.Mesh(look.jet ? jetGeo : flameGeo, flameMat);
        f.position.set(x, y, z);
        f.renderOrder = 7;
        r.body.add(f);
        return f;
      });
    }
    for (let i = 0; i < v.flames.length; i++) {
      const f = v.flames[i];
      f.visible = k > 0.02;
      if (!f.visible) continue;
      // A flickering flame that grows as the boost comes on.
      const flick = 0.82 + Math.random() * 0.36 + Math.sin(t * 47 + i * 2.1) * 0.08;
      const wide = 0.7 + 0.3 * k;
      f.scale.set(wide, wide, (look.flameLen ?? 1) * k * flick);
    }
  }
  // Trails from the near ones only, and thinner as the spark pool fills. Off the wingtips, only up where those trail
  // (see contrail.ts); off a tail, anywhere.
  if (!on || !r.root.visible || dist > 70 || Math.random() < fx.load * 0.8) return;
  const sky = contrails.peek(p.id)?.high ?? false;
  r.root.updateMatrixWorld(true);
  const life = 0.5 + 0.2 * fx.amount;
  for (let i = 0; i < look.trails.length; i++) {
    const [x, y, z] = look.trails[i];
    if (x !== 0 && !sky) continue;
    trailAt.set(x, y, z);
    if (x !== 0) flexTip(v, trailAt);
    r.body.localToWorld(trailAt);
    const c = look.colors[(Math.random() * look.colors.length) | 0];
    fx.spray(trailAt.x, trailAt.y, trailAt.z, 0, 0, 0, 0.12, c, p.def.id === "flyfish" ? 0.2 : 0.14, 0, 2, life, -Infinity);
  }
}

/** Stars circling the head while an animal is stunned, plus the cinched capture net wrap when netted. */
function dizzy(v: PlayerView, p: Match["players"][number], t: number, dt: number): void {
  if (v.netHoldT && v.netHoldT > 0) v.netHoldT = Math.max(0, v.netHoldT - dt);
  if (p.stun <= 0 || p.out > 0) {
    if (v.stars) v.stars.visible = false;
    if (v.netWrap) v.netWrap.visible = false;
    v.netHoldT = 0;
    return;
  }
  if (!v.stars) {
    v.stars = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const star = new THREE.Mesh(starGeo, dizzyMat);
      const a = (i / 3) * Math.PI * 2;
      star.position.set(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55);
      v.stars.add(star);
    }
    const top = new THREE.Box3().setFromObject(v.rig.head).max.y - v.rig.root.position.y;
    v.stars.position.y = Math.max(1.4, top + 0.3);
    v.rig.root.add(v.stars);
  }
  v.stars.visible = true;
  // Over on their side, their stars come down with them.
  v.starsUp ??= v.stars.position.y;
  v.stars.position.y = v.starsUp * (1 - 0.35 * Math.min(1, v.tip?.k ?? 0));
  v.stars.rotation.y = t * 6;
  v.stars.children.forEach((c, i) => {
    c.position.y = Math.sin(t * 8 + i * 2) * 0.08;
    c.rotation.y = t * 9;
  });

  const netted = p.netT > 0 || (v.netHoldT ?? 0) > 0;
  if (netted) {
    if (!v.netWrap) {
      const wrap = new THREE.Group();
      const cage = new THREE.Mesh(netCageGeo, netRopeMat);
      wrap.add(cage);
      const ringA = new THREE.Mesh(netCinchGeo, netRimMat);
      ringA.rotation.x = Math.PI / 2;
      ringA.position.y = -0.35;
      wrap.add(ringA);
      const ringB = new THREE.Mesh(netCinchGeo, netRimMat);
      ringB.rotation.set(Math.PI * 0.32, 0.5, 0.3);
      wrap.add(ringB);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const w = new THREE.Mesh(netWeightGeo, netWeightMat);
        w.position.set(Math.cos(a) * 0.94, -0.35, Math.sin(a) * 0.94);
        wrap.add(w);
      }
      wrap.position.y = 0.9;
      v.rig.root.add(wrap);
      v.netWrap = wrap;
    }
    v.netWrap.visible = true;
    const wiggle = Math.sin(t * 22 + p.id) * 0.07;
    v.netWrap.rotation.set(wiggle, t * 1.2, -wiggle);
    const pulse = 1 + Math.sin(t * 16) * 0.04;
    v.netWrap.scale.set(pulse, 1 / pulse, pulse);
  } else if (v.netWrap) {
    v.netWrap.visible = false;
  }
}

/** Pick screen turntable camera, or up close with the cast on the title screen, the live match behind them. */
function placeSelectCamera(t: number): void {
  if (phase === "title" && titleCast) return titleCast.place(camera, t, settings.reduceMotion);
  const p = myPlayer();
  const spot = riderSpot();
  if (spot) {
    const side = riderSide();
    const g = podiumGround(spot.x, spot.z);
    camPos.set(spot.x + spot.dx * riderDist() + spot.dz * side, g + 1.9, spot.z + spot.dz * riderDist() - spot.dx * side);
    camLook.set(spot.x + spot.dz * side, g + (riderLow() ? 0.1 : 0.65), spot.z - spot.dx * side);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    return;
  }
  const a = p.heading + Math.PI * 0.75 + t * 0.38;
  const r = 6.2;
  camPos.set(p.x + Math.sin(a) * r, p.y + 2.6, p.z + Math.cos(a) * r);
  camLook.set(p.x, p.y + 0.5, p.z);
  camera.position.copy(camPos);
  camera.lookAt(camLook);
}

/** A call out for heading home with a flag. Crossing into enemy land needs none: the ticker turns red and says so. */
function watchLands(): void {
  const me = myPlayer();
  const land = landOf(me.z);
  if (land !== lastLand) {
    if (land === myTeam() && me.carrying >= 0) hud.call("HOME STRETCH!", TEAMS[0].color);
    lastLand = land;
  }
}

/** Calls for the closing seconds, made once a match. */
const said = { thirty: false, ten: false, almost: false };
function watchClock(): void {
  if (match.over) return;
  if (match.mode === "hoard") {
    if (!said.almost && match.scores[myTeam()] >= HOARD_TARGET * 0.85) {
      said.almost = true;
      cue("almost");
    }
    return;
  }
  if (!said.thirty && match.timeLeft <= 30) {
    said.thirty = true;
    cue("thirty");
  }
  if (!said.ten && match.timeLeft <= 10) {
    said.ten = true;
    cue("ten");
  }
}

/** Your points float up over your head as you earn them. */
let shownMine = 0;
const headAt = new THREE.Vector3();
function watchScore(): void {
  const me = myPlayer();
  const gain = me.score - shownMine;
  shownMine = me.score;
  if (gain <= 0) return;
  const at = drawn(me);
  headAt.set(at.x, at.y + 3.2 - dip(at.x - camera.position.x, at.z - camera.position.z), at.z).project(camera);
  if (headAt.z > 1) return;
  // The view may be the DS top screen rather than the whole window.
  hud.floatText(viewRect.left + (headAt.x * 0.5 + 0.5) * viewRect.width, viewRect.top + (-headAt.y * 0.5 + 0.5) * viewRect.height, `+${gain}`);
}

let baseFov = 60;
/** The window size the view was last laid out for. */
let laidW = 0;
let laidH = 0;
let viewRect = { left: 0, top: 0, width: 1, height: 1 };
function resize(): void {
  laidW = window.innerWidth;
  laidH = window.innerHeight;
  // DS mode (phone upright) shrinks the view to the top screen.
  const split = applyDs(app);
  const w = split ? split.top.w : window.innerWidth;
  const h = split ? split.top.h : window.innerHeight;
  // The canvas itself is resized in the frame, just before it is drawn.
  sizer.size(w, h);
  camera.aspect = w / h;
  // Wider view on short landscape phones so the sides don't feel cramped,
  // and a touch wider on the squarer DS top screen so you see round you.
  baseFov = w / h > 1.9 ? 58 : w / h < 1.5 ? 66 : 62;
  camera.fov = baseFov;
  camera.updateProjectionMatrix();
  setInkScale(camera.fov, h);
  hud.layout(split);
  viewRect = renderer.domElement.getBoundingClientRect();
}
window.addEventListener("resize", resize);
window.visualViewport?.addEventListener("resize", resize);
window.addEventListener("orientationchange", () => {
  resize();
  // iPhones can report the old size for a moment after turning.
  window.setTimeout(resize, 300);
});
resize();

let acc = 0;
/**
 * The most match time one frame catches up on: three steps. After a slow frame
 * (a phone busy with something else for a moment) the match runs a little
 * behind rather than crowding six steps into the next frame, which made that
 * frame slow too and could keep the game stuttering for a while.
 */
const CATCH_UP = STEP * 3;
let last = performance.now();
/** Your animal's drawn position, for see-through trees and the shadows round you. */
const focus = new THREE.Vector3();
const errorScreen = domErrorScreen();
/** Skips a frame that throws, and stops the game when they keep coming or a match can't be built (see stumble.ts). */
const frames = new FrameGuard({
  again: () => requestAnimationFrame(frame),
  report: (err) =>
    window.setTimeout(() => {
      throw err;
    }),
  up: () => errorScreen.up(),
  stopped() {
    errorScreen.down();
    try {
      // The kept match goes and isn't kept again as the page closes: a match that breaks the game would otherwise come
      // straight back each time the game opened, and break it again.
      leaving = true;
      clearSession();
      music.stop();
    } catch {
      // The page broke before it was all set up: there is no kept match to let go of yet.
    }
  },
});
function frame(now: number): void {
  frames.run(drawFrame, now);
}

/** Everything drawn goes by where the sea stands in this match now, and in the replay after it, by where it stood then. */
function placeSea(): void {
  const { tide } = match.field;
  const shown = tide && podium?.phase === "replay" ? podium.replay : null;
  setSeaLevel(shown && tide ? tideLevel(tide, shown.matchTime) : match.field.level);
}

/** The match's clock when the tide was last looked at. */
let tideSeen = 0;
/** The harbor's horn and one short line, 15 seconds before the tide turns (see tide.ts). */
function callTide(): void {
  const before = tideSeen;
  tideSeen = match.time;
  const to = match.field.tide && phase === "play" && !match.over ? turnCalled(before, match.time) : null;
  if (!to) return;
  const me = myPlayer();
  const ship = me.out <= 0 && isCarrier(me) ? shipAt(me) : null;
  const upChannel = to === "low" && !!ship && !!seaRoom(match.field).wayOut(ship.x, ship.z);
  sfx.tideHorn(to === "high");
  hud.tide(tideLine(to, upChannel), to === "high", upChannel);
}

function drawFrame(now: number): void {
  // Safari can take the 3D view away without telling the page (no webglcontextlost): the HUD went on over a bare
  // sky. Ask every frame, and put it back the same way.
  if (renderer.getContext().isContextLost()) {
    recoverLostView();
    return;
  }
  // On a 120 Hz screen every other refresh is skipped, for an even 60 (see perf.ts).
  // A frame with a size change waiting is never skipped, so the canvas is never left wiped.
  // Behind the title, the pick screen and the pause menu it's 30 (see IDLE_FPS).
  pacer.idle = phase === "title" || phase === "select" || stillView();
  const work = frameWork({ hidden: document.hidden, still: stillView(), sizeDue: sizer.due, stillFrames, online: !!net });
  if (!work.runLoop) {
    last = Math.max(last, now);
    if (isSoftwareGl) window.setTimeout(() => requestAnimationFrame(frame), 180);
    else requestAnimationFrame(frame);
    return;
  }
  if (!isSoftwareGl && !pacer.tick(now) && !sizer.due) {
    requestAnimationFrame(frame);
    return;
  }
  placeSea();
  // The frame before this one is on the glass: the loading screen lifts after a few (see loading.ts).
  loading.drew();
  const work0 = performance.now();
  clock?.begin();
  const gap = frameGap(last, now);
  const dt = Math.min(0.1, gap / 1000);
  last = Math.max(last, now);
  // On TrueAIGaming.com the game's frame can take its new size after the
  // phone's turn events have fired, so check the size every frame too.
  if (window.innerWidth !== laidW || window.innerHeight !== laidH) resize();
  // The pad is read once a frame; Escape, P or its Menu button pause a match.
  controls.poll(dt);
  if (controls.pauseQueued) {
    controls.pauseQueued = false;
    if ((phase === "play" || phase === "countdown") && !hud.paused && !match.over && !photo) hud.pause();
  }
  clock?.lap("input");
  // The countdown runs on timers, and a browser can hold a tab's timers back (one put behind another, a phone
  // waking): if the frames have gone on well past GO!, the match starts from here instead of waiting on them.
  if (phase === "countdown" && now > countdownEnds + 1500) endCountdown(countdownRun);
  // Online, nobody's game stops for one player: no pausing and no hit stop.
  if (hitStop > 0 && !net) {
    hitStop -= dt;
  } else if (phase === "title") {
    // Live autonomous game plays in the background on the Main Menu!
    if (match.over) {
      startTitleDemo();
    } else {
      acc = Math.min(acc + dt, CATCH_UP);
      while (acc >= STEP) {
        snapshot();
        match.players[0].cpu = true;
        step(match, NO_INPUT);
        clock?.lap("physics");
        handleEvents(true);
        clock?.lap("update");
        acc -= STEP;
      }
      alpha = acc / STEP;
    }
  } else if (phase === "play" && (!hud.paused || net)) {
    islandPlayed = true;
    // Just after your knockout the match eases through a beat of slow motion, so it lands.
    const slow = slowMo > 0 && !net;
    slowMo = Math.max(0, slowMo - dt);
    acc += slow ? dt * 0.35 : dt;
    // Online the match keeps time with the other players, so it always catches up.
    if (!net) acc = Math.min(acc, CATCH_UP);
    while (acc >= STEP) {
      if (net?.role === "guest") {
        guestStep(net);
        clock?.lap("physics");
      } else {
        snapshot();
        if (net?.role === "host") hostStep(net);
        else {
          const input = humanInput();
          clock?.lap("input");
          if (nukeParam && !dailyRun && myPlayer().def.special === "nuke") myPlayer().nukeKills = tune.nukeKills;
          step(match, input);
        }
        clock?.lap("physics");
        if (match.mode === "conquest") {
          const pMe = myPlayer();
          if (pMe && pMe.out <= 0) {
            for (const cf of match.controlFlags) {
              if (Math.hypot(pMe.x - cf.x, pMe.z - cf.z) <= cf.capRadius + 10) {
                recentCapFlags.set(cf.id, match.time);
              }
            }
          }
        }
        sampleReplayFrame();
        handleEvents(false);
        clock?.lap("update");
      }
      acc -= STEP;
    }
    alpha = acc / STEP;
    if (net?.role === "guest") guestDraw(net, now / 1000, dt);
    callTide();
  } else alpha = 1;
  if (work.updateScene) {
  placeSea();
  const me = myPlayer();
  // Aiming the Tank Turtle's cannon, the view swings in behind the barrel and zooms in.
  // (The Night Bat in its sniping position too, out of its side, once it has banked over; zoomed in less: it's still flying.)
  const batSnipes = me.def.weapon === "belly" && me.gunMode === 1;
  const scoped = phase === "play" && !hud.paused && me.out <= 0 && (batSnipes ? holdingSide(me) && me.scopeT >= tune.snipeSet : me.def.weapon === "sniper" && (me.scopeT > 0 || me.snipeQueued || (controls.fire && me.stun <= 0)));
  if (scoped !== wasScoped) {
    wasScoped = scoped;
    if ((me.def.weapon === "sniper" || batSnipes) && phase === "play") sfx.scope(scoped);
  }
  scopeK += ((scoped ? 1 : 0) - scopeK) * Math.min(1, dt * 7);
  if (scopeK < 0.002) scopeK = 0;
  scopePitch += (me.aimPitch - scopePitch) * Math.min(1, dt * 30);
  if (sideAim.side) {
    camTarget.set(sideAim.x, sideAim.y, sideAim.z);
    if (scopeK <= 0) sideSpot.copy(camTarget);
    else sideSpot.lerp(camTarget, Math.min(1, dt * 24));
  }
  // On another phone this one times its own aim for the sights (see showScope).
  if (controls.fire && me.stun <= 0 && me.def.weapon === "sniper") guestScopeT += dt;
  else if (!me.snipeQueued) guestScopeT = 0;
  const stuntCam = me.rollT > 0 || me.loopT > 0;
  const myBite = phase === "play" && me.def.ship && me.out <= 0 && !hud.paused ? views[me.id]?.bite : undefined;
  if (me.stun <= 0) {
    const turn = wrapAngle(me.heading - camYaw) * Math.min(1, dt * (scoped ? 12 : stuntCam ? Math.max(camTurnRate(settings), 8) : camTurnRate(settings)));
    // (A ship's bow whips round to whoever it bites. The view doesn't, least of all with Reduce motion.)
    const most = myBite ? dt * (settings.reduceMotion ? 0.9 : 2.2) : Infinity;
    camYaw += Math.max(-most, Math.min(most, turn));
  }
  if (phase === "play" && me.def.ship) {
    const at = { ...drawn(me) };
    const prey = myBite && myBite.to >= 0 ? match.players[myBite.to] : undefined;
    const ring = myBite ? biteRing(myBite, at, prey && prey.out <= 0 ? { ...drawn(prey) } : null) : null;
    biteCam.update(dt, myBite, at, ring, ring ? biteFrom(at, ring) : 1, settings.reduceMotion);
  } else biteCam.reset();
  dogCam.brim = hud.brim;
  dogCam.brimWide = hud.brimWide;
  dogCam.thumbs = hud.thumbs;
  dogCam.shape = camera.aspect;
  if (phase === "play" && !settings.reduceMotion) dogCam.update(dt, match, me, drawn(me).h, settings.leftHanded);
  else dogCam.reset();
  if (phase === "play" && !settings.reduceMotion) blastView.update(dt, me.out <= 0 && me.stun <= 0 && !controls.fire);
  else blastView.reset();
  rainWatch = phase === "play" && me.out <= 0 ? (raining(me) ? 1.3 : Math.max(0, rainWatch - dt)) : 0;
  const drawBack = rainWatch > 0 && !settings.reduceMotion ? 1 : 0;
  rainView += (drawBack - rainView) * Math.min(1, dt * (drawBack ? 2.8 : 1.7));
  if (rainView < 0.002) rainView = 0;
  if (phase === "title" || phase === "select") deckCam.reset();
  else if (!podium) {
    deckSpot.lerp(camTarget.set(deckAim.x, surfaceHeight(deckAim.x, deckAim.z), deckAim.z), deckAim.on ? Math.min(1, dt * 22) : 0);
    const e = deckEye;
    camera.getWorldDirection(camFwd);
    // What it was looking at, a fair way out in front.
    const reach = Math.max(8, Math.min(40, camera.position.distanceTo(camLook)));
    [e.x, e.y, e.z] = [camera.position.x, camera.position.y, camera.position.z];
    [e.tx, e.ty, e.tz] = [e.x + camFwd.x * reach, e.y + camFwd.y * reach, e.z + camFwd.z * reach];
    // Pushing off, launching or a hit that knocks you out ends the watching.
    watchShell = me.def.ship && me.out <= 0 && !settings.reduceMotion && Math.hypot(controls.steerX, controls.steerY) < 0.35 ? Math.max(0, watchShell - dt) : 0;
    if (deckCam.update(dt, me, e, me.x, me.z, (deckAim.on || watchShell > 0) && !hud.paused, craftLost, settings.reduceMotion)) {
      // Back aboard: the usual view starts over from behind the ship, and the picture sweeps there from where it was.
      camYaw = me.heading;
      placeCamera(1);
      craftLost = false;
    }
  }
  shake = Math.max(0, shake - dt * TRAUMA_DECAY);
  kick.update(dt);
  if (settings.reduceMotion) landing.reset();
  else if (!hud.paused) {
    // How fast you'll hit the ground, from how fast you're going and how far there is to fall.
    const lands = Math.sqrt(me.vy * me.vy + 2 * tune.gravity * Math.max(0, me.y - surfaceHeight(me.x, me.z)));
    // (Knocked out, taking off or at the end of the match, it lets go of you gently, as it does for a shot.)
    landing.step(dt, me.vy, lands, me.onSurface, controls.fire || me.out > 0 || phase !== "play" || !landsWithView(me));
  }
  const t = now / 1000;
  let clear = 0;
  if (podium) {
    if (podium.phase === "podium") {
      // Trees between the camera and the whole lineup, back row and ends too, make way.
      podium.age += dt;
      const { stage } = podium;
      const back = PODIUM_SLOTS[PODIUM_SLOTS.length - 1].back;
      focus.set(stage.x - stage.dx * back, podiumGround(stage.x, stage.z) + 1, stage.z - stage.dz * back);
      const [ex, ez] = podiumSpot(stage, PODIUM_SLOTS.length - 1, podiumDist(), camera.fov, camera.aspect);
      clear = Math.hypot(ex - focus.x, ez - focus.z) + 1.5;
    } else {
      focus.copy(camera.position);
      clear = 3.5;
    }
  } else if (titleCast) {
    clear = titleCast.focus(focus);
  } else {
    const seen = drawn(me);
    focus.set(seen.x, seen.y + 1, seen.z);
  }
  world.update(t, match, camera.position, focus, clear);
  treeNews(focus);
  stepFlashes(dt);
  stepImpacts(dt);
  if (tracksOn !== world) {
    tracks.clear();
    contrails.clear();
    nukes.clear();
    miniNukes.clear();
    lasers.clear();
    dustPuffs.clear();
    driveTrails.clear();
    driveGlow.clear();
    wakes.clear();
    exhaust.clear();
    snowFx.clear();
    tracksOn = world;
  }
  syncViews(t, Math.max(dt, 1 / 240));
  // Looking down a gun's barrel, scraps right at the lens would fill the view.
  fx.update(dt, scopeK > 0.3 ? camera.position : undefined);
  nukes.update(dt, fx.amount, settings.calm);
  miniNukes.update(dt, fx.amount);
  laserFrame(dt);
  nukeWarning(t);
  dustPuffs.update(dt);
  stepClamp(dt);
  biteSplash.update(dt, camera.position);
  driveTrails.update(dt, settings.calm ? 0.5 : 1);
  wakes.update(dt);
  tracks.update(dt);
  airFx(dt, me);
  driveGlow.update(dt, settings.calm ? 0.6 : 1);
  exhaust.amount = fx.amount;
  exhaust.update(dt, camera);
  if (photo) photo.place(camera, focus);
  else if (podium) {
    if (podium.phase === "podium") placePodiumCamera(podium);
  }
  else if (phase === "select" || phase === "title") placeSelectCamera(t);
  else {
    // Turbo's kick, for your own ride. None with Reduce motion.
    const turbo = me.turboT > 0 && me.out <= 0 && phase === "play" && !settings.reduceMotion;
    if (phase === "play" && !hud.paused) surgeStep(surge, dt, turbo, turbo && !wasTurbo);
    if (settings.reduceMotion || phase !== "play") surge.x = surge.v = 0;
    wasTurbo = turbo;
    placeCamera(Math.min(1, dt * latencyProfile(settings.responsiveness).camFollowRate));
  }
  // The view widens a little with speed and more on Turbo, for a rush.
  fovKick = Math.max(0, fovKick - dt * 14);
  scopeKick = Math.max(0, scopeKick - dt * 4.5);
  // The view widens with speed and kicks on big moments, unless Reduce motion holds it steady.
  const runFov = phase === "play" && !settings.reduceMotion ? baseFov + Math.max(chase * CHASE_FOV, Math.min(6, Math.max(0, me.speed) * 0.3)) + (me.turboT > 0 ? 3 : 0) + SURGE.fov * surge.x * (settings.calm ? 0.5 : 1) + (me.boostOn ? 7 : 0) + (flies(me.def) ? rush.strength * 5 : 0) + fovKick * (settings.calm ? 0.4 : 1) : baseFov;
  // The sniper view zooms in to well under half the usual width.
  const flyFov = runFov * dogCam.lens;
  const jolt = settings.reduceMotion ? 0 : scopeKick * scopeKick * (settings.calm ? 3 : 7);
  const wantFov = flyFov + (baseFov * (me.def.weapon === "belly" ? 0.72 : 0.42) + jolt - flyFov) * scopeK;
  if (podium?.phase !== "replay" && Math.abs(wantFov - camera.fov) > 0.05) {
    camera.fov += (wantFov - camera.fov) * Math.min(1, dt * (4 + 10 * Math.min(1, surge.x) + 14 * dogCam.punch + 8 * dogCam.chase + 10 * Math.max(dogCam.rush, dogCam.braced) + 26 * scopeKick));
    camera.updateProjectionMatrix();
    setInkScale(camera.fov, viewRect.height);
  }
  // Rain/storm ambient weather audio during live play.
  const weatherGain = phase === "play" && !hud.paused ? Math.max(match.weather.rain, match.world.visualStorm ? 0.55 : 0) : 0;
  setWeatherAmbience(weatherGain);
  // Homing missile lock alert beep.
  missileBeepCd = Math.max(0, missileBeepCd - dt);
  if (phase === "play" && !hud.paused && match.missileLock && missileBeepCd <= 0) {
    sfx.missileAlert();
    missileBeepCd = 0.42;
  } else if (phase === "play" && !hud.paused && match.bombLock === 1 && missileBeepCd <= 0) {
    // A motorcycle alongside, getting a sticky bomb onto you.
    sfx.bombTick(0, 1.3, 0.2);
    missileBeepCd = 0.3;
  }
  if (phase === "play") {
    watchLands();
    watchClock();
    watchScore();
  }
  // Expire recent death X marks 5 seconds after respawn.
  if (deathMarks.length) deathMarks = deathMarks.filter((d) => d.expiresAt > match.time);
  if (phase === "play") {
    updateCoach();
    updateAcorn(t, dt);
  }
  updateAim(t);
  updateThreats(t);
  hud.after(inPicture(quarry(match, me)));
  hud.jaws(biteButton.on);
  updateWaypoint();
  } else {
    setWeatherAmbience(0);
  }
  hud.update(match, controls, viewYaw(), deathMarks);
  controls.nav?.frame();
  clock?.lap("update");
  const resized = sizer.apply(renderer, (_w, _h, ratio) => look.setPixelRatio(ratio));
  stillFrames = stillView() ? stillFrames + 1 : 0;
  perfHud?.beforeRender();
  if (perfHud?.overdraw) perfHud.drawOverdraw(scene, camera);
  else if (work.render || resized) look.render(scene, camera, now);
  if (clock) {
    clock.lap("render");
    clock.end();
  }
  perfHud?.afterRender({ gap, cpu: performance.now() - work0, playing: phase === "play", sharpness: sharpness.ratio, refresh: pacer.refresh, target: pacer.target });
  photo?.afterRender(renderer.domElement);
  if (phase === "play" && !hud.paused && !match.over) {
    // A warm phone stays at the frame rate and sharpness it has fallen to (see HeatWatch): each try back up drew
    // flat out and stuttered for seconds, and warmed it more.
    heat.push(now / 1000, performance.now() - work0);
    // Asked once a second: it sorts the last 600 frames.
    if (++heatAsk % 60 === 0 && heat.warm()) {
      steady.hold();
      sharpness.hold();
    }
    const ratio = sharpness.frame(gap);
    if (ratio !== null) setSharpness(ratio);
    holdSixty();
    if (!settings.batterySaver) {
      const aim = steady.frame(gap);
      if (aim !== null) {
        pacer.target = aim;
        sharpness.slowMs = slowFrame();
      }
    }
  }

  if (phase === "play" && !match.over) {
    // The music turns frantic for the finish.
    const close =
      match.mode === "hoard"
        ? Math.max(...match.scores) >= HOARD_TARGET * 0.85
        : match.mode === "conquest"
          ? Math.max(...match.scores) >= CONQUEST_TARGET * 0.85 || match.dominance.team >= 0
          : match.timeLeft <= 30;
    if (close && music.level !== 2) music.play(2);
  }
  if (phase === "play" && match.over) {
    phase = "results";
    // Carry kill-leader crown into the next round of the same mode!
    sessionCrownLeader = match.crownHolder;
    sessionCrownMode = match.mode;
    clearSession();
    if (net?.role === "host") hostOver(net);
    music.stop();
    window.setTimeout(() => {
      if (phase === "results") music.play(0);
    }, 2600);
    // A win throws confetti over the island.
    const mt = myTeam();
    const a = match.scores[mt];
    const b = match.scores[1 - mt];
    const won = a > b;
    if (won) {
      const me = myPlayer();
      for (let k = 0; k < 4; k++) fx.burst(me.x + (k - 1.5) * 2, me.y + 3, me.z, ["#ffd166", "#ff6b9a", TEAMS[0].color, "#7ee36b", "#ffffff"], 40, 10, 9, 0.3);
      views[myId()].cheer = 1.1;
    }
    const draw = a === b;
    window.setTimeout(() => {
      cue(won ? "win" : draw ? "draw" : "lose");
    }, 500);
    // Pay out points (not for test games with a forced clock or team size).
    const award =
      timeParam || nukeParam || params.has("per")
        ? null
        : progressStore.award(progress, match.world.id, myPlayer().score, a > b ? "win" : a === b ? "draw" : "loss", device, {
            animal: myPlayer().def.id,
            hard: !net && difficulty === "hard",
          });
    if (won && (match.mode === "capture" || match.mode === "conquest")) {
      commitDailyChallengeDeltas({ win: 1 });
    }
    let daily: DailyResult | undefined;
    if (award && dailyRun && !net) {
      const goal = goalProgress(dailyRun.goal, stats, a > b);
      if (goal.done && !dailyRunNotified) notifyDailyFlagLive(dailyRun);
      const cleared = goal.done ? (dailyClearedLive ?? progressStore.clearDaily(progress, dailyRun.key, device)) : null;
      if (cleared?.first) {
        award.gained += cleared.bonus;
        for (const id of cleared.opened) if (!award.opened.includes(id)) award.opened.push(id);
      }
      daily = {
        goal: goalText(dailyRun),
        have: goal.have,
        n: dailyRun.goal.n,
        done: goal.done,
        bonus: cleared?.bonus ?? 0,
        streak: progress.daily.streak,
      };
      hud.setGoal(null);
    }
    if (award) {
      progressStore.save(store, progress);
      cloud.push();
      if (award.opened.length) window.setTimeout(() => phase === "results" && cue("unlock"), 2600);
      else if (award.record) window.setTimeout(() => phase === "results" && cue("best"), 2200);
    }
    // The results card shows your rider's picture: take it now if no menu had the time to.
    const mineIs = myPlayer().def.id;
    if (!hasPortrait(mineIs)) setPortrait(mineIs, shootPortrait(renderer, mineIs, TEAMS[0].color));
    // First the five best line up on the island (see startPodium), then the results card.
    let results: () => void;
    if (net) {
      const players = [...names.entries()].map(([id, name]) => ({ name, score: match.players[id].score, mine: match.players[id].team === mt, you: false }));
      players.push({ name: myName(), score: myPlayer().score, mine: true, you: true });
      net = null;
      results = () => hud.showResults(match, stats, award, backToRoom, leaveOnline, award ? progress : undefined, { again: "BACK TO ROOM", change: "LEAVE", players });
    } else
      results = () =>
        hud.showResults(
          match,
          stats,
          award,
          () =>
            loadMatch(() => {
              if (dailyRun) return startDaily(dailyRun, true);
              freshMatch(true);
              startCountdown(true);
            }),
          () =>
            loadMenu(() => {
              sessionCrownLeader = -1;
              if (dailyRun) {
                endDaily();
                freshMatch(false);
                return showTitle();
              }
              freshMatch(false);
              showSelect();
            }),
          award ? progress : undefined,
          undefined,
          daily,
        );
    const horde = match.mode === "horde";
    startPodium(
      // In front of the winners' base; yours on a draw.
      b > a ? ((1 - mt) as 0 | 1) : mt,
      {
        title: horde ? (won ? "WAVES CLEARED" : "FLAG LOST") : won ? "VICTORY" : draw ? "DRAW" : "DEFEAT",
        color: won ? "#ffe066" : draw ? "#fffaf0" : TEAMS[1].color,
        line: horde && match.horde ? `WAVE ${match.horde.wave} OF ${match.horde.maxWaves}` : `YOUR TEAM ${a}  –  ${b} RIVALS`,
      },
      results,
    );
  }
  frames.drew();
  if (isSoftwareGl) window.setTimeout(() => requestAnimationFrame(frame), 180);
  else requestAnimationFrame(frame);
}

/** A new sharpness, made just before the next frame is drawn (changing it now would wipe the frame just drawn). */
function setSharpness(ratio: number): void {
  sizer.pixelRatio(ratio);
}

/** A new Graphics setting: new passes and sharpness, and the island rebuilt at the new detail. */
function applyGraphics(): void {
  if (settings.graphics === graphicsWas) return;
  sharpness = newSharpness();
  setSharpness(sharpness.ratio);
  world.dispose();
  world = makeWorld();
  // Shadows on or off changes every shader, so they're all built afresh.
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    for (const mat of Array.isArray(m) ? m : m ? [m] : []) mat.needsUpdate = true;
  });
  warmShaders();
}

/**
 * Starting a match or going back to a menu builds a new island, which stalls a phone for a moment: show the loading
 * screen first, then do it (see loading.ts). A second tap while one is waiting to start does nothing.
 */
function loadMatch(work: () => void, d: Daily | null = dailyRun): void {
  loading.loadThen("Loading match…", () => frames.must(work), () => matchCard(d?.world ?? worldId, d?.mode ?? mode), finishWarmers);
}
function loadMenu(work: () => void): void {
  loading.loadThen("Loading…", () => frames.must(work), undefined, finishWarmers);
}

function freshMatch(carryCrown = false): void {
  endPodium();
  replayRecorder.reset();
  clearSession();
  const lastMap = match.map;
  const lastWorld = match.world;
  if (match.time > 0) {
    lastPlans = match.brains.map((b) => b.history[0]);
    try {
      localStorage.setItem("flagcatch.lastPlans", JSON.stringify(lastPlans));
    } catch {
      // Private browsing
    }
  }
  installMatch(newMatch(params.has("seed") ? match.rng() * 1e9 : Math.floor(Math.random() * 2 ** 31), lastPlans, carryCrown), lastMap, lastWorld, true);
}

/** True when the game will open on the title: no kept match to put back, no autostart, no daily link. */
function bootsToTitle(): boolean {
  if (params.get("autostart") === "1" || params.get("daily") === "1") return false;
  try {
    return localStorage.getItem("flagcatch.match") === null;
  } catch {
    return true;
  }
}

/**
 * The match the first island is built for when the game doesn't open on the title. A kept match opens on that island
 * moments later (see resumeSession), so it's drawn in that match's weather: in any other it would be built twice.
 */
function firstMatch(): Match {
  const first = newMatch(Number(params.get("seed") ?? 1));
  try {
    const raw = localStorage.getItem("flagcatch.match");
    const bytes = raw?.startsWith("FC2:") ? base64ToBytes(raw.slice(4)) : null;
    const kept = bytes ? decodeCheckpoint(bytes) : null;
    if (kept?.setup.world === first.world.id) first.weather = kept.weather;
  } catch {
    // No storage, or a match that can't be read: it opens in its own weather.
  }
  return first;
}

/** Starts a brisk autonomous 8v8 background match for the Main Menu. `opening`: the game opens with one, its island and riders already up. */
function startTitleDemo(opening = false): void {
  const lastMap = match.map;
  const lastWorld = match.world;
  installMatch(opening ? match : titleDemoMatch(), lastMap, lastWorld, true, opening);
  acc = 0;
}

/** The Main Menu's background match: always on Home Isle, so the title's island is the same every time. */
function titleDemoMatch(): Match {
  const demo = createMatch({
    seed: Math.floor(Math.random() * 2 ** 31),
    humanAnimal,
    perTeam: 8,
    duration: 180,
    flagsPerTeam: 1,
    mode: "capture",
    map: mapFor(8),
    difficulty: "medium",
    world: "home",
  });
  demo.players[0].cpu = true;
  return demo;
}

/**
 * Makes `next` the match on screen: a new island if its map, world, perspective or weather differs, fresh views and
 * counters. One made on this phone (`ours`) takes the weather of the island it keeps; an online match's or the daily's is set.
 * With `standing`, its riders are on the island already.
 */
function installMatch(next: Match, lastMap = match.map, lastWorld = match.world, ours = false, standing = false): void {
  endPodium();
  recentCapFlags.clear();
  partied.clear();
  dailyRunNotified = false;
  dailyClearedLive = null;
  const prevTeam = match.players[match.localPlayerId]?.team ?? 0;
  const nextTeam = next.players[next.localPlayerId]?.team ?? 0;
  match = next;
  // The CPUs' water map, built now (behind the loading screen) rather than in the match's first step (see warmMatch).
  warmMatch(match);
  // A new team size, world or team perspective rebuilds the island visuals, and so does a Conquest island that a
  // match has been fought on. One nobody has played on yet (the pick screen's preview of it) is used as it stands,
  // so PLAY doesn't build the biggest island in the game a second time.
  const newIsland = match.map !== lastMap || match.world !== lastWorld || (match.mode === "conquest" && islandPlayed) || prevTeam !== nextTeam;
  // The weather is drawn into the island, so PLAY and PLAY AGAIN keep that too, as they do its time of day.
  if (ours && !newIsland) match.weather = world.weather;
  if (newIsland || !sameWeather(match.weather, world.weather)) {
    world.dispose();
    world = makeWorld();
  }
  if (!standing) rebuildViews();
  placeAcorn();
  coach.restart();
  stats = freshStats();
  deathMarks = [];
  lastDeathPos = null;
  lastKoByMePos = null;
  said.thirty = said.ten = said.almost = false;
  shownMine = 0;
  camYaw = myPlayer().heading;
  lastLand = landOf(myPlayer().z);
}

let worldPreview = 0;
function showSelect(): void {
  phase = "select";
  music.play(0);
  // Restore clean showcase match for the character turntable on the chosen world.
  freshMatch(false);
  match.players[0].cpu = false;
  hud.showSelect(
    humanAnimal,
    {
      mode,
      size: mapFor(perTeam).size,
      medic: humanMedic,
      difficulty,
      world: worldId,
      hordeWaves,
      hordeTeamSize,
      hordeMaxEnemies,
    },
    { progress, open: progressStore.unlocked(progress, unlockAll) },
    (id) => {
      unlockAudio();
      if (id !== humanAnimal) sfx.pick();
      swapAnimal(id);
      saveAnimal(id);
    },
    (setup) => {
      const { mode: picked, size } = setup;
      unlockAudio();
      if (picked !== sessionCrownMode) sessionCrownLeader = -1;
      humanMedic = isMedicAnimal(humanAnimal);
      match.players[0].medic = humanMedic;
      difficulty = setup.difficulty;
      saveDifficulty(difficulty);
      if (typeof setup.hordeWaves === "number") hordeWaves = clampInt(setup.hordeWaves, 1, 50);
      if (typeof setup.hordeTeamSize === "number") hordeTeamSize = clampInt(setup.hordeTeamSize, 4, 32);
      if (typeof setup.hordeMaxEnemies === "number") hordeMaxEnemies = clampInt(setup.hordeMaxEnemies, 1, 500);
      tryLandscape();
      const newSize = params.has("per") && size === mapFor(perTeam).size ? perTeam : size;
      worldId = setup.world;
      saveWorld(worldId);
      mode = picked;
      perTeam = newSize;
      saveMode(mode);
      saveSize(perTeam);
      loadMatch(() => {
        freshMatch(false);
        startCountdown(false);
      });
    },
    (id, nextMode) => {
      clearTimeout(worldPreview);
      worldPreview = window.setTimeout(() => {
        if (phase !== "select") return;
        const modeChanged = nextMode !== undefined && nextMode !== mode;
        if (!modeChanged && id === match.world.id) return;
        if (nextMode !== undefined) mode = nextMode;
        worldId = id;
        // A new world builds a new island behind the menu.
        loadMenu(() => phase === "select" && freshMatch(false));
      }, 200);
    },
    showTitle,
    todayLine(),
    () => {
      const v = views[myId()];
      if (v) v.party = newParty(CELEBRATIONS[v.animal] ?? CELEBRATIONS.lion, true);
    },
    movesParam,
  );
}

/** Sent here from trueaigaming.com's "Today" card: the title's daily card pulses. */
const dailyAsked = params.get("daily") === "1";

let dailyShown = false;

/** Opens the Daily Challenges modal (Capture-the-Flag & Conquest Control objectives and unique rewards). */
function openChallengesPanel(allowQuickPlay: boolean, onClose?: () => void): void {
  unlockAudio();
  openDailyChallenges(hud.root, {
    progress,
    look: myLook(),
    wear: (kind, id) => {
      setSetting(kind, id);
      if (phase === "title" || phase === "select") rebuildViews();
    },
    onPlayMode: allowQuickPlay
      ? (targetMode: ChallengeMode) => {
          hud.root.querySelectorAll(".fc-title,.fc-sel").forEach((n) => n.remove());
          mode = targetMode;
          saveMode(mode);
          if (targetMode === "conquest" && !worldById(worldId).conquest) {
            worldId = "timberlands";
            saveWorld(worldId);
          } else if (targetMode === "capture" && worldById(worldId).conquest) {
            worldId = "home";
            saveWorld(worldId);
          }
          loadMatch(() => {
            hud.root.classList.remove("fc-menu");
            freshMatch(false);
            tryLandscape();
            startCountdown(false);
          });
        }
      : undefined,
    tap: () => sfx.pick(),
    close: () => onClose?.(),
  });
}

/** Today's Flag for the first pick screen. */
function todayLine(): TitleDaily {
  const today = dailyFor(new Date());
  const key = today.key;
  const chSnap = progressStore.challengeStatusFor(progress, new Date());
  return {
    goal: goalText(today),
    streak: progressStore.streakOn(progress, key),
    done: progress.daily.last === key,
    hot: dailyAsked,
    onPlay: () => {
      unlockAudio();
      loadMatch(() => startDaily(dailyFor(new Date()), false), dailyFor(new Date()));
    },
    challengesCount: `${chSnap.completedCount}/${chSnap.totalCount}`,
    challengesDone: chSnap.completedCount >= chSnap.totalCount,
    onChallenges: () => openChallengesPanel(true),
  };
}

// ---- The coach: tips for the first matches, taught by doing (see coach.ts). ----
const coach: Coach = loadCoach(store);
// Players from before the coach already know the game.
try {
  if (progress.played >= 3 && store?.getItem(COACH_KEY) === null) {
    for (const tip of TIPS) coach.did(tip, 0);
    saveCoach(store, coach);
  }
} catch {
  // No store: the coach just runs.
}
/** Attacks of every kind, so the "fire" tip knows you've found your button. */
const ATTACKS = new Set(["throw", "spray", "shotgun", "smg", "bash", "slash", "missiles", "grenade", "roar", "boom", "healBeam", "minigun", "dualMg", "groundMissile", "jetMissile", "sniper", "belly", "snipe", "rain", "pistol", "sledGun", "copShot", "cruise", "mortar", "bite"]);

/** Specials of every kind, so the "special" tip knows you've used yours. */
const SPECIALS = new Set(["grenade", "roar", "escortSpawn", "healFlagPlant", "turret", "flares", "gunSwap", "shieldBash", "laser", "laserLine", "snowball", "spikes", "grabReady"]);

/** Something happened in the match: did it do what a tip asks? */
function coachSaw(e: Match["events"][number], mineId: number, mt: 0 | 1): void {
  if (net || (coach.finished && e.kind !== "craft" && e.kind !== "stick" && e.kind !== "iceRush")) return;
  const p = (e as { player?: number }).player;
  const tips: Tip[] = [];
  if (e.kind === "grab" && p === mineId) tips.push("grab");
  else if (e.kind === "bank" && p === mineId) tips.push("home");
  else if (e.kind === "use" && p === mineId) tips.push("item");
  else if (e.kind === "return" && e.team === mt) tips.push("save");
  else if (e.kind === "hopBoost" && p === mineId) tips.push("hop");
  else if (e.kind === "dive" && p === mineId) tips.push("dive");
  else if (e.kind === "craft" && p === mineId) tips.push(e.how === "launch" ? "launch" : "aboard");
  else if (e.kind === "stick" && e.by === mineId) tips.push("stick", "special");
  else if (e.kind === "iceRush" && p === mineId && isSled(match.players[mineId])) tips.push("ice");
  else if (e.kind === "patrolMode" && p === mineId && e.pursuit) tips.push("lights");
  else if (e.kind === "camo" && p === mineId && e.on) tips.push("hide");
  if (SPECIALS.has(e.kind) && p === mineId) tips.push("special");
  if (ATTACKS.has(e.kind) && p === mineId) tips.push("fire");
  let learned = false;
  for (const tip of tips) learned = coach.did(tip, match.time) || learned;
  if (learned) saveCoach(store, coach);
}

const coachView: CoachView = {
  time: 0,
  mode: "capture",
  carrying: false,
  theirFlagNear: false,
  rivalNear: false,
  hasItem: false,
  ourFlagTaken: false,
  specialReady: false,
  deepWater: false,
  slowOnLand: false,
  canDive: false,
  lowHealth: false,
  pickSpawn: false,
  zoneNear: false,
  waveBreak: false,
  deckReady: false,
  flyingOut: false,
};
/** When you went into deep water (a land rider) or onto land (a water rider), or -1. */
let wetSince = -1;
let drySince = -1;
let swimSince = -1;
/**
 * Aim assist's mark: four red brackets under the rival your next throw would
 * bend toward (see aimTarget in sim.ts), so you can see who you'll hit.
 */
const aimMark = new THREE.Group();
{
  const mat = decal(new THREE.MeshBasicMaterial({ color: "#ff4f5e", transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
  for (let i = 0; i < 4; i++) {
    const g = new THREE.RingGeometry(1.05, 1.3, 8, 1, (i * Math.PI) / 2 + 0.35, Math.PI / 2 - 0.7);
    g.rotateX(-Math.PI / 2);
    aimMark.add(new THREE.Mesh(g, mat));
  }
  aimMark.visible = false;
  aimMark.renderOrder = 3;
  scene.add(aimMark);
}

function updateAim(t: number): void {
  const me = myPlayer();
  const w = me.def.weapon;
  const can = phase === "play" && !hud.paused && settings.aimAssist && me.out <= 0 && me.def.cls !== "air" && w !== "bash" && w !== "sword" && w !== "shotgun" && w !== "mortar";
  // The motorcycle's pistols pick their own rival, off to the side too.
  const shotAt = can && w === "pistols" ? pistolTargets(match, me)[0] : can && w === "sideguns" && me.pursuit ? sideTarget(match, me) : undefined;
  const a = w === "pistols" || w === "sideguns" ? (shotAt ? { target: shotAt } : null) : can ? aimTarget(match, me) : null;
  aimMark.visible = !!a;
  if (!a) return;
  const at = drawn(a.target);
  const x = at.x;
  const z = at.z;
  aimMark.position.set(x, surfaceHeight(x, z) + 0.15, z);
  aimMark.rotation.y = t * 1.5;
  aimMark.scale.setScalar((1 + Math.sin(t * 8) * 0.06) * (me.throwCd > 0 ? 0.85 : 1));
}

/**
 * Warnings of what's coming at you: an arrow at the screen's edge toward a
 * shot that will pass close by in the next second from off screen (with a
 * rising whistle the first time), and a red ring where a bomb will land near you.
 */
/**
 * The Jet Raven's missile sights, while you hold its button: brackets on the enemy it's locking on to, closing in
 * as the lock builds, then LOCKED. A beep as it locks, and a steady tone once it has.
 */
let lockBeepCd = 0;
function showLock(me: Player): void {
  lockBeepCd = Math.max(0, lockBeepCd - 1 / 60);
  const live = me.out <= 0 && phase === "play" && !hud.paused;
  const t = me.lockTarget >= 0 && me.lockHoldT > 0 && live ? match.players[me.lockTarget] : undefined;
  hud.gunSight(live && me.def.weapon === "gatling" && !t && !raining(me) ? gatlingSight(me) : null);
  if (!t || t.out > 0) {
    hud.lockOn(null);
    showScope(me, live);
    return;
  }
  showScope(me, live);
  const at = drawn(t);
  projected.set(at.x, at.y + 0.9 - dip(at.x - camera.position.x, at.z - camera.position.z), at.z).project(camera);
  if (projected.z > 1) {
    hud.lockOn(null);
    return;
  }
  const isNet = me.def.weapon === "net";
  const laser = me.def.ability === "laser";
  const isBomb = isMoto(me);
  const grab = isPatrol(me);
  const progress = Math.min(1, me.lockT / (laser ? STEALTH.laserLock : grab ? COP.grabLock : isBomb ? MOTO.stickTime : isNet ? tune.netLockTime : tune.jetLockTime));
  hud.lockOn({
    x: viewRect.left + (projected.x * 0.5 + 0.5) * viewRect.width,
    y: viewRect.top + (-projected.y * 0.5 + 0.5) * viewRect.height,
    progress,
    locked: progress >= 1,
    label: isNet ? (progress >= 1 ? "NET LOCKED" : "NET LOCK...") : laser ? `LASER ${(Math.max(0, 1 - progress) * STEALTH.laserLock).toFixed(1)}` : isBomb ? "STAY CLOSE" : grab ? "GRAPPLE..." : undefined,
  });
  if (progress < 1 && lockBeepCd <= 0) {
    if (isBomb) sfx.bombTick(0, 1, progress);
    else sfx.lockBeep(false);
    // The laser's quicken as it's about to go.
    lockBeepCd = isBomb ? 0.24 - 0.15 * progress : laser ? 0.24 - 0.18 * progress : isNet ? 0.26 : 0.2;
  }
}

/** The rival the Stealth Eagle's mini gun has marked, so the mark stays put rather than hopping about. */
let marked = -1;
/** Its sights: the rounds' own mark (always), and with a rival marked, a box on them and where to put that mark. */
function gatlingSight(me: Player): GunSight | null {
  const o = gunMark(match, me, marked);
  marked = o ? o.id : -1;
  const at = (x: number, y: number, z: number): [number, number] | null => {
    projected.set(x, y - dip(x - camera.position.x, z - camera.position.z), z).project(camera);
    if (projected.z > 1) return null;
    return [viewRect.left + (projected.x * 0.5 + 0.5) * viewRect.width, viewRect.top + (-projected.y * 0.5 + 0.5) * viewRect.height];
  };
  if (!o) {
    const g = gunLine(match, me);
    const pip = at(g.x + g.vx * 0.45, g.y + g.vy * 0.45, g.z + g.vz * 0.45);
    return pip && { pip, on: false, firing: controls.fire };
  }
  const s = gunSights(match, me, o);
  const spot = drawn(o);
  const pip = at(...s.pip);
  const lead = at(...s.lead);
  const box = at(spot.x, spot.y + 0.9, spot.z);
  if (!pip) return null;
  const far = Math.max(4, Math.hypot(spot.x - camera.position.x, spot.y - camera.position.y, spot.z - camera.position.z));
  const size = Math.max(13, Math.min(46, (1.5 / far / Math.tan((camera.fov * Math.PI) / 360)) * (viewRect.height / 2)));
  return { pip, lead: lead ?? undefined, box: box ? [box[0], box[1], size] : undefined, on: s.on, firing: controls.fire };
}

/** A laser lock is over: on another phone the sighting line and the warnings go with it. */
function endLock(id: number): void {
  const p = match.players[id];
  if (net?.role !== "guest" || !p || p.id === myId()) return;
  p.lockTarget = -1;
  p.lockT = p.lockHoldT = 0;
}

const eyeSpots: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
/** Where player `id`'s eyes are now, for the Stealth Eagle's laser to come out of. */
function eyesOf(id: number): Eyes | null {
  const p = match.players[id];
  if (!p || p.out > 0 || p.def.ability !== "laser") return null;
  const v = views[id];
  if (v?.rig.root.visible && v.animal === "eagle") {
    v.rig.head.updateWorldMatrix(true, false);
    eyeSpots.forEach((e, i) => e.set(i ? -LASER_EYE.x : LASER_EYE.x, LASER_EYE.y - v.rig.head.position.y, LASER_EYE.z - v.rig.head.position.z + 0.12).applyMatrix4(v.rig.head.matrixWorld));
  } else {
    const at = drawn(p);
    eyeSpots.forEach((e, i) => {
      const side = i ? -LASER_EYE.x : LASER_EYE.x;
      e.set(at.x + Math.sin(at.h) * LASER_EYE.z + Math.cos(at.h) * side, at.y + LASER_EYE.y, at.z + Math.cos(at.h) * LASER_EYE.z - Math.sin(at.h) * side);
    });
  }
  return eyeSpots;
}

/** Whether the warning to dodge has been given for the lock that's on you now. */
let dodgeCued = false;
/** The lasers this frame: the sighting lines of locks building, the shots, the fires, and the warning when it's you. */
function laserFrame(dt: number): void {
  const live = phase === "play" && !hud.paused;
  for (const p of match.players) {
    if (p.def.ability !== "laser" || p.lockTarget < 0 || p.lockHoldT <= 0 || p.out > 0) continue;
    if (live && net?.role === "guest" && p.id !== myId()) p.lockT = Math.min(STEALTH.laserLock, p.lockT + dt);
    const o = match.players[p.lockTarget];
    if (!o || o.out > 0) continue;
    const at = drawn(o);
    lasers.sight(p.id, at.x, at.y + 0.8, at.z, p.lockT / STEALTH.laserLock);
  }
  lasers.update(hud.paused ? 0 : dt, fx.amount, eyesOf, (x, y, z, wet) => {
    fx.burst(x, y + 0.2, z, wet ? ["#ffffff", "#e8f7fb"] : ["#ffffff", "#ffd166", "#ff6a2e"], wet ? 3 : 4, wet ? 4 : 8, wet ? 4 : 14, wet ? 0.3 : 0.16);
  });
  const me = myPlayer();
  const by = live && me.out <= 0 ? match.players.find((p) => p.def.ability === "laser" && p.team !== me.team && p.out <= 0 && p.lockTarget === me.id && p.lockT > 0) : undefined;
  if (!by) dodgeCued = false;
  else if (!dodgeCued && by.lockT >= STEALTH.laserLock - STEALTH.laserWindow) {
    dodgeCued = true;
    const word = dodgeWord(me);
    if (word) {
      hud.call(`${word} NOW!`, "#fff27a");
      hud.flash("rgba(255,59,42,.8)", 1);
      sfx.dodgeNow();
      buzz([90, 30, 90]);
    }
  }
}
/**
 * The Tank Turtle's sniper view: the scope overlay as the view zooms in (the reticle where the barrel points, the ring
 * a shot finds its mark within, how far off the barrel's line meets something and how far it's tilted), and brackets
 * on the enemy the shot will find (when the anti-air turret isn't showing its own).
 */
function showScope(me: Player, live: boolean): void {
  if (me.def.weapon === "belly") return showBomberScope(me, live);
  if (me.def.weapon !== "sniper" || scopeK <= 0 || !live) {
    hud.scope(null);
    return;
  }
  // On another phone the host times the aim; this one keeps its own count of how long FIRE has been held.
  const held = me.scopeT;
  if (net?.role === "guest") me.scopeT = guestScopeT;
  const aim = sniperTarget(match, me);
  const cone = sniperCone(me);
  const steady = me.scopeT >= tune.sniperSteady;
  me.scopeT = held;
  const loaded = me.throwCd <= 0;
  const text = !loaded
    ? `RELOADING ${me.throwCd.toFixed(1)}`
    : me.snipeQueued
      ? "STEADY..."
      : aim
        ? "ON TARGET: LET GO"
        : "STICK AIMS · LET GO FIRES";
  // The middle of the scope is the barrel's line, out at the edge of its reach.
  const at = drawn(me);
  const [ux, uy, uz] = barrelDir(at.h, scopePitch);
  const [mx, my, mz] = muzzle(at, at.h, scopePitch);
  projected.set(mx + ux * 60, my + uy * 60, mz + uz * 60).project(camera);
  const x = viewRect.left + (projected.x * 0.5 + 0.5) * viewRect.width;
  const y = viewRect.top + (-projected.y * 0.5 + 0.5) * viewRect.height;
  // How far off: the rival the shot would find, or else where the barrel's line meets the ground, within its reach.
  let range = -1;
  if (aim) range = Math.hypot(aim.target.x - mx, aim.target.y + 0.9 - my, aim.target.z - mz);
  else {
    for (let d = 3; d <= tune.sniperRange; d += 2.5) {
      if (my + uy * d <= surfaceHeight(mx + ux * d, mz + uz * d)) {
        range = d;
        break;
      }
    }
  }
  const deg = Math.round((scopePitch * 180) / Math.PI);
  hud.scope({
    k: scopeK,
    x,
    y,
    rect: viewRect,
    // The ring on screen: as wide as the shot's reach to the side at this zoom.
    ring: (Math.tan(cone) / Math.tan((camera.fov * Math.PI) / 360)) * (viewRect.height / 2),
    steady,
    onTarget: !!aim && loaded,
    range: range < 0 ? "--- m" : `${Math.round(range)} m`,
    tilt: deg > 0 ? `UP ${deg}°` : deg < 0 ? `DOWN ${-deg}°` : "LEVEL",
    turret: turretLocked(me) ? "TURRET LOCKED: TAP SALVO!" : "",
    text,
  });
  if (aim && !(me.lockTarget >= 0 && me.lockHoldT > 0)) {
    projected.set(aim.target.x, aim.target.y + 0.9, aim.target.z).project(camera);
    if (projected.z <= 1) {
      hud.lockOn({
        x: viewRect.left + (projected.x * 0.5 + 0.5) * viewRect.width,
        y: viewRect.top + (-projected.y * 0.5 + 0.5) * viewRect.height,
        progress: 1,
        locked: loaded,
        label: loaded ? "ON TARGET" : "RELOADING",
      });
    }
  }
}
/**
 * The Night Bat's sniping sights, looking down out of its side: the same scope, on the place its rounds will go. They
 * mark who is about, and never go to anyone by themselves.
 */
function showBomberScope(me: Player, live: boolean): void {
  if (scopeK <= 0 || !live || me.gunMode !== 1) {
    underFire.clear();
    hud.scope(null);
    return;
  }
  const at = { ...drawn(me) };
  const look = sightDir(at);
  // Every rival the gun could reach out of this side gets a mark: over its head in the glass, or at the rim toward it.
  const spots: Array<{ x: number; y: number }> = [];
  for (const o of snipeSights(match, me, sideAim.side || snipeSide(me)).slice(0, 8)) {
    const s = drawn(o);
    const spot = onView(s.x, s.y + 2.1, s.z);
    if (spot) spots.push(spot);
  }
  const danger = underFire.read(match.time, at, me.hp, look.yaw, (id) => {
    const o = match.players[id];
    return o && o.out <= 0 ? { x: o.x, y: o.y, z: o.z, flying: flies(o.def) } : undefined;
  });
  // The view looks straight at that place, once it has swung round to it.
  const cross = scopeK > 0.98 ? onView(sideSpot.x, sideSpot.y, sideSpot.z) : null;
  const deg = Math.round((look.pitch * 180) / Math.PI);
  const big = me.snipeN >= 3;
  // What it's waiting on: time to aim, or the next round.
  const wait = Math.max(me.throwCd, tune.snipeSet + tune.snipeAim - me.scopeT);
  const secs = wait > 0.05 ? ` IN ${wait.toFixed(1)}` : "";
  hud.scope({
    k: scopeK,
    x: cross?.x ?? viewRect.left + viewRect.width / 2,
    y: cross?.y ?? viewRect.top + viewRect.height / 2,
    rect: viewRect,
    // As wide as what the round takes in when it lands.
    ring: (((big ? tune.bigShotRadius : tune.snipeRadius) / Math.max(4, look.d)) / Math.tan((camera.fov * Math.PI) / 360)) * (viewRect.height / 2),
    steady: big,
    onTarget: false,
    range: `${Math.round(look.d)} m`,
    tilt: `DOWN ${-deg}°`,
    turret: "",
    text: big ? `BIG SHOT${secs}` : `SHOT ${me.snipeN + 1} OF 3${secs}`,
    spots,
    hits: danger.arrows,
    warning: danger.warning,
  });
}
/** Where a point in the world is on the page, or null behind the camera. */
function onView(x: number, y: number, z: number): { x: number; y: number } | null {
  projected.set(x, y - dip(x - camera.position.x, z - camera.position.z), z).project(camera);
  if (projected.z > 1) return null;
  return { x: viewRect.left + (projected.x * 0.5 + 0.5) * viewRect.width, y: viewRect.top + (-projected.y * 0.5 + 0.5) * viewRect.height };
}
/** On another phone: how long FIRE has been held on the Tank Turtle's cannon (the host keeps the real count). */
let guestScopeT = 0;
/** Whether the sniper view was up last frame (for the click in and out). */
let wasScoped = false;
const warnedFires = new Set<number>();
const threatList: Array<{ x: number; y: number; angle: number }> = [];
const landRings: THREE.Mesh[] = [];
const landRingMat = decal(new THREE.MeshBasicMaterial({ color: "#ff4f5e", transparent: true, opacity: 0.6, depthWrite: false, fog: false }));
const projected = new THREE.Vector3();

function updateThreats(t: number): void {
  threatList.length = 0;
  let rings = 0;
  const me = myPlayer();
  if (phase === "play" && !hud.paused && me.out <= 0) {
    for (const f of match.fires) {
      if (f.team === me.team || f.style === "nuke" || f.style === "mortar" || f.style === "rigrocket" || f.style === "bomblet") continue;
      if (f.bomb || f.healCluster) {
        // Where it will come down.
        let x = f.x;
        let y = f.y;
        let z = f.z;
        let vy = f.vy;
        const h = STEP * 2;
        for (let i = 0; i < 120; i++) {
          x += f.vx * h;
          z += f.vz * h;
          vy -= tune.gravity * h;
          y += vy * h;
          if (y <= surfaceHeight(x, z)) break;
        }
        const rain = f.style === "rain";
        if (rings < (rain ? 10 : 4) && Math.hypot(x - me.x, z - me.z) < (rain ? 34 : 14)) {
          let ring = landRings[rings];
          if (!ring) {
            ring = new THREE.Mesh(bandGeo, landRingMat);
            ring.renderOrder = 3;
            scene.add(ring);
            landRings.push(ring);
          }
          ring.position.set(x, surfaceHeight(x, z) + 0.12, z);
          ring.scale.setScalar(((f.reach ?? tune.bombRadius) / 1.32) * (0.92 + Math.sin(t * 14) * 0.08));
          rings++;
        }
        continue;
      }
      // Minigun rounds come too thick and fast to warn of one by one.
      if (f.style === "tracer") continue;
      const homing = f.homing !== undefined && f.homing >= 0;
      if (homing && f.homing !== me.id) continue;
      if (!homing) {
        // Will it pass close by soon?
        const rx = me.x - f.x;
        const rz = me.z - f.z;
        const vv = f.vx * f.vx + f.vz * f.vz;
        if (vv < 1) continue;
        const tc = (rx * f.vx + rz * f.vz) / vv;
        if (tc < 0 || tc > 1.2) continue;
        const cx = f.x + f.vx * tc - me.x;
        const cz = f.z + f.vz * tc - me.z;
        if (cx * cx + cz * cz > 9) continue;
      }
      // One on screen is plain to see: only warn of what's off it.
      projected.set(f.x, f.y, f.z).project(camera);
      const behind = projected.z > 1;
      if (!behind && Math.abs(projected.x) < 0.92 && Math.abs(projected.y) < 0.92) continue;
      const sx = behind ? -projected.x : projected.x;
      const sy = behind ? -projected.y : projected.y;
      const angle = Math.atan2(-sy, sx);
      const cxp = viewRect.left + viewRect.width / 2;
      const cyp = viewRect.top + viewRect.height / 2;
      threatList.push({ x: cxp + Math.cos(angle) * (viewRect.width / 2 - 34), y: cyp + Math.sin(angle) * (viewRect.height / 2 - 34), angle });
      if (!warnedFires.has(f.id)) {
        warnedFires.add(f.id);
        sfx.incoming(Math.cos(angle));
      }
      if (threatList.length >= 4) break;
    }
  }
  hud.threats(threatList);
  showLock(me);
  landRingMat.opacity = 0.45 + Math.sin(t * 14) * 0.15;
  for (let i = 0; i < landRings.length; i++) landRings[i].visible = i < rings;
  if (warnedFires.size > 300) warnedFires.clear();
}

/** Where rival flyer `o` stands in the picture, for the words to keep off them, or null while they're out of it. */
function inPicture(o: Player | undefined): Quarry | null {
  const me = myPlayer();
  if (!o || phase !== "play" || !flies(me.def) || me.out > 0) return null;
  const at = drawn(o);
  meAt.set(at.x, at.y + 0.9, at.z);
  const meter = viewRect.height / (2 * meAt.distanceTo(camera.position) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  meAt.project(camera);
  if (meAt.z > 1 || Math.abs(meAt.x) > 1 || Math.abs(meAt.y) > 1) return null;
  const x = viewRect.left + (meAt.x * 0.5 + 0.5) * viewRect.width;
  const y = viewRect.top + (-meAt.y * 0.5 + 0.5) * viewRect.height;
  return { id: o.id, dist: Math.hypot(o.x - me.x, o.z - me.z), box: flyerBox(o, x, y, meter) };
}

/**
 * The goal marker: what to head for (see wayfind.ts), seen through the
 * camera. Its point is the pin over a flag where there is one (pins already
 * ride the horizon), else a little over the goal, sunk with the globe like
 * the pins so a far goal sits on the horizon in the right direction.
 */
const goalAt = new THREE.Vector3();
const goalScale = new THREE.Vector3();
const meAt = new THREE.Vector3();
function updateWaypoint(): void {
  const me = myPlayer();
  const goal = phase === "play" && !hud.paused && !match.over && me.out <= 0 ? pickGoal(match, me) : null;
  if (!goal) {
    hud.waypoint(null);
    for (const f of flagViews) f.marker.layers.set(0);
    return;
  }
  const pin = goal.flag >= 0 ? flagViews[goal.flag]?.marker : undefined;
  // The HUD's marker speaks for this flag, so its pin steps off the camera's layer (it still says where to stand).
  flagViews.forEach((f, i) => f.marker.layers.set(i === goal.flag && goal.dist > NEAR ? 31 : 0));
  let lift = 0;
  if (pin?.visible) {
    pin.getWorldPosition(goalAt);
    // Pins keep their size on screen: stand the marker on the pin's top.
    pin.getWorldScale(goalScale);
    lift = goalScale.y * 0.5 * camera.projectionMatrix.elements[5];
  } else {
    let { x, z } = goal;
    let y: number;
    const who = goal.ref >= 0 && (goal.kind === "rival" || goal.kind === "chase") ? match.players[goal.ref] : undefined;
    if (who) {
      const at = drawn(who);
      x = at.x;
      z = at.z;
      y = at.y + 3.4;
    } else {
      y = surfaceHeight(x, z) + (goal.kind === "point" ? 7 : 3.5);
    }
    goalAt.set(x, y - pinDip(camera.position.y, Math.hypot(x - camera.position.x, z - camera.position.z), y), z);
  }
  goalAt.project(camera);
  const at = drawn(me);
  meAt.set(at.x, at.y + 1.4, at.z).project(camera);
  hud.waypoint({
    goal,
    ndcX: goalAt.x,
    ndcY: goalAt.y + lift,
    behind: goalAt.z > 1,
    turn: -(Math.atan2(goal.x - me.x, goal.z - me.z) - viewYaw()),
    meX: viewRect.left + (meAt.x * 0.5 + 0.5) * viewRect.width,
    meY: viewRect.top + (-meAt.y * 0.5 + 0.5) * viewRect.height,
    view: viewRect,
  });
}

function updateCoach(): void {
  if (net || (coach.finished && !isCarrier(myPlayer()) && !isSled(myPlayer()) && !isPatrol(myPlayer())) || match.over || hud.paused) {
    hud.coach(null);
    return;
  }
  const me = myPlayer();
  const mt = me.team;
  const t = match.time;
  const up = me.out <= 0;
  const rivalWithin = (r: number) => match.players.some((o) => o.team !== mt && o.out <= 0 && Math.hypot(o.x - me.x, o.z - me.z) < r);
  coachView.time = t;
  coachView.mode = match.mode;
  coachView.carrying = me.carrying >= 0;
  coachView.theirFlagNear = !me.def.ship && match.flags.some((f) => f.owner !== mt && f.state !== "carried" && Math.hypot(f.x - me.x, f.z - me.z) < 35);
  coachView.rivalNear = up && rivalWithin(16);
  coachView.hasItem = me.item !== null;
  coachView.ourFlagTaken = match.flags.some((f) => f.owner === mt && f.state === "carried");
  coachView.deckReady = up && !!me.def.ship && me.specialCd <= 0 && t > 7 && me.scopeT <= 0;
  coachView.flyingOut = up && me.craft > 0 && me.launchT <= 0 && me.carrying < 0;
  coachView.specialReady = up && !!me.def.ability && !me.def.ship && !isMoto(me) && !isSled(me) && me.specialCd <= 0 && t > 6 && rivalWithin(22);
  coachView.iceReady = up && isSled(me) && me.specialCd <= 0 && t > 6 && me.speed > 6;
  coachView.lightsOff = up && isPatrol(me) && !me.pursuit && t > 6 && rivalWithin(24);
  coachView.quiet = up && isPatrol(me) && !me.pursuit && t > 12 && !rivalWithin(18);
  coachView.bombNear = up && isMoto(me) && me.specialCd <= 0 && t > 6 && rivalWithin(11);
  // A land rider wading, or a water rider crawling on land: a moment after it starts.
  wetSince = up && shunsWater(me.def) && me.medium === "water" && !match.field.lava ? (wetSince < 0 ? t : wetSince) : -1;
  coachView.deepWater = wetSince >= 0 && t - wetSince > 1.2;
  // The Mech Frog gets over land well enough on its own legs.
  drySince = up && me.def.cls === "water" && !me.def.leapForm && me.medium === "land" && me.speed > 1 ? (drySince < 0 ? t : drySince) : -1;
  coachView.slowOnLand = drySince >= 0 && t - drySince > 1.5;
  swimSince = up && !!me.def.dive && me.def.id !== "axolotl" && me.medium === "water" && !me.diving ? (swimSince < 0 ? t : swimSince) : -1;
  coachView.canDive = swimSince >= 0 && t - swimSince > 2;
  coachView.lowHealth = up && me.maxHp >= 3 && me.hp <= 1 && rivalWithin(26);
  const conquest = match.mode === "conquest";
  coachView.pickSpawn = conquest && me.out > 0;
  // Choosing a spawn point, or standing in a zone, is doing what those tips ask.
  if (coachView.pickSpawn && me.spawnTarget !== -1 && coach.did("respawn", t)) saveCoach(store, coach);
  let zoneNear = false;
  if (conquest && up) {
    for (const f of match.controlFlags) {
      if (f.owner === mt) continue;
      const d = Math.hypot(f.x - me.x, f.z - me.z);
      if (d < f.capRadius && coach.did("zone", t)) saveCoach(store, coach);
      if (d >= f.capRadius && d < f.capRadius + 14) zoneNear = true;
    }
  }
  coachView.zoneNear = zoneNear;
  coachView.waveBreak = match.mode === "horde" && !!match.horde && match.horde.breakT > 0 && match.horde.wave >= 1;
  const shown = coach.update(coachView, coachNames(me));
  hud.coach(shown.text, shown.praise);
}
/** Your buttons' names for the tips, with the key or pad button when you're using one. */
function coachNames(me: Player): ButtonNames {
  const ability = me.def.ability;
  const special = ability === "grenade" ? "GRENADE" : ability === "roar" ? "ROAR" : ability === "escort" ? "ESCORT" : ability === "healflag" ? "HEAL FLAG" : ability === "aaturret" ? "TURRET" : ability === "flares" ? "FLARES" : ability === "shieldbash" ? "SHIELD" : ability === "gunswap" ? "SNIPER" : ability === "laser" ? "LASER" : ability === "launch" ? "HELI" : ability === "ram" ? "BASH" : ability === "stickybomb" ? "BOMB" : ability === "snowball" ? "SNOWBALL" : ability === "patrol" ? (me.pursuit ? "GRAPPLE" : "SPIKES") : "Your special";
  const tag = (a: Action, name: string) => {
    const d = controls.device;
    const code = d === "pad" ? padBinds()[a][0] : d === "keys" ? keyBinds()[a][0] : undefined;
    return code === undefined ? name : `${name} (${typeof code === "number" ? padLabel(code) : keyLabel(code)})`;
  };
  return {
    fire: tag("fire", me.def.ship ? (biteButton.on ? "BITE" : "MORTAR") : me.craft === HELI ? "ROCKETS" : me.craft === JETS ? "GUNS" : isPatrol(me) ? (me.pursuit ? "SIDE GUNS" : "CRUISE") : fireName(me.def.id)),
    item: tag("item", "ITEM"),
    special: tag("special", special),
    jump: tag("jump", me.def.ship ? "JETS" : me.def.special === "recall" ? "SHIP" : me.def.special === "jetmissile" ? "MISSILE" : me.def.special === "groundmissile" ? "ROCKETS" : me.def.special === "rain" ? "RAIN" : me.def.cls === "air" ? "BOMB" : "JUMP"),
    dive: tag("dive", me.def.bigRig ? "ROCKET" : me.def.smoke ? "SMOKE" : me.def.blade ? "BLADE" : me.def.beat ? (me.pursuit ? "CRUISER" : "PURSUIT") : "DIVE"),
  };
}
/** What your attack button says, for the "fire" tip. */
function fireName(animal: string): string {
  return animal === "lion" ? "SHOTGUN" : animal === "wolf" ? "SMG" : animal === "mammoth" ? "BASH" : animal === "raven" ? "MINIGUN" : animal === "parrot" ? "DUAL MG" : animal === "turtle" ? "SNIPE" : animal === "axolotl" ? "NET" : animal === "frog" ? "SWORD" : animal === "bat" ? "BELLY GUN" : animal === "eagle" ? "MINI GUN" : animal === "bird" ? "MACHINE GUNS" : animal === "panther" ? "PISTOLS" : animal === "penguin" ? "TWIN GUNS" : "FIRE";
}

// ---- The golden acorn: each world's secret (see secret.ts). ----
let acorn: { spot: Spot; root: THREE.Group; y: number } | null = null;
const acornMat = new THREE.MeshToonMaterial({ color: "#f5b82e", emissive: "#6b4300", emissiveIntensity: 0.6 });
const acornCapMat = new THREE.MeshToonMaterial({ color: "#8a5a1e" });
const acornNut = new THREE.SphereGeometry(0.42, 14, 10);
const acornCap = new THREE.SphereGeometry(0.46, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const acornStem = new THREE.CylinderGeometry(0.05, 0.06, 0.22, 6);
function placeAcorn(): void {
  if (acorn) scene.remove(acorn.root);
  acorn = null;
  // Not in the title screen's demo game, online, or once this world's acorn is found.
  if (match.players[match.localPlayerId]?.cpu || net || (progress.stars[match.world.id] ?? 0) & STAR.secret) return;
  const avoid = [...match.bases, ...match.flags].map((o) => ({ x: o.x, z: o.z }));
  const spot = acornSpot(match.world.id, WORLD_HALF_X, WORLD_HALF_Z, groundHeight, match.field.tide?.high ?? SEA_Y, avoid, (x, z) => onBridge(x, z));
  if (!spot) return;
  const root = new THREE.Group();
  const nut = new THREE.Mesh(acornNut, acornMat);
  nut.scale.set(1, 1.2, 1);
  root.add(nut);
  const cap = new THREE.Mesh(acornCap, acornCapMat);
  cap.position.y = 0.2;
  root.add(cap);
  const stem = new THREE.Mesh(acornStem, acornCapMat);
  stem.position.y = 0.62;
  root.add(stem);
  const y = groundHeight(spot.x, spot.z) + 0.9;
  root.position.set(spot.x, y, spot.z);
  scene.add(root);
  acorn = { spot, root, y };
}
let glint = 0;
function updateAcorn(t: number, dt: number): void {
  if (!acorn || hud.paused) return;
  acorn.root.rotation.y = t * 1.6;
  acorn.root.position.y = acorn.y + Math.sin(t * 2.4) * 0.15;
  // A glint now and then: what catches the eye of a player passing by.
  glint -= dt;
  if (glint <= 0) {
    glint = 1.6;
    fx.burst(acorn.spot.x, acorn.y + 0.4, acorn.spot.z, ["#fff3a6", "#ffffff"], 3, 2.2, 2, 0.16);
  }
  const me = myPlayer();
  if (me.out > 0 || !reaches(acorn.spot, me.x, me.z) || Math.abs(me.y - acorn.y) > 4) return;
  const gifts = progressStore.findSecret(progress, match.world.id);
  fx.burst(acorn.spot.x, acorn.y, acorn.spot.z, ["#ffd166", "#f5b82e", "#ffffff"], 40, 8, 9, 0.24);
  scene.remove(acorn.root);
  acorn = null;
  if (!gifts) return;
  progressStore.save(store, progress);
  cloud.push();
  cue("unlock");
  hud.flash("#ffd166", 0.5);
  hud.call(gifts.length ? "GOLDEN ACORN! ★ + NEW LOOK" : "GOLDEN ACORN! ★ SECRET STAR", "#f5b82e");
}

// ---- Photo mode (see photo.ts). ----
let photo: PhotoMode | null = null;
function startPhoto(): void {
  if (photo || net) return;
  photo = openPhoto(hud.root, renderer.domElement, camera, focus, () => {
    photo = null;
    hud.hold(false);
  });
  hud.hold(true, photo.el);
}

// ---- The lineup at the end of a match (see podium.ts). ----
/** What the button on the lineup does next, for its label. */
function tauntLabel(v: PlayerView, slot: PodiumTauntSlot): string {
  return `CELEBRATE · ${slot.next === 0 ? celebrationOf(v).name.toUpperCase() : TAUNT_DANCE_LABELS[slot.dances[slot.next - 1]]}`;
}
/** When each place drops onto its spot, seconds after the lineup goes up: 5th first, the winner last. */
const PODIUM_REVEAL = [2.25, 1.65, 1.3, 0.95, 0.6];
/** How long a drop takes. */
const PODIUM_DROP = 0.4;
/** It moves on to the results card by itself after this long. */
const PODIUM_WAIT = 12;
const podiumAt = new THREE.Vector3();

/**
 * The match is over: line up its five best players in front of the winners'
 * base, facing the camera, each with a card of their stats, then `next`
 * (the results card) when the player moves on or after a while.
 */
/** Derive unlocked Daily Challenge dances & 3D hats for Top-3 podium rewards. */
function unlockedTop3Rewards(): { dances: string[]; hats: string[] } {
  const doneCount = progress.challenges.done.length;
  const dances: string[] = ["starjump", "victoryroll"];
  if (doneCount >= 1 || progress.wins >= 1) dances.push("spinflip");
  if (doneCount >= 2 || progress.challenges.sweep || progress.wins >= 3) dances.push("hopclap");
  const hats: string[] = [];
  if (doneCount >= 1 || progress.wins >= 1) hats.push("beret");
  if (doneCount >= 2 || progress.wins >= 2) hats.push("flagcrown");
  if (progress.challenges.sweep || doneCount >= 3 || progress.wins >= 4) hats.push("sunhalo");
  return { dances, hats };
}

function enterPodiumLineup(run: PodiumRun): void {
  if (podium !== run || run.phase === "podium") return;
  if (run.replay) {
    run.replay.dispose();
    run.replay = null;
  }
  run.phase = "podium";
  run.age = 0;
  staged = true;

  const humanSlot = run.humanTop3Idx >= 0 ? run.cast[run.humanTop3Idx] : undefined;
  const humanTaunt = humanSlot?.taunt ?? null;
  const tauntOpt =
    humanSlot && humanTaunt
      ? {
          label: tauntLabel(humanSlot.v, humanTaunt),
          onTaunt: () => {
            // One at a time: its animal's own first, then each dance it has earned for the stand.
            const { v, p } = humanSlot;
            v.party = humanTaunt.next === 0 ? newParty(celebrationOf(v), true) : undefined;
            humanTaunt.dance = humanTaunt.next === 0 ? null : humanTaunt.dances[humanTaunt.next - 1];
            humanTaunt.phase = 0;
            humanTaunt.next = (humanTaunt.next + 1) % (humanTaunt.dances.length + 1);
            run.bonusWait = Math.min(8, run.bonusWait + 3);
            const pos = v.rig.root.position;
            run.bursts.emit(pos.x, pos.y + v.rig.size.y * 0.7, pos.z, TEAMS[visTeam(p.team)].color, 18, true);
            sfx.pop(0, 0.65);
            return tauntLabel(v, humanTaunt);
          },
        }
      : undefined;

  const overlay = buildPodiumOverlay(hud.root, run.cards, run.head, () => endPodium(true), tauntOpt ? { taunt: tauntOpt } : undefined);
  run.overlay = overlay;
  hud.hold(true, overlay.el, false);
}

function startPodium(winner: 0 | 1, head: { title: string; color: string; line: string }, next: () => void): void {
  endPodium();
  const top = topPlayers(match);
  if (!top.length) return next();
  const mineId = myId();
  const mine = myName();
  const rewards = unlockedTop3Rewards();
  const cast = top.map((p, rank) => {
    const v = makeView(p.def.id, visTeam(p.team), p.id === mineId);
    if (v.me) {
      // Your hat and your glow, but not the arrow and halo that find you in a crowd.
      v.me.arrow.visible = false;
      scene.remove(v.ring);
      for (const mat of v.me.mats) mat.emissiveIntensity = ME_WARMTH * 1.5;
    }
    if (v.badge) v.badge.visible = p.medic;
    for (const o of v.casters) o.castShadow = true;
    v.casting = true;
    v.rig.root.visible = false;
    const cos = resolveTop3Cosmetics(rank, p.id, p.id === mineId, rewards.dances, rewards.hats);
    // (On its body, so it goes wherever that does as it celebrates.)
    const hatGroup = cos.hat ? attachPodiumHat(v.rig.body, v.rig.size.y, cos.hat) : null;
    const taunt: PodiumTauntSlot | null = rank < 3 ? { dances: cos.dances, next: 0, dance: null, phase: 0, hatGroup } : null;
    // (A carrier's captain takes the stand with the ship, whatever they were flying at the whistle.)
    return { p, v, pose: { ...p, def: ANIMALS[p.def.id], craft: 0 }, landed: false, cheered: false, winner: p.team === winner, taunt };
  });
  const cards = top.map((p) => ({
    name: p.id === mineId ? (mine === "You" ? "YOU" : mine) : nameOf(p.id),
    animal: ANIMALS[p.def.id].name,
    team: visTeam(p.team),
    score: p.score,
    kos: p.kos,
    outs: p.outs,
    assists: p.assists,
    you: p.id === mineId,
    medic: p.medic,
  }));
  const humanTop3Idx = top.findIndex((p, idx) => idx < 3 && p.id === mineId);
  const meta = replayRecorder.finalize(
    match.time,
    top[0].id,
    (id) => (id === mineId ? (mine === "You" ? "YOU" : mine) : nameOf(id)),
    (animalIdx) => ANIMALS[ANIMAL_IDS[animalIdx]]?.name ?? "RIDER",
    (t) => (t === 0 ? 0 : 1),
  );
  const run: PodiumRun = {
    phase: meta ? "replay" : "podium",
    replay: null,
    bursts: new PodiumBurstPool(scene),
    stage: podiumStage(match, winner),
    cast,
    overlay: null,
    head,
    cards,
    humanTop3Idx,
    age: 0,
    bonusWait: 0,
    next,
  };
  podium = run;
  staged = true;

  if (meta) {
    const replay = new PlayOfThePopRunner(replayHost, replayRecorder, meta, hud.root, () => enterPodiumLineup(run));
    run.replay = replay;
    hud.hold(true, replay.el, false);
  } else {
    run.phase = "replay";
    enterPodiumLineup(run);
  }
}

/** Take the lineup down, and with `go`, move on to what comes after it. */
function endPodium(go = false): void {
  const run = podium;
  if (!run) return;
  podium = null;
  staged = false;
  if (run.replay) {
    run.replay.dispose();
    run.replay = null;
  }
  run.bursts.dispose();
  for (const { v, taunt } of run.cast) {
    disposePodiumHat(taunt?.hatGroup ?? null);
    scene.remove(v.rig.root);
    scene.remove(v.ring);
    for (const mat of v.mats) mat.dispose();
  }
  // Their own shapes (medic badges, painted wheels) go too, as when any other animal leaves.
  freeUnused(run.cast.flatMap(({ v }) => [v.rig.root, v.ring]));
  run.overlay?.remove();
  hud.hold(false);
  if (go) run.next();
}

/** What the title screen's cast borrows from here (see titlecast.ts). */
let replayPoseScratch: Match["players"][number] | null = null;
/** What the 3D Play of the Pop replay borrows from here (mirrors titleHost). */
const replayHost: ReplaySceneHost<PlayerView> = {
  scene,
  camera,
  view(animalIdx, team, isHero, medic) {
    const id = ANIMAL_IDS[animalIdx] ?? ANIMAL_IDS[0];
    const v = makeView(id, team, isHero);
    if (v.me) {
      v.me.arrow.visible = false;
      scene.remove(v.ring);
      for (const mat of v.me.mats) mat.emissiveIntensity = ME_WARMTH * 1.4;
    }
    if (v.badge) v.badge.visible = medic;
    for (const o of v.casters) o.castShadow = true;
    v.casting = true;
    return v;
  },
  flag(team) {
    const t = TEAMS[team];
    const f = buildFlag(t.color, t.light, t.shape);
    scene.add(f.root);
    return f;
  },
  wave(flag, t, speed) {
    waveFlag(flag as FlagRig, t, speed);
  },
  setVisible(v, visible) {
    v.rig.root.visible = visible;
  },
  animate(v, p: ReplayPoseInput, ground, t, dt) {
    const id = ANIMAL_IDS[p.animalIdx] ?? ANIMAL_IDS[0];
    const def = ANIMALS[id] ?? ANIMALS[ANIMAL_IDS[0]];
    if (!replayPoseScratch) {
      replayPoseScratch = { ...match.players[0], def, craft: 0 };
    }
    const pose = replayPoseScratch;
    pose.def = def;
    pose.x = p.x;
    pose.y = p.y;
    pose.z = p.z;
    pose.heading = p.heading;
    pose.speed = p.speed;
    pose.vy = 0;
    pose.onSurface = p.y <= ground + 0.25 && !flies(def);
    pose.medium = isWater(p.x, p.z) ? "water" : "land";
    pose.stun = 0;
    pose.out = 0;
    pose.carrying = p.hasFlag ? 0 : -1;
    pose.turboT = p.boost ? 0.5 : 0;
    pose.boostOn = p.boost;
    pose.medic = p.medic;
    pose.craft = p.craft;
    pose.celebrateT = 0;
    const r = v.rig;
    r.root.position.set(p.x, p.y, p.z);
    r.root.rotation.set(0, p.heading, 0);
    r.root.scale.set(1, 1, 1);
    animate(v, pose, t, dt);
    v.shade.value.lerp(shadeOf(p.x, p.z, r.size.y, tokenLight), 1 - Math.exp(-dt * 14));
    const reach = (r.size.y * 0.55 + Math.max(0, p.y - ground)) * SHADOW_RUN * 0.5;
    capsules.add(p.x, ground, p.z, UP, p.heading, r.size.y, r.size.x, r.size.z, p.y - ground, sunAt(p.x + SHADOW_X * reach, p.z + SHADOW_Z * reach), world.realShadow(p.x, p.y, p.z));
  },
  drop(cast, flags) {
    for (const v of cast) {
      scene.remove(v.rig.root);
      scene.remove(v.ring);
      for (const mat of v.mats) mat.dispose();
    }
    for (const f of flags) scene.remove(f.root);
    freeUnused([...cast.flatMap((v) => [v.rig.root, v.ring]), ...flags.map((f) => f.root)]);
  },
  setLiveVisible(visible) {
    staged = !visible;
  },
};

const titleHost: TitleHost<PlayerView> = {
  scene,
  view(animal) {
    const v = makeView(animal, 0, false);
    for (const o of v.casters) o.castShadow = true;
    v.casting = true;
    return v;
  },
  flag: () => buildFlag(TEAMS[1].color, TEAMS[1].light, TEAMS[1].shape),
  wave: waveFlag,
  celebrate(v) {
    v.party = newParty(celebrationOf(v), true);
  },
  celebrating: (v) => !!v.party,
  animate(v, pose, ground, t, dt) {
    const r = v.rig;
    animate(v, pose, t, dt);
    v.shade.value.lerp(shadeOf(pose.x, pose.z, r.size.y, tokenLight), 1 - Math.exp(-dt * 14));
    const reach = (r.size.y * 0.55 + Math.max(0, pose.y - ground)) * SHADOW_RUN * 0.5;
    capsules.add(pose.x, ground, pose.z, UP, pose.heading, r.size.y, r.size.x, r.size.z, pose.y - ground, sunAt(pose.x + SHADOW_X * reach, pose.z + SHADOW_Z * reach), world.realShadow(pose.x, pose.y, pose.z));
  },
  drop(cast, flag) {
    for (const v of cast) {
      scene.remove(v.rig.root);
      for (const mat of v.mats) mat.dispose();
    }
    freeUnused([...cast.map((v) => v.rig.root), flag.root]);
  },
};

/** Brings on the title's cast (you and two friends) in steps, for the game opening there: not all in the first frame it shows. */
function* castSteps(): Steps<void> {
  for (const id of castOf(humanAnimal)) yield* prepareSteps(id, TEAMS[0].color);
  titleCast ??= new TitleCast(titleHost, match, humanAnimal);
}

function endTitleCast(): void {
  titleCast?.end();
  titleCast = null;
}

/** Where the camera stands for the lineup, as podium.ts lays it out for this screen. */
function podiumDist(): number {
  return podiumDistance(camera.fov, camera.aspect);
}

/** Each place drops onto its spot in turn, lands with a bump, and stands facing you; the winner celebrates. */
function posePodium(run: PodiumRun, t: number, dt: number): void {
  const { stage } = run;
  const dist = podiumDist();
  const camX = stage.x + stage.dx * dist;
  const camZ = stage.z + stage.dz * dist;
  run.cast.forEach((c, rank) => {
    const { v, pose } = c;
    const r = v.rig;
    const since = run.age - PODIUM_REVEAL[rank];
    r.root.visible = since >= 0;
    if (since < 0) return;
    const [x, z] = podiumSpot(stage, rank, dist, camera.fov, camera.aspect);
    const ground = podiumGround(x, z);
    const fly = flies(pose.def);
    const k = Math.min(1, since / PODIUM_DROP);
    pose.x = x;
    pose.z = z;
    // Flyers hover just off the ground, level with the rest.
    pose.y = ground + (fly ? 0.6 : 0) + (1 - k) * (1 - k) * 7;
    pose.heading = Math.atan2(camX - x, camZ - z);
    pose.speed = 0;
    // Falling until it lands, so animate() squashes it as it does.
    pose.vy = k < 1 ? -14 : 0;
    pose.onSurface = k >= 1 && !fly;
    pose.medium = isWater(x, z) ? "water" : "land";
    pose.stun = 0;
    pose.out = 0;
    pose.carrying = -1;
    if (k >= 1 && !c.landed) {
      c.landed = true;
      sfx.pop(0, rank === 0 ? 0.8 : 0.45);
      fx.burst(x, ground + 0.2, z, DUST, 12, 3.5, 5, 0.26);
      if (rank === 0) {
        sfx.bank(0, 0.7);
        fx.burst(x, ground + 3.2, z, ["#ffd166", "#ff6b9a", TEAMS[visTeam(c.p.team)].color, "#7ee36b", "#ffffff"], 60, 9, 9, 0.3);
      }
    }
    // The best player celebrates, once, its own way; the rest of the winning side are glad.
    const on = since - PODIUM_DROP - 0.35;
    pose.celebrateT = 0;
    if (rank === 0 && on > 0 && !c.cheered) {
      c.cheered = true;
      if (!v.party && !c.taunt?.dance) v.party = newParty(celebrationOf(v), true);
    }
    if (c.winner && on > 0) v.cheer = 0.5;
    r.root.position.set(x, pose.y, z);
    r.root.rotation.set(0, pose.heading, 0);
    r.root.scale.set(1, 1, 1);
    animate(v, pose, t, dt);
    if (c.taunt?.dance) {
      c.taunt.phase += dt;
      if (c.taunt.phase >= TAUNT_TIME[c.taunt.dance]) c.taunt.dance = null;
      else {
        const corners = cornersOf(r.far);
        const was = Math.max(0, under(corners, r.root, r.body, podiumGround));
        applyPodiumTaunt(r.root, pose.y, pose.heading, r.size.y, c.taunt.dance, c.taunt.phase, c.taunt.hatGroup);
        // Turned over, it would be in the ground: up it goes by as much.
        r.root.position.y += Math.max(0, under(corners, r.root, r.body, podiumGround) - was);
      }
    }
    v.shade.value.lerp(shadeOf(x, z, r.size.y, tokenLight), 1 - Math.exp(-dt * 14));
    if (v.badge) v.badge.visible = c.p.medic;
    const air = pose.y - ground;
    const reach = (r.size.y * 0.55 + Math.max(0, air)) * SHADOW_RUN * 0.5;
    const floor = floorAt(x, z);
    capsules.add(x, floor, z, UP, pose.heading, r.size.y, r.size.x, r.size.z, pose.y - floor, sunAt(x + SHADOW_X * reach, z + SHADOW_Z * reach), world.realShadow(x, pose.y, z));
  });
  run.bursts.update(dt);
}

/**
 * The camera stands out in front of the lineup at head height, looking back
 * at it with the winners' base behind, and pushes in a touch as it fills.
 * Then each card goes under its player's feet.
 */
function placePodiumCamera(run: PodiumRun): void {
  const { stage } = run;
  const dist = podiumDist();
  const k = Math.min(1, run.age / 2.8);
  const d = dist * (1.2 - 0.2 * (1 - (1 - k) ** 3));
  const g = podiumGround(stage.x, stage.z);
  const cx = stage.x + stage.dx * d;
  const cz = stage.z + stage.dz * d;
  camera.position.set(cx, Math.max(g + 1.7, podiumGround(cx, cz) + 1.3), cz);
  podiumAt.set(stage.x - stage.dx * 1.1, g + 1.2, stage.z - stage.dz * 1.1);
  camera.lookAt(podiumAt);
  camera.updateMatrixWorld();
  const ov = run.overlay;
  if (!ov) return;
  run.cast.forEach((c, rank) => {
    const [x, z] = podiumSpot(stage, rank, dist, camera.fov, camera.aspect);
    podiumAt.set(x, podiumGround(x, z), z).project(camera);
    ov.place(rank, viewRect.left + (podiumAt.x * 0.5 + 0.5) * viewRect.width, viewRect.top + (-podiumAt.y * 0.5 + 0.5) * viewRect.height);
    if (run.age >= PODIUM_REVEAL[rank] + PODIUM_DROP * 0.7) ov.reveal(rank);
  });
  const totalWait = PODIUM_WAIT + run.bonusWait;
  ov.wait(run.age / totalWait);
  if (run.age >= totalWait) endPodium(true);
}

/** The main menu: live game playing in the background behind Flag Pop. */
function showTitle(opening = false): void {
  sessionCrownLeader = -1;
  if (dailyAsked && !dailyShown) {
    dailyShown = true;
    return showSelect();
  }
  phase = "title";
  startTitleDemo(opening);
  if (music.level !== 0) music.play(0);
  const chSnap = progressStore.challengeStatusFor(progress, new Date());
  hud.showTitle(progress.points, {
    onPlay: () => {
      unlockAudio();
      loadMenu(showSelect);
    },
    challengesCount: `${chSnap.completedCount}/${chSnap.totalCount}`,
    onChallenges: () => openChallengesPanel(true),
    onOnline: () => {
      unlockAudio();
      openOnline();
    },
    onLeave: () => leaveGame("flag-pop"),
    onBook: () => {
      unlockAudio();
      const open = progressStore.unlocked(progress, unlockAll);
      openBook(hud.root, {
        progress,
        worlds: WORLDS.map((w) => ({ id: w.id, name: w.name, open: open.has(w.id) })),
        animals: ANIMAL_IDS.map((id) => ({ id, name: ANIMALS[id].name, open: open.has(id) })),
        look: myLook(),
        wear: (kind, id) => {
          setSetting(kind, id);
          if (phase === "title" || phase === "select") rebuildViews();
        },
        tap: () => sfx.pick(),
        close: () => undefined,
      });
    },
  });
}


/**
 * Plays Today's Flag: the day's world, animal, mode, island size and rival skill, from the day's seed. None of it is
 * saved as your picks, and a locked world or animal is yours for this match. `again` replays it from the results.
 */
function startDaily(d: Daily, again: boolean): void {
  // Straight from the title screen, so leave menu mode here (the select screen's Play does it for a normal
  // match): in menu mode the stick, buttons, score, map and pause stay hidden.
  hud.root.classList.remove("fc-menu");
  dailyRun = d;
  humanAnimal = d.animal;
  worldId = d.world;
  mode = d.mode;
  perTeam = d.per;
  difficulty = d.difficulty;
  humanMedic = isMedicAnimal(d.animal);
  clearSession();
  const lastMap = match.map;
  const lastWorld = match.world;
  installMatch(newMatch(d.seed, []), lastMap, lastWorld);
  showGoal(d);
  if (!again) tryLandscape();
  startCountdown(again);
}

/** Back to your own picks after a daily (none of the daily's were saved, so the saved ones are still yours). */
function endDaily(): void {
  dailyRun = null;
  dailyRunNotified = false;
  dailyClearedLive = null;
  hud.setGoal(null);
  humanAnimal = loadAnimal();
  if (!isOpen(humanAnimal)) humanAnimal = "lion";
  worldId = loadWorld();
  if (!isOpen(worldId)) worldId = "home";
  mode = loadMode();
  if (!isOpen(mode)) mode = "capture";
  perTeam = loadSize();
  difficulty = loadDifficulty();
  humanMedic = isMedicAnimal(humanAnimal);
}

// Signed in on TrueAIGaming: the account's save joins this one, and each payout goes back to it.
/**
 * This visit's own signing key for online play. Its public half goes to the site with "ready", and the site puts it
 * in the match ticket, so only this page can use the ticket (see net/ticket.ts and net/seal.ts).
 */
const visitKey = idKey();


const cloud = startCloud(
  "flag-catch",
  () => progress,
  (data) => {
    if (!progressStore.merge(progress, progressStore.parse(data, device))) return;
    progressStore.save(store, progress);
    if (phase === "title") hud.titlePoints(progress.points);
  },
  (name) => hud.setPlayerName(name),
  (info) => {
    onlineInfo = info;
    me = null;
  },
  visitKey.then((k) => k?.pub ?? null),
);

/*
 * Online play (see src/net). One phone hosts: it runs the match as usual and sends it to everyone else about 20
 * times a second, taking their sticks and buttons in return. Every other phone draws the match from its own side,
 * moving its own animal ahead of the host's word so steering answers at once.
 */
interface HostNet {
  role: "host";
  room: HostRoom;
  setup: OnlineSetup;
  /** Host ids of the other real players. */
  humans: number[];
  steps: number;
  events: SimEvent[];
}
interface GuestNet {
  role: "guest";
  room: GuestRoom;
  setup: OnlineSetup;
  buf: SnapBuffer;
  queue: EventQueue;
  sender: InputSender;
  /** Inputs the host hasn't used yet, replayed after each word from it. */
  pending: Array<{ seq: number; input: Input }>;
  acked: number;
  steps: number;
  /** When "waiting for the host" was last called, so it isn't said every frame. */
  waitCall: number;
}
/** The match being played online, or null. */
let net: HostNet | GuestNet | null = null;
/** The room you're in, between matches too. */
let room: HostRoom | GuestRoom | null = null;
let roomScreen: RoomScreen | null = null;
let onlineInfo: OnlineInfo | null = null;
let signal: Signal | null = null;
let me: Identity | null = null;
let rules: Rules = { world: worldId, mode, difficulty, perTeam: 8 };
const localNet = params.get("net") === "local";
let closeBusy: (() => void) | null = null;

function myName(): string {
  return me?.who.name ?? "You";
}

/**
 * Checks a ticket. Local tests (?net=local) name players with "local:", a name and "#" with a tag for the tab
 * instead, so two tabs side by side are two players even under one name (a room takes each account once).
 */
function checkWho(ticket: unknown): Promise<Who | null> {
  if (localNet) {
    const body = typeof ticket === "string" && ticket.startsWith("local:") ? ticket.slice(6, 60) : "";
    const name = body.split("#")[0].slice(0, 24);
    return Promise.resolve(name ? { name, uid: body, exp: Infinity } : null);
  }
  return checkTicket(ticket, onlineInfo?.siteKey ?? null);
}

/** Who you are online and how rooms meet, or why you can't play online here. */
async function onlineReady(): Promise<{ env: RoomEnv } | { why: string }> {
  if (!localNet) {
    if (!onlineInfo) return { why: window.parent === window ? "offsite" : "signin" };
    if (!onlineInfo.signedIn || !onlineInfo.ticket || !onlineInfo.realtime) return { why: "signin" };
  }
  if (!me) {
    const ticket = localNet ? `local:${(params.get("name") ?? "Player").slice(0, 24).replace(/#/g, "")}#${newId()}` : onlineInfo!.ticket!;
    const who = await checkWho(ticket);
    if (!who) return { why: "signin" };
    // A ticket naming this visit's key: what this phone says about itself in a room is signed with it.
    const key = await visitKey;
    const mine = !!key && !!who.key && who.key.x === key.pub.x && who.key.y === key.pub.y;
    me = { id: newId(), ticket, who, sign: mine && key ? (text: string) => key.sign(text) : undefined };
  }
  if (!signal) {
    try {
      signal = localNet ? localSignal() : await realtimeSignal(onlineInfo!.realtime!);
    } catch {
      return { why: "down" };
    }
  }
  return { env: { signal, me, check: checkWho, local: localNet } };
}

const NOT_ONLINE: Record<string, [string, string]> = {
  offsite: ["PLAY ONLINE", `Online matches are played on TrueAIGaming.com. Open ${GAME_NAME} there to play with friends.`],
  signin: ["SIGN IN TO PLAY ONLINE", "Sign in to your TrueAIGaming.com account to play online. Only your username is shown to other players."],
  down: ["CAN'T GO ONLINE", "Online play isn't reachable right now. Try again in a little while."],
};

function openOnline(): void {
  phase = "select";
  void onlineReady().then((r) => {
    if ("why" in r) {
      const [title, text] = NOT_ONLINE[r.why] ?? NOT_ONLINE.down;
      showMessage(hud.root, title, text, "OK", showTitle);
      return;
    }
    rules = { world: isOpen(rules.world) ? rules.world : "home", mode: isOpen(rules.mode) ? rules.mode : "capture", difficulty: rules.difficulty };
    showOnlineMenu(hud.root, myName(), {
      quick: () => void quickMatch(r.env),
      make: () => void hostRoom(r.env, false),
      join: (code) => void joinRoom(r.env, code, true),
      back: showTitle,
    });
  });
}

const picks = (): Picks => ({ animal: humanAnimal, medic: humanMedic });

const roomEvents: RoomEvents = {
  change(state) {
    roomScreen?.update(state);
  },
  start(setup, seat) {
    if (room instanceof GuestRoom) guestStart(room, setup, seat);
  },
  snap(s) {
    if (net?.role === "guest") guestHeard(net, s);
  },
  events(t, list) {
    if (net?.role === "guest") net.queue.push(t, list);
  },
  left(seat) {
    if (!net || net.role !== "host") return;
    const name = names.get(seat);
    names.delete(seat);
    const tag = tags.get(seat);
    tag?.removeFromParent();
    tags.delete(seat);
    if (name) hud.call(`${name.toUpperCase()} LEFT`, "#ffffff");
  },
  closed(why) {
    const playing = !!net;
    room = null;
    net = null;
    roomScreen?.close();
    roomScreen = null;
    endOnline();
    showMessage(hud.root, "ROOM CLOSED", why === "host" ? (playing ? "The host left the match." : "The host closed the room.") : "You left the room.", "OK", showTitle);
  },
};

async function quickMatch(env: RoomEnv): Promise<void> {
  let cancelled = false;
  closeBusy = showBusy(hud.root, "Looking for a match…", () => {
    cancelled = true;
    leaveOnline();
  });
  const codes = await findRooms(env.signal).catch(() => [] as string[]);
  for (const code of codes) {
    if (cancelled) return;
    if (await joinRoom(env, code, false)) return;
  }
  if (cancelled) return;
  await hostRoom(env, true);
}

async function hostRoom(env: RoomEnv, open: boolean): Promise<void> {
  const r = new HostRoom(env, picks(), rules, open, roomEvents);
  room = r;
  try {
    await r.begin();
  } catch {
    if (room === r) room = null;
    closeBusy?.();
    showMessage(hud.root, "CAN'T GO ONLINE", "Couldn't make a room just now. Try again in a little while.", "OK", openOnline);
    return;
  }
  if (room !== r) {
    r.leave();
    return;
  }
  closeBusy?.();
  closeBusy = null;
  openRoomScreen(r.state());
}

/** Joins a room by its code. With `say`, tells you when it doesn't work out; quick match tries the next instead. */
async function joinRoom(env: RoomEnv, code: string, say: boolean): Promise<boolean> {
  if (say) closeBusy = showBusy(hud.root, `Joining ${code}…`, () => leaveOnline());
  const r = new GuestRoom(env, picks(), code, roomEvents);
  room = r;
  try {
    await r.begin();
  } catch (err) {
    if (room === r) room = null;
    if (say) {
      closeBusy?.();
      closeBusy = null;
      const why = err instanceof Error ? err.message : "";
      const text =
        why === "full"
          ? "That room is full."
          : why === "playing"
            ? "That room is in a match. Try again when it ends."
            : why === "twice"
              ? "You're already in that room on another screen. Leave it there first."
              : why === "update"
                ? "That room is on another version of the game. Reload the page (and ask the host to reload theirs), then try again."
                : why === "ticket"
                  ? "Your sign-in couldn't be checked. Reload the page and try again."
                  : why === "link"
                ? "Couldn't connect to that room."
                : "No room with that code. Check it and try again.";
      showMessage(hud.root, "CAN'T JOIN", text, "OK", openOnline);
    }
    return false;
  }
  if (room !== r) {
    r.leave();
    return false;
  }
  closeBusy?.();
  closeBusy = null;
  openRoomScreen(r.state());
  return true;
}

function openRoomScreen(state: RoomState | null): void {
  phase = "select";
  if (music.level !== 0) music.play(0);
  hud.setOnline(true);
  roomScreen?.close();
  roomScreen = showRoom(hud.root, picks(), progressStore.unlocked(progress, unlockAll), {
    pick(p) {
      humanAnimal = p.animal;
      humanMedic = isMedicAnimal(p.animal);
      saveAnimal(p.animal);
      swapAnimal(p.animal);
      room?.pick({ animal: p.animal, medic: humanMedic });
    },
    rules(next) {
      rules = next;
      if (room instanceof HostRoom) room.setRules(next);
    },
    start() {
      if (room instanceof HostRoom) hostStart(room);
    },
    leave: leaveOnline,
  });
  if (state) roomScreen.update(state);
}

/** A quick match room starts by itself once its wait is over. */
window.setInterval(() => {
  if (room instanceof HostRoom && !net) {
    if (room.due()) hostStart(room);
    else if (roomScreen) roomScreen.update(room.state());
  } else if (room instanceof GuestRoom && !net && roomScreen) {
    const st = room.state();
    if (st?.autoIn !== null && st) roomScreen.update(st);
  }
}, 500);

function hostStart(r: HostRoom): void {
  if (net) return;
  const setup = newSetup(Math.floor(Math.random() * 2 ** 31), rules.mode, rules.world, rules.difficulty, r.seats(), rules.perTeam);
  const next = hostMatch(setup);
  names.clear();
  for (const m of r.members()) if (!m.host) names.set(m.team * setup.perTeam + m.slot, m.name);
  net = { role: "host", room: r, setup, humans: [...names.keys()], steps: 0, events: [] };
  r.start(setup);
  beginOnlineMatch(next);
}

function guestStart(r: GuestRoom, setup: OnlineSetup, seat: number): void {
  const next = guestMatch(setup, seat);
  names.clear();
  const st = r.state();
  for (const m of st?.members ?? []) {
    if (m.you) continue;
    names.set(m.team * setup.perTeam + m.slot, m.name);
  }
  const buf = new SnapBuffer();
  buf.delay = r.relayed ? DELAY_RELAYED : DELAY;
  buf.setProfile(settings.responsiveness, r.relayed);
  net = { role: "guest", room: r, setup, buf, queue: new EventQueue(), sender: new InputSender(), pending: [], acked: 0, steps: 0, waitCall: 0 };
  beginOnlineMatch(next);
}

function beginOnlineMatch(next: Match): void {
  roomScreen?.close();
  roomScreen = null;
  hud.clearResults();
  hud.root.classList.remove("fc-menu");
  hud.root.querySelectorAll(".fc-sel, .fc-title").forEach((n) => n.remove());
  fix.set(0, 0, 0);
  installMatch(next);
  snapshot();
  tryLandscape();
  startCountdown(true);
}

/** The host's step: everyone's input, the match, and every third step a binary AoI delta snapshot out to the others. */
function hostStep(n: HostNet): void {
  const inputs = new Map<number, Input>();
  for (const id of n.humans) {
    const input = n.room.input(id);
    // Nobody there (left, or away from the game): a CPU drives until they're back.
    match.players[id].cpu = !input;
    if (input) inputs.set(id, input);
  }
  step(match, humanInput(), (p) => inputs.get(p.id) ?? NO_INPUT);
  for (const e of match.events) n.events.push(e);
  n.steps++;
  if (n.steps % 3 === 0 || match.over) sendSnap(n, match.over);
}

function sendSnap(n: HostNet, last: boolean): void {
  n.room.send(match, n.steps / 3, last);
  n.room.sendEvents(match.time, n.events, match.players);
  n.events = [];
}

function hostOver(n: HostNet): void {
  sendSnap(n, true);
  n.room.finish();
}

/** A joining phone's step: your input goes to the host, and your animal moves on ahead of its word. */
function guestStep(n: GuestNet): void {
  const id = myId();
  const p = match.players[id];
  if (prev.length >= (id + 1) * 4) prev.set([p.x, p.y, p.z, p.heading], id * 4);
  const input = humanInput();
  const now = performance.now() / 1000;
  const prof = latencyProfile(settings.responsiveness, n.room.relayed);
  const seq = n.sender.add(input);
  n.pending.push({ seq, input });
  if (n.pending.length > 180) n.pending.shift();
  const jumped = predict(match, p, input);
  if (jumped) sfx.jump(0, 1);
  // Your own ship bites here and now, so its jaws do too; what the host says of it later is dropped.
  const bit = ownBite.step(p);
  if (bit) {
    const [x, z] = jawsAt(p);
    const at = { x, y: match.field.level + 1.2, z, player: id };
    // (Who was in them is the host's to say, a moment from now. Till then, whoever you see in them.)
    const n = match.players.filter((o) => o.team !== p.team && o.out <= 0 && Math.hypot(o.x - x, o.z - z) < BITE.width).length;
    match.events = [bit === "bite" ? { kind: bit, ...at, target: p.lockTarget } : { kind: bit, ...at, n }];
    handleEvents();
    match.events = [];
    specDedup.record(bit, now, 1.5);
  }

  // Local speculative audio/VFX for instant online action feel (deduped when host echoes).
  if (prof.speculativeFx && p.out <= 0 && p.stun <= 0) {
    if (input.throwPressed && p.throwCd <= 0 && p.def.weapon !== "belly" && p.def.weapon !== "rigguns" && !isMoto(p) && !isSled(p) && !isPatrol(p)) {
      if (p.def.weapon === "shotgun") {
        sfx.shotgun(0, 1);
        fx.burst(p.x, p.y + 0.6, p.z, CONFETTI, 10, 8, 7, 0.2);
        specDedup.record("shotgun", now);
      } else {
        sfx.throw(0, 1);
        specDedup.record("throw", now);
      }
    }
    if (input.special && specialReady(p) && p.def.ability) {
      if (p.def.ability === "roar") {
        sfx.roar(0, 1);
        specDedup.record("roar", now);
      } else if (p.def.ability === "grenade") {
        sfx.grenade(0, 1);
        specDedup.record("grenade", now);
      } else if (p.def.ability === "escort") {
        sfx.escort(0, 1);
        specDedup.record("escortSpawn", now);
      } else if (p.def.ability === "healflag") {
        sfx.healFlag(0, 1);
        specDedup.record("healFlagPlant", now);
      } else if (p.def.ability === "gunswap") {
        sfx.gunSwap(0, 0.6, p.gunMode === 0);
      }
    }
    if (input.useItem && p.item) {
      sfx.use(0, 1);
      specDedup.record("use", now);
    }
    if (input.plant && p.medic && p.medicCd <= 0) {
      sfx.item(0, 0.9);
      specDedup.record("plant", now);
    }
  }

  const edge =
    input.throwPressed ||
    input.useItem ||
    input.plant ||
    input.special ||
    input.tower ||
    input.bomb ||
    (!prevJumpSent && input.jump);
  prevJumpSent = input.jump;
  n.steps++;
  const cadence = n.steps % (n.room.relayed ? 6 : 2) === 0;
  const flushNow = prof.instantFlush && edge && now - lastFlushAt >= prof.flushMinGap;
  if (cadence || flushNow) {
    lastFlushAt = now;
    n.room.sendInput(n.sender.frames());
  }
}

/** A word from the host: kept for drawing, and your own animal put where the host has it plus what it hasn't seen yet. */
function guestHeard(n: GuestNet, s: Snap): void {
  n.buf.push(s, performance.now() / 1000);
  if (!s.me || typeof s.a !== "number" || s.a < n.acked) return;
  n.acked = s.a;
  const id = myId();
  const p = match.players[id];
  const bx = p.x;
  const by = p.y;
  const bz = p.z;
  const bh = p.heading;
  applyMe(match, s.me);
  n.pending = n.pending.filter((q) => q.seq > s.a!);
  // The boost meter isn't in the host's word: it's this phone's own, already run for these steps, so the replay
  // mustn't burn it twice.
  const fuel = p.boostFuel;
  const dry = p.boostDry;
  const on = p.boostOn;
  for (const q of n.pending) predict(match, p, q.input);
  p.boostFuel = fuel;
  p.boostDry = dry;
  p.boostOn = on;
  const dx = p.x - bx;
  const dy = p.y - by;
  const dz = p.z - bz;
  const o = id * 4;
  if (Math.hypot(dx, dz) > 4) {
    // Far off (a respawn, a big knock): just go there.
    fix.set(0, 0, 0);
    if (prev.length >= o + 4) prev.set([p.x, p.y, p.z, p.heading], o);
    return;
  }
  // Same place on screen for now; the difference fades out in guestDraw.
  if (prev.length >= o + 4) {
    prev[o] += dx;
    prev[o + 1] += dy;
    prev[o + 2] += dz;
    prev[o + 3] += wrapAngle(p.heading - bh);
  }
  fix.x -= dx;
  fix.y -= dy;
  fix.z -= dz;
}

/** Everyone else where the host had them a moment ago, and the match's events as the drawing reaches them. */
function guestDraw(n: GuestNet, now: number, dt: number): void {
  const id = myId();
  const prof = latencyProfile(settings.responsiveness, n.room.relayed);
  const t = n.buf.time(now);
  const at = n.buf.at(t);
  if (at) applySnap(match, at.a, at.b, at.k, id);
  // Whoever is in a Stealth Eagle's talons hangs under it where it's drawn here, not where the host had them.
  for (const p of match.players) {
    if (p.liftBy < 0 || p.out > 0) continue;
    hang(match, p, Math.min(1, p.liftT / LIFT.hoist));
    if (p.id === id) {
      pin(p);
      fix.set(0, 0, 0);
    }
  }
  for (const p of match.players) if (p.id !== id) pin(p);
  // Anyone the host put on a new ride gets its model here too (a no-op for everyone else).
  for (const p of match.players) if (views[p.id] && views[p.id].animal !== modelOf(p)) swapPlayerView(p.id);
  updateMissileLock(match);
  const due = n.queue.due(t);
  if (due.length) {
    match.events = due.filter((e) => {
      if (e.kind === "jump" && e.player === id) return false;
      if ("player" in e && e.player === id && specDedup.consume(e.kind, now)) return false;
      return true;
    });
    // These came from another phone. Each was checked as it arrived (eventOk), but should one still trip the
    // drawing, it costs only its own sounds and sparks: the match goes on rather than stopping here.
    try {
      handleEvents();
    } catch (err) {
      console.warn("Skipped a match event from the host that couldn't be shown.", err);
    } finally {
      match.events = [];
    }
  }
  fix.multiplyScalar(Math.exp(-dt * prof.fixDecay));
  if (fix.lengthSq() < 1e-6) fix.set(0, 0, 0);
  if (n.buf.heardAt > 0 && now - n.buf.heardAt > 2.5 && now - n.waitCall > 2) {
    n.waitCall = now;
    hud.call("WAITING FOR THE HOST…", "#ffffff");
  }
}

/** After an online match's results: back to the room you were in. */
function backToRoom(): void {
  if (!room) {
    leaveOnline();
    return;
  }
  names.clear();
  freshMatch();
  openRoomScreen(room instanceof HostRoom ? room.state() : room.state());
}

/** Out of the room and back to the title. */
function leaveOnline(): void {
  room?.leave();
  room = null;
  net = null;
  closeBusy?.();
  closeBusy = null;
  roomScreen?.close();
  roomScreen = null;
  endOnline();
  showTitle();
}

function endOnline(): void {
  hud.setOnline(false);
  hud.clearResults();
  hud.root.querySelectorAll(".fc-card:not(.fc-results)").forEach((n) => n.remove());
  names.clear();
  fix.set(0, 0, 0);
  freshMatch();
}

/** From a tap on Restart or Quit until the next countdown: the match being left is never kept again. */
let leaving = false;

// Restart and Quit from the pause menu; online, Quit leaves the match.
hud.setPauseActions({
  photo() {
    startPhoto();
  },
  challenges() {
    openChallengesPanel(false);
  },
  character() {
    // Offline matches only: online rides are the room's, and a daily run sets yours.
    if (net || room || dailyRun || phase !== "play" || match.over) return null;
    const me = myPlayer();
    return {
      current: me.def.id,
      queued: me.nextAnimal,
      options: allowedAnimals(match.world.id).filter(isOpen),
      pick(id: string) {
        if (!queueCharacter(match, myId(), id)) return;
        const next = myPlayer().nextAnimal;
        if (next) hud.call(`${ANIMALS[next].name.toUpperCase()} AFTER YOUR NEXT RESPAWN`, "#ffd166");
      },
    };
  },
  restart() {
    // Let go of the kept match now, not once the new one is built: if the page dies in between it must not come back.
    leaving = true;
    clearSession();
    loadMatch(() => {
      if (dailyRun) return startDaily(dailyRun, true);
      freshMatch();
      startCountdown(true);
    });
  },
  quit() {
    if (net || room) {
      leaveOnline();
      return;
    }
    // The match is gone the moment Quit is tapped: if the menu's island is too much for the phone and the page
    // reloads, it opens on the menu, never back in the match being left.
    leaving = true;
    clearSession();
    loadMenu(() => {
      if (dailyRun) {
        endDaily();
        return showTitle();
      }
      // The menu builds its own island (showSelect's freshMatch). Building one here first meant two whole islands,
      // 128v128 in Conquest, back to back, on a phone already short of memory.
      showSelect();
    });
  },
});

// Going to the home screen or another app pauses the match and keeps it, in case the phone closes the page.
document.addEventListener("visibilitychange", () => {
  if (document.hidden && (phase === "play" || phase === "countdown")) {
    hud.pause();
    saveSession();
  }
  // Coming back: paint once. A hidden pause never drew, and iOS may have wiped the canvas.
  if (!document.hidden) stillFrames = 0;
});
window.addEventListener("pagehide", () => saveSession());

// A phone short on graphics memory can take the 3D view away; without this the game froze on its last frame.
// Keep the match and start the page afresh, which puts it back. Only once a minute, so a phone that keeps losing it
// doesn't reload forever.
// If it goes again within the minute, the match itself is too much for the phone: let it go and reload onto the
// title instead, so the page can never be stuck reopening a match that keeps crashing it.
renderer.domElement.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  recoverLostView();
});
/** Set once the page is on its way to a reload, so a lost view is only acted on once. */
let reloading = false;
function recoverLostView(): void {
  if (reloading) return;
  reloading = true;
  const KEY = "flagcatch.glLostAt";
  let again = false;
  try {
    again = Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60_000;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // Private browsing: treat it as the first time.
  }
  if (again) {
    // Not kept again as the page closes either.
    leaving = true;
    clearSession();
  } else saveSession();
  location.reload();
}

/**
 * A new Graphics level in the middle of a match: keep the match and open the page afresh at the new level, the same
 * way the game opens when you come back to it. Rebuilding everything in place on top of a match already played (the
 * island, every shader, High's passes and shadows) could leave an iPhone without its 3D view: the HUD kept going over
 * a bare sky. A fresh page starts from nothing, as it does every time the game is opened at High.
 * False (nothing done) when the match can't be kept: online, over, or not in a match; those rebuild in place.
 */
function reopenForGraphics(): boolean {
  if (reloading || net || isSoftwareGl || match.over || leaving || (phase !== "play" && phase !== "countdown")) return false;
  if (!saveSession()) return false;
  reloading = true;
  loading.show("Loading…");
  // Let the loading screen paint before the page goes.
  requestAnimationFrame(() => requestAnimationFrame(() => location.reload()));
  return true;
}

// Phones only start sound after a touch, so wake audio on the first one.
for (const kind of ["pointerup", "touchend", "keydown"]) {
  window.addEventListener(kind, () => unlockAudio(), { passive: true });
}

let dsWas = settings.dsMode;
let holidayWas = detectHoliday(settings.holiday);
/** Graphics and holiday changes rebuild the island and its shaders; once the game is up, behind the loading screen. */
let settingsBooted = false;
const rebuildForSettings = () => {
  applyGraphics();
  const nextHoliday = detectHoliday(settings.holiday);
  if (nextHoliday !== holidayWas) {
    holidayWas = nextHoliday;
    world.dispose();
    world = makeWorld();
    warmShaders();
  }
};
const applySettings = () => {
  // Calm effects and Low graphics both thin out the sparks.
  fx.amount = (settings.calm ? 0.4 : 1) * (settings.graphics === "low" ? 0.6 : 1);
  tracks.setLevel(settings.graphics);
  contrails.setLevel(settings.graphics);
  rush.setLevel(settings.graphics);
  steady = new Steady();
  pacer.target = settings.batterySaver ? 30 : 60;
  if (import.meta.env.VITE_APP === "1") {
    void import("./appshell").then((m) => {
      if (m.lowPowerVisit) pacer.target = 30;
    });
  }
  sharpness.slowMs = slowFrame();
  const regraph = settings.graphics !== graphicsWas;
  const rebuild = regraph || detectHoliday(settings.holiday) !== holidayWas;
  if (regraph && settingsBooted && reopenForGraphics()) {
    // The page reopens at the new level, match and all.
  } else if (rebuild && settingsBooted) loadMenu(rebuildForSettings);
  else rebuildForSettings();
  if (settings.dsMode !== dsWas) {
    dsWas = settings.dsMode;
    resize();
    lockOrientation();
  }
  if (net?.role === "guest") {
    net.buf.setProfile(settings.responsiveness, net.room.relayed);
  }
  if (!settings.overheadNames) hideOverheadTags();
};
onSettings(applySettings);
applySettings();
// The iPhone app has no full screen step to lock the screen from, so it holds it from the start.
if (import.meta.env.VITE_APP === "1") lockOrientation();
settingsBooted = true;
// The site's game page asks for DS mode while the game plays on an upright phone after a swipe: only the layout
// changes, so it swaps straight into the two screens with nothing rebuilt.
listenForSiteDs("flag-catch", () => {
  if (settings.dsMode === dsWas) return;
  dsWas = settings.dsMode;
  resize();
  lockOrientation();
});

/** The countdown's beats ("3", "2", "1", then GO!) take this long (see hud.ts). */
const COUNTDOWN_MS = 3 * 800;
/** Which countdown is running, so one left over from before (a quick restart) can't start the next match early. */
let countdownRun = 0;
/** When the running countdown should be over, by the frame clock. */
let countdownEnds = 0;

function startCountdown(snap: boolean): void {
  leaving = false;
  phase = "countdown";
  camYaw = myPlayer().heading;
  if (snap) placeCamera(1);
  const run = ++countdownRun;
  countdownEnds = performance.now() + COUNTDOWN_MS;
  hud.countdown(() => endCountdown(run));
}

/** GO! Control is handed over, once, and only for the countdown still running. */
function endCountdown(run: number): void {
  if (run !== countdownRun || phase !== "countdown") return;
  phase = "play";
  music.play(1);
  acc = 0;
  controls.throwQueued = false;
  sfx.whistle();
}

/**
 * Compact binary crash-recovery checkpoint saved ONLY when the tab is hidden or the page exits
 * (no periodic main-thread JSON serialization hitch during live play). Cleared on match end/restart.
 */
const SESSION_KEY = "flagcatch.match";
const SESSION_PREFIX = "FC2:";
/** Older than this, a match left behind is let go and the game opens on the title. */
const SESSION_MAX_MS = 24 * 3600 * 1000;

/** Keeps the match for the page to reopen. True when it was written. */
function saveSession(): boolean {
  if (leaving || (phase !== "play" && phase !== "countdown") || match.over || net) return false;
  try {
    const bytes = encodeCheckpoint(match, {
      at: Date.now(),
      setup: {
        animal: humanAnimal,
        per: mode === "conquest" ? 128 : perTeam,
        mode,
        world: worldId,
        medic: humanMedic,
        difficulty,
        hordeWaves,
        hordeTeamSize,
        hordeMaxEnemies,
      },
      daily: dailyRun?.key,
      stats,
      said,
    });
    localStorage.setItem(SESSION_KEY, SESSION_PREFIX + bytesToBase64(bytes));
    return true;
  } catch {
    // Storage full or refused: the match just isn't kept.
    return false;
  }
}

function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // Nothing to clear.
  }
}

/**
 * True when this tab already opened the kept match saved at `at`. Any page that lives on after opening it saves it
 * afresh (a new time) when it's hidden or closed, so the same time again means the page died inside that match, or
 * on the way out of it: opening it again would only crash again, so the game starts on the title instead.
 */
function resumedBefore(at: number): boolean {
  const KEY = "flagcatch.resumedAt";
  try {
    if (sessionStorage.getItem(KEY) === String(at)) return true;
    sessionStorage.setItem(KEY, String(at));
  } catch {
    // Private browsing: no way to tell, so open it.
  }
  return false;
}

/** Restores a binary crash-recovery checkpoint and opens it paused. False when absent or invalid. */
function resumeSession(): boolean {
  return drain(resumeSteps());
}
function* resumeSteps(patient = false): Steps<boolean> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SESSION_KEY);
  } catch {
    raw = null;
  }
  if (!raw || !raw.startsWith(SESSION_PREFIX)) {
    if (raw) clearSession();
    return false;
  }
  const bytes = base64ToBytes(raw.slice(SESSION_PREFIX.length));
  const ck = bytes ? decodeCheckpoint(bytes) : null;
  const u = ck?.setup;
  const fits =
    !!ck &&
    !!u &&
    typeof ck.at === "number" &&
    Date.now() - ck.at < SESSION_MAX_MS &&
    !!ANIMALS[u.animal] &&
    WORLDS.some((w) => w.id === u.world) &&
    isMode(u.mode) &&
    (u.difficulty === "easy" || u.difficulty === "medium" || u.difficulty === "hard") &&
    Number.isInteger(u.per) &&
    u.per >= 1 &&
    u.per <= 128;
  if (!ck || !u || !fits || resumedBefore(ck.at)) {
    clearSession();
    return false;
  }
  const was = { humanAnimal, perTeam, mode, worldId, humanMedic, difficulty, hordeWaves, hordeTeamSize, hordeMaxEnemies };
  humanAnimal = u.animal;
  perTeam = u.per;
  mode = u.mode;
  worldId = u.world;
  humanMedic = isMedicAnimal(u.animal);
  difficulty = u.difficulty;
  if (typeof u.hordeWaves === "number") hordeWaves = clampInt(u.hordeWaves, 1, 50);
  if (typeof u.hordeTeamSize === "number") hordeTeamSize = clampInt(u.hordeTeamSize, 4, 32);
  if (typeof u.hordeMaxEnemies === "number") hordeMaxEnemies = clampInt(u.hordeMaxEnemies, 1, 500);
  const next = newMatch(ck.seed);
  if (!ck.apply(next)) {
    ({ humanAnimal, perTeam, mode, worldId, humanMedic, difficulty, hordeWaves, hordeTeamSize, hordeMaxEnemies } = was);
    // newMatch moved the terrain to the kept match's map; put the title's back.
    newMatch(1);
    clearSession();
    return false;
  }
  if (next.map !== match.map || next.world !== match.world || next.mode === "conquest" || !sameWeather(next.weather, world.weather)) {
    world.dispose();
    match = next;
    world = yield* islandSteps(patient);
  } else match = next;
  yield* riderSteps(match);
  // (A patient one is the game opening, which warms the shaders up in steps of its own: see openGame.)
  rebuildViews(!patient);
  placeAcorn();
  coach.restart();
  stats = freshStats();
  for (const k of Object.keys(stats) as Array<keyof MatchStats>) {
    const n = ck.stats[k];
    if (typeof n === "number" && Number.isFinite(n)) stats[k] = n;
  }
  said.thirty = !!ck.said.thirty;
  said.ten = !!ck.said.ten;
  said.almost = !!ck.said.almost;
  shownMine = myPlayer().score;
  camYaw = myPlayer().heading;
  lastLand = landOf(myPlayer().z);
  snapshot();
  placeCamera(1);
  // A kept daily carries on as one, goal and all.
  if (typeof ck.daily === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ck.daily)) {
    dailyRun = dailyFor(ck.daily);
    showGoal(dailyRun);
  }
  phase = "play";
  music.play(1);
  acc = 0;
  hud.pause();
  return true;
}

/** Opens the kept match, if there is one. One that can't be opened is let go, and the game opens afresh without it. */
async function resumeOrForget(): Promise<boolean> {
  try {
    return await inSlices(resumeSteps(true));
  } catch (err) {
    clearSession();
    let gone = false;
    try {
      gone = localStorage.getItem(SESSION_KEY) === null;
    } catch {
      // Storage refused: no way to tell.
    }
    if (!gone) throw err;
    reloading = true;
    location.reload();
    return true;
  }
}

/**
 * The first screen: a kept match put back, or the title. What's slow about it is done in slices too (see slices.ts),
 * and no frame is drawn until every shader on the island is built: the first one would stop to build them all.
 */
async function openGame(): Promise<void> {
  if (!(await resumeOrForget())) {
    if (params.get("autostart") === "1") {
      hud.root.classList.remove("fc-menu");
      freshMatch(false);
      phase = "play";
      camYaw = myPlayer().heading;
      placeCamera(1);
      acc = 0;
    } else if (movesParam) {
      showSelect();
    } else {
      showTitle(bootsToTitle());
    }
  }
  if (phase === "title") await inSlices(castSteps());
  const draw = () => {
    if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
    look.render(scene, camera);
  };
  await inSlices(warmSteps(scene, draw, (o) => look.compile(o, scene, camera), look.compiled));
  // Built: the loading screen from index.html lifts once the first frames are drawn.
  loading.done();
  last = performance.now();
  requestAnimationFrame(frame);
}
await openGame();
// While the player sits on a menu, what a match needs next is built ahead of time, a little at a time: one of every
// kind of animal, the shaders of what only shows up mid match, and each kind in the rivals' colors. So a match's loading
// screen has little left to do.
const preload = new IdleQueue(
  () => (phase === "title" || phase === "select") && !loading.showing && document.visibilityState === "visible",
  (cb, ms) => window.setTimeout(cb, ms),
);
preload.add(() => makeWarmers, () => preload.add(...warmAhead()));
// The riders' pictures for the pick screen (built in your colors by now).
preload.add(...ANIMAL_IDS.map((id) => () => portraitSteps(id)));
function* portraitSteps(id: string): Steps<void> {
  yield* prepareSteps(id, TEAMS[0].color);
  yield shootPortraitLater(renderer, id, TEAMS[0].color).then((url) => setPortrait(id, url), () => {});
}
preload.add(...[...ANIMAL_IDS, ...FLEET_MODELS].map((id) => () => prepareSteps(id, TEAMS[1].color)));
/**
 * Jobs that build the shaders of the warmers (see warmerSteps), one kind each: it is started, and by the next job the
 * graphics chip has had time to finish it, so a stand-in far below the sea is drawn for a moment to have it ready to use.
 */
function warmAhead(): Array<() => void> {
  const met = new Set<string>();
  newKinds(scene, met);
  const kinds = newKinds(warmers, met);
  let shown: THREE.Object3D | null = null;
  const put = (o: THREE.Object3D | null) => {
    if (shown) scene.remove(shown);
    shown = o;
    if (o) scene.add(o);
  };
  const standIn = (o: THREE.Object3D) => {
    const s = o.clone(false);
    s.visible = s.castShadow = true;
    s.frustumCulled = false;
    s.position.set(0, -400, 0);
    s.updateMatrix();
    s.updateMatrixWorld(true);
    return s;
  };
  return [...kinds, null, null].map((o, i) => () => {
    // (A match started since has warmed them all.)
    if (o) look.compile(o, scene, camera);
    put(i > 0 && kinds[i - 1] ? standIn(kinds[i - 1]) : null);
  });
}
// The first screen is up and drawn: tell the play page how long the start took (a number only; see ready.ts).
requestAnimationFrame(() => requestAnimationFrame(() => void reportReady("flag-catch")));

function tryLandscape(): void {
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  try {
    const req = el.requestFullscreen?.bind(el) ?? el.webkitRequestFullscreen?.bind(el);
    const p = req?.() as unknown as Promise<void> | undefined;
    p?.then(lockOrientation).catch(() => {});
  } catch {
    // Fullscreen is a bonus; iPhone Safari does not offer it.
  }
}

/**
 * Full screen phones hold the game sideways, except in DS mode, where the
 * phone may turn freely: upright for the two screens, sideways for the wide view.
 */
function lockOrientation(): void {
  if (import.meta.env.VITE_APP === "1") {
    // The iPhone app holds the screen natively, with no full screen needed (appshell.ts).
    void import("./appshell").then((m) => m.lockAppOrientation(settings.dsMode));
    return;
  }
  const o = screen.orientation as (ScreenOrientation & { lock?: (o: string) => Promise<void>; unlock?: () => void }) | undefined;
  if (!o || !document.fullscreenElement) return;
  try {
    if (settings.dsMode) o.unlock?.();
    else o.lock?.("landscape")?.catch(() => {});
  } catch {
    // Not every browser can lock the screen.
  }
}

function loadMode(): Mode {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return isMode(v) ? v : "capture";
  } catch {
    return "capture";
  }
}

function saveMode(m: Mode): void {
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    // Private mode: the pick lasts until the page closes.
  }
}

function loadDifficulty(): Difficulty {
  const want = params.get("difficulty");
  if (want === "easy" || want === "medium" || want === "hard") return want;
  try {
    const v = localStorage.getItem(DIFFICULTY_KEY);
    return v === "easy" || v === "hard" ? v : "medium";
  } catch {
    return "medium";
  }
}

function saveDifficulty(d: Difficulty): void {
  try {
    localStorage.setItem(DIFFICULTY_KEY, d);
  } catch {
    // Private mode: the pick lasts until the page closes.
  }
}

function loadSize(): number {
  try {
    const v = Number(localStorage.getItem(SIZE_KEY));
    return MAPS.some((m) => m.size === v) ? v : MAPS[0].size;
  } catch {
    return MAPS[0].size;
  }
}

function saveSize(n: number): void {
  try {
    localStorage.setItem(SIZE_KEY, String(n));
  } catch {
    // Private mode: the pick lasts until the page closes.
  }
}

function clampInt(v: number, lo: number, hi: number): number {
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : lo;
}

// Probe handle for tests and debugging.
(window as unknown as { __FC__: unknown }).__FC__ = {
  get match() {
    return match;
  },
  get world() {
    return world;
  },
  /** The animals up close while the title is up. */
  get titleCast() {
    return titleCast;
  },
  /** The end-of-match lineup while it's up. */
  get podium() {
    return podium;
  },
  controls,
  scene,
  camera,
  renderer,
  look,
  /** The dogfight camera (see dogcam.ts). */
  dogCam,
  bentCull,
  /** The ?perf overlay's per-part frame times (null without ?perf). */
  phases: clock,
  /**
   * Runs the match on by `seconds` at once (no effects or sounds for those steps), for probes that need a moment
   * well into a match, such as a big Conquest fight. `cpu` hands your animal to the computer first, so the camera
   * goes where the fighting is.
   */
  /** Has a player celebrate, big moment or not (for probes that film it), and whether it's still at it. */
  celebrate(id = myId()) {
    const v = views[id];
    if (v) v.party = newParty(celebrationOf(v), true);
  },
  celebrating: (id = myId()) => views[id]?.party?.t ?? -1,
  /** Plays again at once, as the results screen's Play Again does (for probes that soak several matches). */
  again() {
    freshMatch(true);
    startCountdown(true);
  },
  advance(seconds: number, cpu = false) {
    islandPlayed = true;
    if (cpu) match.players[match.localPlayerId].cpu = true;
    for (let i = 0; i < Math.round(seconds / STEP) && !match.over; i++) {
      snapshot();
      step(match, NO_INPUT);
      sampleReplayFrame();
      for (const e of match.events) {
        if (e.kind === "ko" && e.by >= 0) {
          const by = match.players[e.by];
          const victim = match.players[e.player];
          if (by) {
            replayRecorder.recordEvent(match.time, REPLAY_EVT_KO, by.id, victim ? victim.id : -1, e.x, e.y, e.z, visTeam(by.team), {
              carrierPop: victim ? victim.carrying >= 0 : false,
              buzzer: match.timeLeft <= 10 || match.overtime,
              isHuman: by.id === myId(),
            });
          }
        } else if (e.kind === "bank" && e.player >= 0) {
          const scorer = match.players[e.player];
          if (scorer) {
            replayRecorder.recordEvent(match.time, REPLAY_EVT_CAPTURE, scorer.id, -1, e.x, e.y, e.z, visTeam(scorer.team), {
              buzzer: match.timeLeft <= 10 || match.overtime || match.over,
              isHuman: scorer.id === myId(),
            });
          }
        }
      }
      match.events.length = 0;
    }
  },
};

function loadAnimal(): string {
  try {
    const v = localStorage.getItem(ANIMAL_KEY) ?? "";
    return ANIMALS[v] ? v : "lion";
  } catch {
    return "lion";
  }
}

function saveAnimal(id: string): void {
  try {
    localStorage.setItem(ANIMAL_KEY, id);
  } catch {
    // Private mode: the pick lasts until the page closes.
  }
}

function loadWorld(): string {
  try {
    const v = localStorage.getItem(WORLD_KEY) ?? "";
    return WORLDS.some((w) => w.id === v) ? v : "home";
  } catch {
    return "home";
  }
}

function saveWorld(id: string): void {
  try {
    localStorage.setItem(WORLD_KEY, id);
  } catch {
    // Private mode: the pick lasts until the page closes.
  }
}
