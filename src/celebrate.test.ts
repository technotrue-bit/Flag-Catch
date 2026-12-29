import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";

// models.ts paints its toon ramp on a canvas when it loads; a stand-in is enough here.
vi.hoisted(() => {
  const ctx = new Proxy({}, { get: () => () => undefined, set: () => true });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});
import { ANIMAL_IDS } from "./animals";
import { CELEBRATIONS, PARTY_CALM, PARTY_WAIT, type Celebration, type PartyCue, celebrateBody, newParty, partyPose, poseOf, stepParty } from "./celebrate";
import { wornDance } from "./cosmetics";
import { type AnimalRig, buildAnimal } from "./critters";
import { COSMETICS } from "./mastery";

/** Everything that's drawn: the 17 riders, and the Shark Carrier's ship and aircraft. */
const MODELS = [...ANIMAL_IDS, "sharkship", "sharkjet", "sharkheli"];
const DANCES = COSMETICS.filter((c) => c.kind === "dance" && c.id !== "spin").map((c) => c.id);
const DT = 1 / 60;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Every frame of a celebration, start to finish. */
function frames(move: Celebration, see: (s: number, o: ReturnType<typeof partyPose>) => void): void {
  const party = newParty(move, true);
  const o = partyPose();
  see(0, poseOf(party, o));
  while (stepParty(party, true, DT, () => {})) see(party.t, poseOf(party, o));
}

/** The lowest point of the whole rig above `floor` as it's posed (m), every vertex of it. */
const v = new THREE.Vector3();
function lowest(rig: AnimalRig, floor: (x: number, z: number) => number): number {
  rig.root.updateMatrixWorld(true);
  const at = rig.far.getAttribute("position");
  let low = Infinity;
  for (let i = 0; i < at.count; i += 3) {
    v.fromBufferAttribute(at, i).applyMatrix4(rig.body.matrixWorld);
    low = Math.min(low, v.y - floor(v.x, v.z));
  }
  return low;
}

describe("celebrations", () => {
  it("are every rider's own", () => {
    for (const id of MODELS) expect(CELEBRATIONS[id], id).toBeDefined();
    const names = ANIMAL_IDS.map((id) => CELEBRATIONS[id].name);
    expect(new Set(names).size).toBe(ANIMAL_IDS.length);
    // Not only by name: no two move the same way.
    const tracks = ANIMAL_IDS.map((id) => {
      const out: number[] = [];
      frames(CELEBRATIONS[id], (_, o) => out.push(o.y, wrap(o.rx), wrap(o.ry), wrap(o.rz), o.hx, o.robot.k * o.robot.yaw));
      return out;
    });
    tracks.forEach((a, i) =>
      tracks.slice(i + 1).forEach((b, k) => {
        const n = Math.min(a.length, b.length);
        let off = 0;
        for (let j = 0; j < n; j++) off += Math.abs(a[j] - b[j]);
        expect(off / n, `${ANIMAL_IDS[i]} and ${ANIMAL_IDS[i + 1 + k]}`).toBeGreaterThan(0.05);
      }),
    );
  });

  it("last a few seconds, and start and end with the rider as it was", () => {
    for (const [id, move] of [...Object.entries(CELEBRATIONS), ...DANCES.map((d) => [d, wornDance(d)!] as const)]) {
      expect(move.time, id).toBeGreaterThan(1);
      expect(move.time, id).toBeLessThan(3.6);
      for (const s of [0, move.time]) {
        const o = partyPose();
        move.pose(s, o);
        for (const k of ["x", "y", "z", "hy", "hz", "hup", "wings", "wag", "blade", "bay", "gun", "arms", "leap", "flippers", "clap", "grin", "burn"] as const) expect(Math.abs(o[k]), `${id} ${k} at ${s}`).toBeLessThan(0.02);
        for (const k of ["rx", "ry", "rz", "hx", "whirl"] as const) expect(Math.abs(wrap(o[k])), `${id} ${k} at ${s}`).toBeLessThan(0.02);
        expect(o.robot.k).toBeLessThan(0.02);
      }
      let last = -1;
      for (const [at] of move.cues) {
        expect(at, id).toBeGreaterThanOrEqual(last);
        expect(at, id).toBeLessThan(move.time);
        last = at;
      }
    }
  });

  it("never jerk from one place to another", () => {
    for (const [id, move] of Object.entries(CELEBRATIONS)) {
      const rig = buildAnimal(id === "shark" ? "sharkship" : id, "#46b4e8");
      const was = new THREE.Vector3();
      const now = new THREE.Vector3();
      let first = true;
      frames(move, (s, o) => {
        rig.body.position.set(0, 0, 0);
        rig.body.rotation.set(0, 0, 0);
        celebrateBody(rig, o, s, move.time, false, () => 0);
        rig.root.updateMatrixWorld(true);
        // The middle of it.
        now.set(0, rig.size.y / 2, 0).applyMatrix4(rig.body.matrixWorld);
        if (!first) expect(now.distanceTo(was), `${id} at ${s.toFixed(2)}`).toBeLessThan(0.3);
        first = false;
        was.copy(now);
      });
    }
  }, 60_000);

  it("never go into the ground: on the flat, on a slope either way, or an earned dance", () => {
    const floors: Array<[string, (x: number, z: number) => number]> = [
      ["flat", () => 0],
      ["uphill", (_, z) => z * 0.35],
      ["across", (x) => x * 0.35],
    ];
    for (const id of MODELS) {
      const rig = buildAnimal(id, "#46b4e8");
      const moves = id === "lion" || id === "turtle" ? [CELEBRATIONS[id], ...DANCES.map((d) => wornDance(d)!)] : [CELEBRATIONS[id]];
      for (const move of moves)
        for (const [where, floor] of floors) {
          rig.body.position.set(0, 0, 0);
          rig.body.rotation.set(0, 0, 0);
          rig.root.position.set(0, 0, 0);
          const rest = Math.min(0, lowest(rig, floor));
          // (It's lifted by its corners, not every last vertex: a ship ten meters long can be a finger's width out.)
          const slack = 0.05 * Math.max(1, rig.size.z / 4);
          let n = 0;
          frames(move, (s, o) => {
            if (n++ % 4) return;
            rig.body.position.set(0, 0, 0);
            rig.body.rotation.set(0, 0, 0);
            celebrateBody(rig, o, s, move.time, false, floor);
            const low = lowest(rig, floor);
            // Never lower than it stood; and all of it clear once it's under way, slope or no.
            const mid = s > 0.35 && s < move.time - 0.4;
            expect(low, `${id}'s ${move.name}, ${where}, at ${s.toFixed(2)}`).toBeGreaterThan(mid ? -slack : rest - slack);
          });
        }
    }
  }, 120_000);

  it("wait for the fight to be over, and are let go if it isn't soon", () => {
    const move = CELEBRATIONS.wolf;
    const quiet = newParty(move);
    let t = 0;
    while (quiet.t < 0) {
      expect(stepParty(quiet, t > 1, DT, () => {})).toBe(true);
      t += DT;
    }
    expect(t).toBeGreaterThan(1 + PARTY_CALM - 0.05);
    expect(t).toBeLessThan(1 + PARTY_CALM + 0.1);
    const busy = newParty(move);
    t = 0;
    while (stepParty(busy, false, DT, () => {})) t += DT;
    expect(busy.t).toBeLessThan(0);
    expect(t).toBeLessThan(PARTY_WAIT + 0.1);
  });

  it("are cut short by a fight, without spinning all the way back", () => {
    const party = newParty(CELEBRATIONS.turtle, true);
    const seen: PartyCue[] = [];
    while (party.t < 1.9) stepParty(party, true, DT, (c) => seen.push(c));
    const o = partyPose();
    const before = poseOf(party, o).ry;
    expect(Math.abs(before)).toBeLessThanOrEqual(Math.PI);
    const cues = seen.length;
    let n = 0;
    while (stepParty(party, n > 0, DT, (c) => seen.push(c))) {
      n++;
      expect(Math.abs(poseOf(party, o).ry)).toBeLessThanOrEqual(Math.PI);
    }
    // Over in a blink, and nothing more goes off.
    expect(n).toBeLessThan(14);
    expect(seen).toHaveLength(cues);
  });

  it("give way to an earned dance on your own animal, and nobody loses one", () => {
    expect(wornDance("spin")).toBeNull();
    expect(wornDance("tophat")).toBeNull();
    for (const d of DANCES) expect(wornDance(d)?.name).toBe(COSMETICS.find((c) => c.id === d)!.name);
    expect(DANCES).toEqual(["flip", "wiggle", "bounce", "twirl", "starjump", "victoryroll"]);
  });
});
