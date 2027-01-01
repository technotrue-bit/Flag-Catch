/**
 * Island scenery: ground, sea, sky, trees, bridges, border posts, bases and
 * power up stations. Built for one map; rebuilt when the team size changes.
 */
import * as THREE from "three";
import { groundTexture, worldTexture } from "./texfilter";
import { DITHER_GLSL, ditherByOpacity } from "./dither";
import { type Daytime, lightFor, matteLight } from "./daytime";
import { buildWildlife } from "./wildlife";
import { ATMO, SUN_DIR, atmosphereFor, setAtmosphere, warmUngraded } from "./atmos";
import { type Splashes, rainSplashes, rainStreaks } from "./rain";
import { Breakers, atTide, shores } from "./breakers";
import { offChannel } from "./channels";
import { type SeaUniforms, bakeDepth, depthNorm, lavaMaterial, seaMaterial, swellLift, tideNow, waveSteps, wetGround } from "./sea";
import { buildTiles } from "./tiles";
import { type Motes, type Sunbeams, buildClouds, buildMotes, buildSkyDome, buildSunbeams, cloudGlow, skyLookFor, sunHaze } from "./sky";
import { buildBackdrop, cloudOver, farAir, farSea } from "./backdrop";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { addBulbs, bulbMaterial, bulbsAlike, fuseParts, mergeStatic } from "./merge";
import {
  type DestructibleBuildingRig,
  RAMP,
  buildBase,
  buildBorderPost,
  buildBuilding,
  buildCandyCane,
  buildCaveArch,
  buildChristmasTree,
  buildFairgrounds,
  buildHolidayProp,
  buildStation,
  buildStringLights,
  buildWreath,
  createHolidayBulbMats,
  sharedShape,
  bakedToon,
  treeParts,
} from "./models";
import { TEAMS } from "./palette";
import { mulberry32 } from "./rng";
import type { Match } from "./sim";
import { HERO_TREE_CLEAR, type Keepout, clearOfSpawns, heroBaseTreeSpots, spawnKeepouts } from "./spawnclear";
import type { WorldDef, WorldPalette } from "./worlds";
import { BRIDGES, SEA_Y, WATER_Y, WORLD_HALF_X, WORLD_HALF_Z, ZONE_EDGE, currentMap, groundHeight, isWater, landOf, mapScale, onBridge, roadStrength, worldCaveSpots } from "./terrain";
import { type Scenery, sceneryFor } from "./look";
import { BEND, overHorizon } from "./globe";
import { SHADOW_REACH, SUN_BACK, landLight, leafLit, rollGround, shadowBoxCenter, shadowWeight, standOut, tuftTint } from "./shade";
import { type Steps, drain } from "./slices";
import { type Bake, BAKE_LAYER, bakeShadeSteps, bakedGround, groundAt, heightGridOf, markCasters } from "./bake";
import { footOpen, readsOpenness, setOpenness, standingShade } from "./occlusion";
import { type BiomeChristmasProfile, type HolidayTheme, christmasProfileFor } from "./holiday";
import type { WeatherState } from "./weather";
import { TreeLife, type TreeMover } from "./treelife";
import { Surface } from "./spray";
import { type Trail, trailGap, trailWeight, trailsFor } from "./trails";
import { PAINT_ATTR, groundRamp, paintFor, paintGround } from "./groundpaint";
import { flowerMaterial, flowerShape } from "./flowers";
import { isHeli } from "./animals";
import { LENS_GLSL, lensFade, lensGap } from "./feel";

export interface World {
  /**
   * `cam` is where the camera is, so snow, rain and embers fall around you.
   * `focus` is your animal: trees between it and the camera turn see-through,
   * and the sun's shadows are drawn around it. `clear` widens that lane to
   * at least so many meters each side (for the end-of-match lineup).
   */
  update(t: number, m: Match, cam?: THREE.Vector3, focus?: THREE.Vector3, clear?: number): void;
  /** Light up the sky for a moment, as lightning lands. */
  flash(): void;
  /** A stick of dynamite (a thrown firecracker, `id`) came to rest at (x, z): a tree by it may catch fire. */
  dynamite(x: number, z: number, id: number): void;
  /** Trees that fell, landed, caught fire or burnt out since last asked, for sounds and sparks. */
  trees(): TreeEvent[];
  /** Take everything back out of the scene. */
  dispose(): void;
  /** The ground's baked shade (see bake.ts): how much sun and sky reach each square. Null with no renderer to bake it. */
  readonly shade: Bake | null;
  /** The sun's strength against a clear midday's (less in rain, dusk and at night), for the soft shadows. */
  readonly sunPower: number;
  /** The weather it's drawn in, which has to be the match's (see sameWeather). */
  readonly weather: WeatherState;
  /**
   * The light on pale, matte stuff just above open ground this moment (blown dust), as a linear multiplier into
   * `out`: about 1 at a clear midday, warm at sunset, dim and blue under the moon, duller in rain, bright for a moment
   * when lightning lands. For effects drawn without the scene's lights, so they sit in its light instead of glowing.
   */
  light(out: THREE.Color): THREE.Color;
  /** How much of a real-time shadow something at (x, y, z) casts: 1 in High's shadow box, fading to 0 at its edge; 0 below High. */
  realShadow(x: number, y: number, z: number): number;
  /** What the ground at (x, z) is made of, with its drawn color put in `color` (for wheel spray and tracks). */
  surface(x: number, z: number, color: THREE.Color): Surface;
  /**
   * How far the swell lifts the drawn sea at (x, z), seen from the camera at `cam`: 0 near the camera and over
   * shallow water, rising toward the horizon (see swellLift), so an animal swimming far off rides it.
   */
  swellAt(x: number, z: number, cam: THREE.Vector3): number;
}


export function buildWorld(...of: Parameters<typeof worldSteps>): World {
  return drain(worldSteps(...of));
}

/**
 * The same, in steps that can be spread out (see slices.ts), so the page the game starts in isn't held up. `patient`
 * steps may also wait for the graphics chip, which building it all at once can't.
 */
export function* worldSteps(
  scene: THREE.Scene,
  match: Match,
  look: Scenery = sceneryFor("normal"),
  renderer?: THREE.WebGLRenderer,
  holiday: HolidayTheme = "none",
  /** The light of day this match is played in (see daytime.ts). */
  time: Daytime = "day",
  patient = false,
): Steps<World> {
  const def = match.world;
  const xmas: BiomeChristmasProfile | null = holiday === "christmas" ? christmasProfileFor(def.id) : null;
  const rainy = match.weather.rain > 0 && def.liquid !== "lava";
  let P: WorldPalette = rainy && !def.storm && !def.visualStorm
    ? {
        ...def.palette,
        skyTop: mixHex(def.palette.skyTop, "#4c5c78", 0.42),
        skyHorizon: mixHex(def.palette.skyHorizon, "#8d9bb3", 0.45),
        fog: mixHex(def.palette.fog, "#7d8ca6", 0.42),
      }
    : def.palette;
  if (xmas) {
    P = {
      ...P,
      skyTop: mixHex(P.skyTop, xmas.skyTopTint, xmas.skyBlend),
      skyHorizon: mixHex(P.skyHorizon, xmas.skyHorizonTint, xmas.skyBlend),
      fog: mixHex(P.fog, xmas.fogTint, xmas.skyBlend),
    };
  }
  const day = lightFor(P, time);
  P = day.palette;
  const stormy = !!(def.storm || def.visualStorm);
  const isLava = def.liquid === "lava";
  // The air (see atmos.ts): mist, warmth toward the sun and cloud shadows drifting with the wind.
  const drift = (stormy ? 3.8 : 1 + match.weather.windVisual * 1.4) * 1.1;
  setAtmosphere(atmosphereFor(time, match.weather.rain, stormy, isLava, !look.atmosphere), drift, drift * 0.2, mixHex(P.fog, P.skyTop, 0.5), cloudGlow(P, time), look.level !== "high");
  const skyLook = skyLookFor(time, match.weather.rain + (stormy ? 0.7 : 0), isLava);
  const group = new THREE.Group();
  scene.add(group);
  scene.background = skyTexture(P);
  scene.fog = new THREE.Fog(P.fog, def.fogNear, def.fogFar);
  const owned: Array<{ dispose(): void }> = [];
  const bulbMats = xmas ? createHolidayBulbMats(xmas.lightPalette) : [];
  const bulbBase = xmas ? xmas.lightPalette.map((hex) => new THREE.Color(hex)) : [];
  if (bulbMats.length) owned.push(...bulbMats);
  // The one material all the merged bulbs share (see mergeStatic).
  if (bulbsAlike(bulbMats)) owned.push(bulbMaterial(bulbMats));

  // A strong sky fill and a gentler sun keep the shading soft and friendly.
  // With shade (High's shadows, or the baked shade every level has when
  // there's a renderer to bake it), the sun takes a bigger share so the
  // shade reads.
  const shaded = look.shadows || renderer !== undefined;
  const hemi = new THREE.HemisphereLight(P.hemiSky, P.hemiGround, (shaded ? 1.45 : 1.85) * day.fillPower);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(P.sun, (shaded ? 2.5 : 1.9) * (rainy ? 0.82 : 1) * day.sunPower);
  if (look.level !== "high") warmUngraded(sun.color);
  sun.position.copy(SUN_DIR).multiplyScalar(100);
  group.add(sun);
  group.add(sun.target);
  if (look.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const box = sun.shadow.camera;
    box.left = box.bottom = -SHADOW_REACH;
    box.right = box.top = SHADOW_REACH;
    // The box is centered at your height (see shadowBoxCenter), so 150 m of
    // depth holds anything from 60 m above you to 50 m below; kept that
    // tight so a few centimeters of bias is plenty. Little bias means
    // shadows meet the feet and trunks that cast them.
    box.near = SUN_BACK - 80;
    box.far = SUN_BACK + 70;
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.05;
    sun.shadow.radius = 2.5;
  }
  const back = new THREE.DirectionalLight(P.skyHorizon, 0.45);
  back.position.set(40, 30, -60);
  group.add(back);

  const myTeam: 0 | 1 = match.players[match.localPlayerId]?.team ?? 0;
  const visTeam = (t: 0 | 1): 0 | 1 => (t === myTeam ? 0 : 1);
  // The ground in tiles (see tiles.ts): only the tiles in view are drawn, and far ones with fewer triangles.
  // Worn dirt trails from each base to its bridges and across the middle, on islands with no roads (see trails.ts).
  const trails: Trail[] = def.road ? [] : trailsFor(match.bases.slice(0, 2), BRIDGES, ZONE_EDGE, 9 * mapScale(), mapScale());
  const groundGrid = yield* buildGround(P, def, look, xmas, myTeam, trails);
  yield;
  const groundMat = groundGrid.material;
  const groundTiles = buildTiles(groundGrid.geo, groundGrid.cols, groundGrid.rows, {
    size: GROUND_TILE,
    strides: [1, 2, 4],
    reaches: look.level === "low" ? [32, 64] : [48, 96],
    skirt: 1.5,
    sea: WATER_Y,
    lift: 0,
    material: () => groundMat,
    receiveShadow: look.shadows,
    // Hills and cliffs shade the ground beyond them. Only the slopes facing
    // away from the sun are drawn into the shadow map (three.js draws a
    // shape's back for its shadow), so the ground never shades itself where
    // the sun shines on it.
    castShadow: look.shadows,
  });
  yield;
  // The ground's heights, kept for the baked shade (see bake.ts), worked out once the island is built.
  const groundHeights = heightGridOf(groundGrid.geo, groundGrid.cols, groundGrid.rows);
  // Kept for surface(): the ground's colors and what each point is made of.
  const groundColors = (groundGrid.geo.attributes.color as THREE.BufferAttribute).array as Float32Array;
  const groundKinds = groundGrid.kinds;
  groundGrid.geo.dispose();
  group.add(groundTiles.group);

  yield;
  const sky = look.skyDome ? buildSkyDome(P, skyLook) : null;
  if (sky) {
    group.add(sky);
    owned.push(sky.geometry, sky.material as THREE.Material);
  }

  yield;
  // Cut into squares of about 8 m so the sea can curve with the globe.
  const seaW = WORLD_HALF_X * 2 + 600;
  const seaL = WORLD_HALF_Z * 2 + 600;
  const seaCols = Math.ceil(seaW / 8);
  const seaRows = Math.ceil(seaL / 8);
  const waterGeo = new THREE.PlaneGeometry(seaW, seaL, seaCols, seaRows);
  waterGeo.rotateX(-Math.PI / 2);
  yield;
  const lava = def.liquid === "lava";
  const rich = look.richWater && !lava ? richLiquid(P, renderer) : null;
  yield;
  if (look.atmosphere) yield* waveSteps(rich || lava ? 256 : 128);
  if (rich) owned.push(rich);
  const waterMat: THREE.MeshToonMaterial | THREE.MeshStandardMaterial = rich
    ? rich.material
    : lava
      ? // With the atmosphere on, the crust and its glowing cracks are drawn by the lava's shader (see lavaMaterial).
        new THREE.MeshToonMaterial({ color: P.waterShallow, gradientMap: RAMP, emissive: look.atmosphere ? "#ffffff" : P.waterDeep, emissiveIntensity: look.atmosphere ? 1 : 0.7 })
      : new THREE.MeshToonMaterial({ color: P.waterShallow, gradientMap: RAMP, transparent: true, opacity: 0.74 });
  // The shoreline (see sea.ts): clear shallows, deep water, lapping foam, swell and whitecaps out past the island.
  let sea: SeaUniforms | null = null;
  let breakers: Breakers | null = null;
  // With a tide the sea is baked at high water, and there's a set of breaking waves for each level (see tide.ts).
  const tide = def.tide && !lava ? def.tide : null;
  let lowBreakers: Breakers | null = null;
  /** The swell as the sea draws it, for what rides it (see World.swellAt). */
  let swell: ReturnType<typeof swellLift> | null = null;
  /** Open deep water, drawn solid: nothing shows through it, so it needn't be blended over what's behind. */
  let deepMat: THREE.MeshToonMaterial | THREE.MeshStandardMaterial | null = null;
  // The sun's light, for its glint off High's waves and the light it ripples over the shallows' sand.
  const sunLight = sun.color.clone().multiplyScalar(sun.intensity);
  if (look.atmosphere) {
    // Read off the ground's own grid where there is one, so the waterline falls exactly where the drawn ground meets it.
    const g = groundHeights;
    const gx1 = g.x0 + g.dx * (g.cols - 1);
    const gz1 = g.z0 + g.dz * (g.rows - 1);
    const depth = bakeDepth((x, z) => (x >= g.x0 && x <= gx1 && z >= g.z0 && z <= gz1 ? groundAt(g, x, z) : groundHeight(x, z)), tide ? tide.high : WATER_Y, WORLD_HALF_X, WORLD_HALF_Z, tide ? 384 : undefined, tide?.low);
    yield;
    groundTexture(depth.texture, look.groundAniso);
    owned.push(depth.texture);
    if (lava) {
      // A sea of lava: cooled crust plates split by glowing cracks, molten and white-hot where it laps the rock.
      sea = lavaMaterial(waterMat as THREE.MeshToonMaterial, depth, { hot: P.seabed, glow: P.waterDeep, crust: "#" + new THREE.Color(P.rock).multiplyScalar(0.55).getHexString() });
    } else {
      const rough = stormy ? 1 : match.weather.rain > 0 ? 0.6 : 0.3;
      deepMat = waterMat.clone();
      deepMat.transparent = false;
      const seaLook = { deep: P.waterDeep, foam: P.foam, swell: 0.25 + 0.4 * rough, far: 1 + 0.5 * rough, caps: rough, sun: sunLight, glint: stormy ? 0.15 : rainy ? 0.35 : 1, sky: P.skyHorizon, zenith: P.skyTop, haze: farSea(P) };
      sea = seaMaterial(waterMat, depth, seaLook, WORLD_HALF_X, WORLD_HALF_Z, [deepMat]);
      swell = swellLift(depth, seaLook, WORLD_HALF_X, WORLD_HALF_Z, tide ? tide.high : WATER_Y, tide ? () => SEA_Y : undefined);
      // The waves breaking on the beaches (see breakers.ts), coarser along the shore below High.
      // Not up Harbor City's channels: they're sheltered.
      const sheltered = tide ? (x: number, z: number) => offChannel(x, z, mapScale() * currentMap().wide, mapScale()) : null;
      const surf = shores(depth, look.richWater ? 0.9 : 1.8, sheltered);
      const waves = { shallow: P.waterShallow, deep: P.waterDeep, foam: P.foam, sky: P.skyHorizon, zenith: P.skyTop, rough, glint: seaLook.glint, rich: !!rich };
      yield;
      if (surf.length) {
        breakers = new Breakers(surf, depth, waves, tide ? "high" : null);
        owned.push(breakers);
      }
      yield;
      if (tide) {
        const out = shores(atTide(depth, true), look.richWater ? 0.9 : 1.8, sheltered);
        if (out.length) {
          lowBreakers = new Breakers(out, depth, waves, "low");
          owned.push(lowBreakers);
        }
      }
    }
  }
  yield;
  // The sea in tiles too, all of one detail (it's flat; the swell is worked out on the GPU).
  const waterTiles = buildTiles(waterGeo, seaCols + 1, seaRows + 1, {
    size: SEA_TILE,
    strides: [1],
    reaches: [],
    skirt: 0,
    sea: WATER_Y,
    // The swell lifts far water a little over its resting height (toward the horizon up to 2.9 m, see seaFarK).
    lift: 3,
    material: (x0, z0, x1, z1) => (deepMat && allDeep(x0, z0, x1, z1, tide ? tide.low : WATER_Y) ? deepMat : waterMat),
    receiveShadow: look.shadows && !lava,
  });
  yield;
  const water = waterTiles.group;
  water.position.y = SEA_Y;
  if (breakers) water.add(breakers.mesh);
  if (lowBreakers) water.add(lowBreakers.mesh);
  group.add(water);
  // Wet sand along the waterline, and a wet sheen in rain.
  const snowy = def.id === "frost" || def.id === "snowpeak" || !!xmas;
  const groundWet = look.atmosphere && !lava ? wetGround(groundMat, rainy && !snowy ? Math.min(1, match.weather.rain + 0.25) : stormy && !snowy ? 0.6 : 0, look.richWater ? sunLight : null, P.waterShallow, P.skyHorizon, !!tide) : null;
  yield;
  // Patches of clover and dry grass, a fine grain close up and the trails' edges (see groundpaint.ts).
  owned.push(paintGround(groundMat, paintFor(def.id, P.sand, def.petals, P.rock), look.groundAniso));

  yield;
  // Conquest caves & destructible buildings (placed before trees so trees clear them).
  const caveSpots = def.caves ? worldCaveSpots() : [];
  for (const cv of caveSpots) {
    const arch = buildCaveArch(cv.span, cv.height, P.rock);
    if (xmas) {
      const mountGeo = new THREE.BoxGeometry(1.15, 1.15, 1.0);
      const mountMat = new THREE.MeshToonMaterial({ color: "#4f3524", gradientMap: RAMP });
      owned.push(mountGeo, mountMat);
      for (const zSide of [-1, 1]) {
        // Endpoints buried solidly into the front left & right arch boulders so bulbs drape cleanly across the mouth
        const gz = zSide * 4.5;
        arch.add(
          buildStringLights(
            new THREE.Vector3(-cv.span * 0.44, cv.height * 0.56, gz),
            new THREE.Vector3(cv.span * 0.44, cv.height * 0.56, gz),
            cv.height * 0.18,
            11,
            0.18,
            bulbMats,
          ),
        );
        // Timber keystone plaque joining the holly wreath seamlessly into the faceted rock arch
        const plaque = new THREE.Mesh(mountGeo, mountMat);
        plaque.position.set(0, cv.height * 0.96, zSide * 5.15);
        arch.add(plaque);
        const wreath = buildWreath(0.72);
        wreath.position.set(0, cv.height * 0.96, zSide * 5.65);
        if (zSide < 0) wreath.rotation.y = Math.PI;
        arch.add(wreath);
      }
    }
    arch.position.set(cv.x, Math.max(groundHeight(cv.x, cv.z), WATER_Y) - 0.35, cv.z);
    arch.rotation.y = cv.rot;
    shade(arch, look);
    group.add(arch);
  }

  const buildingRigs: DestructibleBuildingRig[] = [];
  const keepList: THREE.Object3D[] = [];
  for (const b of match.buildings) {
    const rig = buildBuilding(def.buildingTheme ?? "cabin", b.w, b.d, b.h, holiday, bulbMats);
    rig.root.position.set(b.x, Math.max(groundHeight(b.x, b.z), WATER_Y) - 0.15, b.z);
    rig.root.rotation.y = b.rot;
    rig.setState(b.state);
    shade(rig.root, look);
    // Each state is still within itself: a few draws a building in place of a hundred.
    for (const part of [rig.intact, rig.damaged, rig.rubble]) mergeStatic(part, undefined, bulbMats);
    group.add(rig.root);
    buildingRigs.push(rig);
    keepList.push(rig.root);
    yield;
  }

  // Distant fairgrounds on the far horizon of Autumn Timberlands.
  let fairWheel: THREE.Group | null = null;
  if (def.fairgrounds) {
    const fair = buildFairgrounds(holiday);
    const fx = WORLD_HALF_X * 0.45;
    const fz = -(WORLD_HALF_Z + 44);
    fair.root.position.set(fx, Math.max(groundHeight(fx * 0.7, -WORLD_HALF_Z * 0.85), 5) + 4, fz);
    fair.root.rotation.y = -0.35;
    mergeStatic(fair.wheel, undefined, bulbMats);
    mergeStatic(fair.root, new Set([fair.wheel]), bulbMats);
    group.add(fair.root);
    keepList.push(fair.root);
    fairWheel = fair.wheel;
  }

  yield;
  // Trees grow with the island, drawn as one instanced batch per part.
  const rng = mulberry32(7);
  const s = mapScale();
  // A fifth more than when they stood alone: gathered into groves (below), the open ground stays open.
  const want = Math.min(Math.round(760 * look.density), Math.round(108 * def.trees * look.density * ((WORLD_HALF_X * WORLD_HALF_Z) / (60 * 137))));
  const spots: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const clearOfStructures = (x: number, z: number, pad = 0) => {
    if (match.bases.some((b) => Math.hypot(b.x - x, b.z - z) < match.baseRadius + 6 + pad)) return false;
    if (match.stations.some((st) => Math.hypot(st.x - x, st.z - z) < 6 + pad)) return false;
    if (match.controlFlags.some((cf) => Math.hypot(cf.x - x, cf.z - z) < 10 + pad)) return false;
    if (match.buildings.some((b) => Math.hypot(b.x - x, b.z - z) < Math.max(b.w, b.d) * 0.72 + 4 + pad)) return false;
    if (caveSpots.some((cv) => Math.hypot(cv.x - x, cv.z - z) < cv.span * 0.75 + 4 + pad)) return false;
    if (def.road && roadStrength(x, z) > 0.35) return false;
    return true;
  };
  /** Start spots: no tree or decoration stands on one, so nobody begins a match inside a tree. */
  const spawnKeep = spawnKeepouts(match);
  // Trees grow in small clumps spread across the island, with some standing on their own: spaced evenly one
  // by one, they read as a lawn dotted with lollipops. Round the edge of a clump some grow only as low bushes
  // (their trunks sunk out of sight). Each tree's own color is drawn from its own stream, so the flowers and rocks after keep theirs.
  const tintRng = mulberry32(13);
  // On the leafy worlds dark evergreens grow among the world's own trees: whole clumps of them, and some alone,
  // so no two stands look alike. The second species is kind 1 (see the batches below).
  // High only: a second species is a few more draws a patch, which Normal keeps for the frame rate on phones.
  const understory = look.level !== "high" ? null : def.tree === "round" ? "#245f44" : def.tree === "autumn" ? "#2c5238" : null;
  const sinkOf = (style: string) => (style === "round" ? 1.45 : style === "autumn" ? 2.6 : style === "pine" ? 0.7 : 0);
  /** Each tree's species: 0 the world's own, 1 the evergreens. Picked from a stream of its own, so the layout stays put. */
  const kinds: number[] = [];
  const kindRng = mulberry32(17);
  const groves: Array<[number, number, number, number]> = [];
  const wantGroves = Math.max(8, Math.round(want / 4));
  for (let i = 0; i < wantGroves * 40 && groves.length < wantGroves; i++) {
    const x = (rng() - 0.5) * 2 * WORLD_HALF_X;
    const z = (rng() - 0.5) * 2 * WORLD_HALF_Z;
    if (groundHeight(x, z) < 1.6 || !clearOfStructures(x, z, 2) || trailGap(trails, x, z) < 3) continue;
    if (groves.some(([gx, gz]) => Math.hypot(gx - x, gz - z) < 9 * s)) continue;
    // Clumps mostly grow toward the shores, framing open meadow in the middle of each island.
    let rim = false;
    for (let k = 0; k < 8 && !rim; k++) rim = groundHeight(x + Math.cos(k * 0.785) * 13 * s, z + Math.sin(k * 0.785) * 13 * s) < 0.6;
    if (!rim && rng() < 0.6) continue;
    groves.push([x, z, (1.8 + rng() * 1.8) * s, understory && kindRng() < 0.4 ? 1 : 0]);
  }
  yield;
  const placed: Array<[number, number, number]> = [];
  const tints: THREE.Color[] = [];
  const hueSwing = def.tree === "autumn" ? 0.34 : 0.14;
  for (let i = 0; i < want * 14 && spots.length < want; i++) {
    let x: number;
    let z: number;
    let edge = 0;
    let kind = 0;
    if (groves.length && rng() < 0.55) {
      // Dealt round the groves in turn, so every grove fills, wherever it is.
      const g = groves[i % groves.length];
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng());
      x = g[0] + Math.cos(a) * r * g[2];
      z = g[1] + Math.sin(a) * r * g[2];
      edge = r;
      kind = g[3];
    } else {
      x = (rng() - 0.5) * 2 * WORLD_HALF_X;
      z = (rng() - 0.5) * 2 * WORLD_HALF_Z;
      kind = understory && kindRng() < 0.25 ? 1 : 0;
    }
    const bushSink = sinkOf(kind === 1 ? "pine" : def.tree);
    const h = groundHeight(x, z);
    if (h < 1.2 || onBridge(x, z)) continue;
    if (!clearOfStructures(x, z) || !clearOfSpawns(spawnKeep, x, z, 3.5)) continue;
    if (trailGap(trails, x, z) < 1.4) continue;
    // Keep the bridge mouths open.
    if (Math.abs(Math.abs(z) - ZONE_EDGE) < 16 * s && BRIDGES.some((bx) => Math.abs(x - bx) < 7)) continue;
    const bush = bushSink > 0 && edge > 0.6 && rng() < 0.3;
    const scale = bush ? 0.5 + rng() * 0.3 : (def.tree === "autumn" ? 0.8 : 0.66) + rng() * 0.74;
    // Room for the trunk: crowns may touch and overlap a little, trunks never crowd.
    const room = bush ? 1.4 : 1.2 + 1.1 * scale;
    if (placed.some(([px, pz, pr]) => Math.hypot(px - x, pz - z) < Math.max(room, pr))) continue;
    placed.push([x, z, room]);
    q.setFromAxisAngle(up, rng() * Math.PI * 2);
    // A little taller or squatter than the next, so no two stand the same.
    const tall = scale * (0.88 + tintRng() * 0.26);
    // Evergreens stand a little taller and slimmer than the round trees round them.
    const slim = kind === 1 ? 0.86 : 1;
    const up2 = kind === 1 ? tall * 1.18 : tall;
    spots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, h - 0.2 - (bush ? bushSink * up2 : 0), z), q, new THREE.Vector3(scale * slim, up2, scale * slim)));
    kinds.push(kind);
    // Its own shade of the world's leaves: a touch lighter or darker, warmer or cooler; bushes a little deeper.
    const lum = (0.86 + tintRng() * 0.22) * (bush ? 0.96 : 1);
    const hue = (tintRng() - 0.5) * (kind === 1 ? 0.08 : hueSwing);
    tints.push(new THREE.Color(lum * (1 + hue * 0.6), lum * (1 + hue * 0.15), lum * (1 - hue)));
  }
  yield;
  const tmp = new THREE.Matrix4();
  /** Tall single pieces (base banners) that fade like the trees, worked out here rather than on the GPU. */
  const faders: Array<{ at: THREE.Vector3; mat: THREE.Material; mesh: THREE.Mesh; wide?: number; lens?: number }> = [];
  /** Twinkling holiday light materials on instanced trees and fading hero evergreens. */
  const treeTwinkles: Array<{ mat: THREE.MeshBasicMaterial; base: THREE.Color; phase: number }> = [];
  /** Patches of flowers, pebbles and props, each drawn only while near enough to see. */
  const smalls: SmallPatch[] = [];
  // Flowers, rocks, props, clouds and grass each draw from their own stream, so moving a tree never moves them.
  group.add(buildFlowersAndRocks(match, mulberry32(31), def, look, smalls, trails));
  yield;
  group.add(buildProps(match, mulberry32(37), def, look, smalls, spawnKeep));
  yield;
  const clouds = buildClouds(mulberry32(41), def, match.weather, P, time);
  group.add(clouds.mesh);
  owned.push(clouds);
  yield;
  const weathers = buildWeather(def, match.weather, look, holiday, time);
  for (const w of weathers) {
    group.add(w.points);
    owned.push(w.points.material as THREE.Material);
  }
  yield;
  const leaves = look.grass ? buildFallingLeaves(def, match.weather, look) : null;
  if (leaves) {
    group.add(leaves.group);
    owned.push(leaves);
  }
  yield;
  const grass = look.grass && GRASSY.has(def.id) ? yield* buildGrass(match, mulberry32(43), P, def, trails) : null;
  if (grass) group.add(grass.group);
  yield;
  // Birds and leaping fish, on High.
  const life = look.grass ? buildWildlife(def.id, time, groundHeight, () => SEA_Y, WORLD_HALF_X, WORLD_HALF_Z, def.liquid !== "lava") : null;
  if (life) {
    group.add(life.group);
    owned.push(life);
  }

  yield;
  // Holiday decorations: hero Christmas trees, grounded bridge light arches, flag garlands & footprint-checked ground props.
  const slopeAt = (x: number, z: number, h: number) =>
    Math.abs(groundHeight(x + 0.8, z) - h) + Math.abs(groundHeight(x, z + 0.8) - h);
  const footprintFlat = (x: number, z: number, h: number, r: number, maxDrop: number) =>
    Math.min(
      groundHeight(x + r, z),
      groundHeight(x - r, z),
      groundHeight(x, z + r),
      groundHeight(x, z - r),
    ) >= h - maxDrop;
  if (holiday !== "none") {
    const hRng = mulberry32(99);
    if (xmas) {
      // Wire each hero evergreen landmark into dithered camera-line transparency so it fades cleanly like forest trees.
      const addHeroEvergreen = (hero: THREE.Group, tx: number, th: number, tz: number) => {
        hero.position.set(tx, th - 0.1, tz);
        hero.rotation.y = hRng() * Math.PI * 2;
        shade(hero, look);
        group.add(hero);
        hero.updateMatrixWorld(true);
        const at = new THREE.Vector3(tx, th + 1.5, tz);
        const cloned = new Map<THREE.Material, THREE.Material>();
        hero.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh || Array.isArray(mesh.material)) return;
          // Leave low snow mound & base gifts grounded; dither the trunk, pine boughs, snow caps, bulbs & star.
          if (mesh.position.y < 0.05) return;
          const src = mesh.material;
          let mat = cloned.get(src);
          if (!mat) {
            mat = ditherByOpacity(src.clone());
            cloned.set(src, mat);
            owned.push(mat);
            const bi = bulbMats.indexOf(src as THREE.MeshBasicMaterial);
            if (bi >= 0) {
              treeTwinkles.push({ mat: mat as THREE.MeshBasicMaterial, base: bulbBase[bi], phase: bi * 1.35 });
            }
          }
          mesh.material = mat;
          faders.push({ at, mat, mesh, wide: 0.9, lens: hero.scale.x });
        });
      };
      // 1. Hero glowing Christmas tree landmarks near bases and in gentle battlefield clearings
      const heroPlaced: Array<[number, number]> = [];
      for (let bi = 0; bi < match.bases.length; bi++) {
        const b = match.bases[bi];
        // Beside the base but off the respawn ring and every start spot (it used to stand on the first one).
        for (const [tx, tz] of heroBaseTreeSpots(match, bi, spawnKeep)) {
          const th = groundHeight(tx, tz);
          if (th < 1.1 || onBridge(tx, tz) || slopeAt(tx, tz, th) >= 0.45 || !footprintFlat(tx, tz, th, 1.4, 0.55)) continue;
          const hero = buildChristmasTree(b.main ? 1.2 : 0.95, bi, bulbMats);
          addHeroEvergreen(hero, tx, th, tz);
          heroPlaced.push([tx, tz]);
          yield;
          break;
        }
      }
      const wantHero = Math.min(20, Math.max(6, Math.round(9 * s * xmas.treeScale * look.density)));
      let extraHero = 0;
      for (let i = 0; i < wantHero * 36 && extraHero < wantHero; i++) {
        const x = (hRng() - 0.5) * 2 * (WORLD_HALF_X * 0.86);
        const z = (hRng() - 0.5) * 2 * (WORLD_HALF_Z * 0.86);
        const h = groundHeight(x, z);
        if (h < 1.35 || onBridge(x, z) || slopeAt(x, z, h) > 0.36 || !footprintFlat(x, z, h, 1.45, 0.42) || !clearOfStructures(x, z, 2) || !clearOfSpawns(spawnKeep, x, z, HERO_TREE_CLEAR)) continue;
        if (Math.abs(Math.abs(z) - ZONE_EDGE) < 16 * s && BRIDGES.some((bx) => Math.abs(x - bx) < 8)) continue;
        if (heroPlaced.some(([hx, hz]) => Math.hypot(hx - x, hz - z) < 16)) continue;
        const hero = buildChristmasTree(0.95 + hRng() * 0.42, extraHero + 3, bulbMats);
        addHeroEvergreen(hero, x, h, z);
        heroPlaced.push([x, z]);
        extraHero++;
        yield;
      }

      // 2. Draped catenary bridge string lights anchored to deck-edge posts & tall gateway arch poles
      if (BRIDGES.length > 0) {
        const railPostGeo = new THREE.CylinderGeometry(0.11, 0.14, 3.55, 8);
        const archPostGeo = new THREE.CylinderGeometry(0.13, 0.17, 5.05, 8);
        const postCapGeo = new THREE.SphereGeometry(0.19, 8, 6);
        const railPostMat = new THREE.MeshToonMaterial({ color: "#2d4c3b", gradientMap: RAMP });
        owned.push(railPostGeo, archPostGeo, postCapGeo, railPostMat);
        for (const zs of [-1, 1] as const) {
          const zInner = zs * (ZONE_EDGE - 8.0 * s);
          const zMid = zs * ZONE_EDGE;
          const zOuter = zs * (ZONE_EDGE + 8.0 * s);
          for (const bx of BRIDGES) {
            // Measure exact bridge half-width so rails always sit solidly on the wooden deck (never floating in water)
            let halfW = 0;
            while (halfW < 8 && onBridge(bx + halfW + 0.25, zMid)) halfW += 0.25;
            const railX = Math.max(1.8, Math.min(4.35, halfW - 0.35));
            const festBridge = new THREE.Group();
            for (const side of [-1, 1]) {
              const rx = bx + side * railX;
              const y0 = Math.max(groundHeight(rx, zInner), WATER_Y + 0.1);
              const y1 = Math.max(groundHeight(rx, zMid), WATER_Y + 0.1);
              const y2 = Math.max(groundHeight(rx, zOuter), WATER_Y + 0.1);
              // Inner & mid rail posts (sunk -0.45m into bridge deck, tops at y + 3.10)
              for (const [pz, py] of [
                [zInner, y0],
                [zMid, y1],
              ] as const) {
                const post = new THREE.Mesh(railPostGeo, railPostMat);
                post.position.set(rx, py + 1.325, pz);
                festBridge.add(post);
              }
              // Tall gateway arch pole at zOuter (sunk -0.50m into deck, top at y + 4.55) supporting the overhead garland
              const archPost = new THREE.Mesh(archPostGeo, railPostMat);
              archPost.position.set(rx, y2 + 2.025, zOuter);
              festBridge.add(archPost);
              const capBulb = new THREE.Mesh(postCapGeo, bulbMats[1 % bulbMats.length]);
              capBulb.position.set(rx, y2 + 4.62, zOuter);
              festBridge.add(capBulb);

              festBridge.add(
                buildStringLights(new THREE.Vector3(rx, y0 + 2.95, zInner), new THREE.Vector3(rx, y1 + 2.95, zMid), 0.7, 7, 0.145, bulbMats),
              );
              festBridge.add(
                buildStringLights(new THREE.Vector3(rx, y1 + 2.95, zMid), new THREE.Vector3(rx, y2 + 2.95, zOuter), 0.7, 7, 0.145, bulbMats),
              );
              // Grounded peppermint candy cane on dry ground / deck framing each bridge mouth
              let cx = bx + side * (railX + 0.55);
              let ch = groundHeight(cx, zOuter);
              if (ch < 0.35) {
                cx = bx + side * Math.max(1.5, railX - 0.15);
                ch = Math.max(groundHeight(cx, zOuter), y2);
              }
              const cane = buildCandyCane(2.65, 0.55);
              cane.position.set(cx, ch - 0.04, zOuter);
              cane.rotation.y = side > 0 ? Math.PI * 0.85 : Math.PI * 0.15;
              festBridge.add(cane);
            }
            // Overhead festive archway garland anchored directly between the two tall gateway arch poles
            const yL = Math.max(groundHeight(bx - railX, zOuter), WATER_Y + 0.1) + 4.4;
            const yR = Math.max(groundHeight(bx + railX, zOuter), WATER_Y + 0.1) + 4.4;
            festBridge.add(
              buildStringLights(new THREE.Vector3(bx - railX, yL, zOuter), new THREE.Vector3(bx + railX, yR, zOuter), 0.52, 9, 0.155, bulbMats),
            );
            shade(festBridge, look);
            group.add(festBridge);
            yield;
          }
        }
      }

      // 3. Festive wreaths clamped flush onto Conquest flagpoles (pole radius 0.12) & individually grounded flanking candy canes
      for (const cf of match.controlFlags) {
        const cfY = Math.max(groundHeight(cf.x, cf.z), WATER_Y);
        const festFlag = new THREE.Group();
        for (const sz of [-1, 1]) {
          const wreath = buildWreath(0.46);
          wreath.position.set(cf.x, cfY + 2.55, cf.z + sz * 0.14);
          if (sz < 0) wreath.rotation.y = Math.PI;
          festFlag.add(wreath);
        }
        for (const sx of [-1, 1]) {
          const cx = cf.x + sx * 3.45;
          const cz = cf.z + 1.45;
          const cy = Math.max(groundHeight(cx, cz), WATER_Y);
          const cane = buildCandyCane(2.15, 0.65);
          cane.position.set(cx, cy - 0.04, cz);
          cane.rotation.y = sx > 0 ? Math.PI * 0.8 : Math.PI * 0.2;
          festFlag.add(cane);
        }
        shade(festFlag, look);
        group.add(festFlag);
        yield;
      }
    }

    // Varied ground holiday props on gentle terrain (gift stacks, snowmen, candy cane pairs, North Pole lanterns / Halloween pumpkins)
    const propCount = xmas
      ? Math.min(26, Math.max(12, Math.round(14 * s * xmas.caneScale * look.density)))
      : Math.min(18, Math.max(8, Math.round(10 * s)));
    let placed = 0;
    for (let i = 0; i < propCount * 28 && placed < propCount; i++) {
      const x = (hRng() - 0.5) * 2 * (WORLD_HALF_X * 0.88);
      const z = (hRng() - 0.5) * 2 * (WORLD_HALF_Z * 0.88);
      const h = groundHeight(x, z);
      if (h < 1.3 || onBridge(x, z) || slopeAt(x, z, h) > 0.38 || !footprintFlat(x, z, h, 1.15, 0.38) || !clearOfStructures(x, z, 0) || !clearOfSpawns(spawnKeep, x, z, 3)) continue;
      if (Math.abs(Math.abs(z) - ZONE_EDGE) < 14 * s && BRIDGES.some((bx) => Math.abs(x - bx) < 7)) continue;
      const prop = buildHolidayProp(holiday, placed, bulbMats);
      prop.position.set(x, h - 0.06, z);
      prop.rotation.y = hRng() * Math.PI * 2;
      shade(prop, look);
      group.add(prop);
      placed++;
      yield;
    }
  }

  yield;
  // The forest is cut into square patches, so the camera (and the sun's
  // shadow box) only draws the patches it can see. Each tree part is drawn
  // twice from the same placements: solid, and as a see-through ghost for
  // the trees standing between the camera and you; ghosts are only drawn in
  // the patches round the camera.
  const patches = new Map<string, number[]>();
  spots.forEach((mtx, idx) => {
    const key = `${Math.floor(mtx.elements[12] / TREE_PATCH)},${Math.floor(mtx.elements[14] / TREE_PATCH)}`;
    let list = patches.get(key);
    if (!list) patches.set(key, (list = []));
    list.push(idx);
  });
  /** Each tree's copies in the patch batches, so one tree can shake, fall or burn on its own (see buildForest). */
  const treeCopies: TreeCopy[][] = spots.map(() => []);
  /** Trees that can burn carry a color per copy (white: as made), made now so no shader is built mid match. */
  const burnable = def.tree !== "crystal";
  const ghosts: Array<{ mesh: THREE.InstancedMesh; x: number; z: number }> = [];
  /** Each patch's solid trees, with where it is and how high its tallest tree reaches. */
  const solids: Array<{ meshes: THREE.InstancedMesh[]; x: number; z: number; top: number }> = [];
  const treeLeaf = xmas ? mixHex(P.leaf, xmas.frostTint, xmas.foliageFrost * 0.28) : P.leaf;
  const treeLeafLight = xmas ? mixHex(P.leafLight, xmas.frostTint, xmas.foliageFrost) : P.leafLight;
  /** One species' parts, its solid and see-through materials, and which solid parts are drawn fused. */
  const kit = (style: string, leaf: string, leafLight: string) => {
    const parts = treeParts(style, P.trunk, leaf, leafLight, holiday, xmas?.lightPalette);
    // Evergreens have low, wide cone boughs; widen their transparency lane so they fade cleanly before blocking sight.
    const widePad = style === "pine" ? 0.65 : 0;
    const mats = parts.map((part, idx) => {
      const isCanopy = idx > 0 && look.grass;
      if (part.mat instanceof THREE.MeshBasicMaterial) owned.push(part.mat);
      const solidMat = seeThrough(part.mat, false, isCanopy, widePad);
      const ghostMat = seeThrough(part.mat, true, isCanopy, widePad);
      if (xmas && part.mat instanceof THREE.MeshBasicMaterial) {
        const base = part.mat.color.clone();
        const phase = idx * 1.45;
        treeTwinkles.push(
          { mat: solidMat as THREE.MeshBasicMaterial, base, phase },
          { mat: ghostMat as THREE.MeshBasicMaterial, base, phase },
        );
      }
      return [solidMat, ghostMat];
    });
    owned.push(...mats.flat());
    // The solid copies of parts that differ only in palette color (the leaves
    // and the lighter top, or on Low the trunk too) are fused into one shape
    // colored per vertex: one draw per patch for them, and one fewer in the
    // sun's shadow pass. The see-through ghosts stay one per part, so they
    // still blend in the same order.
    const solidSets: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material; members: number[] } | null | undefined> = parts.map(() => undefined);
    const lookOf = (i: number) => (i > 0 && look.grass ? "sway" : "still");
    const kindOf = (i: number) =>
      parts[i].mat instanceof THREE.MeshToonMaterial ? lookOf(i) : parts[i].mat instanceof THREE.MeshBasicMaterial ? `bulb-${lookOf(i)}` : null;
    for (const f of fuseParts(parts, kindOf)) {
      if (!f.geo) continue;
      const sway = f.members[0] > 0 && look.grass;
      // Bulbs keep twinkling: each takes its color from its own part's solid material.
      const mat = f.bulbs
        ? addBulbs(seeThrough(parts[f.members[0]].mat, false, sway, widePad) as THREE.MeshBasicMaterial, f.members.map((i) => mats[i][0] as THREE.MeshBasicMaterial))
        : seeThrough(bakedToon(), false, sway, widePad);
      owned.push(mat);
      solidSets[f.members[0]] = { geo: f.geo, mat, members: f.members.slice() };
      for (const i of f.members.slice(1)) solidSets[i] = null;
    }
    return { parts, mats, solidSets };
  };
  // The world's own trees, and (see understory) dark evergreens among them.
  yield;
  const kits = [kit(def.tree, treeLeaf, treeLeafLight)];
  // Among autumn colors the evergreens stay green; among green trees they're a deeper, bluer green.
  const fall = def.tree === "autumn";
  if (understory) kits.push(kit("pine", mixHex(treeLeaf, understory, fall ? 0.94 : 0.62), mixHex(treeLeafLight, understory, fall ? 0.82 : 0.5)));
  yield;
  for (const [key, list] of patches) {
    const [px, pz] = key.split(",").map(Number);
    const solid = { meshes: [] as THREE.InstancedMesh[], x: (px + 0.5) * TREE_PATCH, z: (pz + 0.5) * TREE_PATCH, top: 0 };
    // A tree is about 4.5-7 m tall at its own size (elements 13 and 5: its height and its scale).
    const hMult = def.tree === "autumn" ? 8 : 5;
    for (const idx of list) solid.top = Math.max(solid.top, spots[idx].elements[13] + hMult * spots[idx].elements[5]);
    solids.push(solid);
    yield;
    kits.forEach(({ parts, mats, solidSets }, sp) => {
      const these = list.filter((idx) => kinds[idx] === sp);
      if (!these.length) return;
      parts.forEach((part, k) => {
        for (const ghost of [false, true]) {
          // Solid parts that share a shader are drawn fused (see solidSets below).
          if (!ghost && solidSets[k] === null) continue;
          const fused = ghost ? null : solidSets[k];
          const inst = new THREE.InstancedMesh(fused?.geo ?? part.geo, fused?.mat ?? mats[k][ghost ? 1 : 0], these.length);
          // The crown is every part but the trunk (part 0); on Low the trunk can be fused in with it.
          const crown = (fused?.members ?? [k]).every((i) => i > 0);
          these.forEach((idx, i) => {
            inst.setMatrixAt(i, tmp.multiplyMatrices(spots[idx], part.offset));
            if (burnable) inst.setColorAt(i, crown ? tints[idx] : WHITE);
            treeCopies[idx].push({ mesh: inst, slot: i, offset: part.offset, crown });
          });
          inst.instanceMatrix.needsUpdate = true;
          inst.computeBoundingSphere();
          inst.castShadow = !ghost && !(part.mat instanceof THREE.MeshBasicMaterial);
          if (ghost) {
            ghosts.push({ mesh: inst, x: (px + 0.5) * TREE_PATCH, z: (pz + 0.5) * TREE_PATCH });
          } else solid.meshes.push(inst);
          group.add(inst);
        }
      });
    });
  }

  yield;
  const forest = buildForest(def, look, spots, treeCopies, match.seed);
  group.add(forest.group);
  owned.push(forest);

  yield;
  // Border posts where each bridge lands in a homeland, in that team's colors.
  for (const team of [0, 1] as const) {
    const t = TEAMS[visTeam(team)];
    const zs = team === 0 ? 1 : -1;
    for (const bx of BRIDGES) {
      for (const side of [-1, 1]) {
        const x = bx + side * 4.6;
        const z = zs * (ZONE_EDGE + 10 * s);
        const post = buildBorderPost(t.color, t.light, holiday, bulbMats);
        post.position.set(x, Math.max(groundHeight(x, z), WATER_Y) - 0.1, z);
        post.rotation.y = side > 0 ? Math.PI : 0;
        shade(post, look);
        group.add(post);
      }
    }
  }

  const festFaders: Array<{ at: THREE.Vector3; group: THREE.Object3D }> = [];
  for (const b of match.bases) {
    yield;
    const team = TEAMS[visTeam(b.team)];
    const g = buildBase(team.color, team.light, team.shape, match.baseRadius, holiday, bulbMats);
    // Outposts wear a shorter banner so the main base stands out.
    if (!b.main) g.scale.set(1, 0.7, 1);
    g.position.set(b.x, Math.max(groundHeight(b.x, b.z), WATER_Y), b.z);
    // Face the banner toward the island's middle.
    g.rotation.y = Math.atan2(-b.x, -b.z) + Math.PI;
    shade(g, look);
    // The pad is a floor the animals ride on, set into the ground with its
    // top just above it (models.ts PAD_TOP). In the bake it would shade the
    // ground under it, and the animals on it, which read their light from the
    // ground (see shadeFor), would look as if they stood in its shadow.
    const pad = g.getObjectByName("pad");
    if (pad) pad.castShadow = false;
    group.add(g);
    // The posts and banner stand tall over the base; they fade like trees
    // when the camera looks past them at you.
    g.updateMatrixWorld(true);
    let bannerAt: THREE.Vector3 | null = null;
    for (const part of g.children) {
      const mesh = part as THREE.Mesh;
      if (!mesh.isMesh || !(mesh.material instanceof THREE.MeshToonMaterial) || mesh.position.y < 1.5) continue;
      // Faded through the dither pattern, not blended: see dither.ts.
      const mat = ditherByOpacity(mesh.material.clone());
      owned.push(mat);
      mesh.material = mat;
      const at = mesh.getWorldPosition(new THREE.Vector3());
      if (!bannerAt) bannerAt = at;
      faders.push({ at, mat, mesh });
    }
    const festUpper = g.getObjectByName("festUpper");
    if (festUpper) {
      mergeStatic(festUpper, undefined, bulbMats);
      keepList.push(festUpper);
      festFaders.push({ at: bannerAt ?? g.getWorldPosition(new THREE.Vector3()), group: festUpper });
    }
  }

  yield;
  const stations = match.stations.map((st) => {
    const v = buildStation();
    v.root.position.set(st.x, Math.max(groundHeight(st.x, st.z), WATER_Y), st.z);
    shade(v.root, look);
    // The gift box spins as one piece: one draw for it, not four.
    mergeStatic(v.box);
    standOut(v.box);
    group.add(v.root);
    return v;
  });

  yield;
  // Border posts, base pads and station pads never move: they're merged into
  // one shape per material, a handful of draws for the whole island in
  // place of one for every little piece (well over a hundred on the big maps).
  const batches = yield* batchStill(group, new Set<THREE.Object3D>([...faders.map((f) => f.mesh), ...stations.map((v) => v.box), ...keepList, groundTiles.group, water]), look);
  yield;
  // Darker at their feet, where they meet the ground; the houses too, in every state.
  const footCopies = new Map<THREE.Material, THREE.Material>();
  for (const one of batches) {
    footShade([one], footCopies, owned);
    yield;
  }
  for (const rig of buildingRigs) {
    const pieces: THREE.Object3D[] = [];
    rig.root.traverse((o) => pieces.push(o));
    footShade(pieces, footCopies, owned);
    yield;
  }

  yield;
  // Almost nothing on the island moves: its thousands of pieces have their
  // place worked out once, here, and only these are placed again each frame.
  const moving = new Set<THREE.Object3D>([sun, sun.target, water, ...stations.map((v) => v.box), ...weathers.map((w) => w.points)]);
  if (sky) moving.add(sky);
  if (leaves) moving.add(leaves.group);
  moving.add(forest.group);
  if (fairWheel) moving.add(fairWheel);
  freezeStill(group, moving);

  yield;
  // The baked shade, at every level: the shadows of everything that stands
  // still, and the darker ground round their feet and in the hollows (see
  // bake.ts). Buildings are seen as they stand; when one falls, the ground
  // round it is baked again.
  let bake: Bake | null = null;
  if (renderer) {
    const casters = markCasters(group, new Set<THREE.Object3D>([...moving, groundTiles.group, ...buildingRigs.map((r) => r.root)]));
    for (const rig of buildingRigs)
      rig.root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.castShadow) o.layers.enable(BAKE_LAYER);
      });
    bake = yield* bakeShadeSteps(renderer, scene, groundHeights, casters, patient);
    // The ground's light and shadow, seen at a low angle across the island.
    groundTexture(bake.texture, look.groundAniso);
    owned.push(bake);
    bakedGround(groundMat, bake);
    grass?.useBake(bake);
  }
  const buildingState = match.buildings.map((b) => b.state);

  // Rain splashes and ripples round the camera, and soft sunbeams: placed each frame, so added after the freeze.
  yield;
  const splashes: Splashes | null = weathers.some((w) => w.rain) && !snowy && !lava ? rainSplashes(groundHeight, isWater, () => SEA_Y, look.level === "low" ? 40 : look.level === "high" ? 110 : 75) : null;
  if (splashes) {
    group.add(splashes.mesh);
    owned.push(splashes);
  }
  const beams: Sunbeams | null = look.atmosphere && skyLook.beams > 0 ? buildSunbeams(mulberry32(47), WORLD_HALF_X, WORLD_HALF_Z, groundHeight, skyLook.beams, P.sun) : null;
  if (beams) {
    group.add(beams.group);
    owned.push(beams);
  }
  // Pollen and dust in the air round the camera, fireflies at night (see sky.ts).
  const motes: Motes | null = look.atmosphere && !splashes && !snowy && !lava ? buildMotes(time, look.level === "high", mulberry32(53)) : null;
  if (motes) {
    group.add(motes.points);
    owned.push(motes);
  }
  yield;
  // The world past the island (see backdrop.ts): far mountains, other islands, boats, birds and cloud banks, in one draw.
  const backdrop = buildBackdrop(
    { world: def, palette: P, time, holiday, rain: match.weather.rain, level: look.level, halfX: WORLD_HALF_X, halfZ: WORLD_HALF_Z },
    { air: farAir(P, time, cloudOver(def, match.weather.rain)), fog: P.fog, glow: skyLook.glow, glowAmount: sky ? skyLook.glowAmount : 0, time, haze: stormy ? 0.12 : rainy ? 0.18 : 0, sunward: sky ? skyLook.sunward : 0, sunHaze: sunHaze(P, time) },
    WATER_Y,
  );
  yield;
  group.add(backdrop.mesh);
  owned.push(backdrop);

  const shallow = new THREE.Color(P.waterShallow);
  const deep = new THREE.Color(P.waterDeep);
  const hemiBase = hemi.intensity;
  let flashT = 0;
  let lastT = 0;
  const inBox = new THREE.Vector3();
  return {
    weather: match.weather,
    shade: bake,
    sunPower: Math.min(1, sun.intensity / 2.5),
    light(out) {
      matteLight(hemi.color, hemi.groundColor, hemi.intensity, sun.color, sun.intensity, SUN_DIR.y, out);
      return out;
    },
    swellAt(x, z, cam) {
      return (swell ? swell(x, z, lastT, cam) : 0) + (breakers ? breakers.lift(x, z, lastT) : 0) + (lowBreakers ? lowBreakers.lift(x, z, lastT) : 0);
    },
    realShadow(x, y, z) {
      if (!look.shadows) return 0;
      // Where it lands in the sun's shadow map, as last drawn.
      inBox.set(x, y, z).applyMatrix4(sun.shadow.matrix);
      return shadowWeight(inBox.x, inBox.y);
    },
    surface(x, z, color) {
      const g = groundHeights;
      const i = Math.max(0, Math.min(g.cols - 1, Math.round((x - g.x0) / g.dx)));
      const j = Math.max(0, Math.min(g.rows - 1, Math.round((z - g.z0) / g.dz)));
      const k = j * g.cols + i;
      color.setRGB(groundColors[k * 3], groundColors[k * 3 + 1], groundColors[k * 3 + 2]);
      return groundKinds[k] as Surface;
    },
    flash() {
      flashT = 0.35;
    },
    dynamite(x, z, id) {
      forest.dynamite(x, z, id);
    },
    trees() {
      return forest.drain();
    },
    update(t: number, m: Match, cam?: THREE.Vector3, focus?: THREE.Vector3, clear = 0) {
      const dt = Math.min(0.1, Math.max(0, t - lastT));
      lastT = t;
      FOLIAGE.uTime.value = t;
      FOLIAGE.uWind.value = 0.7 + m.weather.windVisual * 1.1;
      water.position.y = SEA_Y + Math.sin(t * 0.9) * 0.05;
      // The cloud shadows drift by the match's clock, so they start where they should and everyone in a match sees the same.
      ATMO.w = m.time;
      if (sea) sea.time.value = t;
      if (tide) {
        // How far up the sea stands, for its shader and the wet sand; the waves of the tide that's leaving sink away.
        const now = tideNow(SEA_Y, tide, sea?.tide?.value);
        breakers?.update(t, hemi, sun, Math.max(0, 1 - (1 - now.y) * 20));
        lowBreakers?.update(t, hemi, sun, Math.max(0, 1 - now.y * 20));
        if (groundWet?.level) groundWet.level.value = SEA_Y;
        // The boats and islands out there float on it too.
        backdrop.mesh.position.y = SEA_Y;
      } else breakers?.update(t, hemi, sun);
      if (groundWet) groundWet.time.value = t;
      if (sky) (sky.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
      if (splashes && cam) splashes.update(dt, cam);
      beams?.update(t);
      if (motes && cam) motes.update(t, cam);
      backdrop.update(t);
      clouds.update(t);
      if (cam) for (const w of weathers) w.update(dt, cam);
      if (leaves && cam) leaves.update(dt, t, cam);
      if (cam) forest.update(dt, t, cam, m, bake);
      if (grass) grass.update(t, m, cam);
      if (life && cam) life.update(t, dt, cam);
      if (fairWheel) fairWheel.rotation.z += dt * 0.28;
      if (bulbMats.length) {
        for (let i = 0; i < bulbMats.length; i++) {
          const glow = 0.8 + 0.24 * Math.sin(t * 2.8 + i * 1.35);
          bulbMats[i].color.copy(bulbBase[i]).multiplyScalar(glow);
        }
        for (let i = 0; i < treeTwinkles.length; i++) {
          const tw = treeTwinkles[i];
          tw.mat.color.copy(tw.base).multiplyScalar(0.84 + 0.2 * Math.sin(t * 2.5 + tw.phase));
        }
      }
      for (let i = 0; i < buildingRigs.length; i++) {
        const b = m.buildings[i];
        if (!b) continue;
        buildingRigs[i].setState(b.state);
        if (bake && b.state !== buildingState[i]) {
          // It fell (or was raised): bake the ground round it again, its shadow and all.
          buildingState[i] = b.state;
          const reach = Math.max(b.w, b.d) / 2 + b.h + 4;
          bake.again(b.x - reach, b.z - reach, b.x + reach, b.z + reach);
        }
      }
      rich?.update(t);
      if (sky && cam) sky.position.copy(cam);
      if (cam) {
        groundTiles.update(cam);
        waterTiles.update(cam);
      }
      if (cam && focus) {
        SEE.uEye.value.copy(cam);
        // A tree can only stand between the camera and you within a few meters of the camera's reach.
        const reach = GHOST_REACH + TREE_PATCH * 0.71;
        for (const g of ghosts) g.mesh.visible = Math.hypot(g.x - cam.x, g.z - cam.z) < reach;
        // Small things in patches: not past their reach, nor past the horizon.
        for (const p of smalls) {
          const near = Math.max(0, Math.hypot(p.x - cam.x, p.z - cam.z) - TREE_PATCH * 0.71);
          p.mesh.visible = near < p.reach && !overHorizon(cam.y, near, p.top);
        }
        // Whole patches of forest past the globe's horizon aren't drawn.
        for (const p of solids) {
          const near = Math.max(0, Math.hypot(p.x - cam.x, p.z - cam.z) - TREE_PATCH * 0.71);
          const seen = !overHorizon(cam.y, near, p.top);
          for (const m of p.meshes) m.visible = seen;
        }
        SEE.uFocus.value.copy(focus);
        SEE.uWide.value = Math.max(0, clear - SEE_IN);
        for (const f of faders) {
          const see = seeAmount(f.at, cam, focus, SEE.uWide.value + (f.wide ?? 0));
          // A hero tree the camera swings right past fades out too (see lensFade).
          const near = f.lens ? lensFade(lensGap(cam.x, cam.y, cam.z, f.at.x, f.at.z, f.at.y - 0.4 * f.lens, f.at.y + 3.6 * f.lens, 1.7 * f.lens), 1.5 * f.lens) : 0;
          f.mat.opacity = 1 - Math.max(SEE_FADE * see, near);
        }
        for (const ff of festFaders) {
          ff.group.visible = seeAmount(ff.at, cam, focus, SEE.uWide.value) < 0.35;
        }
      }
      if (look.shadows && focus) {
        // The shadow box rides ahead of you, the way you look (see shade.ts).
        shadowBoxCenter(focus, cam ?? focus, (SHADOW_REACH * 2) / sun.shadow.mapSize.x, sun.target.position);
        sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, SUN_BACK);
      }
      flashT = Math.max(0, flashT - dt);
      hemi.intensity = hemiBase + flashT * 6;
      backdrop.flash(flashT / 0.35);
      if (lava) waterMat.emissiveIntensity = (look.atmosphere ? 1 : 0.6) + 0.25 * Math.sin(t * 1.7) + 0.1 * Math.sin(t * 4.3);
      if (!sea) waterMat.color.copy(shallow).lerp(deep, 0.25 + 0.1 * Math.sin(t * 0.5));
      m.stations.forEach((st, i) => {
        const v = stations[i];
        if (!v) return;
        // The gift box is gone while the station recharges.
        v.box.visible = st.cd <= 0;
        v.box.rotation.y = t * 1.8 + i;
        v.box.position.y = 1.8 + Math.sin(t * 2.4 + i) * 0.25;
      });
    },
    dispose() {
      scene.remove(group);
      // Everything built for this island goes, but not the shapes all props share.
      const shapes = new Set<THREE.BufferGeometry>();
      group.traverse((o) => {
        const g = (o as THREE.Mesh).geometry;
        if (g && !sharedShape(g)) shapes.add(g);
        if (o instanceof THREE.InstancedMesh) o.dispose();
      });
      for (const g of shapes) g.dispose();
      // At High the sun casts shadows into a 1024x1024 map of its own (and its depth): only the light can free it, and
      // left alone every island built at High (each Conquest match, each new world or Graphics change) kept one.
      sun.dispose();
      if (scene.background instanceof THREE.Texture) scene.background.dispose();
      groundMat.dispose();
      waterMat.dispose();
      deepMat?.dispose();
      groundTiles.dispose();
      waterTiles.dispose();
      waterGeo.dispose();
      grass?.dispose();
      for (const o of owned) o.dispose();
    },
  };
}

function mixHex(a: string, b: string, t: number): string {
  return "#" + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
}

/** The ground's full grid, before it's cut into tiles: the geometry, its points along each side, and its material. */
interface GroundGrid {
  geo: THREE.PlaneGeometry;
  /** What each point of the grid is made of (see spray.ts), for what the wheels throw up. */
  kinds: Uint8Array;
  cols: number;
  rows: number;
  material: THREE.MeshToonMaterial;
}

function* buildGround(P: WorldPalette, def: WorldDef, look: Scenery, xmas: BiomeChristmasProfile | null, myTeam: 0 | 1 = 0, trails: readonly Trail[] = []): Steps<GroundGrid> {
  const w = WORLD_HALF_X * 2 + 30;
  const l = WORLD_HALF_Z * 2 + 30;
  // About a meter per square on Home Isle; coarser on the giants so the
  // ground stays cheap (the toon look hides the difference).
  const cell = Math.max(1, Math.sqrt((w * l) / 90000));
  const segX = Math.round(w / cell);
  const segZ = Math.round(l / cell);
  const geo = new THREE.PlaneGeometry(w, l, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const kinds = new Uint8Array(pos.count);
  // The paint (see groundpaint.ts): how grassy each point is, and its trail weight.
  const paint = new Float32Array(pos.count * 2);
  const snowWorld = def.id === "frost" || def.id === "snowpeak";
  const sand = new THREE.Color(P.sand);
  const grassLow = new THREE.Color(P.grassLow);
  const grassHigh = new THREE.Color(P.grassHigh);
  const rock = new THREE.Color(P.rock);
  const plank = new THREE.Color("#c99a68");
  const seabed = new THREE.Color(P.seabed);
  const foam = new THREE.Color(P.foam);
  const frostCol = xmas ? new THREE.Color(xmas.frostTint) : null;
  const roadColor = new THREE.Color(def.id === "snowpeak" ? "#d0e1f0" : def.id === "harbor" ? "#8c96a4" : "#9c7a54");
  const tints = TEAMS.map((t) => new THREE.Color(t.light));
  const c = new THREE.Color();
  // Where a tide comes and goes the ground is damp sand up to high water, and everything drier starts from there.
  const up = def.tide ? def.tide.high : 0;
  /** Grass starts this far over the sea (m): sooner over a high water mark, which few waves reach. */
  const green = def.tide ? 0.5 : 0.9;
  const damp = sand.clone().multiplyScalar(0.6).lerp(seabed, 0.16);
  for (let i = 0; i < pos.count; i++) {
    if (i % 512 === 511) yield;
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const g = groundHeight(x, z);
    pos.setY(i, g);
    const h = g - up;
    const slope = Math.abs(groundHeight(x + 0.6, z) - g) + Math.abs(groundHeight(x, z + 0.6) - g);
    if (onBridge(x, z)) {
      // Planks across the channel, with a dark gap every meter and gentle snow dusting on edges in Christmas mode.
      c.copy(plank);
      if (Math.abs(z) % 1.2 < 0.25) c.multiplyScalar(0.82);
      if (xmas && frostCol && BRIDGES.length) {
        let minDist = Infinity;
        for (let bi = 0; bi < BRIDGES.length; bi++) {
          const d = Math.abs(x - BRIDGES[bi]);
          if (d < minDist) minDist = d;
        }
        if (minDist > 2.0) {
          const edge = Math.min(1, (minDist - 2.0) / 2.2);
          c.lerp(frostCol, edge * xmas.snowStrength * 0.65);
        }
      }
      kinds[i] = Surface.Plank;
      paint[i * 2] = 0;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      continue;
    }
    if (def.tide && g < def.tide.high + 0.12 && g > def.tide.low - 0.3) {
      // Damp to the high water mark, darker the lower it lies.
      c.copy(sand).lerp(damp, Math.min(1, (def.tide.high + 0.12 - g) / 0.3) * (0.75 + (0.25 * (def.tide.high - g)) / (def.tide.high - def.tide.low)));
    } else if (h < -0.2) {
      // The sea floor darkens with depth, so the water reads deep or shallow.
      c.copy(def.tide ? damp : sand).lerp(seabed, Math.min(1, (-h - 0.2 - (def.tide ? def.tide.high - def.tide.low : 0)) / 2.5));
    } else if (h < 0.22) c.copy(sand).lerp(foam, 0.55 * (1 - Math.abs(h) / 0.22));
    else if (h < green) {
      c.copy(sand);
      // (Along a channel the grass comes in by degrees, not in steps from one square of ground to the next.)
      if (def.tide) c.lerp(grassLow, Math.max(0, (h - green) / 0.3 + 1) * 0.85);
    } else if (slope > 0.75) c.copy(rock);
    else c.copy(grassLow).lerp(grassHigh, Math.min(1, (h - green) / 5));
    let kind: Surface = h < green ? Surface.Sand : slope > 0.75 ? Surface.Rock : Surface.Grass;
    // Dirt paths, alpine lanes or harbor quays on Conquest worlds.
    let rs = 0;
    if (def.road && h >= Math.min(0.75, green) && slope <= 0.75) {
      rs = roadStrength(x, z);
      if (rs > 0.02) c.lerp(roadColor, rs * 0.82);
      if (rs > 0.45) kind = def.id === "harbor" ? Surface.Paved : Surface.Dirt;
    }
    if (snowWorld && kind !== Surface.Rock && kind !== Surface.Paved) kind = Surface.Snow;
    // Biome-tailored holiday snow dusting on flat & elevated terrain (keeps steep cliffs & lava channels dramatic)
    if (xmas && frostCol && h >= xmas.snowStartH) {
      const elev = Math.min(1, (h - xmas.snowStartH) / 2.1);
      const flat = Math.max(0, Math.min(1, 1 - Math.max(0, slope - 0.35) / 0.55));
      const patch = 0.52 + 0.48 * mottle(x * 0.85, z * 0.85);
      const roadMask = 1 - rs * 0.55;
      const snowAmt = Math.min(0.88, elev * flat * patch * roadMask * xmas.snowStrength);
      if (snowAmt > 0.01) c.lerp(frostCol, snowAmt);
      if (snowAmt > 0.4) kind = Surface.Snow;
    }
    kinds[i] = kind;
    // Grassy (or snowy) ground takes the patches in full, sand a little, rock and paving none.
    paint[i * 2] = kind === Surface.Grass || kind === Surface.Snow ? 1 - Math.min(1, rs * 1.4) : kind === Surface.Sand ? 0.3 * Math.min(1, Math.max(0, h + 0.2)) : 0;
    // Trails run on the land, fading out where it drops to the beach.
    if (trails.length && h > 0.4) paint[i * 2 + 1] = trailWeight(trailGap(trails, x, z), trails[0].half) * Math.min(1, (h - 0.4) / 0.5);
    // A soft checker on the grass gives a sense of speed, like a lawn.
    if (h >= green && slope <= 0.75 && (Math.floor(x / 4) + Math.floor(z / 4)) % 2 === 0) c.multiplyScalar(0.94);
    // Each homeland's ground leans a little toward its team's color (own homeland always Blue).
    const land = landOf(z);
    if (land >= 0 && h > 0) c.lerp(tints[land === myTeam ? 0 : 1], 0.14);
    // High graphics: soft patches of lighter and darker ground, like a real lawn or beach.
    if (look.mottle && h > -0.2) c.multiplyScalar(0.95 + 0.1 * mottle(x, z));
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.setAttribute(PAINT_ATTR, new THREE.BufferAttribute(paint, 2));
  yield;
  geo.computeVertexNormals();
  yield;
  // Soft swells, for the light alone (see shade.ts). What is built stays flat.
  rollGround(geo, (i) => kinds[i] !== Surface.Plank && kinds[i] !== Surface.Paved);
  // Tiles need no texture coordinates.
  geo.deleteAttribute("uv");
  return { geo, kinds, cols: segX + 1, rows: segZ + 1, material: new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: groundRamp() }) };
}

/** True when the sea over this box is all deep (DEEP meters or more) with its surface at `sea`, checked every 4 m. */
function allDeep(x0: number, z0: number, x1: number, z1: number, sea: number): boolean {
  for (let x = x0 - 2; x <= x1 + 2; x += 4) for (let z = z0 - 2; z <= z1 + 2; z += 4) if (depthNorm(groundHeight(x, z), sea) < 1) return false;
  return true;
}

function skyTexture(P: WorldPalette): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, P.skyTop);
  grad.addColorStop(0.65, P.skyHorizon);
  grad.addColorStop(1, P.skyHorizon);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 2, 256);
  const tex = worldTexture(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Flower patches on the grass and small rocks on the beaches, as two instanced batches. */
/** A patch of small scattered things, drawn only while near enough to see. */
interface SmallPatch {
  mesh: THREE.InstancedMesh;
  x: number;
  z: number;
  /** The patch's highest point, for the horizon check. */
  top: number;
  /** How far away it's still drawn, in meters. */
  reach: number;
}

/**
 * Small things scattered over the island, in square patches (one instanced
 * batch each), so the camera only draws the patches it can see and that are
 * near enough to matter. Tiny things vanish into the distance anyway.
 */
function scatterPatches(g: THREE.Group, smalls: SmallPatch[], geo: THREE.BufferGeometry, mat: THREE.Material, spots: THREE.Matrix4[], colors: THREE.Color[] | null, reach: number, cast: boolean, receive: boolean): void {
  const lists = new Map<string, number[]>();
  spots.forEach((m, i) => {
    const key = `${Math.floor(m.elements[12] / TREE_PATCH)},${Math.floor(m.elements[14] / TREE_PATCH)}`;
    let list = lists.get(key);
    if (!list) lists.set(key, (list = []));
    list.push(i);
  });
  for (const [key, list] of lists) {
    const [px, pz] = key.split(",").map(Number);
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    let top = -Infinity;
    list.forEach((at, k) => {
      inst.setMatrixAt(k, spots[at]);
      if (colors) inst.setColorAt(k, colors[at]);
      top = Math.max(top, spots[at].elements[13]);
    });
    inst.computeBoundingSphere();
    inst.castShadow = cast;
    inst.receiveShadow = receive;
    g.add(inst);
    smalls.push({ mesh: inst, x: (px + 0.5) * TREE_PATCH, z: (pz + 0.5) * TREE_PATCH, top: top + 2, reach });
  }
}

const fq = new THREE.Quaternion();
const fe = new THREE.Euler();
const fp = new THREE.Vector3();
const fs = new THREE.Vector3();

/** Flowers go first into the distance; small rocks and props a little later. */
const FLOWER_REACH = 60;
const PROP_REACH = 95;

function buildFlowersAndRocks(match: Match, rng: () => number, def: WorldDef, look: Scenery, smalls: SmallPatch[], trails: readonly Trail[] = []): THREE.Group {
  const g = new THREE.Group();
  const clear = (x: number, z: number) =>
    !onBridge(x, z) &&
    trailGap(trails, x, z) > 0.2 &&
    !match.bases.some((b) => Math.hypot(b.x - x, b.z - z) < match.baseRadius + 2) &&
    !match.stations.some((st) => Math.hypot(st.x - x, st.z - z) < 3);
  const area = (WORLD_HALF_X * WORLD_HALF_Z) / (60 * 137);
  const petals = def.petals.length ? def.petals : ["#ffffff"];
  const flowerGeo = flowerShape(new THREE.Color(def.palette.grassLow).multiplyScalar(0.5), new THREE.Color("#ffd23f"));
  const flowerSpots: Array<[number, number, number, number]> = [];
  const wantFlowers = Math.min(Math.round(2400 * look.density), Math.round(700 * area * def.flowers * look.density));
  for (let i = 0; i < wantFlowers * 4 && flowerSpots.length < wantFlowers; ) {
    // Patches of a few flowers of one color.
    const cx = (rng() - 0.5) * 2 * WORLD_HALF_X;
    const cz = (rng() - 0.5) * 2 * WORLD_HALF_Z;
    const color = Math.floor(rng() * petals.length);
    const n = 5 + Math.floor(rng() * 7);
    for (let k = 0; k < n; k++, i++) {
      const x = cx + (rng() - 0.5) * 1.9;
      const z = cz + (rng() - 0.5) * 1.9;
      const h = groundHeight(x, z);
      if (h < 1.1 || !clear(x, z)) continue;
      flowerSpots.push([x, h - 0.03, z, color]);
    }
  }
  // Clumps of color along the trails' edges and round each base's pad, to lead the eye in.
  const clump = (cx: number, cz: number, spread: number, n: number) => {
    const color = Math.floor(rng() * petals.length);
    for (let k = 0; k < n; k++) {
      const x = cx + (rng() - 0.5) * spread;
      const z = cz + (rng() - 0.5) * spread;
      const h = groundHeight(x, z);
      if (h < 1.1 || !clear(x, z)) continue;
      flowerSpots.push([x, h - 0.03, z, color]);
    }
  };
  if (look.level !== "low" && def.flowers > 0) {
    for (const t of trails) {
      const p = t.pts;
      for (let i = 2; i + 3 < p.length; i += 4) {
        const dx = p[i + 2] - p[i];
        const dz = p[i + 3] - p[i + 1];
        const len = Math.hypot(dx, dz) || 1;
        const side = rng() < 0.5 ? 1 : -1;
        const off = t.half + 0.9 + rng() * 0.8;
        clump(p[i] - (dz / len) * off * side, p[i + 1] + (dx / len) * off * side, 1.1, 8 + Math.floor(rng() * 7));
      }
    }
    for (const b of match.bases.slice(0, 2)) {
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + rng() * 0.5;
        const r = match.baseRadius + 3 + rng() * 1.5;
        clump(b.x + Math.cos(a) * r, b.z + Math.sin(a) * r, 1.2, 8 + Math.floor(rng() * 7));
      }
    }
  }
  const petalColors = petals.map((c) => new THREE.Color(c));
  scatterPatches(
    g,
    smalls,
    flowerGeo,
    flowerMaterial(RAMP),
    flowerSpots.map(([x, y, z], i) => {
      // Each turned its own way, leaning a little, a little bigger or smaller.
      const k = Math.sin(i * 12.9898 + x * 78.233) * 43758.5453;
      const f = k - Math.floor(k);
      fq.setFromEuler(fe.set((f - 0.5) * 0.35, f * 40, (((f * 7.3) % 1) - 0.5) * 0.35));
      const sc = 0.9 + ((f * 3.7) % 1) * 0.5;
      return new THREE.Matrix4().compose(fp.set(x, y, z), fq, fs.set(sc, sc, sc));
    }),
    flowerSpots.map(([, , , ci]) => petalColors[ci]),
    FLOWER_REACH,
    false,
    false,
  );

  const rockGeo = new THREE.DodecahedronGeometry(0.5, 0);
  const rockSpots: THREE.Matrix4[] = [];
  const wantRocks = Math.min(Math.round(500 * look.density), Math.round(120 * area * look.density));
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (let i = 0; i < wantRocks * 12 && rockSpots.length < wantRocks; i++) {
    const x = (rng() - 0.5) * 2 * WORLD_HALF_X;
    const z = (rng() - 0.5) * 2 * WORLD_HALF_Z;
    const h = groundHeight(x, z) - (def.tide ? def.tide.high : 0);
    // Mostly on the sand and the shallows, some on the hills.
    if (h < -0.6 || (h > 1.1 && rng() > 0.25) || !clear(x, z)) continue;
    const sc = 0.4 + rng() * 0.8;
    q.setFromEuler(e.set(rng() * 0.6, rng() * Math.PI * 2, rng() * 0.6));
    rockSpots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, groundHeight(x, z) - 0.08, z), q, new THREE.Vector3(sc * 1.2, sc * 0.6, sc)));
  }
  // Darker at the foot, where they sit in the ground (see occlusion.ts).
  standingShade(rockGeo, 0.4);
  scatterPatches(g, smalls, rockGeo, readsOpenness(new THREE.MeshToonMaterial({ color: def.palette.rock, gradientMap: RAMP })), rockSpots, null, PROP_REACH, true, look.shadows);
  return g;
}

/**
 * Each world's own details: coral and starfish in tropical shallows, ice
 * floes on the cold sea, crystals round the storm spire, bleached bones on
 * the dunes and glowing rocks along the lava.
 */
function buildProps(match: Match, rng: () => number, def: WorldDef, look: Scenery, smalls: SmallPatch[], keep: readonly Keepout[]): THREE.Group {
  const g = new THREE.Group();
  const area = (WORLD_HALF_X * WORLD_HALF_Z) / (60 * 137);
  const clear = (x: number, z: number) =>
    !onBridge(x, z) &&
    clearOfSpawns(keep, x, z, 2.5) &&
    !match.bases.some((b) => Math.hypot(b.x - x, b.z - z) < match.baseRadius + 2) &&
    !match.stations.some((st) => Math.hypot(st.x - x, st.z - z) < 3);
  const scatter = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    count: number,
    ok: (h: number) => boolean,
    size: [number, number],
    colors?: string[],
    flat = 1,
    lift = 0,
  ) => {
    const mats: THREE.Matrix4[] = [];
    const tints: number[] = [];
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (let i = 0; i < count * 14 && mats.length < count; i++) {
      const x = (rng() - 0.5) * 2 * WORLD_HALF_X;
      const z = (rng() - 0.5) * 2 * WORLD_HALF_Z;
      const h = groundHeight(x, z);
      if (!ok(h) || !clear(x, z)) continue;
      const sc = size[0] + rng() * (size[1] - size[0]);
      q.setFromEuler(e.set((rng() - 0.5) * 0.4, rng() * Math.PI * 2, (rng() - 0.5) * 0.4));
      const y = lift ? Math.max(h, WATER_Y) + lift : h;
      mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sc, sc * flat, sc)));
      tints.push(colors ? Math.floor(rng() * colors.length) : 0);
    }
    if (!mats.length) return;
    const palette = colors?.map((c) => new THREE.Color(c));
    // Only props that stand up a meter or so cast a shadow worth its cost.
    geo.computeBoundingBox();
    const height = (geo.boundingBox!.max.y - geo.boundingBox!.min.y) * ((size[0] + size[1]) / 2) * flat;
    const tall = (geo.boundingBox!.max.y - geo.boundingBox!.min.y) * size[1] * flat >= 0.9;
    // Darker at the foot (see occlusion.ts).
    standingShade(geo, height);
    scatterPatches(g, smalls, geo, readsOpenness(mat), mats, palette ? tints.map((t) => palette[t]) : null, PROP_REACH, tall, look.shadows);
  };
  const white = () => new THREE.MeshToonMaterial({ color: "#ffffff", gradientMap: RAMP });
  const n = (k: number) => Math.min(900, Math.round(k * area * look.density));
  if (def.id === "reef" || def.id === "lagoon" || def.id === "home") {
    // Coral heads and starfish in the shallows, seen through the water.
    const coral = new THREE.DodecahedronGeometry(0.6, 1);
    scatter(coral, white(), n(def.id === "home" ? 40 : 220), (h) => h < -0.3 && h > -2.2, [0.5, 1.3], ["#ff7aa8", "#ff9f6b", "#b37aff", "#ffd166", "#5fe0c8"], 0.8);
    const star = new THREE.CylinderGeometry(0.5, 0.5, 0.12, 5);
    scatter(star, white(), n(60), (h) => h < 0.5 && h > -0.6, [0.4, 0.7], ["#ff6b5b", "#ff9f1c", "#ff7aa8"]);
  }
  if (def.id === "frost") {
    const floe = new THREE.CylinderGeometry(1, 1.15, 0.35, 7);
    scatter(floe, new THREE.MeshToonMaterial({ color: "#f4fbff", gradientMap: RAMP }), n(60), (h) => h < -1.2, [0.7, 1.8], undefined, 1, 0.05);
    const shard = new THREE.ConeGeometry(0.5, 1.6, 5);
    scatter(shard, new THREE.MeshToonMaterial({ color: "#bfe6ff", gradientMap: RAMP, emissive: "#7fc8ff", emissiveIntensity: 0.15 }), n(90), (h) => h > 1.2, [0.6, 1.4]);
  }
  if (def.id === "storm") {
    const crystal = new THREE.OctahedronGeometry(0.6, 0);
    scatter(crystal, new THREE.MeshToonMaterial({ color: "#b3a9ff", gradientMap: RAMP, emissive: "#8f7fff", emissiveIntensity: 0.35 }), n(110), (h) => h > 1.1, [0.6, 1.5], undefined, 2.2);
  }
  if (def.id === "dunes") {
    const bone = new THREE.CapsuleGeometry(0.12, 0.9, 2, 6);
    scatter(bone, new THREE.MeshToonMaterial({ color: "#fff1dc", gradientMap: RAMP }), n(70), (h) => h > 0.4, [0.7, 1.2]);
    const brush = new THREE.IcosahedronGeometry(0.5, 0);
    scatter(brush, new THREE.MeshToonMaterial({ color: "#c9a25f", gradientMap: RAMP }), n(160), (h) => h > 0.5, [0.5, 0.9], undefined, 0.7);
  }
  if (def.id === "lava") {
    // Cooling rocks with a hot glow along the lava's edge.
    const rock = new THREE.DodecahedronGeometry(0.7, 0);
    scatter(rock, new THREE.MeshToonMaterial({ color: "#3a2f36", gradientMap: RAMP, emissive: "#ff5a1f", emissiveIntensity: 0.35 }), n(260), (h) => h > -0.2 && h < 0.8, [0.6, 1.6], undefined, 0.6);
  }
  if (def.id === "bluffs") {
    const leaves = new THREE.IcosahedronGeometry(0.45, 0);
    scatter(leaves, white(), n(240), (h) => h > 1.1, [0.5, 0.9], ["#d98a3c", "#f2b45a", "#c9563c"], 0.5);
  }
  return g;
}

/**
 * A round dot with a crisp edge, so snow, embers and dust are little flakes:
 * not squares, and not soft blurs that read as glowing orbs.
 */
let dot: THREE.CanvasTexture | null = null;
function softDot(): THREE.CanvasTexture {
  if (dot) return dot;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.72, "rgba(255,255,255,1)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  dot = worldTexture(new THREE.CanvasTexture(canvas));
  dot.colorSpace = THREE.SRGBColorSpace;
  return dot;
}

interface Weather {
  points: THREE.Points | THREE.LineSegments;
  /** It's rain (falling streaks), not snow, embers or dust. */
  rain: boolean;
  update(dt: number, cam: THREE.Vector3): void;
}

interface ParticleSpec {
  color: string;
  size: number;
  fall: number;
  drift: number;
  count: number;
  opacity: number;
  slant?: number;
}

/** How much of the day's light falls on snow and rain: dimmer at dusk and at night, so they don't shine. */
const PARTICLE_LIGHT: Record<Daytime, number> = { morning: 0.95, day: 1, sunset: 0.82, night: 0.55 };

/**
 * A flake is never drawn bigger than this share of half the screen's height
 * (about as big as one 12 m away): the field rides along with the camera, and
 * a flake that drifts right up to it would otherwise fill the view as a big
 * pale disc.
 */
const MAX_FLAKE = 0.025;

function makeParticleField(base: ParticleSpec, look: Scenery, fog: boolean, light = 1): Weather {
  const k = { ...base, count: Math.round(base.count * Math.min(1.3, look.density)) };
  if (light !== 1) k.color = "#" + new THREE.Color(k.color).multiplyScalar(light).getHexString();
  // Fast falling drops are rain: drawn as streaks along the way they fall.
  if (k.fall <= -12) {
    const field = rainStreaks({ color: k.color, fall: k.fall, drift: k.drift, slant: k.slant ?? 0, count: Math.round(k.count * 0.8), opacity: Math.min(0.85, k.opacity + 0.15) });
    return { points: field.lines, rain: true, update: field.update };
  }
  const R = 40;
  const H = 26;
  const pos = new Float32Array(k.count * 3);
  for (let i = 0; i < k.count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 2 * R;
    pos[i * 3 + 1] = Math.random() * H;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 2 * R;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: k.color, size: k.size, map: softDot(), transparent: true, opacity: k.opacity, depthWrite: false, fog });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <logdepthbuf_vertex>",
      `gl_PointSize = min( gl_PointSize, scale * ${MAX_FLAKE.toFixed(3)} );\n#include <logdepthbuf_vertex>`,
    );
  };
  mat.customProgramCacheKey = () => "flake";
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  let t = 0;
  return {
    points,
    rain: false,
    update(dt, cam) {
      t += dt;
      // The field rides along with the camera and wraps round it.
      points.position.set(cam.x, cam.y - H * 0.45, cam.z);
      const a = pos;
      const slant = k.slant ?? 0;
      for (let i = 0; i < k.count; i++) {
        let y = a[i * 3 + 1] + k.fall * dt;
        if (y < 0) y += H;
        else if (y > H) y -= H;
        a[i * 3 + 1] = y;
        a[i * 3] += (slant + Math.sin(t * 0.7 + i) * k.drift) * dt;
        if (a[i * 3] > R) a[i * 3] -= 2 * R;
        else if (a[i * 3] < -R) a[i * 3] += 2 * R;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

/**
 * Dynamic weather particles: snow on Frost Floe & Snow Peak (and gentle falling snow on ALL
 * maps when Christmas mode is active), rain on ~30% of rounds + Storm Spire + Autumn Timberlands,
 * embers over lava, and dust on dunes.
 */
function buildWeather(def: WorldDef, weather: WeatherState, look: Scenery, holiday: HolidayTheme = "none", time: Daytime = "day"): Weather[] {
  // Snow, rain and dust take the time of day's light; lava's embers are their own light.
  const lit = PARTICLE_LIGHT[time];
  const kinds: Record<string, ParticleSpec> = {
    frost: { color: "#ffffff", size: 0.32, fall: -2.2, drift: 0.8, count: 900, opacity: 0.9 },
    snowpeak: { color: "#ffffff", size: 0.32, fall: -2.6, drift: 1.4, count: 950, opacity: 0.88, slant: 1.8 },
    storm: { color: "#cfd8ef", size: 0.18, fall: -22, drift: 3, count: 1100, opacity: 0.58, slant: 5.5 },
    lava: { color: "#ffb347", size: 0.22, fall: 1.6, drift: 0.6, count: 500, opacity: 0.9 },
    dunes: { color: "#ffe1b8", size: 0.16, fall: -0.2, drift: 4, count: 400, opacity: 0.55 },
  };
  if (holiday === "christmas") {
    const xmas = christmasProfileFor(def.id);
    const out: Weather[] = [];
    if (def.id === "lava") {
      // Keep signature rising molten embers AND add gentle winter snowfall flurries
      out.push(makeParticleField(kinds.lava, look, false));
      out.push(makeParticleField(xmas.snowfall, look, true, lit));
      return out;
    }
    const blustery = weather.rain > 0 || def.visualStorm || def.storm;
    const spec: ParticleSpec = blustery
      ? {
          ...xmas.snowfall,
          count: Math.round(xmas.snowfall.count * 1.18),
          fall: xmas.snowfall.fall * 1.2,
          drift: xmas.snowfall.drift * 1.25,
          slant: xmas.snowfall.slant * 1.35 + weather.windVisual * 1.8,
        }
      : xmas.snowfall;
    out.push(makeParticleField(spec, look, true, lit));
    return out;
  }

  let base = kinds[def.id];
  if (def.liquid !== "lava" && (weather.rain > 0 || def.visualStorm)) {
    if (def.id === "frost" || def.id === "snowpeak") {
      base = { color: "#ffffff", size: 0.35, fall: -3.4, drift: 2.6, count: 1150, opacity: 0.92, slant: 3.4 };
    } else {
      const heavy = Math.max(0.55, weather.rain, def.visualStorm ? 0.72 : 0);
      base = {
        color: "#cfd8ef",
        size: 0.17,
        fall: -21 - heavy * 5,
        drift: 2.5 + weather.windVisual * 3.5,
        count: Math.round(900 + heavy * 350),
        opacity: 0.45 + heavy * 0.2,
        slant: 3.5 + weather.windVisual * 4.5,
      };
    }
  }
  if (!base) return [];
  return [makeParticleField(base, look, def.id !== "lava", def.id === "lava" ? 1 : lit)];
}

interface FallingLeaves {
  group: THREE.Group;
  update(dt: number, t: number, cam: THREE.Vector3, focus?: THREE.Vector3, match?: Match): void;
  dispose(): void;
}

/**
 * High graphics: drifting autumn & woodland leaves gently falling in the
 * breeze. (Leaves shaken loose from trees as animals pass are buildForest's.)
 */
function buildFallingLeaves(def: WorldDef, weather: WeatherState, look: Scenery): FallingLeaves | null {
  if (def.tree === "cactus" || def.tree === "dead" || def.trees < 0.25) return null;
  const lush = def.tree === "autumn" || def.id === "bluffs" || def.id === "timberlands";
  const count = Math.round((lush ? 200 : 85) * Math.min(1.2, look.density));
  const geo = leafShape();
  const mat = new THREE.MeshToonMaterial({ color: "#ffffff", gradientMap: RAMP, side: THREE.DoubleSide });
  const ambient = new THREE.InstancedMesh(geo, mat, count);
  ambient.frustumCulled = false;
  const palette = leafPalette(def);
  const R = 34;
  const H = 18;
  const items: Array<{ x: number; y: number; z: number; phase: number; speed: number; spin: number }> = [];
  const col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    items.push({
      x: (Math.random() - 0.5) * 2 * R,
      y: Math.random() * H,
      z: (Math.random() - 0.5) * 2 * R,
      phase: Math.random() * Math.PI * 2,
      speed: 0.9 + Math.random() * 0.9,
      spin: 1.5 + Math.random() * 2.5,
    });
    ambient.setColorAt(i, col.set(palette[i % palette.length]));
  }

  const group = new THREE.Group();
  group.add(ambient);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3(1, 1, 1);
  const wind = 1.4 + weather.windVisual * 3.2;

  return {
    group,
    update(dt, t, cam) {
      // They fall from the treetops round the camera, never from the open sky above a high one.
      ambient.position.set(cam.x, Math.max(SEA_Y + 0.5, Math.min(cam.y - 6, groundHeight(cam.x, cam.z) + 2)), cam.z);
      for (let i = 0; i < count; i++) {
        const l = items[i];
        l.y -= l.speed * dt;
        l.x += (wind + Math.sin(t * 1.4 + l.phase) * 1.1) * dt;
        l.z += Math.cos(t * 1.1 + l.phase) * 0.75 * dt;
        if (l.y < 0) l.y += H;
        if (l.x > R) l.x -= 2 * R;
        else if (l.x < -R) l.x += 2 * R;
        if (l.z > R) l.z -= 2 * R;
        else if (l.z < -R) l.z += 2 * R;
        q.setFromEuler(e.set(t * l.spin + l.phase, t * l.spin * 0.7, Math.sin(t * 2.2 + l.phase) * 0.9));
        // Right by the lens a leaf would fill the view as a big flat shard: it shrinks away within a few meters.
        const near = Math.hypot(l.x, l.y + ambient.position.y - cam.y, l.z);
        sc.setScalar(near >= 3 ? 1 : Math.max(0, (near - 1) / 2));
        ambient.setMatrixAt(i, m.compose(p.set(l.x, l.y, l.z), q, sc));
      }
      ambient.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      ambient.dispose();
    },
  };
}

/** A falling leaf: pointed at both ends and folded a little along its middle, so it reads as a leaf, not a chip. */
function leafShape(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  // Tip, stem end, and the two sides, lifted a little so the halves meet at an angle.
  const tip = [0.13, 0, 0];
  const stem = [-0.11, 0, 0];
  const l = [-0.01, 0.022, 0.06];
  const r = [-0.01, 0.022, -0.06];
  geo.setAttribute("position", new THREE.Float32BufferAttribute([...stem, ...tip, ...l, ...tip, ...stem, ...r], 3));
  geo.computeVertexNormals();
  return geo;
}

/** The colors of a world's leaves, as they fall. */
function leafPalette(def: WorldDef): string[] {
  const lush = def.tree === "autumn" || def.id === "bluffs" || def.id === "timberlands";
  return lush ? ["#e06a2b", "#f0a22e", "#c94228", "#f7c84d", "#b84b26"] : [def.palette.leaf, def.palette.leafLight];
}

/** One tree's copy in a patch batch: which batch, its slot there, the part's own offset, and whether it's crown (not trunk). */
interface TreeCopy {
  mesh: THREE.InstancedMesh;
  slot: number;
  offset: THREE.Matrix4;
  crown: boolean;
}

/** Something that happened to a tree, for sounds and sparks: where its crown is. */
export interface TreeEvent {
  kind: "fall" | "land" | "ignite" | "burnt";
  x: number;
  y: number;
  z: number;
}

interface Forest {
  group: THREE.Group;
  update(dt: number, t: number, cam: THREE.Vector3, m: Match, bake: Bake | null): void;
  dynamite(x: number, z: number, id: number): void;
  drain(): TreeEvent[];
  dispose(): void;
}

const WHITE = new THREE.Color(1, 1, 1);
/** Copy colors multiply the tree's own: past 1 they glow, so the leaves read as flames. */
const FLAME_TINT = new THREE.Color(2.6, 1.15, 0.38);
const CHAR_TINT = new THREE.Color(0.27, 0.23, 0.21);

/**
 * Trees that come alive (see treelife.ts for the rules): they lean away and
 * spring back as animals brush past and shake leaves loose; a few topple and
 * lie where they fell; dynamite can set one alight, its crown glowing and
 * burning away in flames and smoke to leave a charred snag. Only the trees
 * that move are posed again, in their copies in the patch batches.
 */
function buildForest(def: WorldDef, look: Scenery, spots: readonly THREE.Matrix4[], copies: readonly TreeCopy[][], seed: number): Forest {
  const autumn = def.tree === "autumn";
  const crownH = autumn ? 4.4 : def.tree === "palm" ? 4.3 : def.tree === "cactus" ? 1.4 : 3.0;
  const crownR = autumn ? 2.3 : 1.7;
  const life = new TreeLife(
    spots.map((mtx) => ({ x: mtx.elements[12], z: mtx.elements[14], r: crownR * (mtx.elements[5] || 1) })),
    seed,
    def.tree !== "crystal",
  );
  const group = new THREE.Group();
  const events: TreeEvent[] = [];

  // Leaves shaken loose: a world-space pool, on every level (fewer on Low).
  const leafy = def.tree !== "cactus" && def.tree !== "dead" && def.tree !== "crystal";
  const lush = autumn || def.id === "bluffs" || def.id === "timberlands";
  const SHED_MAX = leafy ? Math.round(220 * Math.min(1.15, look.density)) : 0;
  const leafGeo = new THREE.PlaneGeometry(0.28, 0.16);
  const leafMat = new THREE.MeshToonMaterial({ color: "#ffffff", gradientMap: RAMP, side: THREE.DoubleSide });
  const shedMesh = new THREE.InstancedMesh(leafGeo, leafMat, Math.max(1, SHED_MAX));
  shedMesh.frustumCulled = false;
  shedMesh.count = 0;
  const col = new THREE.Color();
  const palette = leafPalette(def);
  for (let i = 0; i < Math.max(1, SHED_MAX); i++) shedMesh.setColorAt(i, col.set(palette[i % palette.length]));
  if (leafy) group.add(shedMesh);
  interface ShedLeaf {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    phase: number;
    spin: number;
    life: number;
    groundY: number;
  }
  const shed: ShedLeaf[] = [];

  // Flames and smoke: chunky blobs that rise and shrink, like the game's pops.
  const FLAME_MAX = Math.round(150 * Math.min(1.15, look.density));
  const flameGeo = new THREE.IcosahedronGeometry(0.5, 0);
  const flameMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  const flameMesh = new THREE.InstancedMesh(flameGeo, flameMat, FLAME_MAX);
  flameMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flameMesh.frustumCulled = false;
  flameMesh.setColorAt(0, col.set("#ffffff"));
  flameMesh.count = 0;
  group.add(flameMesh);
  interface Blob {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    max: number;
    size: number;
    smoke: boolean;
    spin: number;
  }
  const blobs: Blob[] = [];
  const FLAME_COLORS = ["#fff3a6", "#ffd166", "#ff9f1c", "#ff6b2b", "#e8452b"].map((c) => new THREE.Color(c));
  const SMOKE = new THREE.Color("#4a4550");
  const SMOKE_LIGHT = new THREE.Color("#7d7682");

  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  const lean = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  const base = new THREE.Matrix4();
  const crownM = new THREE.Matrix4();
  const shrink = new THREE.Matrix4();
  const out = new THREE.Matrix4();
  const tint = new THREE.Color();
  const crownAt = new THREE.Vector3();
  const touched = new Set<THREE.InstancedMesh>();
  const tinted = new Set<THREE.InstancedMesh>();

  /** Work out tree i's place (leaning, fallen) into `base`, and where its crown is into `crownAt`. */
  const place = (i: number) => {
    const [angle, dx, dz] = life.lean(i);
    spots[i].decompose(pos, quat, scl);
    if (angle !== 0) {
      // Tip toward (dx, dz) about the foot of the trunk.
      lean.setFromAxisAngle(axis.set(dz, 0, -dx), angle);
      quat.premultiply(lean);
    }
    base.compose(pos, quat, scl);
    crownAt.set(0, crownH, 0).applyMatrix4(base);
  };

  const pose = (i: number, t: number) => {
    place(i);
    const burn = life.burn(i);
    const burning = life.burning(i);
    // The crown burns away to nothing, shrinking about its own middle.
    const keep = burn <= 0 ? 1 : burn >= 1 ? 0 : 1 - 0.92 * burn * burn;
    if (keep !== 1) {
      shrink.makeScale(keep, keep, keep);
      crownM.makeTranslation(0, crownH, 0).multiply(shrink);
      crownM.multiply(shrink.makeTranslation(0, -crownH, 0));
    }
    const flicker = 0.75 + 0.25 * Math.sin(t * 23 + i) * Math.sin(t * 7.3 + i * 0.7);
    for (const c of copies[i]) {
      if (c.crown && keep !== 1) out.multiplyMatrices(base, crownM).multiply(c.offset);
      else out.multiplyMatrices(base, c.offset);
      c.mesh.setMatrixAt(c.slot, out);
      touched.add(c.mesh);
      if (!c.mesh.instanceColor || burn <= 0) continue;
      if (c.crown) {
        // Glowing orange while it burns, darkening as it goes.
        if (burning) tint.copy(WHITE).lerp(FLAME_TINT, Math.min(1, burn * 8) * flicker).lerp(CHAR_TINT, burn * 0.7);
        else tint.copy(CHAR_TINT);
      } else tint.copy(WHITE).lerp(CHAR_TINT, Math.min(1, burn * 1.6));
      c.mesh.setColorAt(c.slot, tint);
      tinted.add(c.mesh);
    }
  };

  const spawnLeaves = (x: number, y: number, z: number, r: number, n: number) => {
    for (let k = 0; k < n && shed.length < SHED_MAX; k++) {
      const a = Math.random() * Math.PI * 2;
      const rad = Math.random() * r;
      const lx = x + Math.cos(a) * rad;
      const lz = z + Math.sin(a) * rad;
      shed.push({
        x: lx,
        y: y + (Math.random() - 0.5) * 1.3,
        z: lz,
        vx: Math.cos(a) * (0.4 + Math.random() * 0.9),
        vy: -(0.7 + Math.random() * 0.9),
        vz: Math.sin(a) * (0.4 + Math.random() * 0.9),
        phase: Math.random() * Math.PI * 2,
        spin: 2.2 + Math.random() * 3.4,
        life: 3.4 + Math.random() * 1.8,
        groundY: Math.max(SEA_Y + 0.08, groundHeight(lx, lz) + 0.08),
      });
    }
  };

  const spawnBlob = (x: number, y: number, z: number, smoke: boolean, size: number) => {
    if (blobs.length >= FLAME_MAX) return;
    const max = smoke ? 1.4 + Math.random() * 0.9 : 0.45 + Math.random() * 0.45;
    blobs.push({
      x,
      y,
      z,
      vx: (Math.random() - 0.5) * 0.9,
      vy: smoke ? 1.6 + Math.random() * 1.2 : 2.4 + Math.random() * 2.2,
      vz: (Math.random() - 0.5) * 0.9,
      life: max,
      max,
      size,
      smoke,
      spin: Math.random() * 6,
    });
  };

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const near = (x: number, z: number, cam: THREE.Vector3, r: number) => Math.abs(x - cam.x) < r && Math.abs(z - cam.z) < r;
  let wind = 1.4;
  /** Trees that fell or burnt out this frame: the ground round them is baked again. */
  const bakeAgain: number[] = [];
  // Animals only brush trees while the match runs: a paused or finished
  // match keeps their last speeds, and would shake the same trees forever.
  let lastTime = Number.NaN;
  const still: TreeMover[] = [];

  return {
    group,
    update(dt, t, cam, m, bake) {
      wind = 1.4 + m.weather.windVisual * 3.2;
      const running = m.time !== lastTime;
      lastTime = m.time;
      const changed = life.step(dt, running ? m.players : still);
      for (const n of life.drain()) {
        const i = n.tree;
        const s = spots[i].elements[5] || 1;
        place(i);
        if (n.kind === "rustle") {
          if (leafy && near(crownAt.x, crownAt.z, cam, 60)) spawnLeaves(crownAt.x, crownAt.y, crownAt.z, crownR * s, Math.round(n.strength * (lush ? 7 : 5)));
          continue;
        }
        if (n.kind === "fall" && leafy) spawnLeaves(crownAt.x, crownAt.y, crownAt.z, crownR * s, lush ? 18 : 12);
        if (n.kind === "land" && leafy) spawnLeaves(crownAt.x, crownAt.y + 0.6, crownAt.z, crownR * s * 1.3, lush ? 16 : 10);
        if (n.kind === "land" || n.kind === "burnt") bakeAgain.push(i);
        if (n.kind === "ignite") {
          for (let k = 0; k < 10; k++) spawnBlob(crownAt.x + (Math.random() - 0.5) * 2, crownAt.y - 1 + Math.random() * 2, crownAt.z + (Math.random() - 0.5) * 2, false, 0.8 * s);
        }
        events.push({ kind: n.kind, x: crownAt.x, y: crownAt.y, z: crownAt.z });
      }
      for (const i of changed) {
        pose(i, t);
        // Burning trees in view throw up flames and smoke from their crowns.
        if (life.burning(i) && near(crownAt.x, crownAt.z, cam, 80)) {
          const s = spots[i].elements[5] || 1;
          const left = 1 - life.burn(i);
          const rate = (14 + 10 * left) * Math.min(1.15, look.density) * dt;
          for (let k = Math.floor(rate + Math.random()); k > 0; k--) {
            const a = Math.random() * Math.PI * 2;
            const r = Math.random() * crownR * s * (0.4 + 0.6 * left);
            spawnBlob(crownAt.x + Math.cos(a) * r, crownAt.y + (Math.random() - 0.4) * 2 * s * left, crownAt.z + Math.sin(a) * r, false, (0.55 + 0.5 * left) * s);
          }
          if (Math.random() < 7 * dt) spawnBlob(crownAt.x, crownAt.y + 1.2 * s, crownAt.z, true, 0.9 * s);
        }
      }
      for (const mesh of touched) mesh.instanceMatrix.needsUpdate = true;
      for (const mesh of tinted) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      touched.clear();
      tinted.clear();
      if (bakeAgain.length) {
        // Fallen or burnt: the ground round it shows its new shadow, and its batch reaches its new place.
        const meshes = new Set<THREE.InstancedMesh>();
        for (const i of bakeAgain) {
          const x = spots[i].elements[12];
          const z = spots[i].elements[14];
          const r = 7 * (spots[i].elements[5] || 1) + 3;
          bake?.again(x - r, z - r, x + r, z + r);
          for (const c of copies[i]) meshes.add(c.mesh);
        }
        for (const mesh of meshes) mesh.computeBoundingSphere();
        bakeAgain.length = 0;
      }

      // Leaves drift down, rest a moment on the ground and fade.
      if (leafy) {
        let alive = 0;
        for (let i = 0; i < shed.length; i++) {
          const l = shed[i];
          l.life -= dt;
          if (l.life <= 0) continue;
          if (l.y > l.groundY) {
            l.y = Math.max(l.groundY, l.y + l.vy * dt);
            l.x += (l.vx + wind * 0.55 + Math.sin(t * 2.4 + l.phase) * 1.25) * dt;
            l.z += (l.vz + Math.cos(t * 1.9 + l.phase) * 0.9) * dt;
            l.vx *= Math.max(0, 1 - dt * 1.8);
            l.vz *= Math.max(0, 1 - dt * 1.8);
            q.setFromEuler(e.set(t * l.spin + l.phase, t * l.spin * 0.75, Math.sin(t * 3.1 + l.phase) * 1.1));
          } else {
            q.setFromEuler(e.set(Math.PI / 2, l.phase, 0));
          }
          const fade = l.life < 0.7 ? Math.max(0.05, l.life / 0.7) : 1;
          sc.set(fade * 1.15, fade * 1.15, fade * 1.15);
          shedMesh.setMatrixAt(alive, m4.compose(p.set(l.x, l.y, l.z), q, sc));
          if (alive !== i) shed[alive] = l;
          alive++;
        }
        shed.length = alive;
        if (shedMesh.count !== alive || alive > 0) {
          shedMesh.count = alive;
          shedMesh.instanceMatrix.needsUpdate = true;
        }
      }

      // Flames rise, flicker from yellow to red and shrink away; smoke rises slower and swells.
      let lit = 0;
      for (let i = 0; i < blobs.length; i++) {
        const b = blobs[i];
        b.life -= dt;
        if (b.life <= 0) continue;
        b.x += (b.vx + wind * (b.smoke ? 0.35 : 0.12)) * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        const u = 1 - b.life / b.max;
        const size = b.smoke ? b.size * (0.6 + u * 1.3) * Math.min(1, b.life * 2) : b.size * Math.sin(Math.PI * Math.min(1, 0.15 + u * 0.85)) * 1.1;
        q.setFromEuler(e.set(b.spin + t * 2, b.spin * 0.7 + t * 1.3, 0));
        flameMesh.setMatrixAt(lit, m4.compose(p.set(b.x, b.y, b.z), q, sc.set(size, size, size)));
        if (b.smoke) flameMesh.setColorAt(lit, tint.copy(SMOKE).lerp(SMOKE_LIGHT, u));
        else flameMesh.setColorAt(lit, FLAME_COLORS[Math.min(FLAME_COLORS.length - 1, Math.floor(u * FLAME_COLORS.length))]);
        if (lit !== i) blobs[lit] = b;
        lit++;
      }
      blobs.length = lit;
      if (flameMesh.count !== lit || lit > 0) {
        flameMesh.count = lit;
        flameMesh.instanceMatrix.needsUpdate = true;
        if (flameMesh.instanceColor) flameMesh.instanceColor.needsUpdate = true;
      }
    },
    dynamite(x, z, id) {
      life.dynamite(x, z, id);
    },
    drain() {
      return events.splice(0, events.length);
    },
    dispose() {
      leafGeo.dispose();
      leafMat.dispose();
      shedMesh.dispose();
      flameGeo.dispose();
      flameMat.dispose();
      flameMesh.dispose();
    },
  };
}

/** Side of a square patch of forest, in meters. */
const TREE_PATCH = 56;
/** Grid squares along a side of a ground tile (about a meter each on Home Isle). */
const GROUND_TILE = 48;
/** Grid squares along a side of a sea tile (8 m each): big, since only a few near the island are ever in view. */
const SEA_TILE = 20;
/** Ghost trees are only drawn this close to the camera (it sits about 10 m behind you). */
const GHOST_REACH = 26;

/**
 * Merge every plain, single mesh in `group` (not instanced, not in `keep` or
 * under it) into one mesh per material, in place.
 */
function* batchStill(group: THREE.Group, keep: Set<THREE.Object3D>, look: Scenery): Steps<THREE.Mesh[]> {
  const made: THREE.Mesh[] = [];
  group.updateMatrixWorld(true);
  const kept = (o: THREE.Object3D) => {
    for (let q: THREE.Object3D | null = o; q && q !== group; q = q.parent) if (keep.has(q)) return true;
    return false;
  };
  const byMat = new Map<string, { mat: THREE.Material; basic: boolean; cast: boolean; receive: boolean; meshes: THREE.Mesh[]; geos: THREE.BufferGeometry[] }>();
  const all: THREE.Object3D[] = [];
  group.traverse((o) => void all.push(o));
  for (const [i, o] of all.entries()) {
    if (i % 16 === 15) yield;
    const mesh = o as THREE.Mesh;
    // Only the toon props: the ground, sea, sky and batches stay as they are.
    // The opaque, untextured basic ones too: the holiday bulbs, whose shared materials twinkle as one.
    const plainBasic = mesh.material instanceof THREE.MeshBasicMaterial && !mesh.material.transparent && !mesh.material.map;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || !(mesh.material instanceof THREE.MeshToonMaterial || plainBasic)) continue;
    if (mesh.parent === group || kept(mesh)) continue;
    // A bulb joins only as it is: shown, not mirrored, and keeping its own shadow settings.
    if (plainBasic && (!visibleIn(mesh, group) || mesh.matrixWorld.determinant() < 0)) continue;
    let g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    if (g.index) g = g.toNonIndexed();
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
    const mat = mesh.material as THREE.Material;
    // Keeping their own shadow settings: what casts is what the shade is baked from (see bake.ts).
    const key = plainBasic ? `${mat.uuid}|${+mesh.castShadow}${+mesh.receiveShadow}` : `${mat.uuid}|${+mesh.castShadow}`;
    let entry = byMat.get(key);
    if (!entry) byMat.set(key, (entry = { mat, basic: plainBasic, cast: mesh.castShadow, receive: mesh.receiveShadow, meshes: [], geos: [] }));
    entry.meshes.push(mesh);
    entry.geos.push(g);
  }
  for (const { mat, basic, cast, receive, meshes, geos } of byMat.values()) {
    yield;
    const merged = mergeGeometries(geos);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    for (const m of meshes) m.parent?.remove(m);
    const one = new THREE.Mesh(merged, mat);
    one.castShadow = cast;
    one.receiveShadow = basic ? receive : look.shadows;
    group.add(one);
    made.push(one);
  }
  return made;
}

/**
 * Foot shade (see occlusion.ts) for still toon pieces: each point is as open
 * to the sky as its height over the ground (or the sea) there lets it be.
 * Worked out once. A piece's shape is copied first if it's shared, and its
 * material swapped for a copy that reads the shade (one copy a material,
 * kept in `copies`). Pieces whose material has shader hooks of its own are
 * left as they are.
 */
function footShade(meshes: Iterable<THREE.Object3D>, copies: Map<THREE.Material, THREE.Material>, owned: Array<{ dispose(): void }>): void {
  const at = new THREE.Vector3();
  const up = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  const seen = new Set<THREE.BufferGeometry>();
  for (const o of meshes) {
    const mesh = o as THREE.Mesh;
    const src = mesh.material;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || !(src instanceof THREE.MeshToonMaterial)) continue;
    if (src.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile || !mesh.geometry.attributes.normal || mesh.geometry.morphAttributes.position) continue;
    if (sharedShape(mesh.geometry) || seen.has(mesh.geometry)) {
      mesh.geometry = mesh.geometry.clone();
      owned.push(mesh.geometry);
    }
    seen.add(mesh.geometry);
    mesh.updateWorldMatrix(true, false);
    nm.getNormalMatrix(mesh.matrixWorld);
    setOpenness(mesh.geometry, (p, n) => {
      at.copy(p).applyMatrix4(mesh.matrixWorld);
      up.copy(n).applyMatrix3(nm).normalize();
      return footOpen(at.y - Math.max(groundHeight(at.x, at.z), WATER_Y), up.y);
    });
    let mat = copies.get(src);
    if (!mat) {
      mat = readsOpenness(src.clone());
      copies.set(src, mat);
      owned.push(mat);
    }
    mesh.material = mat;
  }
}

function visibleIn(o: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let q: THREE.Object3D | null = o; q && q !== root; q = q.parent) if (!q.visible) return false;
  return true;
}

/**
 * Works out the place of everything under `root` once and stops three.js
 * redoing it every frame, except for `moving` things (and what they carry),
 * which go on being placed as usual. Showing and hiding still works as before.
 */
function freezeStill(root: THREE.Object3D, moving: ReadonlySet<THREE.Object3D>): void {
  root.updateMatrixWorld(true);
  const visit = (o: THREE.Object3D) => {
    if (moving.has(o)) return;
    o.matrixAutoUpdate = false;
    for (const c of o.children) visit(c);
  };
  visit(root);
  // And three.js needn't even walk the still ones: each frame only the moving
  // things (under still parents, so their parents' places hold) are placed.
  const movers: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o === root || !moving.has(o)) return;
    for (let q = o.parent; q && q !== root; q = q.parent) if (moving.has(q)) return;
    movers.push(o);
  });
  const walkAll = root.updateMatrixWorld.bind(root);
  root.updateMatrixWorld = (force?: boolean) => {
    if (force || root.matrixWorldNeedsUpdate) return walkAll(force);
    for (const o of movers) if (o.parent) o.updateMatrixWorld(false);
  };
}

/**
 * Things that cast the sun's shadows (into the baked shade at every level,
 * and the real-time ones on High), and catch them when High has them.
 */
function shade(root: THREE.Object3D, look: Scenery): void {
  root.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    o.castShadow = true;
    o.receiveShadow = look.shadows;
  });
}

/** Soft value noise, 0 to 1, for patches of lighter and darker ground. */
function mottle(x: number, z: number): number {
  const hash = (i: number, j: number) => {
    const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const smooth = (x: number, z: number) => {
    const i = Math.floor(x);
    const j = Math.floor(z);
    const fx = x - i;
    const fz = z - j;
    const u = fx * fx * (3 - 2 * fx);
    const v = fz * fz * (3 - 2 * fz);
    const a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u;
    const b = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u;
    return a + (b - a) * v;
  };
  return smooth(x / 7, z / 7) * 0.65 + smooth(x / 2.3 + 40, z / 2.3) * 0.35;
}

/**
 * See-through trees. Every tree is drawn twice: solid, and as a ghost. A tree
 * standing between the camera and your animal hides its solid copy and shows
 * its ghost instead, faded the closer it is to the line of sight, so you can
 * always see yourself and what's ahead. Worked out per tree on the GPU from
 * where the camera and your animal are, so it costs nothing on the CPU.
 */
const SEE = { uEye: { value: new THREE.Vector3(0, 1e4, 0) }, uFocus: { value: new THREE.Vector3(0, 1e4, 0) }, uWide: { value: 0 } };
/** Trees closer than this to the line of sight fade all the way; they're solid again past SEE_OUT. */
const SEE_IN = 2.3;
const SEE_OUT = 3.8;
/** How much of a tree goes when it stands right in the way: all but a hint, so it never lies like a milky film over you. */
const SEE_FADE = 0.94;

/** The same sum as the tree shader: 1 on the line from the camera to you, 0 well clear of it; `wide` widens the lane. */
function seeAmount(at: THREE.Vector3, eye: THREE.Vector3, focus: THREE.Vector3, wide = 0): number {
  const abx = focus.x - eye.x;
  const abz = focus.z - eye.z;
  const k = ((at.x - eye.x) * abx + (at.z - eye.z) * abz) / Math.max(abx * abx + abz * abz, 0.0001);
  const c = Math.max(0, Math.min(1, k));
  const d = Math.hypot(at.x - (eye.x + abx * c), at.z - (eye.z + abz * c));
  return (1 - THREE.MathUtils.smoothstep(d, SEE_IN + wide, SEE_OUT + wide)) * THREE.MathUtils.smoothstep(k, -0.08, 0.1) * (1 - THREE.MathUtils.smoothstep(k, 0.92, 1.04));
}

const FOLIAGE = { uTime: { value: 0 }, uWind: { value: 1 } };

function seeThrough(base: THREE.Material, ghost: boolean, sway = false, widePad = 0): THREE.Material {
  const mat = base.clone();
  const seeIn = (SEE_IN + widePad).toFixed(2);
  const seeOut = (SEE_OUT + widePad).toFixed(2);
  const kEnd0 = widePad > 0 ? "0.95" : "0.92";
  const kEnd1 = widePad > 0 ? "1.12" : "1.04";
  const fadeAmt = SEE_FADE.toFixed(2);
  // The ghost fades by leaving pixels out (see dither.ts), so it is drawn
  // with the solid scene and writes depth: no blending, no sorting.
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uEye = SEE.uEye;
    shader.uniforms.uFocus = SEE.uFocus;
    shader.uniforms.uSeeWide = SEE.uWide;
    shader.uniforms.uFoliageTime = FOLIAGE.uTime;
    shader.uniforms.uFoliageWind = FOLIAGE.uWind;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\nuniform vec3 uEye;\nuniform vec3 uFocus;\nuniform float uSeeWide;\nuniform float uFoliageTime;\nuniform float uFoliageWind;\nvarying float vSee;\n${LENS_GLSL}`,
      )
      .replace(
        "#include <begin_vertex>",
        sway
          ? `#include <begin_vertex>
          {
            vec3 at = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            float lift = max(0.0, position.y + 0.6);
            float gust = sin(uFoliageTime * 2.1 + at.x * 0.24 + at.z * 0.19) + 0.45 * sin(uFoliageTime * 3.7 + at.z * 0.45);
            transformed.x += gust * 0.11 * uFoliageWind * lift;
            transformed.z += cos(uFoliageTime * 1.7 + at.x * 0.3) * 0.07 * uFoliageWind * lift;
          }`
          : "#include <begin_vertex>",
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        {
          // Where this tree stands, and how close it is to the line from the camera to you.
          vec3 at = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec2 ab = uFocus.xz - uEye.xz;
          float k = dot(at.xz - uEye.xz, ab) / max(dot(ab, ab), 0.0001);
          float d = distance(at.xz, uEye.xz + ab * clamp(k, 0.0, 1.0));
          vSee = ${fadeAmt} * (1.0 - smoothstep(${seeIn} + uSeeWide, ${seeOut} + uSeeWide, d)) * smoothstep(-0.08, 0.1, k) * (1.0 - smoothstep(${kEnd0}, ${kEnd1}, k));
          // A tree the camera swings right past fades all the way out, so its crown never fills the view (see lensFade).
          float s = length((modelMatrix * instanceMatrix)[0].xyz);
          vSee = max(vSee, lensFade(lensGap(uEye, at, 1.4 * s, 4.6 * s, 2.2 * s), s));
          // Each copy skips the trees the other one draws.
          if (${ghost ? "vSee < 0.01" : "vSee >= 0.01"}) gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying float vSee;\n${ghost ? DITHER_GLSL : ""}`)
      .replace(
        "#include <color_fragment>",
        ghost ? `#include <color_fragment>\nif (ditherOut(gl_FragCoord.xy, 1.0 - vSee)) discard;` : "#include <color_fragment>",
      );
  };
  mat.customProgramCacheKey = () => `${ghost ? "see-ghost" : "see-solid"}${sway ? "-sway" : ""}${widePad > 0 ? "-wide" : ""}`;
  // Every toon tree part carries its own shade (see treeParts).
  return base instanceof THREE.MeshToonMaterial ? leafLit(readsOpenness(mat)) : mat;
}

/** Worlds green/lush enough for dynamic bending grass tufts on High. */
const GRASSY = new Set(["home", "reef", "bluffs", "lagoon", "storm", "timberlands", "harbor"]);
/** Grass beyond this far from the camera isn't drawn (the fog has it by then). */
const GRASS_RANGE = 60;
const GRASS_CHUNK = 24;
const GRASS_ACTORS = 8;

interface Grass {
  group: THREE.Group;
  update(t: number, m: Match, cam?: THREE.Vector3): void;
  /** Shade the tufts with the island's baked shade, once it's made. */
  useBake(bake: Bake): void;
  dispose(): void;
}

/**
 * High graphics: tufts of grass that sway in the breeze AND bend away as
 * animals run through them, in chunks so far ones can be skipped.
 */
function* buildGrass(match: Match, rng: () => number, P: WorldPalette, def: WorldDef, trails: readonly Trail[] = []): Steps<Grass> {
  const group = new THREE.Group();
  // A tuft: nine tapered blades rising from a clump, of different heights and leans, dark at the root and
  // catching the sun at the tip, some tips a sunnier yellow-green and some a deeper green.
  const positions: number[] = [];
  const colors: number[] = [];
  const root = new THREE.Color(P.grassHigh).multiplyScalar(0.55);
  const tip = new THREE.Color(P.grassLow).lerp(new THREE.Color("#ffffff"), 0.2);
  const sunny = tip.clone().multiply(new THREE.Color(1.1, 1.06, 0.78));
  const deep = tip.clone().multiplyScalar(0.84);
  const blades = 9;
  for (let b = 0; b < blades; b++) {
    const f = (Math.sin(b * 91.7 + 3.1) * 43758.5453) % 1;
    const g = Math.abs(f);
    const a = (b / blades) * Math.PI * 2 + g * 0.8;
    const ox = Math.cos(a);
    const oz = Math.sin(a);
    const r0 = 0.02 + 0.06 * g;
    const tall = b === 0 ? 1 : 0.55 + 0.42 * Math.abs((g * 7.13) % 1);
    const lean = (0.06 + 0.16 * Math.abs((g * 3.7) % 1)) * tall;
    const w = 0.034 + 0.018 * Math.abs((g * 5.3) % 1);
    // Each blade stands across its own outward lean, so the clump reads from every side.
    const px = -oz * w;
    const pz = ox * w;
    positions.push(ox * r0 - px, 0, oz * r0 - pz, ox * r0 + px, 0, oz * r0 + pz, ox * (r0 + lean), tall, oz * (r0 + lean));
    const t = b % 3 === 0 ? sunny : b % 3 === 1 ? tip : deep;
    colors.push(root.r, root.g, root.b, root.r, root.g, root.b, t.r, t.g, t.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  // Normals straight up, so the blades shade like the lawn they grow from.
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(new Array(positions.length / 3).fill([0, 1, 0]).flat(), 3));
  const time = { value: 0 };
  const wind = { value: 1 };
  // Each: where an animal is (xyz), and w how hard a helicopter's rotor blasts the ground under it (0 for the rest).
  const actors = { value: Array.from({ length: GRASS_ACTORS }, () => new THREE.Vector4(1e5, 0, 1e5, 0)) };
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP, side: THREE.DoubleSide });
  // The island's baked shade (see bake.ts), once it's made: tufts under a tree or a hill darken with the ground.
  const shadeTex: { value: THREE.Texture | null } = { value: null };
  const shadeRect = { value: new THREE.Vector4(0, 0, 0, 0) };
  mat.defines = { ...(mat.defines ?? {}), FC_SHADE: "" };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.uniforms.uWind = wind;
    shader.uniforms.uActors = actors;
    shader.uniforms.uFcBake = shadeTex;
    shader.uniforms.uFcBakeRect = shadeRect;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vFcGrassShade;")
      .replace(
        "#include <lights_fragment_begin>",
        `#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	fcShadowFar = vFcGrassShade.x;
#else
	fcSun = vFcGrassShade.x;
#endif
	fcAO = vFcGrassShade.y;
#include <lights_fragment_begin>`,
      );
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\nuniform float uTime;\nuniform float uWind;\nuniform vec4 uActors[${GRASS_ACTORS}];\nuniform sampler2D uFcBake;\nuniform vec4 uFcBakeRect;\nvarying vec2 vFcGrassShade;`,
      )
      .replace(
        "#include <color_vertex>",
        `#include <color_vertex>
        {
          // The shade where the tuft stands; a tuft is lit as one, and its tips a little more open to the sky.
          vec2 root = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xz;
          vFcGrassShade = uFcBakeRect.z > 0.0 ? texture2D( uFcBake, ( root - uFcBakeRect.xy ) * uFcBakeRect.zw ).rg : vec2( 1.0 );
          vFcGrassShade.y = mix( vFcGrassShade.y, 1.0, 0.35 * position.y );
        }`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        {
          vec4 at = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float gust = sin(uTime * 1.9 + at.x * 0.35 + at.z * 0.22) + 0.5 * sin(uTime * 3.1 + at.z * 0.6);
          transformed.x += gust * 0.16 * uWind * position.y;
          transformed.z += cos(uTime * 1.5 + at.x * 0.3) * 0.07 * uWind * position.y;
          for (int i = 0; i < ${GRASS_ACTORS}; i++) {
            vec2 delta = at.xz - uActors[i].xz;
            float dist = length(delta);
            float wash = uActors[i].w;
            if (wash > 0.0) {
              // A helicopter's downwash: the grass under it is blown flat outward from the spot below the rotor, in a
              // circle that's wider and flatter the lower it flies, and thrashes in the blast as the gusts roll out.
              float reach = 1.2 + 5.0 * wash * wash;
              if (dist < reach) {
                float k = 1.0 - dist / reach;
                float blow = k * sqrt(k) * min(wash, 1.25) * position.y;
                float thrash = 1.0 + 0.35 * sin(uTime * 26.0 + dist * 5.0 + at.x * 3.1) * sin(uTime * 11.0 - dist * 2.3);
                vec2 dir = dist > 0.001 ? delta / dist : vec2(0.0, 1.0);
                // Right under it the blades are pressed straight down rather than out.
                float under = 1.0 - smoothstep(0.0, 0.9, dist);
                transformed.xz += dir * blow * 1.05 * thrash * (1.0 - under * 0.7);
                transformed.y -= blow * (0.45 + 0.35 * under);
              }
            } else if (dist < 2.6 && dist > 0.001) {
              float push = (1.0 - dist / 2.6);
              push = push * push * 0.95 * position.y;
              vec2 dir = delta / dist;
              transformed.x += dir.x * push;
              transformed.z += dir.y * push;
              transformed.y -= push * 0.38;
            }
          }
        }`,
      );
  };
  mat.customProgramCacheKey = () => "grass-bend";

  const area = WORLD_HALF_X * WORLD_HALF_Z * 4;
  // About one tuft every 0.46 square meters on Home Isle, thinner on the giant maps.
  const spacing = Math.max(0.68, Math.sqrt(area / 110000));
  const chunks = new Map<string, { at: THREE.Matrix4[]; tints: number[] }>();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const clear = (x: number, z: number) =>
    !onBridge(x, z) &&
    !(def.road && roadStrength(x, z) > 0.35) &&
    trailGap(trails, x, z) > 0.1 &&
    !match.bases.some((b) => Math.hypot(b.x - x, b.z - z) < match.baseRadius + 1.5) &&
    !match.stations.some((st) => Math.hypot(st.x - x, st.z - z) < 3.2);
  for (let x = -WORLD_HALF_X; x < WORLD_HALF_X; x += spacing) {
    yield;
    for (let z = -WORLD_HALF_Z; z < WORLD_HALF_Z; z += spacing) {
      const px = x + (rng() - 0.5) * spacing;
      const pz = z + (rng() - 0.5) * spacing;
      const h = groundHeight(px, pz);
      if (h < (def.tide ? def.tide.high + 0.4 : 1.0)) continue;
      const climbX = groundHeight(px + 0.6, pz) - h;
      const climbZ = groundHeight(px, pz + 0.6) - h;
      if (Math.abs(climbX) + Math.abs(climbZ) > 0.75 || !clear(px, pz)) continue;
      const s = 0.32 + rng() * 0.36;
      q.setFromAxisAngle(up, rng() * Math.PI * 2);
      const key = `${Math.floor(px / GRASS_CHUNK)},${Math.floor(pz / GRASS_CHUNK)}`;
      let list = chunks.get(key);
      if (!list) chunks.set(key, (list = { at: [], tints: [] }));
      list.at.push(new THREE.Matrix4().compose(new THREE.Vector3(px, h - 0.04, pz), q, new THREE.Vector3(s * 1.4, s, s * 1.4)));
      // As sunlit as the ground it grows from, crest or hollow.
      tuftTint(landLight(px, pz, climbX / 0.6, climbZ / 0.6), list.tints);
    }
  }
  const batches: Array<{ mesh: THREE.InstancedMesh; x: number; z: number }> = [];
  for (const [key, list] of chunks) {
    const [cx, cz] = key.split(",").map(Number);
    const mesh = new THREE.InstancedMesh(geo, mat, list.at.length);
    list.at.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Uint8Array(list.tints), 3, true);
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    group.add(mesh);
    yield;
    batches.push({ mesh, x: (cx + 0.5) * GRASS_CHUNK, z: (cz + 0.5) * GRASS_CHUNK });
  }
  const near: Array<{ x: number; y: number; z: number; w: number; d: number }> = [];
  return {
    group,
    useBake(bake) {
      shadeTex.value = bake.texture;
      shadeRect.value.copy(bake.rect);
    },
    update(t, m, cam) {
      time.value = t;
      wind.value = 0.8 + m.weather.windVisual * 1.2;
      if (cam) {
        near.length = 0;
        for (const p of m.players) {
          if (p.out > 0) continue;
          const d = Math.hypot(p.x - cam.x, p.z - cam.z);
          // A helicopter blasts the grass from up to 10 m up (harder the lower, an idling one on the ground barely).
          const w = isHeli(p.def) ? Math.max(1e-4, Math.min(1.25, (10 - p.alt) / (10 - 2.2)) * (p.onSurface ? 0.3 : 1)) : 0;
          // Its wide circle of grass counts for more than one animal's few tufts, so it's among the first picked.
          if (d < GRASS_RANGE + 8) near.push({ x: p.x, y: p.y, z: p.z, w, d: p.id === 0 ? -1 : w > 0 ? d * 0.5 : d });
        }
        near.sort((a, b) => a.d - b.d);
        for (let i = 0; i < GRASS_ACTORS; i++) {
          const a = near[i];
          if (a) actors.value[i].set(a.x, a.y, a.z, a.w);
          else actors.value[i].set(1e5, 0, 1e5, 0);
        }
        const reach = GRASS_RANGE + GRASS_CHUNK * 0.71;
        for (const b of batches) b.mesh.visible = Math.hypot(b.x - cam.x, b.z - cam.z) < reach;
      }
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

interface RichLiquid {
  material: THREE.MeshStandardMaterial | THREE.MeshToonMaterial;
  update(t: number): void;
  dispose(): void;
}

/**
 * High graphics: water that ripples and mirrors the sky, with the sun
 * glinting off it (the sea's shader in sea.ts draws the waves).
 */
function richLiquid(P: WorldPalette, renderer?: THREE.WebGLRenderer): RichLiquid {
  // The sky, baked once into a reflection map.
  let env: THREE.WebGLRenderTarget | null = null;
  if (renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const skyScene = new THREE.Scene();
    const dome = buildSkyDome(P);
    skyScene.add(dome);
    env = pmrem.fromScene(skyScene, 0.02, 1, 1000);
    pmrem.dispose();
    // Only drawn for the bake: freed now, or each island built at High kept a sky on the graphics chip.
    dome.geometry.dispose();
    (dome.material as THREE.Material).dispose();
  }
  // The waves, the sky in them and the sun's glint are drawn by the sea's own shader (see sea.ts).
  const material = new THREE.MeshStandardMaterial({
    color: P.waterShallow,
    roughness: 0.1,
    metalness: 0,
    envMap: env?.texture ?? null,
    envMapIntensity: 1,
    transparent: true,
  });
  return {
    material,
    update() {
      // The waves move in the sea's shader.
    },
    dispose() {
      env?.dispose();
      material.dispose();
    },
  };
}
