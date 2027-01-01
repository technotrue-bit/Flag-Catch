import { RIG } from "./bigrig";
import { FLEET } from "./carrier";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

// models.ts paints its toon ramp on a canvas when it loads; a stand-in is enough here.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { ANIMAL_IDS } from "./animals";
import { BladeFace, WALL } from "./bladeface";
import { MECH, animalMat, buildAnimal, setCoat } from "./critters";
import { Crowd } from "./crowd";
import { MECH_STILL, MechBody, type MechPose, SMASH_AT, mechPose, smashPath } from "./mechpose";
import { TEAMS } from "./palette";
import { tune } from "./sim";
import { TALON_REACH } from "./stealthshape";

const BLUE = TEAMS[0].color;
const RED = TEAMS[1].color;

/** Draws an animal always costs: High's shell fur is counted on its own below. */
const meshes = (o: THREE.Object3D) => {
  let n = 0;
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh && !c.userData.fur) n++;
  });
  return n;
};

/** The box around an object, in its parent's space. */
const box = (o: THREE.Object3D) => {
  o.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(o);
  const inv = new THREE.Matrix4().copy(o.parent!.matrixWorld).invert();
  return b.applyMatrix4(inv);
};

// Mesh counts on main before the new art. Each mesh is a draw, so none may grow. (The Tank Turtle's 7th is its
// close-in gun, which turns on its own. The Night Bat rode nothing then: its bomber has two propellers, a belly
// turret, a sniping gun and a glass dome that move or show through on their own. The Mech Frog is a jointed robot: each
// of its 11 moving parts, its hips and its head are one draw. The Shark Carrier's hull, captain, two side fins, tail,
// radar and deck gun move on their own, and its jets and helicopter leave the deck. The Big Rig Duck's truck has three
// axles, and a bash grill, two machine guns, a trailer and a rocket that move on their own. The Dash Panther's
// motorcycle, its two wheels, the cat's upper body, head, tail and arms move on their own; its two pistols, bomb and
// hover glow are only drawn while they're out. The Stealth Eagle's mini
// gun barrels spin, its two bay doors swing open and its two talons reach down for a teammate. The Patrol Python's neck,
// cap, tail and grapple move on their own; its guns, its two lights and its tongue are only drawn while they're out.)
const BEFORE: Record<string, number> = {
  lion: 6, penguin: 14, croc: 4, bird: 9, eagle: 9, mammoth: 8, wolf: 6,
  shark: 9, goldfish: 9, panther: 12, flyfish: 4, bat: 9, frog: 13, axolotl: 5, raven: 2, turtle: 7, parrot: 5, python: 18,
};

describe("the cast", () => {
  it("adds no draws to any animal", () => {
    for (const id of ANIMAL_IDS) expect(meshes(buildAnimal(id, BLUE).root), id).toBeLessThanOrEqual(BEFORE[id]);
  });

  it("fur is at most two extra draws (head and body), on furry animals only, hidden until High shows it", () => {
    for (const id of ANIMAL_IDS) {
      const rig = buildAnimal(id, BLUE);
      const coats: THREE.Object3D[] = [];
      rig.root.traverse((c) => c.userData.fur && coats.push(c));
      expect(coats.length, id).toBeLessThanOrEqual(rig.fur ? 2 : 0);
      if (rig.fur) expect(coats.length, id).toBeGreaterThan(0);
      if (rig.fur) expect(coats.every((c) => !c.visible), id).toBe(true);
      // One switch shows every coat.
      if (rig.fur) {
        rig.fur.visible = true;
        expect(coats.every((c) => c.visible), id).toBe(true);
      }
    }
    expect(buildAnimal("lion", BLUE).fur).toBeDefined();
    expect(buildAnimal("penguin", BLUE).fur).toBeUndefined();
  });

  it("the lion's body grows fur but its quad bike doesn't", () => {
    const rig = buildAnimal("lion", BLUE);
    const coats: THREE.Mesh[] = [];
    rig.root.traverse((c) => c.userData.fur && coats.push(c as THREE.Mesh));
    expect(coats.map((c) => c.parent?.name).sort()).toEqual(["body", "head"]);
    const body = coats.find((c) => c.parent?.name === "body")!;
    body.geometry.computeBoundingBox();
    // The quad's wheels reach the ground; its fur starts at the lion's seat.
    expect(body.geometry.boundingBox!.min.y).toBeGreaterThan(0.6);
  });

  it("fur is six shells from its closed base out to its tips, in that order, so they blend from the skin out", () => {
    const coats: THREE.Mesh[] = [];
    buildAnimal("lion", BLUE).root.traverse((c) => c.userData.fur && coats.push(c as THREE.Mesh));
    expect(coats.length).toBeGreaterThan(0);
    for (const { geometry } of coats) {
      const layer = geometry.attributes.aLayer;
      const heights: number[] = [];
      for (let i = 0; i < layer.count; i++) if (heights[heights.length - 1] !== layer.getX(i)) heights.push(layer.getX(i));
      expect(heights).toHaveLength(6);
      expect([...heights].sort((a, b) => a - b)).toEqual(heights);
      expect(heights[0]).toBeLessThan(0.25);
      expect(heights[5]).toBe(1);
    }
  });

  it("a lion's mane combs out along its lobes; its body fur lies down and back", () => {
    const rig = buildAnimal("lion", BLUE);
    const coats: THREE.Mesh[] = [];
    rig.root.traverse((c) => c.userData.fur && coats.push(c as THREE.Mesh));
    const mane = coats.find((c) => c.parent === rig.head)!.geometry.attributes;
    let out = 0;
    let long = 0;
    let left = 0;
    let right = 0;
    for (let i = 0; i < mane.position.count; i++) {
      if (mane.aFurLen.getX(i) < 1.5) continue;
      const [x, y] = [mane.position.getX(i), mane.position.getY(i)];
      if (Math.abs(x) < 0.4) continue;
      long++;
      if (mane.aComb.getX(i) * x + mane.aComb.getY(i) * y > 0) out++;
      if (mane.aComb.getX(i) > 0.3) right++;
      if (mane.aComb.getX(i) < -0.3) left++;
    }
    expect(long).toBeGreaterThan(100);
    // Most locks point out from the face, both ways.
    expect(out / long).toBeGreaterThan(0.6);
    expect(left).toBeGreaterThan(long * 0.15);
    expect(right).toBeGreaterThan(long * 0.15);
    const body = coats.find((c) => c.parent !== rig.head)!.geometry.attributes;
    for (let i = 0; i < body.position.count; i += 97) {
      if (body.aFurLen.getX(i) > 1) continue;
      expect(body.aComb.getY(i)).toBeCloseTo(-0.8, 3);
      expect(body.aComb.getZ(i)).toBeCloseTo(-0.6, 3);
    }
  });

  it("the pile is painted on furry skin only: not on eyes, the ride, an outline or an animal with no fur, and quieter on a muzzle", () => {
    const skin = (id: string) => {
      const near: Array<{ on: number; soft: number; ink: number }> = [];
      buildAnimal(id, BLUE).root.traverse((o) => {
        const g = (o as THREE.Mesh).geometry;
        if (!g?.attributes.aInk) return;
        // Every baked part says so itself: one left out would take whatever the GPU has lying about.
        expect(g.attributes.aCoat, `${id} ${o.name}`).toBeDefined();
        for (let i = 0; i < g.attributes.aCoat.count; i++) near.push({ on: g.attributes.aCoat.getW(i), soft: g.attributes.aSoft.getX(i), ink: g.attributes.aInk.getX(i) });
      });
      return near;
    };
    for (const id of ["frog", "penguin", "turtle"]) expect(Math.max(...skin(id).map((v) => v.on)), id).toBe(0);
    const lion = skin("lion");
    const fur = lion.filter((v) => v.on > 0);
    expect(fur.length).toBeGreaterThan(3000);
    // Only on the soft coat, never on the outline's shell.
    expect(fur.every((v) => v.soft >= 0.95 && v.ink === 0)).toBe(true);
    expect(lion.filter((v) => v.soft <= 0 && v.ink === 0).every((v) => v.on === 0)).toBe(true);
    // Full on the coat, about 0.4 on a muzzle's or a paw's short nap (here where it's all muzzle, not where it
    // blends into the cheeks).
    expect(Math.max(...fur.map((v) => v.on))).toBeCloseTo(1, 2);
    const g = buildAnimal("lion", BLUE).face!.geometry;
    const pale = new THREE.Color("#ffe3a3");
    const c = new THREE.Color();
    let muzzle = 0;
    for (let i = 0; i < g.attributes.position.count; i++) {
      if (g.attributes.aInk.getX(i) || g.attributes.aCoat.getW(i) === 0) continue;
      c.fromBufferAttribute(g.attributes.color as THREE.BufferAttribute, i);
      // By hue: creases are tinted a little darker.
      if (Math.abs(c.r / c.g - pale.r / pale.g) > 0.02 || Math.abs(c.b / c.g - pale.b / pale.g) > 0.02) continue;
      muzzle++;
      expect(g.attributes.aCoat.getW(i)).toBeLessThan(0.45);
    }
    expect(muzzle).toBeGreaterThan(50);
  });

  /** The animals' shader at each Graphics level. */
  const shaders = () => {
    const built = (level: "low" | "normal" | "high") => {
      setCoat(level);
      const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.toon.vertexShader, fragmentShader: THREE.ShaderLib.toon.fragmentShader };
      animalMat.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
      return { ...shader, key: animalMat.customProgramCacheKey() };
    };
    const all = { low: built("low"), normal: built("normal"), high: built("high") };
    setCoat("low");
    return all;
  };

  it("the animals' shader paints the pile at Normal only: Low stays plain and High's fur covers the skin", () => {
    const { low, normal, high } = shaders();
    for (const plain of [low, high]) {
      expect(plain.uniforms.uPile).toBeUndefined();
      expect(plain.vertexShader + plain.fragmentShader).not.toMatch(/aCoat|uPile/);
      // Its own shader, or three.js would hand Normal's animals the plain one it already has.
      expect(normal.key).not.toBe(plain.key);
    }
    expect(normal.uniforms.uPile).toBeDefined();
    // Each step found its place in three.js's shader: the strand set in the vertex stage, painted into the color, and
    // leaning the normal the light falls on.
    expect(normal.vertexShader).toContain("vCoat = vec4(position");
    expect(normal.fragmentShader).toMatch(/diffuseColor\.rgb \*= 1\.0 \+ [\d.]+ \* vCoat\.w/);
    expect(normal.fragmentShader).toContain("normal = normalize(normal + normalMatrix * pileLean)");
    // Two lookups a pixel is the whole cost.
    expect(normal.fragmentShader.match(/textureLod\(uPile/g)).toHaveLength(2);
  });

  it("the rides' surfaces show their wear at Normal and High, for two lookups a pixel, and not at Low", () => {
    const { low, normal, high } = shaders();
    expect(new Set([low.key, normal.key, high.key]).size).toBe(3);
    expect(low.uniforms.uWear).toBeUndefined();
    expect(low.fragmentShader).not.toContain("#define WEAR");
    // Low still knows paint from steel.
    for (const { fragmentShader } of [low, normal, high]) expect(fragmentShader).toContain("ridePaint = metal - rideSteel;");
    for (const { uniforms, fragmentShader } of [normal, high]) {
      expect(uniforms.uWear.value).toBe(normal.uniforms.uWear.value);
      expect(fragmentShader).toContain("#define WEAR");
      expect(fragmentShader.match(/textureLod\( uWear/g)).toHaveLength(2);
      // Before the light falls on it.
      expect(fragmentShader.indexOf("ridePaint = metal - rideSteel;")).toBeLessThan(fragmentShader.indexOf("#include <lights_toon_fragment>"));
    }
    // Where on its mesh a pixel is: Normal's pile knows, and High is told.
    expect(normal.fragmentShader).toContain("#define vMade vCoat.xyz");
    expect(normal.vertexShader).not.toContain("vMade");
    expect(high.vertexShader).toContain("vMade = position;");
  });

  it("the crowd leaves the painted pile out", () => {
    const scene = new THREE.Scene();
    new Crowd(scene).rebuild(new Map([["lion:0", { rig: buildAnimal("lion", BLUE), count: 2 }]]));
    const batch = scene.children.find((o) => (o as THREE.InstancedMesh).geometry?.attributes.aSoft) as THREE.InstancedMesh;
    expect(batch.geometry.attributes.aCoat).toBeUndefined();
    expect((batch.material as THREE.Material).defines).toHaveProperty("CROWD");
  });

  it("the contact shade darkens where parts meet and leaves open fur bright", () => {
    const face = buildAnimal("lion", BLUE).face!;
    const occ = face.geometry.attributes.aOcc as THREE.BufferAttribute;
    let lo = 1;
    let hi = 0;
    for (let i = 0; i < occ.count; i++) {
      lo = Math.min(lo, occ.getX(i));
      hi = Math.max(hi, occ.getX(i));
    }
    expect(hi).toBe(1);
    expect(lo).toBeLessThan(0.6);
  });

  it("every animal with eyes can blink and smile", () => {
    for (const id of ANIMAL_IDS) {
      const face = buildAnimal(id, BLUE).face;
      if (id === "goldfish") continue;
      expect(face?.morphTargetInfluences, id).toHaveLength(2);
    }
  });

  it("eyes are round and know the color of the head's own coat, for the lids the shader draws over them", () => {
    for (const id of ANIMAL_IDS) {
      if (id === "goldfish") continue;
      const g = buildAnimal(id, BLUE).face!.geometry;
      const { aFace, aBlush, aSoft, aInk, position } = g.attributes;
      let eyes = 0;
      let round = 0;
      for (let i = 0; i < position.count; i++) {
        if (aInk.getX(i) || aSoft.getX(i) !== -1) continue;
        eyes++;
        // It knows its lids' color: never black, white, or nothing.
        const lid = [aFace.getZ(i) * 8, aBlush.getX(i) * 8, aBlush.getY(i) * 8];
        expect(Math.max(...lid), id).toBeGreaterThan(0.015);
        // And it's round: some way round the rim there's a corner every few degrees.
        if (Math.abs(Math.hypot(aFace.getX(i) * 8, (aFace.getY(i) * 8) / 1.15) - 1) < 0.01) round++;
      }
      expect(eyes, id).toBeGreaterThan(600);
      expect(round, id).toBeGreaterThan(20);
    }
    // The shader closes them on the two numbers main.ts sets.
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.toon.vertexShader, fragmentShader: THREE.ShaderLib.toon.fragmentShader };
    animalMat.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    expect(shader.vertexShader).toContain("morphTargetInfluences[1]");
    expect(shader.fragmentShader).toContain("eyeball(diffuseColor.rgb, eyePx, lidded)");
    expect(shader.fragmentShader).toContain("diffuseColor.rgb = faceSkin(diffuseColor.rgb)");
  });

  it("the crowd shape carries no fur, outlines or expressions, but is lit as plush", () => {
    const far = buildAnimal("wolf", BLUE).far;
    expect(Object.keys(far.attributes).sort()).toEqual(["aOcc", "aSoft", "color", "normal", "position"]);
    expect(Object.keys(far.morphAttributes)).toHaveLength(0);
  });

  describe("the Mech Frog's joints", () => {
    const frog = buildAnimal("frog", BLUE);
    const m = frog.mech!;
    const worldBox = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o, true);
    const pose = (more: Partial<MechPose> = {}) => {
      frog.body.position.set(0, 0, 0);
      frog.body.rotation.set(0, 0, 0);
      frog.head.rotation.set(0, 0, 0);
      mechPose(frog, { ...MECH_STILL, ...more });
      frog.root.updateMatrixWorld(true);
    };
    const feet = () => Math.min(worldBox(m.shinL).min.y, worldBox(m.shinR).min.y);

    it("holds its shield out in front and its sword up, and the bash points the sword out past the shield", () => {
      pose();
      expect(worldBox(m.shield).max.z).toBeGreaterThan(0.8);
      expect(worldBox(m.blade).max.y).toBeGreaterThan(2);
      pose({ bash: 0.4 });
      const blade = worldBox(m.blade).getSize(new THREE.Vector3());
      expect(blade.z).toBeGreaterThan(blade.y * 2);
      expect(worldBox(m.blade).max.z).toBeGreaterThan(worldBox(m.shield).max.z + 0.6);
      // Every other rider has no joints like these.
      expect(buildAnimal("lion", BLUE).mech).toBeUndefined();
    });

    it("braced behind its raised shield, the shield opens out in front and the sword points past it", () => {
      pose();
      const wide = worldBox(m.shield).getSize(new THREE.Vector3()).x;
      pose({ guard: 1 });
      const shield = worldBox(m.shield);
      const blade = worldBox(m.blade);
      expect(shield.getSize(new THREE.Vector3()).x).toBeGreaterThan(wide * 1.15);
      expect(blade.max.z).toBeGreaterThan(shield.max.z + 0.6);
      expect(blade.getSize(new THREE.Vector3()).z).toBeGreaterThan(blade.getSize(new THREE.Vector3()).y * 2);
      // Its tip stays clear of the shield: off to its right.
      expect(blade.min.x).toBeLessThan(shield.getCenter(new THREE.Vector3()).x);
    });

    it("keeps a foot on the ground standing, all through its stride, landing, bashing and folded up", () => {
      for (let walk = 0; walk < Math.PI * 2; walk += 0.3) {
        pose({ walk, stride: 1 });
        expect(feet(), `stride ${walk.toFixed(1)}`).toBeGreaterThan(-0.12);
        expect(feet(), `stride ${walk.toFixed(1)}`).toBeLessThan(0.1);
      }
      for (const more of [{}, { dip: 0.8 }, { bash: 0.4 }, { slash: 0.4 }, { smash: 0.6 }, { frog: 1 }, { frog: 0.5 }, { guard: 1 }, { guard: 1, stride: 0.5, walk: 1 }]) {
        pose(more);
        expect(feet(), JSON.stringify(more)).toBeGreaterThan(-0.12);
        expect(feet(), JSON.stringify(more)).toBeLessThan(0.1);
      }
    });

    it("strides forward: the foot that's down goes back under it and the one coming through is lifted", () => {
      let [downBack, upForward] = [0, 0];
      for (let walk = 0; walk < Math.PI * 2; walk += 0.2) {
        const foot = (shin: THREE.Object3D) => shin.localToWorld(new THREE.Vector3(0, -MECH.shin, 0));
        pose({ walk, stride: 1 });
        const was = [foot(m.shinL), foot(m.shinR)];
        pose({ walk: walk + 0.05, stride: 1 });
        const now = [foot(m.shinL), foot(m.shinR)];
        const lower = was[0].y < was[1].y ? 0 : 1;
        if (now[lower].z < was[lower].z) downBack++;
        if (now[1 - lower].z > was[1 - lower].z) upForward++;
      }
      expect(downBack).toBeGreaterThan(20);
      expect(upForward).toBeGreaterThan(20);
    });

    it("folds the same parts up into a frog: low, on all fours, its shield on its back and its blade put away", () => {
      pose();
      const tall = worldBox(frog.head).max.y;
      pose({ frog: 1 });
      expect(worldBox(frog.head).max.y).toBeLessThan(tall - 0.6);
      expect(worldBox(m.foreL).min.y).toBeLessThan(0.15);
      expect(worldBox(m.foreR).min.y).toBeLessThan(0.15);
      expect(m.blade.visible).toBe(false);
      const shield = worldBox(m.shield).getCenter(new THREE.Vector3());
      expect(shield.y).toBeGreaterThan(worldBox(m.legL).max.y);
      expect(shield.z).toBeLessThan(worldBox(frog.head).min.z);
      pose({ frog: 1.1 });
      expect(worldBox(frog.head).max.y).toBeLessThan(tall - 0.6);
    });

    it("no joint jumps from one frame to the next, folding, swinging or smashing", () => {
      const at = () => [frog.head, ...Object.values(m)].map((o) => o.getWorldPosition(new THREE.Vector3()));
      for (const [key, step] of [["frog", 0.04], ["slash", 0.04], ["smash", 0.02], ["bash", 0.03], ["guard", 0.05]] as const) {
        pose({ [key]: 0 });
        let was = at();
        for (let u = step; u <= 1.0001; u += step) {
          pose({ [key]: Math.min(1, u) });
          const now = at();
          now.forEach((p, i) => expect(p.distanceTo(was[i]), `${key} ${u.toFixed(2)} part ${i}`).toBeLessThan(0.5));
          was = now;
        }
      }
    });

    it("the smash goes up, once round, and is down with the sword in front of it when the sim says it lands", () => {
      expect(smashPath(SMASH_AT / 2).up).toBeGreaterThan(0.8);
      expect(smashPath(SMASH_AT).up).toBe(0);
      expect(smashPath(SMASH_AT).spin).toBeCloseTo(Math.PI * 2, 3);
      pose({ smash: SMASH_AT + 0.02 });
      expect(worldBox(m.blade).max.z).toBeGreaterThan(1.6);
      expect(worldBox(m.blade).min.y).toBeLessThan(0.5);
    });

    it("has weight: its chest leads into a turn with its hips behind, they swing past and settle, and its knees take a landing", () => {
      const body = new MechBody();
      const out = { ...MECH_STILL };
      const go = { turn: 0, speed: 0, accel: 0, vy: 0, ground: true, frog: false };
      for (let i = 0; i < 12; i++) body.step({ ...go, turn: 4 }, 1 / 60, out);
      expect(out.twist).toBeGreaterThan(0.3);
      expect(out.hips).toBeLessThan(-0.1);
      let past = 0;
      for (let i = 0; i < 150; i++) past = Math.min(past, body.step(go, 1 / 60, out).twist);
      expect(past).toBeLessThan(-0.03);
      expect(Math.abs(out.twist)).toBeLessThan(0.01);
      body.step({ ...go, vy: -12, ground: false }, 1 / 60, out);
      let deep = 0;
      for (let i = 0; i < 20; i++) deep = Math.max(deep, body.step(go, 1 / 60, out).dip);
      expect(deep).toBeGreaterThan(0.25);
    });
  });

  it("the mammoth drives a bulldozer: blade in front with its folding shield, two tracks, an exhaust stack", () => {
    const dozer = buildAnimal("mammoth", BLUE);
    expect(dozer.blade).toBeDefined();
    expect(dozer.bladeTop).toBeDefined();
    expect(dozer.treads).toHaveLength(2);
    expect(dozer.exhaust).toBeDefined();
    expect(box(dozer.blade!).max.z).toBeGreaterThan(1.2);
    // Track wheels mark the ground but draw nothing.
    expect(dozer.wheels).toHaveLength(4);
    for (const w of dozer.wheels) expect(meshes(w)).toBe(0);
    expect(buildAnimal("lion", BLUE).blade).toBeUndefined();
  });

  it("the Night Bat sits inside a twin-engine bomber whose wingtips are a bat's", () => {
    const bat = buildAnimal("bat", BLUE);
    expect(bat.props).toHaveLength(2);
    expect(bat.gun).toBeDefined();
    expect(bat.closeGun).toBeDefined();
    // Its face is under the glass, ears and all (give or take the tips).
    const dome = bat.body.getObjectByName("dome")!;
    const [glass, face] = [box(dome), box(bat.head)];
    expect(face.min.y).toBeGreaterThan(glass.min.y);
    expect(face.max.y).toBeLessThan(glass.max.y + 0.06);
    expect(Math.max(-face.min.x, face.max.x)).toBeLessThan(glass.max.x + 0.06);
    // The part that flaps starts out past the engines, and is more than a third of each wing.
    expect(bat.wings).toHaveLength(2);
    const span = Math.max(...bat.wings.map((w) => box(w).max.x));
    const [left] = bat.wings.filter((w) => w.position.x > 0);
    expect(left.position.x).toBeGreaterThan(bat.props![1].position.x);
    expect(box(left).min.x).toBeGreaterThan(1.1);
    expect(span - left.position.x).toBeGreaterThan(span * 0.35);
    // Everything that moves gets its own copy, so two of them can point their guns different ways.
    const other = buildAnimal("bat", BLUE);
    expect(other.closeGun).not.toBe(bat.closeGun);
    expect(other.closeGun!.rotation.order).toBe("YXZ");
  });

  it("the duck drives a war semi: bash grill out in front, a gun either side, a rocket up on the trailer, three axles", () => {
    const rig = buildAnimal("bird", BLUE);
    expect(rig.wings).toHaveLength(0);
    expect(rig.axles).toHaveLength(3);
    // Its wheels only mark the ground: two an axle.
    expect(rig.wheels).toHaveLength(6);
    for (const w of rig.wheels) expect(meshes(w)).toBe(0);
    const { grill, guns, rocket, trailer } = rig.semi!;
    // The grill is the first thing anyone meets.
    expect(box(grill).max.z).toBeGreaterThan(box(guns).max.z - 0.1);
    expect(box(grill).max.x).toBeGreaterThan(0.75);
    // The guns' muzzles are where their rounds come from (bigrig.ts), and the rocket stands where it takes off.
    expect(box(guns).max.z).toBeCloseTo(RIG.gunAhead, 0);
    expect(box(guns).getCenter(new THREE.Vector3()).y).toBeCloseTo(RIG.gunUp, 0);
    const tube = new THREE.Box3().setFromObject(rocket).getCenter(new THREE.Vector3());
    expect(tube.z).toBeCloseTo(-RIG.rocketBack, 1);
    // The trailer swings behind the truck, and the flag it carries with it.
    expect(rocket.parent).toBe(trailer);
    expect(rig.flagMount.parent).toBe(trailer);
    expect(trailer.position.z).toBeLessThan(-0.5);
    expect(Math.abs(tube.y - RIG.rocketUp)).toBeLessThan(0.4);
    // Bigger than the karts, but not a wall: the duck's own head tops the rocket.
    expect(rig.size.z).toBeGreaterThan(buildAnimal("lion", BLUE).size.z + 1);
    expect(rig.size.z).toBeLessThan(5.4);
    expect(rig.size.x).toBeLessThan(2.4);
    expect(box(rig.head).max.y).toBeGreaterThan(new THREE.Box3().setFromObject(rocket).max.y);
    expect(buildAnimal("lion", BLUE).semi).toBeUndefined();
  });

  it("the croc's arms each hold a pole down to the snow", () => {
    const croc = buildAnimal("croc", BLUE);
    expect(croc.wings).toHaveLength(2);
    for (const arm of croc.wings) expect(box(arm).min.y).toBeLessThan(0.3);
  });

  it("the goldfish swims side-on inside its bowl, tail and all", () => {
    const fish = buildAnimal("goldfish", BLUE);
    const b = box(fish.head);
    // No corner of the fish's box strays far from the bowl (a ball of radius 0.78 at (0, 1.28, 0)).
    for (const v of [b.min, b.max]) expect(Math.hypot(v.x, v.y - 1.28, v.z)).toBeLessThan(1.6);
    expect(b.getSize(new THREE.Vector3()).z).toBeGreaterThan(0.9);
    expect(fish.wings).toHaveLength(2);
  });

  it("the Shark Carrier is ten meters of ship at sea, a toy of one to pick, and little aircraft the size of a rider", () => {
    const ship = buildAnimal("sharkship", BLUE);
    expect(ship.size.z).toBeGreaterThan(9);
    // Its hull is as long and as wide as what a shot can hit (see hitHull in carrier.ts), give or take its fins.
    expect(ship.size.z / 2).toBeGreaterThan(FLEET.hullHalf);
    expect(ship.size.y).toBeGreaterThan(FLEET.hullTop);
    // The deck gun stands where its shells come from, and the jets where they start their run.
    expect(ship.closeGun!.position.x).toBeCloseTo(-FLEET.gunSide, 1);
    expect(ship.closeGun!.position.z).toBeCloseTo(FLEET.gunAhead, 1);
    expect(ship.closeGun!.rotation.order).toBe("YXZ");
    const jets = box(ship.ship!.jets);
    expect(jets.max.z).toBeGreaterThan(FLEET.jetSpot[0]);
    expect(jets.min.z).toBeLessThan(FLEET.jetSpot[0] - 2);
    expect(box(ship.ship!.heli).getCenter(new THREE.Vector3()).x).toBeCloseTo(FLEET.heliSpot[1], 0);
    const toy = buildAnimal("shark", BLUE);
    expect(toy.size.z).toBeLessThan(4);
    expect(Object.keys(toy.ship!).sort()).toEqual(Object.keys(ship.ship!).sort());
    for (const id of ["sharkjet", "sharkheli"]) {
      const craft = buildAnimal(id, BLUE);
      expect(craft.size.z, id).toBeLessThan(3.6);
      expect(craft.style, id).toBe("fly");
    }
    expect(buildAnimal("sharkheli", BLUE).rotors).toHaveLength(1);
  });

  it("every Stealth Eagle has bay doors that swing down and open, and a mini gun that spins", () => {
    const eagle = buildAnimal("eagle", BLUE);
    expect(eagle.props).toHaveLength(1);
    expect(eagle.doors).toHaveLength(2);
    eagle.doors!.forEach((door, i) => {
      const shut = box(door);
      door.rotation.z = i ? 1.75 : -1.75;
      const open = box(door);
      // Open, it hangs well below where it sat, and out of the way of the bombs.
      expect(open.min.y).toBeLessThan(shut.min.y - 0.2);
      expect(Math.min(Math.abs(open.min.x), Math.abs(open.max.x))).toBeGreaterThan(0.2);
    });
  });

  it("every Stealth Eagle has two gold talons that reach well below it, one either side", () => {
    const eagle = buildAnimal("eagle", BLUE);
    expect(eagle.talons).toHaveLength(2);
    const at = eagle.talons!.map((t) => box(t).getCenter(new THREE.Vector3()).x);
    expect(at[0]).toBeLessThan(0);
    expect(at[1]).toBeCloseTo(-at[0], 2);
    for (const t of eagle.talons!) {
      const tucked = box(t).min.y;
      t.scale.setScalar(TALON_REACH);
      expect(box(t).min.y).toBeLessThan(tucked - 0.2);
    }
  });

  it("the eagle's wings are broad and spread wide", () => {
    const eagle = buildAnimal("eagle", BLUE);
    expect(eagle.wings).toHaveLength(2);
    for (const wing of eagle.wings) {
      const size = box(wing).getSize(new THREE.Vector3());
      expect(size.z).toBeGreaterThan(0.8);
      expect(Math.max(size.x, size.y)).toBeGreaterThan(1.4);
    }
  });

  it("the croc's poles splay out to each side so both show from the front", () => {
    const croc = buildAnimal("croc", BLUE);
    const [left, right] = croc.wings.map((a) => box(a));
    expect(left.min.x).toBeLessThan(-0.9);
    expect(right.max.x).toBeGreaterThan(0.9);
  });

  it("red team animals are painted red where blue ones are blue", () => {
    const has = (g: THREE.BufferGeometry, hex: string) => {
      const c = new THREE.Color(hex);
      const col = g.attributes.color;
      for (let i = 0; i < col.count; i++) {
        if (Math.abs(col.getX(i) - c.r) < 1e-3 && Math.abs(col.getY(i) - c.g) < 1e-3 && Math.abs(col.getZ(i) - c.b) < 1e-3) return true;
      }
      return false;
    };
    for (const id of ANIMAL_IDS) {
      const red = buildAnimal(id, RED).far;
      expect(has(red, RED), id).toBe(true);
      expect(has(red, BLUE), id).toBe(false);
    }
  });

  it("has a real place, normal and color at every corner of every animal", () => {
    for (const id of ANIMAL_IDS) {
      const rig = buildAnimal(id, BLUE);
      const geos = [rig.far];
      rig.root.traverse((o) => ((o as THREE.Mesh).isMesh ? geos.push((o as THREE.Mesh).geometry) : 0));
      for (const g of geos) for (const name of ["position", "normal", "color"]) if (g.attributes[name]) expect(g.attributes[name].array.every(Number.isFinite), `${id} ${name}`).toBe(true);
    }
  });

  it("a wheel's shade is its own, not the fender's or the body's: that would spin round with it", () => {
    const shade = (w: THREE.Object3D) => [...((w.children[0] as THREE.Mesh).geometry.attributes.aOcc.array as Float32Array)];
    // Front and back stand under different things, and are shaded alike.
    const [front, , back] = buildAnimal("wolf", BLUE).wheels;
    expect(shade(front)).toEqual(shade(back));
    expect(Math.min(...shade(front))).toBeLessThan(0.2);
  });

  it("wheels are round and detailed up close, and plain drums in the crowd", () => {
    const tris = (o: THREE.Object3D) => {
      let n = 0;
      o.traverse((c) => ((c as THREE.Mesh).isMesh ? (n += (c as THREE.Mesh).geometry.index!.count / 3) : 0));
      return n;
    };
    const wolf = buildAnimal("wolf", BLUE);
    const wheels = wolf.wheels.reduce((n, w) => n + tris(w), 0);
    expect(wheels).toBeGreaterThan(4000);
    // The whole far wolf, wheels and all, stays a fraction of the near one.
    expect(wolf.far.index!.count / 3).toBeLessThan(12000);
    for (const w of wolf.wheels) {
      expect(meshes(w)).toBe(1);
      // It stands on the ground, whichever way it's turned (its tread may dig in a little).
      const b = box(w);
      expect(b.min.y).toBeGreaterThan(-0.03);
      expect(b.min.y).toBeLessThan(0.03);
    }
  });
});

describe("the marks hits leave on the raised blade", () => {
  it("is drawn as wide and tall as the wall the game stops shots with", () => {
    expect(WALL.half * 2).toBeCloseTo(tune.bladeWide, 2);
    const rig = buildAnimal("mammoth", "#3d8bff");
    rig.bladeTop!.scale.y = 1;
    for (const w of rig.bladeWings!) {
      w.visible = true;
      w.scale.set(1, 1, 1);
    }
    rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const w of rig.bladeWings!) box.union(new THREE.Box3().setFromObject(w));
    expect(Math.abs(box.max.x - box.min.x - tune.bladeWide)).toBeLessThan(0.1);
    expect(box.max.y).toBeGreaterThan(tune.bladeTall - 0.1);
    expect(box.max.y).toBeLessThan(tune.bladeTall + 0.1);
  });

  it("a hit marks the wall where it landed and knocks it back, harder the bigger it is, and it settles again", () => {
    const at = (power: number) => {
      const f = new BladeFace();
      f.update(1 / 60, 1, 1, 1, tune.bladeHp, 1);
      f.hit(2, 1, power);
      const hits = f.mesh.material.uniforms.uHits.value as THREE.Vector4[];
      expect(hits.filter((h) => h.w > 0).length).toBe(1);
      expect(hits[0].x).toBeCloseTo(2, 5);
      let back = 0;
      let twist = 0;
      for (let i = 0; i < 120; i++) {
        f.update(1 / 60, 1, 1, 0.8, tune.bladeHp, 1);
        back = Math.min(back, f.push);
        twist = Math.max(twist, f.twist);
      }
      expect(f.mesh.visible).toBe(true);
      expect(Math.abs(f.push)).toBeLessThan(0.002);
      expect(Math.abs(f.twist)).toBeLessThan(0.002);
      expect(twist).toBeGreaterThan(0);
      f.dispose();
      return back;
    };
    const small = at(0);
    const big = at(1);
    expect(small).toBeLessThan(0);
    expect(big).toBeLessThan(small * 2);
    expect(big).toBeGreaterThan(-0.36);
  });
});
