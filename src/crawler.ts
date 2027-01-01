/**
 * A ride's two crawler tracks, built of the toy box's parts from the shapes in trackshape.ts: the moving part of each,
 * in the three poses it blends through as it rolls, and the wheels inside it, which look the same however far they've
 * turned and so stay put with the body.
 */
import * as THREE from "three";
import { TIRE, farOnly, fine, finish, lit, part } from "./critters";
import { LINKS, PAINT, RUBBER, STEEL } from "./ride";
import { type Belt, trackLoop, trackShapes, trackWheels } from "./trackshape";

export interface Crawler {
  belt: Belt;
  /** How wide each track is, and how far its middle is from the ride's. */
  wide: number;
  out: number;
  /** Which of the belt's wheels drives it. */
  drive: number;
  /** A tall bar across each link, a bulldozer's, instead of two rubber pads. */
  bar?: boolean;
  /** The colors of its links, its bars and their tops, its teeth and the wheel they're on, and its other wheels' faces; `matte`: those are painted flat, not glossy. */
  steel: string;
  bars?: string;
  tips?: string;
  teeth: string;
  face: string;
  matte?: boolean;
}

/** What's packed between the links. */
const MUD = "#40342a";

const near = (geo: THREE.BufferGeometry, color: string, soft: number) => fine(finish(part(geo, color, false), soft));

/** One side's track, in three poses: as it stands, half a link on and a whole one (see `rolling`). */
export function crawlerTrack(c: Crawler, side: number): { track: THREE.Group; poses: THREE.Group[]; pitch: number } {
  const [track, ...poses] = [0, 0.5, 1].map((phase) => {
    const g = new THREE.Group();
    const s = trackShapes(c.belt, c.wide, side, c.drive, phase, c.bar);
    const links = lit(near(s.links, c.steel, LINKS));
    links.userData.ink = true;
    links.userData.outline = trackLoop(c.belt, c.wide, 36);
    const pads = c.bar ? near(s.pads, c.bars ?? c.steel, LINKS) : near(s.pads, TIRE, RUBBER);
    if (s.tips) g.add(lit(near(s.tips, c.tips ?? c.steel, LINKS)));
    g.add(links, ...[near(s.band, MUD, RUBBER), pads, near(s.teeth, c.teeth, LINKS), near(s.holes, "#14171d", RUBBER)].map(lit));
    if (!phase) g.add(farOnly(lit(part(trackLoop(c.belt, c.wide, 16), TIRE, false))));
    g.position.x = side * c.out;
    g.userData.side = side;
    return g;
  });
  return { track, poses, pitch: c.belt.pitch };
}

/** The wheels inside one side's track. */
export function crawlerWheels(c: Crawler, side: number): THREE.Mesh[] {
  return trackWheels(c.belt, c.wide, side, c.drive).flatMap(({ z, y, rubber, steel }) => {
    const parts = rubber ? [near(rubber, TIRE, RUBBER), near(steel, c.face, c.matte ? RUBBER : PAINT)] : [near(steel, c.teeth, STEEL)];
    for (const m of parts) m.position.set(side * c.out, y, z);
    return parts;
  });
}

/** What marks the ground under it, for the spray and the prints it leaves (see spray.ts): four empty wheels. */
export function crawlerMarks(c: Crawler, ahead: number): THREE.Group[] {
  return [-1, 1].flatMap((s) => [ahead, -ahead].map((z) => {
    const w = new THREE.Group();
    w.position.set(s * c.out, 0.3, z);
    w.userData.radius = 0.3;
    w.userData.tread = c.wide;
    return w;
  }));
}
