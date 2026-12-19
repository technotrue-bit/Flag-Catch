/**
 * 3D Cow-Piloted Stryker Juggernaut Boss vehicle rig.
 *
 * Key design guarantees:
 * - Grounded bottom-center pivot (y = 0 sits flush under all 8 tires).
 * - Recessed armored cab with transparent bulletproof canopy glass so the
 *   Holstein dairy cow pilot is clearly visible ONLY inside the Stryker.
 * - 4 articulating hydraulic outriggers (outriggerK: 0..1).
 * - Roof bay hatch doors + elevating rotating triple missile pod (launcherK: 0..1)
 *   with live sweeping radar & up to 3 color-ramping target lock-on beams.
 * - Independent close-range coaxial machine gun RWS turret with recoil & flash.
 */
import * as THREE from "three";
import { RAMP, bevelBox, toon } from "./models";
import { type Match, type StrykerState, tune } from "./sim";

export interface StrykerRig {
  root: THREE.Group;
  body: THREE.Group;
  wheels: THREE.Mesh[];
  frontWheelPivots: THREE.Group[];
  cowHead: THREE.Group;
  steeringWheel: THREE.Group;
  outriggers: Array<{ pivot: THREE.Group; piston: THREE.Group; side: number; front: number }>;
  hatchLeft: THREE.Group;
  hatchRight: THREE.Group;
  launcherLift: THREE.Group;
  launcherTurret: THREE.Group;
  radarDish: THREE.Group;
  missileTips: THREE.Mesh[];
  scanSweep: THREE.Mesh;
  lockBeams: THREE.Mesh[];
  mgTurret: THREE.Group;
  mgPitchPivot: THREE.Group;
  mgBarrel: THREE.Group;
  mgFlash: THREE.Mesh;
  flipRing: THREE.Mesh;
  teamMats: THREE.MeshToonMaterial[];
  lightMats: THREE.MeshToonMaterial[];
  hitFlashMats: THREE.MeshToonMaterial[];
  wheelSpin: number;
  mgRecoil: number;
  mgFlashT: number;
  currentColor: string;
  currentLight: string;
  dispose(): void;
}

const _tmpStart = new THREE.Vector3();
const _tmpEnd = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpMid = new THREE.Vector3();
const _tmpUp = new THREE.Vector3(0, 1, 0);
const _tmpQuat = new THREE.Quaternion();
const _tmpColor = new THREE.Color();
const _tmpAmber = new THREE.Color("#f59e0b");
const _tmpCrimson = new THREE.Color("#ef4444");

function makeToon(color: string): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color, gradientMap: RAMP });
}

function makeHullGeometry(): THREE.ExtrudeGeometry {
  // Side profile of an 8x8 Stryker armored carrier (X = length along Z after rotation, Y = height).
  const shape = new THREE.Shape();
  shape.moveTo(-2.75, 0.55); // rear bottom bevel
  shape.lineTo(2.45, 0.55); // belly
  shape.lineTo(3.15, 1.05); // sloped lower front glacis
  shape.lineTo(2.65, 1.62); // sloped upper nose hood (stops below cockpit glass!)
  shape.lineTo(1.75, 1.68); // cockpit cowl lip
  shape.lineTo(1.45, 2.28); // recessed cab top rail behind windshield
  shape.lineTo(-2.65, 2.28); // armored roof deck
  shape.lineTo(-3.05, 1.72); // rear upper slope
  shape.lineTo(-2.95, 0.85); // rear armored hatch
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 2.32,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.08,
    bevelThickness: 0.08,
  });
  // Center width along X, align length along +Z (forward).
  geo.translate(0, 0, -1.16);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function buildStrykerRig(teamColor: string, teamLight: string): StrykerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  // Dedicated materials so team flipping & hit flashes update cleanly without touching shared toon cache.
  const armorMat = trackMat(makeToon("#5a6470")); // tactical slate olive-steel
  const armorDarkMat = trackMat(makeToon("#374151"));
  const trimMat = trackMat(makeToon(teamColor));
  const lightAccentMat = trackMat(makeToon(teamLight));
  const hazardMat = trackMat(makeToon("#f59e0b"));
  const chromeMat = trackMat(makeToon("#cbd5e1"));
  const tireMat = trackMat(makeToon("#1f242c"));
  const cabInteriorMat = trackMat(makeToon("#1e293b"));

  const teamMats = [trimMat];
  const lightMats = [lightAccentMat];
  const hitFlashMats = [armorMat, trimMat];

  // --- 1. Sloped Armored Stryker Hull ---
  const hullGeo = trackGeo(makeHullGeometry());
  const hull = new THREE.Mesh(hullGeo, armorMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  body.add(hull);

  // Armored side skirts with team color racing/unit stripes
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(bevelBox(0.18, 0.72, 5.25), armorDarkMat);
    skirt.position.set(side * 1.24, 1.32, -0.05);
    skirt.castShadow = true;
    body.add(skirt);

    const stripe = new THREE.Mesh(bevelBox(0.06, 0.24, 4.9), trimMat);
    stripe.position.set(side * 1.34, 1.56, -0.1);
    body.add(stripe);

    const accent = new THREE.Mesh(bevelBox(0.06, 0.08, 4.7), lightAccentMat);
    accent.position.set(side * 1.35, 1.37, -0.1);
    body.add(accent);

    // Side armored vision ports & reactive armor blocks
    for (let i = 0; i < 4; i++) {
      const era = new THREE.Mesh(bevelBox(0.1, 0.34, 0.72), armorMat);
      era.position.set(side * 1.3, 1.94, -2.05 + i * 0.96);
      body.add(era);
    }

    // Headlights on sloped front glacis
    const lamp = new THREE.Mesh(bevelBox(0.32, 0.16, 0.12), toon("#fef08a"));
    lamp.position.set(side * 0.82, 1.36, 2.94);
    lamp.rotation.x = -0.35;
    body.add(lamp);

    // Exhaust muffler on rear flanks
    const pipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 1.15, 8)), armorDarkMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(side * 1.18, 2.02, -2.42);
    body.add(pipe);
  }

  // Front armored bumper & bullbar + team emblem plate
  const bumper = new THREE.Mesh(bevelBox(2.45, 0.28, 0.32), armorDarkMat);
  bumper.position.set(0, 0.92, 3.12);
  body.add(bumper);

  const frontChevron = new THREE.Mesh(bevelBox(1.15, 0.22, 0.08), trimMat);
  frontChevron.position.set(0, 1.36, 2.86);
  frontChevron.rotation.x = -0.68;
  body.add(frontChevron);

  // Rear troop door hatch + team beacon whip antenna
  const rearDoor = new THREE.Mesh(bevelBox(1.5, 1.12, 0.16), armorDarkMat);
  rearDoor.position.set(0, 1.38, -2.96);
  rearDoor.rotation.x = 0.14;
  body.add(rearDoor);

  const flagPole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.05, 1.85, 6)), chromeMat);
  flagPole.position.set(-1.05, 3.15, -2.45);
  body.add(flagPole);

  const pennant = new THREE.Mesh(bevelBox(0.06, 0.52, 0.95), trimMat);
  pennant.position.set(-1.05, 3.76, -2.92);
  body.add(pennant);

  // --- 2. Recessed Armored Cockpit + Cow Pilot INSIDE the Stryker ---
  // Everything for the cow sits inside this recessed armored cabin behind transparent bulletproof glass,
  // so you can ONLY see the cow inside the Stryker!
  const cabGroup = new THREE.Group();
  cabGroup.position.set(0, 1.66, 1.52);
  body.add(cabGroup);

  // Recessed interior floor, backrest wall, and instrument dashboard
  const cabFloor = new THREE.Mesh(bevelBox(1.62, 0.14, 1.42), cabInteriorMat);
  cabFloor.position.set(0, -0.02, 0.06);
  cabGroup.add(cabFloor);

  const cabBackWall = new THREE.Mesh(bevelBox(1.68, 1.02, 0.18), armorDarkMat);
  cabBackWall.position.set(0, 0.48, -0.62);
  cabGroup.add(cabBackWall);

  // Glowing tactical console inside the cab (illuminates the cow's face subtly)
  const dash = new THREE.Mesh(bevelBox(1.48, 0.3, 0.34), armorDarkMat);
  dash.position.set(0, 0.18, 0.58);
  dash.rotation.x = -0.25;
  cabGroup.add(dash);

  const screenMat = trackMat(new THREE.MeshBasicMaterial({ color: "#38bdf8" }));
  const dashScreen = new THREE.Mesh(bevelBox(0.54, 0.16, 0.04), screenMat);
  dashScreen.position.set(0.32, 0.29, 0.44);
  dashScreen.rotation.x = -0.35;
  cabGroup.add(dashScreen);

  // Steering column & yoke wheel
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0, 0.32, 0.4);
  steeringWheel.rotation.x = -0.45;
  const wheelRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.18, 0.032, 8, 16)), armorDarkMat);
  const wheelSpoke = new THREE.Mesh(bevelBox(0.32, 0.04, 0.04), chromeMat);
  steeringWheel.add(wheelRing, wheelSpoke);
  cabGroup.add(steeringWheel);

  // --- Sculpted Holstein Dairy Cow Pilot (Seated INSIDE the cab) ---
  const cowWhite = toon("#f8fafc");
  const cowBlack = toon("#1e293b");
  const cowPink = toon("#f9a8d4");
  const cowHorn = toon("#fde68a");

  const cowGroup = new THREE.Group();
  cowGroup.position.set(0, 0.08, -0.08);
  cabGroup.add(cowGroup);

  // Cow seated torso
  const cowTorso = new THREE.Mesh(bevelBox(0.62, 0.5, 0.5), cowWhite);
  cowTorso.position.set(0, 0.25, -0.02);
  cowGroup.add(cowTorso);

  // Bold Holstein black patches on torso
  const spot1 = new THREE.Mesh(bevelBox(0.24, 0.24, 0.24), cowBlack);
  spot1.position.set(-0.22, 0.32, 0.06);
  const spot2 = new THREE.Mesh(bevelBox(0.22, 0.2, 0.26), cowBlack);
  spot2.position.set(0.22, 0.2, -0.04);
  cowGroup.add(spot1, spot2);

  // Pilot bandana/collar in team color
  const bandana = new THREE.Mesh(bevelBox(0.46, 0.11, 0.44), trimMat);
  bandana.position.set(0, 0.49, 0.05);
  cowGroup.add(bandana);

  // Cow front arms + little hooves resting on the steering wheel
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(bevelBox(0.14, 0.14, 0.38), cowWhite);
    arm.position.set(side * 0.22, 0.34, 0.26);
    arm.rotation.x = 0.2;
    const hoof = new THREE.Mesh(bevelBox(0.13, 0.13, 0.12), cowBlack);
    hoof.position.set(side * 0.19, 0.3, 0.45);
    cowGroup.add(arm, hoof);
  }

  // Cow expressive head (rotates gently when driving/scanning)
  const cowHead = new THREE.Group();
  cowHead.position.set(0, 0.68, 0.1);
  cowGroup.add(cowHead);

  const cranium = new THREE.Mesh(bevelBox(0.46, 0.42, 0.44), cowWhite);
  cowHead.add(cranium);

  // Distinct black eye-patch on right side of face
  const facePatch = new THREE.Mesh(bevelBox(0.22, 0.24, 0.22), cowBlack);
  facePatch.position.set(0.14, 0.06, 0.13);
  cowHead.add(facePatch);

  // Big pink cow snout with nostrils
  const snout = new THREE.Mesh(bevelBox(0.44, 0.24, 0.24), cowPink);
  snout.position.set(0, -0.08, 0.28);
  cowHead.add(snout);

  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(bevelBox(0.06, 0.05, 0.05), cowBlack);
    nostril.position.set(side * 0.11, -0.06, 0.39);
    cowHead.add(nostril);

    // Expressive eyes
    const eyeWhite = new THREE.Mesh(bevelBox(0.1, 0.11, 0.05), cowWhite);
    eyeWhite.position.set(side * 0.13, 0.07, 0.22);
    const pupil = new THREE.Mesh(bevelBox(0.055, 0.065, 0.055), cowBlack);
    pupil.position.set(side * 0.13, 0.07, 0.24);
    cowHead.add(eyeWhite, pupil);

    // Flopped cow ears
    const ear = new THREE.Mesh(bevelBox(0.22, 0.1, 0.12), side < 0 ? cowBlack : cowWhite);
    ear.position.set(side * 0.32, 0.11, -0.02);
    ear.rotation.z = side * -0.22;
    cowHead.add(ear);

    // Curved ivory horns (stay strictly below the armored canopy roof!)
    const horn = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.05, 0.18, 7)), cowHorn);
    horn.position.set(side * 0.17, 0.27, 0.02);
    horn.rotation.z = side * -0.35;
    cowHead.add(horn);
  }

  // --- Armored Canopy Rollcage & Transparent Armored Glass Enclosure ---
  // Armored roof plate directly over the cow's head so the cow is fully enclosed inside the Stryker.
  const cabRoof = new THREE.Mesh(bevelBox(1.82, 0.16, 1.38), armorMat);
  cabRoof.position.set(0, 1.12, -0.04);
  cabRoof.castShadow = true;
  cabGroup.add(cabRoof);

  const cabRoofStripe = new THREE.Mesh(bevelBox(1.2, 0.06, 1.1), trimMat);
  cabRoofStripe.position.set(0, 1.21, -0.04);
  cabGroup.add(cabRoofStripe);

  // Thick sloped armored A-pillars & B-pillars framing the glass viewport
  for (const side of [-1, 1]) {
    const aPillar = new THREE.Mesh(bevelBox(0.14, 1.08, 0.14), armorDarkMat);
    aPillar.position.set(side * 0.84, 0.56, 0.66);
    aPillar.rotation.x = -0.28;
    cabGroup.add(aPillar);

    const bPillar = new THREE.Mesh(bevelBox(0.14, 1.06, 0.16), armorDarkMat);
    bPillar.position.set(side * 0.84, 0.56, -0.58);
    cabGroup.add(bPillar);

    const sill = new THREE.Mesh(bevelBox(0.16, 0.22, 1.46), armorMat);
    sill.position.set(side * 0.84, 0.08, 0.06);
    cabGroup.add(sill);
  }

  // Transparent bulletproof cockpit glass (front windshield + left/right side armored windows)
  const glassMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: "#bae6fd",
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const frontGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.56, 1.04)), glassMat);
  frontGlass.position.set(0, 0.58, 0.67);
  frontGlass.rotation.x = -0.28;
  frontGlass.renderOrder = 4;
  cabGroup.add(frontGlass);

  for (const side of [-1, 1]) {
    const sideGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.16, 0.92)), glassMat);
    sideGlass.position.set(side * 0.84, 0.6, 0.04);
    sideGlass.rotation.y = (side * Math.PI) / 2;
    sideGlass.renderOrder = 4;
    cabGroup.add(sideGlass);
  }

  // Subtle white reflection glint strips across the front glass so it reads immediately as armored glass
  const glintMat = trackMat(
    new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.26, depthWrite: false }),
  );
  const glint = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.16, 0.88)), glintMat);
  glint.position.set(-0.46, 0.58, 0.69);
  glint.rotation.set(-0.28, 0, -0.28);
  glint.renderOrder = 5;
  cabGroup.add(glint);

  // --- 3. 8 Chunky Tactical Wheels (4 axles x 2 sides; front 4 steer) ---
  const tireGeo = trackGeo(new THREE.CylinderGeometry(0.62, 0.62, 0.44, 14));
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.47, 10));
  rimGeo.rotateZ(Math.PI / 2);
  const lugGeo = trackGeo(new THREE.BoxGeometry(0.49, 0.14, 0.14));

  const wheels: THREE.Mesh[] = [];
  const frontWheelPivots: THREE.Group[] = [];
  const axleZs = [2.1, 0.72, -0.68, -2.06];
  for (let ai = 0; ai < axleZs.length; ai++) {
    const az = axleZs[ai];
    for (const side of [-1, 1]) {
      const steerPivot = new THREE.Group();
      steerPivot.position.set(side * 1.38, 0.62, az);
      root.add(steerPivot);
      if (ai < 2) frontWheelPivots.push(steerPivot);

      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, armorDarkMat);
      const lug = new THREE.Mesh(lugGeo, lightAccentMat);
      tire.add(rim, lug);
      steerPivot.add(tire);
      wheels.push(tire);
    }
  }

  // --- 4. Four Articulating Hydraulic Outriggers (deploy when enemies spotted!) ---
  const outriggers: StrykerRig["outriggers"] = [];
  const outriggerCorners: Array<[number, number, number]> = [
    [-1, 1, 1.48],
    [1, 1, 1.48],
    [-1, -1, -1.52],
    [1, -1, -1.52],
  ];
  for (const [side, front, oz] of outriggerCorners) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 1.28, 1.15, oz);
    body.add(pivot);

    // Upper swing arm with hazard paint band
    const arm = new THREE.Mesh(bevelBox(1.18, 0.28, 0.3), armorDarkMat);
    arm.position.set(side * 0.56, 0, 0);
    const hazard = new THREE.Mesh(bevelBox(0.32, 0.3, 0.32), hazardMat);
    hazard.position.set(side * 0.94, 0, 0);
    pivot.add(arm, hazard);

    // Vertical hydraulic jack + wide steel footpad
    const piston = new THREE.Group();
    piston.position.set(side * 1.08, -0.1, 0);
    const rod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.1, 0.1, 1.18, 8)), chromeMat);
    rod.position.set(0, -0.52, 0);
    const footPad = new THREE.Mesh(bevelBox(0.74, 0.16, 0.74), armorDarkMat);
    footPad.position.set(0, -1.08, 0);
    const footTrim = new THREE.Mesh(bevelBox(0.56, 0.06, 0.56), hazardMat);
    footTrim.position.set(0, -0.99, 0);
    piston.add(rod, footPad, footTrim);
    pivot.add(piston);

    outriggers.push({ pivot, piston, side, front });
  }

  // --- 5. Dorsal Roof Bay + Elevating Triple Missile Launcher & Scanner ---
  const bayCenterZ = -1.05;
  const hatchLeft = new THREE.Group();
  hatchLeft.position.set(-0.92, 2.34, bayCenterZ);
  const hlDoor = new THREE.Mesh(bevelBox(0.88, 0.1, 1.72), armorMat);
  hlDoor.position.set(0.44, 0, 0);
  hatchLeft.add(hlDoor);
  body.add(hatchLeft);

  const hatchRight = new THREE.Group();
  hatchRight.position.set(0.92, 2.34, bayCenterZ);
  const hrDoor = new THREE.Mesh(bevelBox(0.88, 0.1, 1.72), armorMat);
  hrDoor.position.set(-0.44, 0, 0);
  hatchRight.add(hrDoor);
  body.add(hatchRight);

  const launcherLift = new THREE.Group();
  launcherLift.position.set(0, 1.72, bayCenterZ);
  body.add(launcherLift);

  const liftColumn = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.38, 1.15, 10)), armorDarkMat);
  liftColumn.position.set(0, 0.42, 0);
  launcherLift.add(liftColumn);

  const launcherTurret = new THREE.Group();
  launcherTurret.position.set(0, 1.05, 0);
  launcherLift.add(launcherTurret);

  // Armored triple missile box pod angled slightly skyward
  const podHousing = new THREE.Mesh(bevelBox(1.88, 0.74, 1.48), armorMat);
  podHousing.rotation.x = -0.34;
  podHousing.castShadow = true;
  launcherTurret.add(podHousing);

  const podTrim = new THREE.Mesh(bevelBox(1.94, 0.22, 1.18), trimMat);
  podTrim.position.set(0, 0.18, 0);
  podTrim.rotation.x = -0.34;
  launcherTurret.add(podTrim);

  const missileTips: THREE.Mesh[] = [];
  const tubeGeo = trackGeo(new THREE.CylinderGeometry(0.19, 0.19, 1.56, 10));
  tubeGeo.rotateX(Math.PI / 2);
  const noseGeo = trackGeo(new THREE.ConeGeometry(0.14, 0.34, 8));
  noseGeo.rotateX(Math.PI / 2);
  const warheadMat = trackMat(makeToon("#ef4444"));

  for (let i = 0; i < 3; i++) {
    const ox = (i - 1) * 0.56;
    const tube = new THREE.Mesh(tubeGeo, armorDarkMat);
    tube.position.set(ox, 0.02, 0.04);
    tube.rotation.x = -0.34;
    launcherTurret.add(tube);

    const tip = new THREE.Mesh(noseGeo, warheadMat);
    tip.position.set(ox, 0.26, 0.78);
    tip.rotation.x = -0.34;
    launcherTurret.add(tip);
    missileTips.push(tip);
  }

  // Spinning dorsal radar dish & optic eye on top of the missile pod
  const radarDish = new THREE.Group();
  radarDish.position.set(0, 0.62, -0.2);
  const dishBar = new THREE.Mesh(bevelBox(1.22, 0.22, 0.16), chromeMat);
  const dishEye = new THREE.Mesh(bevelBox(0.28, 0.18, 0.24), hazardMat);
  dishEye.position.set(0, 0, 0.1);
  radarDish.add(dishBar, dishEye);
  launcherTurret.add(radarDish);

  // Sweeping amber radar cone when scanning without locks
  const sweepGeo = trackGeo(new THREE.ConeGeometry(4.2, 22, 12, 1, true));
  sweepGeo.translate(0, -11, 0);
  sweepGeo.rotateX(-Math.PI / 2);
  const sweepMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: "#f59e0b",
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const scanSweep = new THREE.Mesh(sweepGeo, sweepMat);
  scanSweep.position.set(0, 0.58, 0.15);
  scanSweep.visible = false;
  scanSweep.renderOrder = 3;
  launcherTurret.add(scanSweep);

  // 3 Live world-space laser lock-on beams (root children oriented directly to locked enemy targets!)
  const beamGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.16, 1, 6));
  const lockBeams: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const bm = trackMat(
      new THREE.MeshBasicMaterial({
        color: "#f59e0b",
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    const beam = new THREE.Mesh(beamGeo, bm);
    beam.visible = false;
    beam.renderOrder = 5;
    root.add(beam);
    lockBeams.push(beam);
  }

  // --- 6. Close-Range Coaxial Machine Gun RWS Turret (mounted rear-right of cab roof) ---
  const mgTurret = new THREE.Group();
  mgTurret.position.set(0.68, 2.84, 1.15);
  body.add(mgTurret);

  const mgBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.26, 0.32, 0.26, 10)), armorDarkMat);
  mgTurret.add(mgBase);

  const mgPitchPivot = new THREE.Group();
  mgPitchPivot.position.set(0, 0.24, 0);
  mgTurret.add(mgPitchPivot);

  const mgReceiver = new THREE.Mesh(bevelBox(0.32, 0.26, 0.62), armorDarkMat);
  const mgAmmoBox = new THREE.Mesh(bevelBox(0.24, 0.22, 0.26), trimMat);
  mgAmmoBox.position.set(0.24, -0.02, -0.04);
  mgPitchPivot.add(mgReceiver, mgAmmoBox);

  const mgBarrel = new THREE.Group();
  const barrelTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.075, 1.12, 8)), chromeMat);
  barrelTube.rotation.x = Math.PI / 2;
  barrelTube.position.set(0, 0.03, 0.78);
  const barrelShroud = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.095, 0.095, 0.45, 8)), armorDarkMat);
  barrelShroud.rotation.x = Math.PI / 2;
  barrelShroud.position.set(0, 0.03, 0.48);
  mgBarrel.add(barrelTube, barrelShroud);
  mgPitchPivot.add(mgBarrel);

  const mgFlashMat = trackMat(new THREE.MeshBasicMaterial({ color: "#fef08a", transparent: true, opacity: 0.9, depthWrite: false }));
  const mgFlash = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.28, 0)), mgFlashMat);
  mgFlash.position.set(0, 0.03, 1.44);
  mgFlash.visible = false;
  mgBarrel.add(mgFlash);

  // --- 7. Dramatic Flip/Capture Reboot Holo-Ring ---
  const flipRingMat = trackMat(
    new THREE.MeshBasicMaterial({ color: teamLight, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }),
  );
  const flipRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(3.1, 3.85, 32)), flipRingMat);
  flipRing.rotation.x = -Math.PI / 2;
  flipRing.position.y = 0.2;
  flipRing.visible = false;
  root.add(flipRing);

  return {
    root,
    body,
    wheels,
    frontWheelPivots,
    cowHead,
    steeringWheel,
    outriggers,
    hatchLeft,
    hatchRight,
    launcherLift,
    launcherTurret,
    radarDish,
    missileTips,
    scanSweep,
    lockBeams,
    mgTurret,
    mgPitchPivot,
    mgBarrel,
    mgFlash,
    flipRing,
    teamMats,
    lightMats,
    hitFlashMats,
    wheelSpin: 0,
    mgRecoil: 0,
    mgFlashT: 0,
    currentColor: teamColor,
    currentLight: teamLight,
    dispose() {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}

/** Update team paint immediately when the Stryker flips teams. */
export function setStrykerTeamColors(rig: StrykerRig, teamColor: string, teamLight: string): void {
  if (rig.currentColor === teamColor && rig.currentLight === teamLight) return;
  rig.currentColor = teamColor;
  rig.currentLight = teamLight;
  for (const m of rig.teamMats) m.color.set(teamColor);
  for (const m of rig.lightMats) m.color.set(teamLight);
  (rig.flipRing.material as THREE.MeshBasicMaterial).color.set(teamLight);
}

/** Animate the 3D Cow-Piloted Stryker rig each frame from authoritative sim state. */
export function updateStrykerRig(rig: StrykerRig, s: StrykerState, m: Match, dt: number, t: number): void {
  rig.root.position.set(s.x, s.y, s.z);
  rig.root.rotation.y = s.heading;

  // Heavy suspension bob while rolling, plus subtle hydraulic settle when outriggers plant!
  const rollBob = s.speed > 0.3 ? Math.sin(t * 14) * 0.045 * Math.min(1, s.speed / 10) : 0;
  const plantLift = s.outriggerK * 0.14;
  rig.body.position.y = rollBob + plantLift;

  // Spin all 8 wheels proportionally to vehicle speed
  rig.wheelSpin += (s.speed / 0.62) * dt;
  for (const w of rig.wheels) w.rotation.x = rig.wheelSpin;

  // Steer front 4 wheels & cow's steering yoke slightly toward scan/movement
  const steer = s.phase === "moving" ? Math.sin(t * 1.4) * 0.14 * Math.min(1, s.speed / 8) : 0;
  for (const fp of rig.frontWheelPivots) fp.rotation.y = steer;
  rig.steeringWheel.rotation.z = -steer * 2.2;

  // Animate the Holstein Cow pilot INSIDE the armored cab
  if (s.phase === "scanning" || s.phase === "firing") {
    const relScan = s.scanYaw - s.heading;
    rig.cowHead.rotation.y = Math.max(-0.55, Math.min(0.55, Math.atan2(Math.sin(relScan), Math.cos(relScan)) * 0.45));
    rig.cowHead.rotation.x = -0.06 + Math.sin(t * 6) * 0.04;
  } else if (s.phase === "flipping") {
    rig.cowHead.rotation.y = Math.sin(t * 14) * 0.38;
    rig.cowHead.rotation.x = 0.08;
  } else {
    rig.cowHead.rotation.y = Math.sin(t * 1.8) * 0.18;
    rig.cowHead.rotation.x = Math.sin(t * 3.6) * 0.05;
  }

  // Hydraulic outriggers: fold out (0..1) and extend vertical pistons down to ground
  const ok = s.outriggerK;
  for (const og of rig.outriggers) {
    // Stowed = folded flat alongside hull (+-PI/2); Deployed = swung outward ~38 deg
    const stowAngle = og.front > 0 ? og.side * -1.42 : og.side * 1.42;
    const deployAngle = og.front > 0 ? og.side * -0.45 : og.side * 0.45;
    og.pivot.rotation.y = stowAngle + (deployAngle - stowAngle) * ok;
    og.piston.position.y = 0.25 - ok * 0.38;
    og.piston.scale.y = 0.45 + ok * 0.62;
  }

  // Roof bay hatch doors open as launcher rises
  const hatchOpen = Math.min(1, s.launcherK * 1.6);
  rig.hatchLeft.rotation.z = hatchOpen * 1.85;
  rig.hatchRight.rotation.z = -hatchOpen * 1.85;

  // Dorsal missile pod elevates from recessed bay (y = 1.42 -> 2.38)
  rig.launcherLift.position.y = 1.42 + s.launcherK * 0.96;
  rig.launcherLift.visible = s.launcherK > 0.04;
  rig.launcherTurret.rotation.y = s.scanYaw - s.heading;
  rig.radarDish.rotation.y = t * (s.phase === "scanning" ? 4.8 : 1.8);

  // Hide missile warhead tips briefly during salvo reload
  const loaded = s.salvoCd < 0.8 && s.phase !== "firing";
  for (const tip of rig.missileTips) tip.visible = loaded || s.phase === "firing";

  // Scanning radar fan cone visible while scanning with no locks
  rig.scanSweep.visible = s.launcherK > 0.85 && s.phase === "scanning" && s.lockIds.length === 0;

  // Update up to 3 world-space lock-on beams aimed live at each locked enemy!
  const podLocalY = 2.95 + s.launcherK * 0.6;
  const cosH = Math.cos(s.heading);
  const sinH = Math.sin(s.heading);
  for (let i = 0; i < 3; i++) {
    const beam = rig.lockBeams[i];
    const targetId = s.phase === "scanning" || s.phase === "firing" ? s.lockIds[i] : undefined;
    const target = targetId !== undefined ? m.players[targetId] : undefined;
    if (s.launcherK > 0.8 && target && target.out <= 0) {
      // Transform world delta into root's local frame (root is already at (s.x, s.y, s.z) rotated by s.heading)
      const wx = target.x - s.x;
      const wy = target.y + 0.9 - s.y;
      const wz = target.z - s.z;
      const lx = wx * cosH - wz * sinH;
      const lz = wx * sinH + wz * cosH;

      _tmpStart.set((i - 1) * 0.45, podLocalY, -1.05);
      _tmpEnd.set(lx, wy, lz);
      _tmpDir.subVectors(_tmpEnd, _tmpStart);
      const dist = _tmpDir.length();
      if (dist > 0.5) {
        _tmpMid.addVectors(_tmpStart, _tmpEnd).multiplyScalar(0.5);
        beam.position.copy(_tmpMid);
        beam.scale.set(1, dist, 1);
        _tmpDir.divideScalar(dist);
        _tmpQuat.setFromUnitVectors(_tmpUp, _tmpDir);
        beam.quaternion.copy(_tmpQuat);
        const lockFrac = Math.min(1, (s.lockTs[i] ?? 0) / tune.strykerLockTime);
        const bm = beam.material as THREE.MeshBasicMaterial;
        _tmpColor.copy(_tmpAmber).lerp(_tmpCrimson, lockFrac);
        bm.color.copy(_tmpColor);
        bm.opacity = 0.25 + lockFrac * 0.55 + (lockFrac > 0.78 ? Math.sin(t * 28) * 0.18 : 0);
        beam.visible = true;
      } else {
        beam.visible = false;
      }
    } else {
      beam.visible = false;
    }
  }

  // Close-range coaxial MG turret aim, recoil, and muzzle flash
  rig.mgTurret.rotation.y = s.mgYaw - s.heading;
  rig.mgPitchPivot.rotation.x = -s.mgPitch;
  if (rig.mgRecoil > 0) rig.mgRecoil = Math.max(0, rig.mgRecoil - dt * 6);
  rig.mgBarrel.position.z = -rig.mgRecoil * 0.16;
  if (rig.mgFlashT > 0) {
    rig.mgFlashT = Math.max(0, rig.mgFlashT - dt);
    rig.mgFlash.visible = true;
    rig.mgFlash.rotation.z = t * 40;
  } else {
    rig.mgFlash.visible = false;
  }

  // Flip/Capture reboot holo-ring spectacle
  if (s.phase === "flipping") {
    rig.flipRing.visible = true;
    const pulse = 0.9 + Math.sin(t * 14) * 0.14;
    rig.flipRing.scale.set(pulse, pulse, 1);
    rig.flipRing.position.y = 0.25 + Math.sin(t * 8) * 0.35 + 0.35;
  } else {
    rig.flipRing.visible = false;
  }

  // Hit flash emissive pulse on hull when damaged
  const flash = s.hitT > 0 ? Math.min(1, s.hitT / 0.14) * 0.55 : 0;
  for (const fm of rig.hitFlashMats) {
    fm.emissive.setRGB(flash, flash * 0.65, flash * 0.35);
  }
}
