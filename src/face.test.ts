import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { EYE_SHAPE, type Face, faced, readFace } from "./face";

const FACE: Face = { eyes: [0.18, 0.1, 0.46, 0.13], blush: [0.3, -0.1, 0.44] };

/** A shape with its corners at these points. */
const at = (...points: Array<[number, number, number]>) => {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(points.flat()), 3));
  return geo;
};
/** How far out from an eye's middle a point is: 1 on the eyeball. */
const howFar = ({ eye }: { eye: [number, number, number] }) => Math.hypot(eye[0] / EYE_SHAPE[0], eye[1] / EYE_SHAPE[1], eye[2] / EYE_SHAPE[2]);

describe("faces", () => {
  it("tell every corner of a head where it is from the nearer eye, in eye radii", () => {
    const [sep, y, z, r] = FACE.eyes;
    const geo = faced(at([sep, y, z], [-sep, y, z], [sep, y, z + r * EYE_SHAPE[2]], [-sep, y + r * EYE_SHAPE[1], z], [0, -0.3, 0.1]), FACE);
    expect(howFar(readFace(geo, 0))).toBeCloseTo(0, 3);
    expect(howFar(readFace(geo, 1))).toBeCloseTo(0, 3);
    // On the front and on the top of an eyeball.
    expect(howFar(readFace(geo, 2))).toBeCloseTo(1, 2);
    expect(howFar(readFace(geo, 3))).toBeCloseTo(1, 2);
    // Down on the chin.
    expect(howFar(readFace(geo, 4))).toBeGreaterThan(2.5);
  });

  it("put the blush at its own spot on each cheek, fading to nothing about its rim", () => {
    const [sep, y, z] = FACE.blush!;
    const geo = faced(at([sep, y, z], [-sep, y, z], [sep, y + 0.2, z], [0, y, z]), FACE);
    const spot = (i: number) => Math.hypot(...readFace(geo, i).blush);
    expect(spot(0)).toBeCloseTo(0, 2);
    expect(spot(1)).toBeCloseTo(0, 2);
    expect(spot(2)).toBeGreaterThan(1.2);
    expect(spot(3)).toBeGreaterThan(1.2);
  });

  it("stay exact between corners, so a coarse head still gets a round socket and a soft round blush", () => {
    const [sep, y, z] = FACE.blush!;
    // Two corners 12 cm apart, either side of the blush: halfway along is its middle.
    const geo = faced(at([sep - 0.06, y, z], [sep + 0.06, y, z]), FACE);
    const a = readFace(geo, 0).blush;
    const b = readFace(geo, 1).blush;
    expect((a[0] + b[0]) / 2).toBeCloseTo(0, 2);
  });

  it("mark an eyeball by its own ball, the same way round on both sides, and carry its lids' color", () => {
    const [sep, y, z, r] = FACE.eyes;
    const lid = new THREE.Color("#f2b33d");
    // A corner to the animal's left of each eye's middle, on either eye.
    const ball = at([0.25, 0, 0.4]).attributes.position as THREE.BufferAttribute;
    for (const side of [-1, 1]) {
      const { eye, blush } = readFace(faced(at([side * sep + r / 2, y, z + r]), FACE, { ball, lid }), 0);
      expect(eye[0]).toBeCloseTo(0.5, 2);
      expect([eye[2], ...blush].map((v) => +v.toFixed(2))).toEqual([lid.r, lid.g, lid.b].map((v) => +v.toFixed(2)));
    }
  });

  it("find the sockets of a head that's turned, with eyes looking out to its sides", () => {
    const [sep, y, z, r] = FACE.eyes;
    const [turn, out] = [-0.8, 1.2];
    const up = new THREE.Vector3(0, 1, 0);
    for (const side of [-1, 1]) {
      // On the front of the eyeball, the way it looks.
      const p = new THREE.Vector3(0, 0, r * EYE_SHAPE[2]).applyAxisAngle(up, side * out).add(new THREE.Vector3(side * sep, y, z)).applyAxisAngle(up, turn);
      const { eye } = readFace(faced(at([p.x, p.y, p.z]), { ...FACE, turn, out }), 0);
      expect(eye[0]).toBeCloseTo(0, 2);
      expect(eye[1]).toBeCloseTo(0, 2);
      expect(eye[2]).toBeCloseTo(EYE_SHAPE[2], 2);
    }
  });

  it("carry how high the mouth is, and still say it's a face", () => {
    const mark = (face: Face) => faced(at([0, -0.155, 0.6]), face).attributes.aFace.getW(0);
    expect(mark(FACE)).toBeCloseTo(1, 4);
    const w = mark({ ...FACE, mouth: -0.155 });
    expect(w - 1).toBeCloseTo(-0.155, 3);
    // Over 0.5 is a face, under 0.98 has a mouth (see FACE_PARS_FRAGMENT).
    expect(w).toBeGreaterThan(0.5);
    expect(w).toBeLessThan(0.98);
  });

  it("say so where there's no face to paint, on a body or a wheel, and leave the blush off an animal with none", () => {
    expect(readFace(faced(at([0.18, 0.1, 0.46]), null), 0).on).toBe(false);
    const plain = readFace(faced(at([0.3, -0.1, 0.44]), { eyes: FACE.eyes }), 0);
    expect(plain.on).toBe(true);
    expect(Math.hypot(...plain.blush)).toBeGreaterThan(1.2);
  });
});
