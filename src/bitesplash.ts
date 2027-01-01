/**
 * What the Shark Carrier's bite does to the sea: water streaming off its bow as the jaws come up, a bow wave as it
 * lunges, and as they snap shut a crown of it thrown up, with a ring rolling out. (The ship's own moves are in
 * bitelook.ts.) All of it out of the pools main.ts already draws: drops (Fx), foam (DustPuffs) and rings on the water
 * (DustRings).
 */
import * as THREE from "three";
import { BITE } from "./bite";
import type { BiteLook } from "./bitelook";
import type { Fx } from "./fx";
import { SEA_Y } from "./terrain";
import { type DustPuffs, type DustRings, RingKind } from "./wash";

/** Where the ship is drawn: its middle, and the way its bow points. */
interface At {
  x: number;
  z: number;
  h: number;
}

const DROPS = ["#ffffff", "#e6fafd", "#a8e2ee", "#7fd0e6"].map((c) => new THREE.Color(c));
const UP = new THREE.Vector3(0, 1, 0);
const rand = Math.random;

export class BiteSplash {
  private drop = new THREE.Color();

  constructor(
    private fx: Fx,
    private puffs: DustPuffs,
    private rings: DustRings,
    /** The color of foam, and how the sky lights it. */
    private foam: THREE.Color,
    private light: THREE.Color,
  ) {}

  /** A drop at `along` the ship and `side` to its left, `up` over the water, thrown `vf` ahead, `vs` to the left and `vu` up. */
  private fling(at: At, along: number, side: number, up: number, vf: number, vs: number, vu: number, size: number): void {
    const s = Math.sin(at.h);
    const c = Math.cos(at.h);
    this.drop.copy(DROPS[(rand() * DROPS.length) | 0]).multiply(this.light);
    this.fx.spray(at.x + s * along + c * side, SEA_Y + up, at.z + c * along - s * side, s * vf + c * vs, vu, c * vf - s * vs, 0.7, this.drop, size, 19, 0.35, 1.5, SEA_Y - 0.4);
  }

  /** A puff of foam, likewise, growing from `from` to `to` meters over `life` seconds. */
  private froth(at: At, along: number, side: number, up: number, vf: number, vs: number, vu: number, from: number, to: number, life: number, alpha: number): void {
    const s = Math.sin(at.h);
    const c = Math.cos(at.h);
    this.puffs.add(at.x + s * along + c * side, SEA_Y + up, at.z + c * along - s * side, s * vf + c * vs, vu, c * vf - s * vs, from, to, life, alpha, this.foam);
  }

  /** Each frame of one, `amount` 0 to 1 by how much there should be of it. */
  frame(b: BiteLook, at: At, dt: number, amount: number): void {
    if (b.shut >= 0) {
      // The ring rolling out from where they shut.
      const u = b.shut / 0.95;
      if (b.spot && u < 1) this.rings.add(b.spot.x, SEA_Y, b.spot.z, UP, 2.4 + 9 * (1 - (1 - u) * (1 - u)), (1 - u) * 0.95, b.t, this.foam, RingKind.Water);
      return;
    }
    const some = (rate: number): number => {
      const n = rate * amount * dt;
      return Math.floor(n) + (rand() < n % 1 ? 1 : 0);
    };
    if (b.t < BITE.gape) {
      // Up it comes, and the sea runs off it; the stern digs in.
      for (let n = some(150); n > 0; n--) {
        const side = rand() < 0.5 ? -1 : 1;
        this.fling(at, 2.6 + rand() * 3.4, side * (0.5 + rand() * 1.1), 0.6 + rand() * 1.9, 0.5, side * (0.6 + rand() * 1.8), 0.6 + rand() * 1.6, 0.2);
      }
      for (let n = some(46); n > 0; n--) {
        const side = rand() < 0.5 ? -1 : 1;
        const fore = rand() < 0.5;
        this.froth(at, fore ? 3 + rand() * 2 : -4.6 + rand() * 1.6, side * (0.9 + rand()), 0.15, fore ? 0.5 : -1.5, side * (1.4 + rand() * 2.2), 0.5 + rand() * 0.6, 0.6, 2, 0.8, 0.6);
      }
      return;
    }
    // And away: a wave off each side of the bow, and a white road behind it.
    for (let n = some(330); n > 0; n--) {
      const side = rand() < 0.5 ? -1 : 1;
      this.fling(at, 2.5 + rand() * 3, side * (0.7 + rand() * 0.8), 0.2 + rand() * 0.6, 5 + rand() * 7, side * (4 + rand() * 7), 3 + rand() * 5.5, 0.27);
    }
    for (let n = some(110); n > 0; n--) {
      const side = rand() < 0.5 ? -1 : 1;
      this.froth(at, 4.5 - rand() * 9, side * (0.9 + rand() * 0.8), 0.15, 2, side * (2.5 + rand() * 4), 0.7 + rand() * 1.4, 0.8, 3.2, 0.9, 0.7);
    }
  }

  /** SNAP, with its jaws at (x, z): a crown of water round them, leaning the way the ship was going, and foam under it. */
  snap(at: At, x: number, z: number, amount: number): void {
    const jaws = { x, z, h: at.h };
    for (let n = Math.round(74 * amount); n > 0; n--) {
      // Most of it out of the corners of the mouth and ahead, little of it back over the deck.
      const a = (rand() + rand() - 1) * 2.5;
      const out = 3.5 + rand() * 7;
      this.fling(jaws, Math.cos(a) * 1.3, Math.sin(a) * 1.7, 0.3 + rand() * 0.5, Math.cos(a) * out + 2, Math.sin(a) * out, 6 + rand() * 10, 0.34);
    }
    for (let n = Math.round(26 * amount); n > 0; n--) {
      const a = rand() * Math.PI * 2;
      const out = 4 + rand() * 4.5;
      if (n % 4) this.froth(jaws, Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0.3, Math.cos(a) * out, Math.sin(a) * out, 0.5 + rand(), 1.2, 4, 1.2 + rand() * 0.5, 0.7);
      else this.froth(jaws, (rand() - 0.5) * 2, (rand() - 0.5) * 2, 0.6 + rand() * 1.4, 1, 0, 3 + rand() * 3, 1.4, 3.8, 1 + rand() * 0.4, 0.6);
    }
  }
}
