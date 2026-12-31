/**
 * CoD-bar 3D "Play of the Pop" highlight recorder/player + Top-3 Podium Taunt
 * Combos & Daily Challenge 3D hats.
 *
 * Perf guarantees:
 *  - Zero-GC pre-allocated TypedArray dual ring buffer (~96.2 KiB total).
 *  - Drives the real Three.js scene/camera at 120 fps (no MediaRecorder, no FBO).
 *  - Single-draw-call InstancedMesh burst FX shared between replay pops & taunts.
 *  - Full GPU geometry/material & DOM/listener cleanup on dispose().
 */
import * as THREE from "three";
import { navigable } from "./nav";
import { PALETTE, TEAMS } from "./palette";
import { surfaceHeight } from "./terrain";

// ---------------------------------------------------------------------------
// 1. ZERO-GC MATCH REPLAY RECORDER (DUAL RING BUFFER)
// ---------------------------------------------------------------------------

export const REPLAY_SAMPLE_HZ = 20;
const SAMPLE_DT = 1 / REPLAY_SAMPLE_HZ;
const RING_FRAMES = 80; // 4.0s rolling window
const CLIP_FRAMES = 64; // 3.2s captured highlight
const MAX_ACTORS = 24;
const ACTOR_STRIDE = 6; // x, y, z, heading, speed, steer
const MAX_FLAGS = 4;
const FLAG_STRIDE = 4; // x, y, z, carrierSlot (-1 ground/stand, -2 inactive)
const MAX_RING_EVENTS = 64;
const MAX_CLIP_EVENTS = 32;
const MAX_REPLAY_VIEWS = 12;

export const REPLAY_EVT_KO = 1;
export const REPLAY_EVT_CAPTURE = 2;
export const REPLAY_EVT_FLAG_BURST = 3;
export const REPLAY_EVT_BUZZER = 4;
export type ReplayEventKind = 1 | 2 | 3 | 4;

// Packed actorState bitmask
const ST_ALIVE = 1 << 0;
const ST_FLAG = 1 << 1;
const ST_BOOST = 1 << 2;
const ST_MEDIC = 1 << 3;
const ST_CRAFT_SHIFT = 4; // bits 4..6 -> craft 0..7

export interface ReplayActorSample {
  readonly id: number;
  readonly animalIdx: number;
  readonly team: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
  readonly speed: number;
  readonly steer: number;
  readonly alive: boolean;
  readonly hasFlag: boolean;
  readonly boost: boolean;
  readonly medic: boolean;
  readonly craft: number;
}

export interface ReplayFlagSample {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly carrierId: number; // -1 if not carried
  readonly team: 0 | 1;
  readonly active: boolean;
}

export interface ReplayEventOpts {
  carrierPop?: boolean;
  buzzer?: boolean;
  isHuman?: boolean;
}

export interface HighlightEventMeta {
  readonly time: number;
  readonly kind: ReplayEventKind;
  readonly actorId: number;
  readonly victimId: number;
  readonly victimName: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly team: 0 | 1;
}

export interface HighlightMeta {
  readonly heroSlot: number;
  readonly heroId: number;
  readonly heroName: string;
  readonly heroAnimal: string;
  readonly heroTeam: 0 | 1;
  readonly callout: string;
  readonly subtitle: string;
  readonly clipStart: number;
  readonly clipEnd: number;
  readonly peakTime: number;
  readonly peakX: number;
  readonly peakY: number;
  readonly peakZ: number;
  readonly primaryVictimSlot: number;
  readonly events: readonly HighlightEventMeta[];
}

interface ClipBuffer {
  frameCount: number;
  actorCount: number;
  flagCount: number;
  eventCount: number;
  readonly frameTimes: Float32Array;
  readonly actorPos: Float32Array;
  readonly actorState: Uint8Array;
  readonly flagPos: Float32Array;
  readonly flagTeam: Uint8Array;
  readonly actorId: Int32Array;
  readonly actorAnimal: Uint8Array;
  readonly actorTeam: Uint8Array;
  readonly evtTime: Float32Array;
  readonly evtKind: Uint8Array;
  readonly evtActor: Int8Array;
  readonly evtVictim: Int8Array;
  readonly evtTeam: Uint8Array;
  readonly evtFlags: Uint8Array; // bit0 carrierPop, bit1 buzzer, bit2 human
  readonly evtX: Float32Array;
  readonly evtY: Float32Array;
  readonly evtZ: Float32Array;
}

function allocBuffer(frames: number, maxEvents: number): ClipBuffer {
  return {
    frameCount: 0,
    actorCount: 0,
    flagCount: 0,
    eventCount: 0,
    frameTimes: new Float32Array(frames),
    actorPos: new Float32Array(frames * MAX_ACTORS * ACTOR_STRIDE),
    actorState: new Uint8Array(frames * MAX_ACTORS),
    flagPos: new Float32Array(frames * MAX_FLAGS * FLAG_STRIDE),
    flagTeam: new Uint8Array(MAX_FLAGS),
    actorId: new Int32Array(MAX_ACTORS),
    actorAnimal: new Uint8Array(MAX_ACTORS),
    actorTeam: new Uint8Array(MAX_ACTORS),
    evtTime: new Float32Array(maxEvents),
    evtKind: new Uint8Array(maxEvents),
    evtActor: new Int8Array(maxEvents),
    evtVictim: new Int8Array(maxEvents),
    evtTeam: new Uint8Array(maxEvents),
    evtFlags: new Uint8Array(maxEvents),
    evtX: new Float32Array(maxEvents),
    evtY: new Float32Array(maxEvents),
    evtZ: new Float32Array(maxEvents),
  };
}

export class MatchReplayRecorder {
  private readonly ring: ClipBuffer = allocBuffer(RING_FRAMES, MAX_RING_EVENTS);
  readonly clip: ClipBuffer = allocBuffer(CLIP_FRAMES, MAX_CLIP_EVENTS);

  private ringHead = 0;
  private evtHead = 0;
  private lastSampleTime = -1;
  private pendingEvalTime = -1;
  private pendingStartTime = -1;

  // Scratchpad arrays reused during scoring (zero GC)
  private readonly actorScoreScratch = new Float32Array(MAX_ACTORS);
  private readonly actorKoScratch = new Uint8Array(MAX_ACTORS);
  private readonly actorCapScratch = new Uint8Array(MAX_ACTORS);

  private bestScore = 0;
  private bestHeroSlot = -1;
  private bestPeakTime = 0;
  private bestPeakX = 0;
  private bestPeakY = 0;
  private bestPeakZ = 0;
  private bestPrimaryVictim = -1;
  private bestCallout = "PLAY OF THE POP";
  private bestSubtitle = "HIGHLIGHT REEL";

  reset(): void {
    this.ring.frameCount = 0;
    this.ring.actorCount = 0;
    this.ring.flagCount = 0;
    this.ring.eventCount = 0;
    this.clip.frameCount = 0;
    this.clip.actorCount = 0;
    this.clip.flagCount = 0;
    this.clip.eventCount = 0;
    this.ringHead = 0;
    this.evtHead = 0;
    this.lastSampleTime = -1;
    this.pendingEvalTime = -1;
    this.pendingStartTime = -1;
    this.bestScore = 0;
    this.bestHeroSlot = -1;
    this.bestPeakTime = 0;
    this.bestPrimaryVictim = -1;
    this.bestCallout = "PLAY OF THE POP";
    this.bestSubtitle = "HIGHLIGHT REEL";
  }

  private findOrAddSlot(id: number, animalIdx: number, team: number): number {
    const r = this.ring;
    for (let i = 0; i < r.actorCount; i++) {
      if (r.actorId[i] === id) {
        r.actorAnimal[i] = animalIdx;
        r.actorTeam[i] = team;
        return i;
      }
    }
    if (r.actorCount >= MAX_ACTORS) return -1;
    const slot = r.actorCount++;
    r.actorId[slot] = id;
    r.actorAnimal[slot] = animalIdx;
    r.actorTeam[slot] = team;
    return slot;
  }

  private findSlot(id: number): number {
    const r = this.ring;
    for (let i = 0; i < r.actorCount; i++) {
      if (r.actorId[i] === id) return i;
    }
    return -1;
  }

  /**
   * Call every sim tick. Internally throttled to 20 Hz; allocates 0 bytes.
   */
  sample(
    time: number,
    players: readonly ReplayActorSample[],
    flags: readonly ReplayFlagSample[],
  ): void {
    if (this.lastSampleTime >= 0 && time - this.lastSampleTime < SAMPLE_DT - 0.002) {
      return;
    }
    this.lastSampleTime = time;

    const r = this.ring;
    const frame = this.ringHead;
    r.frameTimes[frame] = time;

    const stateBase = frame * MAX_ACTORS;
    for (let i = 0; i < MAX_ACTORS; i++) r.actorState[stateBase + i] = 0;

    const posBase = frame * MAX_ACTORS * ACTOR_STRIDE;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const slot = this.findOrAddSlot(p.id, p.animalIdx, p.team);
      if (slot < 0) continue;
      const o = posBase + slot * ACTOR_STRIDE;
      r.actorPos[o] = p.x;
      r.actorPos[o + 1] = p.y;
      r.actorPos[o + 2] = p.z;
      r.actorPos[o + 3] = p.heading;
      r.actorPos[o + 4] = p.speed;
      r.actorPos[o + 5] = p.steer;
      let st = 0;
      if (p.alive) st |= ST_ALIVE;
      if (p.hasFlag) st |= ST_FLAG;
      if (p.boost) st |= ST_BOOST;
      if (p.medic) st |= ST_MEDIC;
      st |= (p.craft & 7) << ST_CRAFT_SHIFT;
      r.actorState[stateBase + slot] = st;
    }

    const fBase = frame * MAX_FLAGS * FLAG_STRIDE;
    const fCount = Math.min(flags.length, MAX_FLAGS);
    r.flagCount = fCount;
    for (let i = 0; i < fCount; i++) {
      const f = flags[i];
      const o = fBase + i * FLAG_STRIDE;
      r.flagPos[o] = f.x;
      r.flagPos[o + 1] = f.y;
      r.flagPos[o + 2] = f.z;
      r.flagPos[o + 3] = f.active ? (f.carrierId >= 0 ? this.findSlot(f.carrierId) : -1) : -2;
      r.flagTeam[i] = f.team;
    }

    this.ringHead = (this.ringHead + 1) % RING_FRAMES;
    if (r.frameCount < RING_FRAMES) r.frameCount++;

    if (this.pendingEvalTime >= 0 && time >= this.pendingEvalTime) {
      this.evaluateAndSnapshot(time);
      this.pendingEvalTime = -1;
      this.pendingStartTime = -1;
    }
  }

  /**
   * Record a highlight-worthy combat or objective event (zero GC).
   */
  recordEvent(
    time: number,
    kind: ReplayEventKind,
    actorId: number,
    victimId: number,
    x: number,
    y: number,
    z: number,
    team: 0 | 1,
    opts?: ReplayEventOpts,
  ): void {
    const r = this.ring;
    const aSlot = this.findSlot(actorId);
    if (aSlot < 0) return;
    const vSlot = victimId >= 0 ? this.findSlot(victimId) : -1;

    const idx = this.evtHead;
    r.evtTime[idx] = time;
    r.evtKind[idx] = kind;
    r.evtActor[idx] = aSlot;
    r.evtVictim[idx] = vSlot;
    r.evtTeam[idx] = team;
    let flags = 0;
    if (opts?.carrierPop) flags |= 1;
    if (opts?.buzzer) flags |= 2;
    if (opts?.isHuman) flags |= 4;
    r.evtFlags[idx] = flags;
    r.evtX[idx] = x;
    r.evtY[idx] = y;
    r.evtZ[idx] = z;

    this.evtHead = (this.evtHead + 1) % MAX_RING_EVENTS;
    if (r.eventCount < MAX_RING_EVENTS) r.eventCount++;

    // Allow 0.85s aftermath (extended up to +1.2s for rapid multi-KO chains)
    if (this.pendingStartTime < 0) {
      this.pendingStartTime = time;
      this.pendingEvalTime = time + 0.85;
    } else {
      this.pendingEvalTime = Math.min(this.pendingStartTime + 1.25, time + 0.72);
    }
  }

  private evaluateAndSnapshot(now: number): void {
    const r = this.ring;
    if (r.frameCount < 6 || r.eventCount === 0) return;

    const windowStart = now - 3.05;
    this.actorScoreScratch.fill(0);
    this.actorKoScratch.fill(0);
    this.actorCapScratch.fill(0);

    for (let k = 0; k < r.eventCount; k++) {
      const idx = (this.evtHead - 1 - k + MAX_RING_EVENTS) % MAX_RING_EVENTS;
      const t = r.evtTime[idx];
      if (t < windowStart) break;
      const a = r.evtActor[idx];
      if (a < 0 || a >= MAX_ACTORS) continue;

      const kind = r.evtKind[idx];
      const ef = r.evtFlags[idx];
      let pts = 0;

      if (kind === REPLAY_EVT_KO) {
        const prevKos = this.actorKoScratch[a]++;
        pts = 100 + (prevKos === 1 ? 140 : prevKos === 2 ? 200 : prevKos >= 3 ? 260 : 0);
        if (ef & 1) pts += 40; // carrier pop
      } else if (kind === REPLAY_EVT_CAPTURE) {
        this.actorCapScratch[a]++;
        pts = 210;
      } else if (kind === REPLAY_EVT_FLAG_BURST) {
        pts = 85;
      } else if (kind === REPLAY_EVT_BUZZER) {
        pts = 180;
      }

      if (ef & 2) pts += 160; // buzzer beater
      if (ef & 4) pts += 25; // slight human tie-breaker
      this.actorScoreScratch[a] += pts;
    }

    let topSlot = -1;
    let topScore = 0;
    for (let i = 0; i < r.actorCount; i++) {
      if (this.actorScoreScratch[i] > topScore) {
        topScore = this.actorScoreScratch[i];
        topSlot = i;
      }
    }
    if (topSlot < 0 || topScore <= this.bestScore) return;

    // Pick hero's peak moment (latest highest-impact event in window)
    let peakTime = now - 0.8;
    let peakWeight = -1;
    let peakX = 0;
    let peakY = 0;
    let peakZ = 0;
    let primaryVictim = -1;
    let hasBuzzer = false;
    let hasCarrierPop = false;
    let hasBurst = false;

    for (let k = 0; k < r.eventCount; k++) {
      const idx = (this.evtHead - 1 - k + MAX_RING_EVENTS) % MAX_RING_EVENTS;
      const t = r.evtTime[idx];
      if (t < windowStart) break;
      if (r.evtActor[idx] !== topSlot) continue;
      const kind = r.evtKind[idx];
      const ef = r.evtFlags[idx];
      if (ef & 2) hasBuzzer = true;
      if (ef & 1) hasCarrierPop = true;
      if (kind === REPLAY_EVT_FLAG_BURST) hasBurst = true;
      const w =
        kind === REPLAY_EVT_CAPTURE
          ? 4
          : kind === REPLAY_EVT_KO
            ? 3
            : kind === REPLAY_EVT_BUZZER
              ? 3.5
              : 2;
      if (w > peakWeight || (w === peakWeight && t > peakTime)) {
        peakWeight = w;
        peakTime = t;
        peakX = r.evtX[idx];
        peakY = r.evtY[idx];
        peakZ = r.evtZ[idx];
        primaryVictim = r.evtVictim[idx];
      }
    }

    const kos = this.actorKoScratch[topSlot];
    const caps = this.actorCapScratch[topSlot];
    let callout = "PLAY OF THE POP";
    let subtitle = "MATCH HIGHLIGHT";
    if (hasBuzzer && caps > 0) {
      callout = "BUZZER CAPTURE!";
      subtitle = "CLUTCH FINISH";
    } else if (kos >= 4) {
      callout = "MEGA POP!";
      subtitle = `${kos}× KNOCKOUT SPREE`;
    } else if (kos === 3) {
      callout = "TRIPLE POP!";
      subtitle = "3× RAPID KNOCKOUTS";
    } else if (kos === 2) {
      callout = "DOUBLE POP!";
      subtitle = "2× KNOCKOUT BURST";
    } else if (caps > 0) {
      callout = "FLAG CAPTURE!";
      subtitle = kos > 0 ? "SCORE & POP COMBO" : "CLUTCH DELIVERY";
    } else if (hasBuzzer) {
      callout = "BUZZER BEATER!";
      subtitle = "FINAL SECOND POP";
    } else if (hasCarrierPop) {
      callout = "CARRIER POP!";
      subtitle = "FLAG SHUTDOWN";
    } else if (hasBurst) {
      callout = "FLAG BURST!";
      subtitle = "SPEED PLAY";
    } else if (kos === 1) {
      callout = "BIG POP!";
      subtitle = "DIRECT KNOCKOUT";
    }

    this.snapshotRingToClip(peakTime - 1.95, peakTime + 1.05);
    this.bestScore = topScore;
    this.bestHeroSlot = topSlot;
    this.bestPeakTime = peakTime;
    this.bestPeakX = peakX;
    this.bestPeakY = peakY;
    this.bestPeakZ = peakZ;
    this.bestPrimaryVictim = primaryVictim;
    this.bestCallout = callout;
    this.bestSubtitle = subtitle;
  }

  private snapshotRingToClip(wantStart: number, wantEnd: number): void {
    const r = this.ring;
    const c = this.clip;
    const count = r.frameCount;
    if (count === 0) return;

    c.actorCount = r.actorCount;
    c.flagCount = r.flagCount;
    c.actorId.set(r.actorId.subarray(0, r.actorCount));
    c.actorAnimal.set(r.actorAnimal.subarray(0, r.actorCount));
    c.actorTeam.set(r.actorTeam.subarray(0, r.actorCount));
    c.flagTeam.set(r.flagTeam.subarray(0, r.flagCount));

    // Oldest ring index
    const oldest = (this.ringHead - count + RING_FRAMES) % RING_FRAMES;
    let outFrames = 0;
    for (let i = 0; i < count && outFrames < CLIP_FRAMES; i++) {
      const src = (oldest + i) % RING_FRAMES;
      const t = r.frameTimes[src];
      if (t < wantStart && count - i > CLIP_FRAMES - 4) continue;
      if (t > wantEnd && outFrames >= 12) break;

      c.frameTimes[outFrames] = t;
      const aSpan = MAX_ACTORS * ACTOR_STRIDE;
      c.actorPos.set(
        r.actorPos.subarray(src * aSpan, src * aSpan + aSpan),
        outFrames * aSpan,
      );
      c.actorState.set(
        r.actorState.subarray(src * MAX_ACTORS, src * MAX_ACTORS + MAX_ACTORS),
        outFrames * MAX_ACTORS,
      );
      const fSpan = MAX_FLAGS * FLAG_STRIDE;
      c.flagPos.set(
        r.flagPos.subarray(src * fSpan, src * fSpan + fSpan),
        outFrames * fSpan,
      );
      outFrames++;
    }
    c.frameCount = outFrames;

    // Copy events inside [clipStart, clipEnd] chronologically
    const clipStart = outFrames > 0 ? c.frameTimes[0] : wantStart;
    const clipEnd = outFrames > 0 ? c.frameTimes[outFrames - 1] : wantEnd;
    let outEvts = 0;
    const evtOldest = (this.evtHead - r.eventCount + MAX_RING_EVENTS) % MAX_RING_EVENTS;
    for (let i = 0; i < r.eventCount && outEvts < MAX_CLIP_EVENTS; i++) {
      const src = (evtOldest + i) % MAX_RING_EVENTS;
      const t = r.evtTime[src];
      if (t < clipStart - 0.05 || t > clipEnd + 0.05) continue;
      c.evtTime[outEvts] = t;
      c.evtKind[outEvts] = r.evtKind[src];
      c.evtActor[outEvts] = r.evtActor[src];
      c.evtVictim[outEvts] = r.evtVictim[src];
      c.evtTeam[outEvts] = r.evtTeam[src];
      c.evtFlags[outEvts] = r.evtFlags[src];
      c.evtX[outEvts] = r.evtX[src];
      c.evtY[outEvts] = r.evtY[src];
      c.evtZ[outEvts] = r.evtZ[src];
      outEvts++;
    }
    c.eventCount = outEvts;
  }

  hasClip(): boolean {
    return this.clip.frameCount >= 6;
  }

  /**
   * Call once when the match ends. Flushes any pending aftermath window and
   * falls back to the final 3.0s around `fallbackHeroId` if no events fired.
   */
  finalize(
    endTime: number,
    fallbackHeroId: number,
    nameOf: (id: number) => string,
    animalNameOf: (animalIdx: number) => string,
    visTeamOf: (team: number) => 0 | 1,
  ): HighlightMeta | null {
    if (this.pendingEvalTime >= 0) {
      this.evaluateAndSnapshot(endTime);
      this.pendingEvalTime = -1;
      this.pendingStartTime = -1;
    }

    if (this.clip.frameCount < 6) {
      // Fallback: snapshot the final 3.0s spotlighting #1 player
      if (this.ring.frameCount < 6) return null;
      this.snapshotRingToClip(endTime - 3.0, endTime);
      const heroSlot = Math.max(0, this.findSlot(fallbackHeroId));
      const c = this.clip;
      const midFrame = Math.floor(c.frameCount * 0.65);
      const o = (midFrame * MAX_ACTORS + heroSlot) * ACTOR_STRIDE;
      this.bestHeroSlot = heroSlot;
      this.bestPeakTime = c.frameTimes[midFrame];
      this.bestPeakX = c.actorPos[o];
      this.bestPeakY = c.actorPos[o + 1];
      this.bestPeakZ = c.actorPos[o + 2];
      this.bestPrimaryVictim = -1;
      this.bestCallout = "FINAL PUSH";
      this.bestSubtitle = "MVP SPOTLIGHT";
    }

    const c = this.clip;
    if (c.frameCount < 6 || this.bestHeroSlot < 0) return null;

    const heroId = c.actorId[this.bestHeroSlot];
    const heroAnimalIdx = c.actorAnimal[this.bestHeroSlot];
    const heroTeam = visTeamOf(c.actorTeam[this.bestHeroSlot]);
    const events: HighlightEventMeta[] = [];
    for (let i = 0; i < c.eventCount; i++) {
      const aSlot = c.evtActor[i];
      const vSlot = c.evtVictim[i];
      const vId = vSlot >= 0 ? c.actorId[vSlot] : -1;
      events.push({
        time: c.evtTime[i],
        kind: c.evtKind[i] as ReplayEventKind,
        actorId: aSlot >= 0 ? c.actorId[aSlot] : -1,
        victimId: vId,
        victimName: vId >= 0 ? nameOf(vId) : "",
        x: c.evtX[i],
        y: c.evtY[i],
        z: c.evtZ[i],
        team: visTeamOf(c.evtTeam[i]),
      });
    }

    const clipStart = c.frameTimes[0];
    const clipEnd = c.frameTimes[c.frameCount - 1];
    const peakTime = Math.min(clipEnd - 0.15, Math.max(clipStart + 0.25, this.bestPeakTime));

    return {
      heroSlot: this.bestHeroSlot,
      heroId,
      heroName: nameOf(heroId),
      heroAnimal: animalNameOf(heroAnimalIdx),
      heroTeam,
      callout: this.bestCallout,
      subtitle: this.bestSubtitle,
      clipStart,
      clipEnd,
      peakTime,
      peakX: this.bestPeakX,
      peakY: this.bestPeakY,
      peakZ: this.bestPeakZ,
      primaryVictimSlot: this.bestPrimaryVictim,
      events,
    };
  }
}

// ---------------------------------------------------------------------------
// 2. POOLED 1-DRAW-CALL 3D BURST & SHOCKWAVE FX (ZERO RUNTIME ALLOCS)
// ---------------------------------------------------------------------------

const BURST_POOL = 48;
const SHOCK_POOL = 3;

export class PodiumBurstPool {
  private readonly scene: THREE.Scene;
  private readonly mesh: THREE.InstancedMesh;
  private readonly geo: THREE.IcosahedronGeometry;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly px = new Float32Array(BURST_POOL);
  private readonly py = new Float32Array(BURST_POOL);
  private readonly pz = new Float32Array(BURST_POOL);
  private readonly vx = new Float32Array(BURST_POOL);
  private readonly vy = new Float32Array(BURST_POOL);
  private readonly vz = new Float32Array(BURST_POOL);
  private readonly age = new Float32Array(BURST_POOL);
  private readonly life = new Float32Array(BURST_POOL);
  private readonly size = new Float32Array(BURST_POOL);
  private cursor = 0;

  private readonly rings: THREE.Mesh[] = [];
  private readonly ringAge = new Float32Array(SHOCK_POOL);
  private readonly ringLife = new Float32Array(SHOCK_POOL);
  private ringGeo: THREE.RingGeometry;
  private ringCursor = 0;

  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.geo = new THREE.IcosahedronGeometry(0.32, 0);
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, BURST_POOL);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    for (let i = 0; i < BURST_POOL; i++) {
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.tmpColor.setHex(0xffd166));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    scene.add(this.mesh);

    this.ringGeo = new THREE.RingGeometry(0.65, 1.0, 24);
    this.ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < SHOCK_POOL; i++) {
      const m = new THREE.MeshBasicMaterial({
        color: 0xffe46b,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const r = new THREE.Mesh(this.ringGeo, m);
      r.visible = false;
      scene.add(r);
      this.rings.push(r);
    }
  }

  emit(x: number, y: number, z: number, colorHex: string | number, count = 18, shock = true): void {
    const palette = [colorHex, 0xffe46b, 0xffffff, 0xff5e7e];
    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % BURST_POOL;
      const a = (i / count) * Math.PI * 2 + (idx & 3) * 0.17;
      const spd = 4.2 + ((idx * 37) % 10) * 0.55;
      const up = 4.5 + ((idx * 19) % 10) * 0.45;
      this.px[idx] = x;
      this.py[idx] = y + 0.4;
      this.pz[idx] = z;
      this.vx[idx] = Math.cos(a) * spd;
      this.vy[idx] = up;
      this.vz[idx] = Math.sin(a) * spd;
      this.age[idx] = 0;
      this.life[idx] = 0.52 + ((idx * 13) % 7) * 0.06;
      this.size[idx] = 0.75 + ((idx * 11) % 5) * 0.22;
      this.tmpColor.set(palette[i % palette.length]);
      this.mesh.setColorAt(idx, this.tmpColor);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    if (shock) {
      const rIdx = this.ringCursor;
      this.ringCursor = (this.ringCursor + 1) % SHOCK_POOL;
      const ring = this.rings[rIdx];
      ring.position.set(x, surfaceHeight(x, z) + 0.14, z);
      ring.scale.set(0.4, 1, 0.4);
      ring.visible = true;
      (ring.material as THREE.MeshBasicMaterial).color.set(colorHex);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.92;
      this.ringAge[rIdx] = 0;
      this.ringLife[rIdx] = 0.45;
    }
  }

  update(dt: number): void {
    let dirty = false;
    for (let i = 0; i < BURST_POOL; i++) {
      const l = this.life[i];
      if (l <= 0) continue;
      dirty = true;
      const a = this.age[i] + dt;
      this.age[i] = a;
      if (a >= l) {
        this.life[i] = 0;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      this.vy[i] -= 15.5 * dt;
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      const k = 1 - a / l;
      const s = this.size[i] * k;
      this.dummy.position.set(this.px[i], this.py[i], this.pz[i]);
      this.dummy.rotation.set(a * 6, a * 8, a * 4);
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < SHOCK_POOL; i++) {
      const l = this.ringLife[i];
      if (l <= 0) continue;
      const a = this.ringAge[i] + dt;
      this.ringAge[i] = a;
      const ring = this.rings[i];
      if (a >= l) {
        this.ringLife[i] = 0;
        ring.visible = false;
        continue;
      }
      const k = a / l;
      const r = 0.5 + k * 5.6;
      ring.scale.set(r, 1, r);
      (ring.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.85;
    }
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
    for (const r of this.rings) {
      this.scene.remove(r);
      (r.material as THREE.Material).dispose();
    }
    this.ringGeo.dispose();
  }
}

// ---------------------------------------------------------------------------
// 3. PLAY OF THE POP 3D REPLAY RUNNER & CoD BROADCAST HUD
// ---------------------------------------------------------------------------

export interface ReplayPoseInput {
  animalIdx: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  steer: number;
  craft: number;
  hasFlag: boolean;
  boost: boolean;
  medic: boolean;
}

export interface ReplayFlagHandle {
  readonly root: THREE.Object3D;
}

/**
 * Mirrors TitleHost<PlayerView> in src/main.ts so podium-replay.ts drives real
 * Three.js riders, flags, shadows, and camera without coupling to main.ts internals.
 */
export interface ReplaySceneHost<V> {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  view(animalIdx: number, team: 0 | 1, isHero: boolean, medic: boolean): V;
  flag(team: 0 | 1): ReplayFlagHandle;
  wave(flag: ReplayFlagHandle, t: number, speed: number): void;
  setVisible(v: V, visible: boolean): void;
  animate(v: V, pose: ReplayPoseInput, ground: number, t: number, dt: number): void;
  drop(views: readonly V[], flags: readonly ReplayFlagHandle[]): void;
  setLiveVisible(visible: boolean): void;
}

const REPLAY_CSS = `
.fc-potp{position:absolute;inset:0;pointer-events:auto;touch-action:none;color:#fff;font-family:"Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden;--ink:${PALETTE.ink};z-index:20}
.fc-potp .bar-t,.fc-potp .bar-b{position:absolute;left:0;right:0;background:linear-gradient(180deg,rgba(16,14,32,.92),rgba(16,14,32,.78));pointer-events:none;transition:transform .32s cubic-bezier(.2,.9,.2,1)}
.fc-potp .bar-t{top:0;height:calc(max(12px,env(safe-area-inset-top)) + 44px);border-bottom:3px solid rgba(255,228,107,.35);transform:translateY(-100%)}
.fc-potp .bar-b{bottom:0;height:calc(max(12px,env(safe-area-inset-bottom)) + 88px);border-top:3px solid rgba(255,255,255,.16);background:linear-gradient(0deg,rgba(16,14,32,.96) 55%,rgba(16,14,32,.72) 100%);transform:translateY(100%)}
.fc-potp.on .bar-t,.fc-potp.on .bar-b{transform:none}
.fc-potp .flash{position:absolute;inset:0;background:radial-gradient(circle at 50% 48%,rgba(255,244,185,.78),rgba(255,214,82,.18) 46%,rgba(255,255,255,0) 72%);opacity:0;pointer-events:none;transition:opacity .08s}
.fc-potp .flash.hit{opacity:1}
.fc-potp .vignette{position:absolute;inset:0;box-shadow:inset 0 0 90px rgba(10,8,24,.58);pointer-events:none}
.fc-potp .bug{position:absolute;left:max(14px,env(safe-area-inset-left));top:calc(max(10px,env(safe-area-inset-top)) + 6px);display:flex;align-items:center;gap:8px;pointer-events:none}
.fc-potp .pill{display:inline-flex;align-items:center;gap:7px;padding:5px 12px;border-radius:999px;border:2.5px solid var(--ink);background:#1b1730;font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-weight:900;font-size:clamp(12px,1.4vw,15px);letter-spacing:.08em;box-shadow:0 3px 0 var(--ink)}
.fc-potp .dot{width:9px;height:9px;border-radius:50%;background:#ff3b5c;box-shadow:0 0 10px #ff3b5c;animation:fc-rec 1s infinite}
.fc-potp .slow{padding:4px 10px;border-radius:999px;border:2.5px solid var(--ink);background:#ffe46b;color:var(--ink);font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-weight:900;font-size:11px;letter-spacing:.08em;opacity:0;transform:scale(.82);transition:opacity .16s,transform .22s cubic-bezier(.3,1.7,.5,1)}
.fc-potp .slow.on{opacity:1;transform:scale(1)}
.fc-potp .skip{position:absolute;right:max(14px,env(safe-area-inset-right));top:calc(max(10px,env(safe-area-inset-top)) + 4px);padding:7px 16px 8px;border-radius:999px;border:3px solid var(--ink);background:linear-gradient(180deg,#fff,#e5e9f4);color:var(--ink);font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-weight:900;font-size:13px;letter-spacing:.06em;cursor:pointer;box-shadow:0 3px 0 var(--ink);min-height:36px}
.fc-potp .lower{position:absolute;left:max(16px,env(safe-area-inset-left));right:max(16px,env(safe-area-inset-right));bottom:calc(max(12px,env(safe-area-inset-bottom)) + 16px);display:flex;align-items:flex-end;justify-content:space-between;gap:12px;pointer-events:none}
.fc-potp .hero{display:flex;align-items:center;gap:12px;min-width:0;transform:translateX(-24px);opacity:0;transition:transform .38s cubic-bezier(.2,1.35,.4,1),opacity .26s}
.fc-potp.on .hero{transform:none;opacity:1}
.fc-potp .stripe{width:8px;align-self:stretch;border-radius:6px;background:var(--team);box-shadow:0 0 14px var(--team)}
.fc-potp .meta{min-width:0}
.fc-potp .kicker{display:inline-block;padding:2px 9px;border-radius:6px;background:var(--team);border:2px solid var(--ink);font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-weight:900;font-size:clamp(11px,1.25vw,13px);letter-spacing:.08em;color:#fff;box-shadow:0 2px 0 var(--ink)}
.fc-potp .hname{margin-top:3px;font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-weight:900;font-size:clamp(22px,3.2vw,36px);line-height:1.02;letter-spacing:.01em;color:#fff;-webkit-text-stroke:5px var(--ink);paint-order:stroke fill;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:58vw}
.fc-potp .sub{margin-top:1px;font-weight:800;font-size:clamp(11px,1.15vw,13px);opacity:.86;letter-spacing:.05em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fc-potp .feed{display:flex;flex-direction:column;align-items:flex-end;gap:5px;max-width:38vw}
.fc-potp .chip{padding:4px 10px;border-radius:10px;border:2.5px solid var(--ink);background:rgba(255,250,240,.96);color:var(--ink);font-weight:900;font-size:12px;letter-spacing:.03em;box-shadow:0 3px 0 var(--ink);animation:fc-chip .24s cubic-bezier(.2,1.6,.4,1);white-space:nowrap}
.fc-potp .scrub{position:absolute;left:max(16px,env(safe-area-inset-left));right:max(16px,env(safe-area-inset-right));bottom:calc(max(8px,env(safe-area-inset-bottom)) + 4px);height:6px;border-radius:999px;background:rgba(255,255,255,.18);pointer-events:none;overflow:visible}
.fc-potp .scrub i{display:block;height:100%;width:0;border-radius:999px;background:linear-gradient(90deg,var(--team),#ffe46b)}
.fc-potp .scrub b{position:absolute;top:50%;width:11px;height:11px;transform:translate(-50%,-50%) rotate(45deg);border:2px solid var(--ink);background:#ffe46b;border-radius:2px}
@keyframes fc-rec{0%,100%{opacity:1}50%{opacity:.28}}
@keyframes fc-chip{from{opacity:0;transform:translateX(14px) scale(.9)}to{opacity:1;transform:none}}
@media (max-width:539px){
.fc-potp .bar-t{height:calc(max(12px,env(safe-area-inset-top)) + 42px)}
.fc-potp .bar-b{height:calc(max(14px,env(safe-area-inset-bottom)) + 98px)}
.fc-potp .pill{font-size:11px;padding:4px 10px}
.fc-potp .skip{padding:6px 13px;font-size:12px;min-height:34px}
.fc-potp .lower{flex-direction:column;align-items:stretch;gap:6px;bottom:calc(max(14px,env(safe-area-inset-bottom)) + 16px)}
.fc-potp .hname{font-size:23px;-webkit-text-stroke-width:4px;max-width:84vw}
.fc-potp .feed{flex-direction:row;flex-wrap:wrap;justify-content:flex-start;max-width:100%}
.fc-potp .chip{font-size:10.5px;padding:3px 8px}
}
@media (max-height:520px){
.fc-potp .bar-t{height:40px}
.fc-potp .bar-b{height:68px}
.fc-potp .bug{top:6px}
.fc-potp .skip{top:4px;padding:4px 12px;min-height:30px;font-size:11px}
.fc-potp .lower{bottom:14px}
}
/* A phone sideways: no bars, so the play has the whole view. The words stand small along its edges. */
@media (max-height:520px){
.fc-potp .bar-t,.fc-potp .bar-b,.fc-potp .stripe,.fc-potp .sub{display:none}
.fc-potp .pill{padding:3px 9px;font-size:11px;border-width:2px;background:rgba(27,23,48,.7);box-shadow:none}
.fc-potp .slow{padding:2px 8px;font-size:10px;border-width:2px}
.fc-potp .skip{border-width:2.5px}
.fc-potp .meta{display:flex;align-items:center;gap:7px}
.fc-potp .kicker{flex:none;font-size:10.5px;padding:1px 7px}
.fc-potp .hname{margin:0;font-size:16px;-webkit-text-stroke-width:3.5px;max-width:34vw}
.fc-potp .chip{padding:2px 8px;font-size:10.5px;border-width:2px;box-shadow:none}
.fc-potp .chip:not(:last-child){display:none}
.fc-potp .scrub{height:4px}
.fc-potp .lower{bottom:calc(max(8px,env(safe-area-inset-bottom)) + 14px)}
.fc-potp .scrub b{width:8px;height:8px}
}
/* Upright (DS mode) the play has the upper screen to itself, and everything about it is on the lower one. */
.fc-ds .fc-potp .bar-t,.fc-ds .fc-potp .vignette{display:none}
.fc-ds .fc-potp .flash{inset:auto;left:var(--dsx);top:var(--dst);width:var(--dsw);height:var(--dsh)}
.fc-ds .fc-potp .bar-b{left:var(--dsx);top:var(--dsb);width:var(--dsw);height:var(--dsbh);bottom:auto;border:0;border-radius:14px;background:linear-gradient(180deg,#2b2450,#17132c);transform:none}
.fc-ds .fc-potp .bug{left:calc(var(--dsx) + 14px);top:calc(var(--dsb) + 16px)}
.fc-ds .fc-potp .skip{right:calc(var(--dsx) + 14px);top:calc(var(--dsb) + 12px)}
.fc-ds .fc-potp .lower{left:calc(var(--dsx) + 14px);right:calc(var(--dsx) + 14px);top:calc(var(--dsb) + 66px);bottom:calc(var(--dsbb) + 40px);flex-direction:column;align-items:stretch;justify-content:center;gap:14px}
.fc-ds .fc-potp .hname{font-size:clamp(26px,9vw,40px);max-width:100%}
.fc-ds .fc-potp .sub{white-space:normal;font-size:12px}
.fc-ds .fc-potp .feed{flex-direction:row;flex-wrap:wrap;justify-content:flex-start;max-width:100%;min-height:26px}
.fc-ds .fc-potp .chip{font-size:12px}
.fc-ds .fc-potp .scrub{left:calc(var(--dsx) + 16px);right:calc(var(--dsx) + 16px);bottom:calc(var(--dsbb) + 18px)}
`;
let replayStyled = false;

function lerpAngle(a: number, b: number, k: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

interface ReplayActorBinding<V> {
  readonly slot: number;
  readonly view: V;
  readonly pose: ReplayPoseInput;
}

export class PlayOfThePopRunner<V> {
  readonly el: HTMLElement;
  private readonly host: ReplaySceneHost<V>;
  private readonly clip: ClipBuffer;
  private readonly meta: HighlightMeta;
  private readonly onDone: () => void;
  private readonly fx: PodiumBurstPool;
  private readonly actors: ReplayActorBinding<V>[] = [];
  private readonly flags: ReplayFlagHandle[] = [];
  private readonly firedEvents: Uint8Array;

  private readonly flashEl: HTMLElement;
  private readonly slowEl: HTMLElement;
  private readonly feedEl: HTMLElement;
  private readonly progressEl: HTMLElement;

  private clipTime: number;
  private realAge = 0;
  private hitStopLeft = 0;
  private peakTriggered = false;
  private shakeAmp = 0;
  private orbitAngle = 0;
  private finished = false;
  private disposed = false;

  // Saved camera state restored cleanly on teardown
  private readonly savedFov: number;
  private readonly camPos = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private camInitialized = false;

  private readonly onKeyDown: (e: KeyboardEvent) => void;

  constructor(
    host: ReplaySceneHost<V>,
    recorder: MatchReplayRecorder,
    meta: HighlightMeta,
    parent: HTMLElement,
    onDone: () => void,
  ) {
    this.host = host;
    this.clip = recorder.clip;
    this.meta = meta;
    this.onDone = onDone;
    this.clipTime = meta.clipStart;
    this.savedFov = host.camera.fov;
    this.firedEvents = new Uint8Array(meta.events.length);
    this.fx = new PodiumBurstPool(host.scene);

    host.setLiveVisible(false);

    // Select up to MAX_REPLAY_VIEWS most relevant actors (hero, victims, flag carriers, nearest)
    const c = this.clip;
    const midFrame = Math.floor(c.frameCount * 0.55);
    const midBase = midFrame * MAX_ACTORS * ACTOR_STRIDE;
    const priority: Array<{ slot: number; dist: number }> = [];
    const mustInclude = new Set<number>([meta.heroSlot]);
    if (meta.primaryVictimSlot >= 0) mustInclude.add(meta.primaryVictimSlot);
    for (let i = 0; i < c.eventCount; i++) {
      if (c.evtActor[i] >= 0) mustInclude.add(c.evtActor[i]);
      if (c.evtVictim[i] >= 0) mustInclude.add(c.evtVictim[i]);
    }
    for (let slot = 0; slot < c.actorCount; slot++) {
      const o = midBase + slot * ACTOR_STRIDE;
      const dx = c.actorPos[o] - meta.peakX;
      const dz = c.actorPos[o + 2] - meta.peakZ;
      const dist = mustInclude.has(slot) ? -1000 + slot : Math.hypot(dx, dz);
      priority.push({ slot, dist });
    }
    priority.sort((a, b) => a.dist - b.dist);
    const chosen = priority.slice(0, MAX_REPLAY_VIEWS);

    for (const { slot } of chosen) {
      const isHero = slot === meta.heroSlot;
      const team = c.actorTeam[slot] === 0 ? 0 : 1;
      const st0 = c.actorState[slot];
      const medic = (st0 & ST_MEDIC) !== 0;
      const view = host.view(c.actorAnimal[slot], team, isHero, medic);
      this.actors.push({
        slot,
        view,
        pose: {
          animalIdx: c.actorAnimal[slot],
          x: 0,
          y: 0,
          z: 0,
          heading: 0,
          speed: 0,
          steer: 0,
          craft: 0,
          hasFlag: false,
          boost: false,
          medic,
        },
      });
    }

    for (let i = 0; i < c.flagCount; i++) {
      this.flags.push(host.flag(c.flagTeam[i] === 0 ? 0 : 1));
    }

    // Build CoD-style broadcast overlay
    if (!replayStyled) {
      const st = document.createElement("style");
      st.textContent = REPLAY_CSS;
      document.head.appendChild(st);
      replayStyled = true;
    }

    const el = document.createElement("div");
    el.className = "fc-potp";
    el.style.setProperty("--team", TEAMS[meta.heroTeam].color);
    parent.appendChild(el);
    this.el = el;

    const add = (tag: string, cls: string, to: HTMLElement) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      to.appendChild(n);
      return n;
    };

    add("div", "vignette", el);
    this.flashEl = add("div", "flash", el);
    add("div", "bar-t", el);
    add("div", "bar-b", el);

    const bug = add("div", "bug", el);
    const pill = add("div", "pill", bug);
    add("span", "dot", pill);
    add("span", "", pill).textContent = "PLAY OF THE POP";
    this.slowEl = add("div", "slow", bug);
    this.slowEl.textContent = "SLOW-MO";

    const skipBtn = navigable(add("button", "skip", el) as HTMLButtonElement, {
      press: "down",
      primary: true,
      back: true,
    });
    skipBtn.type = "button";
    skipBtn.textContent = "SKIP ▸";
    skipBtn.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      this.skip();
    });

    const lower = add("div", "lower", el);
    const hero = add("div", "hero", lower);
    add("div", "stripe", hero);
    const metaBox = add("div", "meta", hero);
    add("div", "kicker", metaBox).textContent = meta.callout;
    add("div", "hname", metaBox).textContent = meta.heroName;
    add("div", "sub", metaBox).textContent =
      `${meta.heroAnimal.toUpperCase()} · ${meta.subtitle}`;

    this.feedEl = add("div", "feed", lower);

    const scrub = add("div", "scrub", el);
    this.progressEl = add("i", "", scrub);
    const marker = add("b", "", scrub);
    const dur = Math.max(0.1, meta.clipEnd - meta.clipStart);
    const peakPct = Math.min(94, Math.max(6, ((meta.peakTime - meta.clipStart) / dur) * 100));
    marker.style.left = `${peakPct.toFixed(1)}%`;

    el.addEventListener("pointerdown", (e) => e.stopPropagation());
    requestAnimationFrame(() => el.classList.add("on"));

    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "Enter" || e.code === "Escape") {
        e.preventDefault();
        this.skip();
      }
    };
    window.addEventListener("keydown", this.onKeyDown);
  }

  skip(): void {
    if (this.finished) return;
    this.finished = true;
    this.onDone();
  }

  /**
   * Advances 3D replay actors, VFX, camera, and HUD. Returns `false` when done.
   */
  /** The match's clock at the moment on show: the tide stands where it stood then. */
  get matchTime(): number {
    return this.clipTime;
  }

  update(rawDt: number, realTime: number): boolean {
    if (this.finished || this.disposed) return false;
    const dt = Math.min(rawDt, 0.05);
    this.realAge += dt;

    const { meta, clip } = this;
    const dur = Math.max(0.1, meta.clipEnd - meta.clipStart);

    // Hit-stop + slow-mo impact envelope around peakTime
    let timeScale = 1.0;
    const relPeak = this.clipTime - meta.peakTime;

    if (!this.peakTriggered && relPeak >= -0.02) {
      this.peakTriggered = true;
      this.hitStopLeft = 0.06; // crisp 60ms CoD impact freeze
      this.shakeAmp = 0.26;
      this.fx.emit(meta.peakX, meta.peakY + 0.5, meta.peakZ, TEAMS[meta.heroTeam].color, 24, true);
      this.flashEl.classList.add("hit");
      window.setTimeout(() => this.flashEl.classList.remove("hit"), 110);
    }

    if (this.hitStopLeft > 0) {
      this.hitStopLeft -= dt;
      timeScale = 0.04;
    } else if (relPeak > -0.08 && relPeak < 0.34) {
      // Smooth dip to 0.26x slow-mo during peak impact & follow-through
      const slowK = relPeak < 0.16 ? 1 : 1 - (relPeak - 0.16) / 0.18;
      timeScale = 1 - 0.74 * Math.max(0, Math.min(1, slowK));
    }

    this.slowEl.classList.toggle("on", timeScale < 0.65);

    const simDt = dt * timeScale;
    this.clipTime = Math.min(meta.clipEnd, this.clipTime + simDt);

    // Trigger synced 3D bursts & broadcast kill-feed chips
    for (let i = 0; i < meta.events.length; i++) {
      if (this.firedEvents[i]) continue;
      const ev = meta.events[i];
      if (this.clipTime >= ev.time) {
        this.firedEvents[i] = 1;
        this.fx.emit(ev.x, ev.y + 0.4, ev.z, TEAMS[ev.team].color, 16, true);
        if (ev.actorId === meta.heroId) {
          this.shakeAmp = Math.max(this.shakeAmp, 0.18);
          this.pushFeedChip(ev);
        }
      }
    }

    // Locate bracketing keyframes [f0, f1] for smooth 120fps interpolation
    let f0 = 0;
    const last = clip.frameCount - 1;
    while (f0 < last - 1 && clip.frameTimes[f0 + 1] <= this.clipTime) f0++;
    const f1 = Math.min(last, f0 + 1);
    const span = Math.max(0.0001, clip.frameTimes[f1] - clip.frameTimes[f0]);
    const alpha = Math.max(0, Math.min(1, (this.clipTime - clip.frameTimes[f0]) / span));

    const posBase0 = f0 * MAX_ACTORS * ACTOR_STRIDE;
    const posBase1 = f1 * MAX_ACTORS * ACTOR_STRIDE;
    const stBase0 = f0 * MAX_ACTORS;

    let heroX = meta.peakX;
    let heroY = meta.peakY;
    let heroZ = meta.peakZ;
    let heroHeading = 0;
    let victimX = meta.peakX;
    let victimY = meta.peakY;
    let victimZ = meta.peakZ;
    let hasVictimPos = false;

    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      const st = clip.actorState[stBase0 + a.slot];
      const alive = (st & ST_ALIVE) !== 0;
      this.host.setVisible(a.view, alive);
      if (!alive) continue;

      const o0 = posBase0 + a.slot * ACTOR_STRIDE;
      const o1 = posBase1 + a.slot * ACTOR_STRIDE;
      const p = a.pose;
      p.x = clip.actorPos[o0] + (clip.actorPos[o1] - clip.actorPos[o0]) * alpha;
      p.y = clip.actorPos[o0 + 1] + (clip.actorPos[o1 + 1] - clip.actorPos[o0 + 1]) * alpha;
      p.z = clip.actorPos[o0 + 2] + (clip.actorPos[o1 + 2] - clip.actorPos[o0 + 2]) * alpha;
      p.heading = lerpAngle(clip.actorPos[o0 + 3], clip.actorPos[o1 + 3], alpha);
      p.speed = clip.actorPos[o0 + 4] + (clip.actorPos[o1 + 4] - clip.actorPos[o0 + 4]) * alpha;
      p.steer = clip.actorPos[o0 + 5] + (clip.actorPos[o1 + 5] - clip.actorPos[o0 + 5]) * alpha;
      p.hasFlag = (st & ST_FLAG) !== 0;
      p.boost = (st & ST_BOOST) !== 0;
      p.medic = (st & ST_MEDIC) !== 0;
      p.craft = (st >> ST_CRAFT_SHIFT) & 7;

      const ground = surfaceHeight(p.x, p.z);
      this.host.animate(a.view, p, ground, realTime, Math.max(0.001, simDt));

      if (a.slot === meta.heroSlot) {
        heroX = p.x;
        heroY = p.y;
        heroZ = p.z;
        heroHeading = p.heading;
      } else if (a.slot === meta.primaryVictimSlot) {
        victimX = p.x;
        victimY = p.y;
        victimZ = p.z;
        hasVictimPos = true;
      }
    }

    // Interpolate 3D flags
    const fBase0 = f0 * MAX_FLAGS * FLAG_STRIDE;
    const fBase1 = f1 * MAX_FLAGS * FLAG_STRIDE;
    for (let i = 0; i < this.flags.length; i++) {
      const fl = this.flags[i];
      const o0 = fBase0 + i * FLAG_STRIDE;
      const o1 = fBase1 + i * FLAG_STRIDE;
      const active = clip.flagPos[o0 + 3] > -1.5;
      fl.root.visible = active;
      if (!active) continue;
      const fx = clip.flagPos[o0] + (clip.flagPos[o1] - clip.flagPos[o0]) * alpha;
      const fy = clip.flagPos[o0 + 1] + (clip.flagPos[o1 + 1] - clip.flagPos[o0 + 1]) * alpha;
      const fz = clip.flagPos[o0 + 2] + (clip.flagPos[o1 + 2] - clip.flagPos[o0 + 2]) * alpha;
      fl.root.position.set(fx, fy, fz);
      this.host.wave(fl, realTime, 1.4);
    }

    this.fx.update(dt * Math.max(0.35, timeScale));
    this.updateCamera(dt, heroX, heroY, heroZ, heroHeading, victimX, victimY, victimZ, hasVictimPos, timeScale);

    const pct = Math.min(100, Math.max(0, ((this.clipTime - meta.clipStart) / dur) * 100));
    this.progressEl.style.width = `${pct.toFixed(1)}%`;

    if (this.clipTime >= meta.clipEnd - 0.005 || this.realAge >= 5.2) {
      this.skip();
      return false;
    }
    return true;
  }

  private pushFeedChip(ev: HighlightEventMeta): void {
    const chip = document.createElement("div");
    chip.className = "chip";
    if (ev.kind === REPLAY_EVT_KO) {
      chip.textContent = ev.victimName ? `💥 POPPED ${ev.victimName.toUpperCase()}` : "💥 KNOCKOUT!";
    } else if (ev.kind === REPLAY_EVT_CAPTURE) {
      chip.textContent = "🚩 FLAG CAPTURED!";
    } else if (ev.kind === REPLAY_EVT_FLAG_BURST) {
      chip.textContent = "⚡ FLAG BURST!";
    } else {
      chip.textContent = "🔥 CLUTCH PLAY!";
    }
    this.feedEl.appendChild(chip);
    while (this.feedEl.children.length > 3) {
      this.feedEl.firstElementChild?.remove();
    }
  }

  private updateCamera(
    dt: number,
    hx: number,
    hy: number,
    hz: number,
    heading: number,
    vx: number,
    vy: number,
    vz: number,
    hasVictim: boolean,
    timeScale: number,
  ): void {
    const cam = this.host.camera;
    const isSlow = timeScale < 0.7;
    if (isSlow) this.orbitAngle += dt * 0.58; // ~22 deg dramatic slow-mo sweep

    // Portrait phones widen distance slightly so hero + impact stay framed cleanly
    const portrait = cam.aspect < 0.85;
    const distScale = (isSlow ? 0.78 : 1.0) * (portrait ? 1.18 : 1.0);
    const back = 6.6 * distScale;
    const side = (isSlow ? 2.4 : 1.7) * distScale;
    const up = (isSlow ? 2.2 : 2.8) * (portrait ? 1.08 : 1.0);

    const a = heading + this.orbitAngle;
    const fwdX = Math.sin(a);
    const fwdZ = Math.cos(a);
    const rightX = Math.cos(a);
    const rightZ = -Math.sin(a);

    const wantX = hx - fwdX * back + rightX * side;
    const wantZ = hz - fwdZ * back + rightZ * side;
    const groundAtCam = surfaceHeight(wantX, wantZ);
    const wantY = Math.max(groundAtCam + 1.45, hy + up);

    // Frame hero + target/peak midpoint so the actual pop/collision is front-and-center
    const focusX = hasVictim && Math.hypot(vx - hx, vz - hz) < 18 ? hx * 0.68 + vx * 0.32 : hx + fwdX * 1.4;
    const focusY = (hasVictim ? hy * 0.72 + vy * 0.28 : hy) + 0.95;
    const focusZ = hasVictim && Math.hypot(vx - hx, vz - hz) < 18 ? hz * 0.68 + vz * 0.32 : hz + fwdZ * 1.4;

    if (!this.camInitialized) {
      this.camPos.set(wantX, wantY, wantZ);
      this.camLook.set(focusX, focusY, focusZ);
      this.camInitialized = true;
    } else {
      const posK = 1 - Math.exp(-dt * (isSlow ? 9 : 6.5));
      const lookK = 1 - Math.exp(-dt * 11);
      this.camPos.lerp(new THREE.Vector3(wantX, wantY, wantZ), posK);
      this.camLook.lerp(new THREE.Vector3(focusX, focusY, focusZ), lookK);
    }

    // Damped micro camera shake on pop impact
    let sx = 0;
    let sy = 0;
    if (this.shakeAmp > 0.005) {
      sx = Math.sin(this.realAge * 58) * this.shakeAmp;
      sy = Math.cos(this.realAge * 71) * this.shakeAmp * 0.7;
      this.shakeAmp *= Math.exp(-dt * 9.5);
    }

    cam.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    cam.lookAt(this.camLook);

    const targetFov = isSlow ? 44 : portrait ? 62 : 57;
    if (Math.abs(cam.fov - targetFov) > 0.05) {
      cam.fov += (targetFov - cam.fov) * (1 - Math.exp(-dt * 8));
      cam.updateProjectionMatrix();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener("keydown", this.onKeyDown);
    this.el.remove();
    this.fx.dispose();
    this.host.drop(
      this.actors.map((a) => a.view),
      this.flags,
    );
    this.host.camera.fov = this.savedFov;
    this.host.camera.updateProjectionMatrix();
    this.host.setLiveVisible(true);
  }
}

// ---------------------------------------------------------------------------
// 4. TOP-3 PODIUM TAUNT COMBOS & DAILY CHALLENGE 3D HATS
// ---------------------------------------------------------------------------

export type TauntDanceId = "starjump" | "victoryroll" | "spinflip" | "hopclap";
export type PodiumHatId = "flagcrown" | "beret" | "sunhalo";

export const TAUNT_DANCE_LABELS: Record<TauntDanceId, string> = {
  starjump: "STAR JUMP",
  victoryroll: "VICTORY ROLL",
  spinflip: "SPIN FLIP",
  hopclap: "HOP CLAP",
};

/** Seconds each takes, start to finish: whole hops and whole turns, so it ends as it stood. */
export const TAUNT_TIME: Record<TauntDanceId, number> = {
  starjump: (3 * Math.PI) / 5.2,
  victoryroll: 1.35,
  spinflip: 1.2,
  hopclap: (4 * Math.PI) / 6.8,
};

const KNOWN_DANCES: ReadonlySet<string> = new Set<TauntDanceId>([
  "starjump",
  "victoryroll",
  "spinflip",
  "hopclap",
]);

const KNOWN_HATS: ReadonlySet<string> = new Set<PodiumHatId>([
  "flagcrown",
  "beret",
  "sunhalo",
]);

export interface Top3Cosmetics {
  readonly dances: readonly TauntDanceId[];
  readonly hat: PodiumHatId | null;
}

export interface PodiumTauntSlot {
  readonly dances: readonly TauntDanceId[];
  /** What the button does next: 0 its animal's own celebration, then each of the dances. */
  next: number;
  /** The dance it's in the middle of, and how far into it (seconds). */
  dance: TauntDanceId | null;
  phase: number;
  hatGroup: THREE.Group | null;
}

/**
 * Resolves Top-3 podium cosmetics from unlocked Daily Challenge rewards.
 * Ranks 4 & 5 (rank >= 3) ALWAYS return empty dances & null hat.
 */
export function resolveTop3Cosmetics(
  rank: number,
  playerId: number,
  isHuman: boolean,
  unlockedDances: readonly string[],
  unlockedHats: readonly string[],
  equippedHat?: string | null,
): Top3Cosmetics {
  if (rank < 0 || rank >= 3) return { dances: [], hat: null };

  const validDances = unlockedDances.filter((d): d is TauntDanceId => KNOWN_DANCES.has(d));
  const validHats = unlockedHats.filter((h): h is PodiumHatId => KNOWN_HATS.has(h));

  if (isHuman) {
    const chosenHat =
      equippedHat && KNOWN_HATS.has(equippedHat) && validHats.includes(equippedHat as PodiumHatId)
        ? (equippedHat as PodiumHatId)
        : (validHats[validHats.length - 1] ?? null);
    return {
      dances: validDances.length > 0 ? validDances : ["starjump"],
      hat: chosenHat,
    };
  }

  // Bots in Top 3 showcase unlocked dances/hats deterministically by id
  const botDances: TauntDanceId[] =
    validDances.length > 0 ? validDances : ["starjump", "victoryroll"];
  const botHat: PodiumHatId | null =
    validHats.length > 0 ? validHats[Math.abs(playerId + rank) % validHats.length] : null;
  return { dances: botDances, hat: botHat };
}

/**
 * Builds a lightweight (<120 tris) 3D Daily Challenge hat and attaches it to
 * the rider's root/head. Dispose via `disposePodiumHat()` in endPodium().
 */
export function attachPodiumHat(
  root: THREE.Object3D,
  sizeY: number,
  hat: PodiumHatId,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `podium-hat-${hat}`;
  g.position.set(0, sizeY * 0.98, 0);

  if (hat === "flagcrown") {
    const gold = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      roughness: 0.28,
      metalness: 0.45,
    });
    const gemMat = new THREE.MeshStandardMaterial({
      color: 0xff4b5f,
      emissive: 0x66121f,
      roughness: 0.25,
    });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.25, 0.14, 12), gold);
    g.add(band);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.22, 4), gold);
      spike.position.set(Math.cos(a) * 0.23, 0.16, Math.sin(a) * 0.23);
      g.add(spike);
    }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), gemMat);
    gem.position.set(0, 0.04, 0.26);
    g.add(gem);
  } else if (hat === "beret") {
    const felt = new THREE.MeshStandardMaterial({ color: 0xe63956, roughness: 0.72 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x2b2340, roughness: 0.8 });
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 8), felt);
    cap.scale.set(1.18, 0.42, 1.12);
    cap.position.set(0.05, 0.07, 0);
    cap.rotation.z = -0.18;
    g.add(cap);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.11, 6), stemMat);
    stem.position.set(0.09, 0.21, 0);
    stem.rotation.z = -0.35;
    g.add(stem);
  } else {
    // sunhalo
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xffe86b, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.055, 8, 20), haloMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.28, 0);
    g.add(ring);
  }

  root.add(g);
  return g;
}

export function disposePodiumHat(hat: THREE.Group | null): void {
  if (!hat) return;
  hat.parent?.remove(hat);
  const seenGeo = new Set<THREE.BufferGeometry>();
  const seenMat = new Set<THREE.Material>();
  hat.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry) seenGeo.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) if (m) seenMat.add(m);
    }
  });
  for (const geo of seenGeo) geo.dispose();
  for (const mat of seenMat) mat.dispose();
}

/**
 * Applies a live Top-3 Daily Challenge dance pose directly to `rigRoot`.
 * Call ONLY for ranks 0..2 after `animate()`; ranks 3..4 stay untouched.
 */
export function applyPodiumTaunt(
  rigRoot: THREE.Object3D,
  baseY: number,
  baseHeading: number,
  sizeY: number,
  dance: TauntDanceId,
  phase: number,
  hatGroup: THREE.Group | null,
): void {
  let dy = 0;
  let dYaw = 0;
  let pitch = 0;
  let roll = 0;
  let sx = 1;
  let sy = 1;
  let sz = 1;

  if (dance === "starjump") {
    const p = phase * 5.2;
    const hop = Math.abs(Math.sin(p));
    dy = hop * Math.min(1.05, sizeY * 0.65);
    roll = Math.sin(p) * 0.24;
    pitch = -hop * 0.18;
    const stretch = 1 + (hop - 0.3) * 0.14;
    sy = stretch;
    sx = 1 / Math.sqrt(stretch);
    sz = sx;
  } else if (dance === "victoryroll") {
    const cycle = phase % 1.35;
    if (cycle < 0.78) {
      const k = cycle / 0.78;
      const ease = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      dy = Math.sin(k * Math.PI) * Math.min(1.35, sizeY * 0.85);
      roll = ease * Math.PI * 2;
      sy = 1 + Math.sin(k * Math.PI) * 0.12;
      sx = 1 / Math.sqrt(sy);
      sz = sx;
    } else {
      const k = (cycle - 0.78) / 0.57;
      const squash = Math.exp(-k * 6) * Math.cos(k * 16) * 0.14;
      sy = 1 - squash;
      sx = 1 + squash * 0.6;
      sz = sx;
    }
  } else if (dance === "spinflip") {
    const cycle = phase % 1.2;
    const k = Math.min(1, cycle / 0.85);
    dy = Math.sin(k * Math.PI) * Math.min(1.2, sizeY * 0.75);
    dYaw = k * Math.PI * 4;
    pitch = Math.sin(k * Math.PI) * 0.28;
  } else {
    // hopclap
    const beat = phase * 6.8;
    const bounce = Math.abs(Math.sin(beat));
    dy = bounce * Math.min(0.68, sizeY * 0.42);
    dYaw = Math.sin(beat * 0.5) * 0.38;
    roll = Math.cos(beat) * 0.18;
    sy = 1 + (bounce - 0.4) * 0.12;
    sx = 1 / Math.sqrt(sy);
    sz = sx;
  }

  rigRoot.position.y = baseY + dy;
  rigRoot.rotation.order = "YXZ";
  rigRoot.rotation.set(pitch, baseHeading + dYaw, roll);
  rigRoot.scale.set(sx, sy, sz);

  if (hatGroup && hatGroup.name === "podium-hat-sunhalo") hatGroup.rotation.y = phase * 1.4;
}
