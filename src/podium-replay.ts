/**
 * "Play of the Pop" — a zero-GC, low-memory 3-second match highlight recorder
 * and 3D backdrop replay screen that loops behind the win podium.
 *
 * Phone budget: ~57 KB of pre-allocated TypedArrays for the ring buffer + best
 * clip (0 heap allocations per match tick) and a single 384x216 CanvasTexture
 * (~330 KB GPU memory, 30 Hz redraw) disposed immediately on endPodium().
 */
import * as THREE from "three";
import { PALETTE, TEAMS } from "./palette";
import type { PodiumStage } from "./podium";
import type { Match, SimEvent } from "./sim";

export const REPLAY_SECONDS = 3.0;
export const REPLAY_HZ = 20;
export const REPLAY_FRAMES = Math.round(REPLAY_SECONDS * REPLAY_HZ); // 60 frames
export const REPLAY_ACTORS = 12;
export const REPLAY_FLAGS = 4;
export const REPLAY_EVENTS = 6;

const ACTOR_STRIDE = 6; // x, y, z, heading, flags, id
const FLAG_STRIDE = 4; // x, z, team, carried
const EVENT_STRIDE = 4; // kind, x, z, team

// Packed actor bitflags
const AF_TEAM = 1;
const AF_CARRY = 2;
const AF_STAR = 4;
const AF_ME = 8;
const AF_OUT = 16;
const AF_BOOST = 32;

// Event codes
export const EV_POP = 1;
export const EV_BANK = 2;
export const EV_GRAB = 3;
export const EV_RETURN = 4;
export const EV_BOOM = 5;
export const EV_SPECIAL = 6;

export interface HighlightClip {
  readonly frameCount: number;
  readonly hz: number;
  readonly duration: number;
  readonly starId: number;
  readonly starName: string;
  readonly starAnimal: string;
  readonly starTeam: 0 | 1;
  readonly tag: string;
  readonly score: number;
  readonly peakFrame: number;
  readonly actors: Float32Array;
  readonly actorCounts: Uint8Array;
  readonly flags: Float32Array;
  readonly flagCounts: Uint8Array;
  readonly events: Float32Array;
  readonly eventCounts: Uint8Array;
}

/**
 * Fixed-memory circular recorder. Allocated once and reused across matches so
 * recording never triggers GC pauses at 120 fps on phones.
 */
export class HighlightRecorder {
  // Rolling ring buffer (60 frames)
  private readonly ringActors = new Float32Array(REPLAY_FRAMES * REPLAY_ACTORS * ACTOR_STRIDE);
  private readonly ringActorCounts = new Uint8Array(REPLAY_FRAMES);
  private readonly ringFlags = new Float32Array(REPLAY_FRAMES * REPLAY_FLAGS * FLAG_STRIDE);
  private readonly ringFlagCounts = new Uint8Array(REPLAY_FRAMES);
  private readonly ringEvents = new Float32Array(REPLAY_FRAMES * REPLAY_EVENTS * EVENT_STRIDE);
  private readonly ringEventCounts = new Uint8Array(REPLAY_FRAMES);
  private readonly ringScores = new Float32Array(REPLAY_FRAMES);
  private readonly ringKos = new Uint8Array(REPLAY_FRAMES);
  private readonly ringBanks = new Uint8Array(REPLAY_FRAMES);
  private readonly ringReturns = new Uint8Array(REPLAY_FRAMES);
  private readonly ringStarIds = new Int16Array(REPLAY_FRAMES);

  // Frozen best highlight (chronological 0..bestFrames-1)
  private readonly bestActors = new Float32Array(REPLAY_FRAMES * REPLAY_ACTORS * ACTOR_STRIDE);
  private readonly bestActorCounts = new Uint8Array(REPLAY_FRAMES);
  private readonly bestFlags = new Float32Array(REPLAY_FRAMES * REPLAY_FLAGS * FLAG_STRIDE);
  private readonly bestFlagCounts = new Uint8Array(REPLAY_FRAMES);
  private readonly bestEvents = new Float32Array(REPLAY_FRAMES * REPLAY_EVENTS * EVENT_STRIDE);
  private readonly bestEventCounts = new Uint8Array(REPLAY_FRAMES);

  // Staging scratch for events arriving between 20 Hz samples (zero allocs)
  private readonly stageEvents = new Float32Array(REPLAY_EVENTS * EVENT_STRIDE);
  private stageEventCount = 0;
  private stageScore = 0;
  private stageKos = 0;
  private stageBanks = 0;
  private stageReturns = 0;
  private stageStarId = -1;
  private stageStarWeight = 0;

  // Scratch selection arrays for picking nearest actors (zero allocs)
  private readonly pickIds = new Int16Array(REPLAY_ACTORS);
  private readonly pickDists = new Float32Array(REPLAY_ACTORS);

  private head = 0;
  private filled = 0;
  private sampleAcc = 1 / REPLAY_HZ;
  private pendingCapture = 0;

  private bestScore = 0;
  private bestFrames = 0;
  private bestStarId = -1;
  private bestStarName = "YOU";
  private bestStarAnimal = "";
  private bestStarTeam: 0 | 1 = 0;
  private bestTag = "PLAY OF THE POP";
  private bestPeakFrame = 0;

  reset(): void {
    this.head = 0;
    this.filled = 0;
    this.sampleAcc = 1 / REPLAY_HZ;
    this.pendingCapture = 0;
    this.stageEventCount = 0;
    this.stageScore = 0;
    this.stageKos = 0;
    this.stageBanks = 0;
    this.stageReturns = 0;
    this.stageStarId = -1;
    this.stageStarWeight = 0;
    this.bestScore = 0;
    this.bestFrames = 0;
    this.bestStarId = -1;
    this.bestStarName = "YOU";
    this.bestStarAnimal = "";
    this.bestStarTeam = 0;
    this.bestTag = "PLAY OF THE POP";
    this.bestPeakFrame = 0;
    this.ringScores.fill(0);
    this.ringKos.fill(0);
    this.ringBanks.fill(0);
    this.ringReturns.fill(0);
    this.ringStarIds.fill(-1);
  }

  /** Approximate heap footprint of the pre-allocated buffers in bytes. */
  get memoryBytes(): number {
    return (
      this.ringActors.byteLength +
      this.ringActorCounts.byteLength +
      this.ringFlags.byteLength +
      this.ringFlagCounts.byteLength +
      this.ringEvents.byteLength +
      this.ringEventCounts.byteLength +
      this.ringScores.byteLength +
      this.ringKos.byteLength +
      this.ringBanks.byteLength +
      this.ringReturns.byteLength +
      this.ringStarIds.byteLength +
      this.bestActors.byteLength +
      this.bestActorCounts.byteLength +
      this.bestFlags.byteLength +
      this.bestFlagCounts.byteLength +
      this.bestEvents.byteLength +
      this.bestEventCounts.byteLength +
      this.stageEvents.byteLength +
      this.pickIds.byteLength +
      this.pickDists.byteLength
    );
  }

  /** Record one sim step's events and advance the 20 Hz ring sampler. */
  recordStep(
    m: Match,
    dt: number,
    myId: number,
    visTeam: (team: 0 | 1) => 0 | 1,
    resolveName: (id: number) => string,
  ): void {
    this.ingestEvents(m, m.events, myId, visTeam);
    this.sampleAcc += dt;
    const step = 1 / REPLAY_HZ;
    if (this.sampleAcc >= step) {
      this.sampleAcc -= step;
      if (this.sampleAcc >= step) this.sampleAcc = 0;
      this.writeSample(m, myId, visTeam, resolveName);
    }
  }

  private pushStageEvent(kind: number, x: number, z: number, team: 0 | 1): void {
    if (this.stageEventCount >= REPLAY_EVENTS) return;
    const o = this.stageEventCount * EVENT_STRIDE;
    this.stageEvents[o] = kind;
    this.stageEvents[o + 1] = x;
    this.stageEvents[o + 2] = z;
    this.stageEvents[o + 3] = team;
    this.stageEventCount++;
  }

  private bumpStar(id: number, weight: number): void {
    if (id < 0) return;
    if (weight >= this.stageStarWeight) {
      this.stageStarWeight = weight;
      this.stageStarId = id;
    }
  }

  private ingestEvents(
    m: Match,
    events: readonly SimEvent[],
    myId: number,
    visTeam: (team: 0 | 1) => 0 | 1,
  ): void {
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (e.kind === "pop") {
        const actor = e.by >= 0 && e.by < m.players.length ? m.players[e.by] : undefined;
        const team = actor ? visTeam(actor.team) : 0;
        const w = 32 + (e.by === myId ? 16 : 0) + (m.timeLeft <= 10 ? 15 : 0);
        this.stageScore += w;
        this.stageKos++;
        this.bumpStar(e.by >= 0 ? e.by : e.player, w);
        this.pushStageEvent(EV_POP, e.x, e.z, team);
        if (this.pendingCapture <= 0) this.pendingCapture = 13; // ~0.65s aftermath
      } else if (e.kind === "bank") {
        const w = 48 + (e.player === myId ? 18 : 0) + (m.timeLeft <= 10 ? 18 : 0);
        this.stageScore += w;
        this.stageBanks++;
        this.bumpStar(e.player, w);
        this.pushStageEvent(EV_BANK, e.x, e.z, visTeam(e.team));
        if (this.pendingCapture <= 0) this.pendingCapture = 13;
      } else if (e.kind === "return") {
        const w = 24 + (e.player === myId ? 12 : 0);
        this.stageScore += w;
        this.stageReturns++;
        this.bumpStar(e.player, w);
        this.pushStageEvent(EV_RETURN, e.x, e.z, visTeam(e.team));
        if (this.pendingCapture <= 0) this.pendingCapture = 12;
      } else if (e.kind === "grab") {
        const actor = m.players[e.player];
        const w = 16 + (e.player === myId ? 10 : 0);
        this.stageScore += w;
        this.bumpStar(e.player, w);
        this.pushStageEvent(EV_GRAB, e.x, e.z, actor ? visTeam(actor.team) : 0);
      } else if (e.kind === "boom") {
        const actor = m.players[e.player];
        const w = e.small ? 8 : 14;
        this.stageScore += w;
        this.bumpStar(e.player, w);
        this.pushStageEvent(EV_BOOM, e.x, e.z, actor ? visTeam(actor.team) : 0);
        if (!e.small && this.pendingCapture <= 0) this.pendingCapture = 12;
      } else if (e.kind === "netCatch" || e.kind === "sting") {
        const actor = m.players[e.by];
        const w = 12 + (e.by === myId ? 8 : 0);
        this.stageScore += w;
        this.bumpStar(e.by, w);
        this.pushStageEvent(EV_SPECIAL, e.x, e.z, actor ? visTeam(actor.team) : 0);
      }
    }
  }

  private writeSample(
    m: Match,
    myId: number,
    visTeam: (team: 0 | 1) => 0 | 1,
    resolveName: (id: number) => string,
  ): void {
    const slot = this.head;
    // Pick focus center: staged star if any, else human player, else player 0.
    const focusPlayer =
      (this.stageStarId >= 0 ? m.players[this.stageStarId] : undefined) ??
      m.players[myId] ??
      m.players[0];
    const fx = focusPlayer ? focusPlayer.x : 0;
    const fz = focusPlayer ? focusPlayer.z : 0;

    // Select up to REPLAY_ACTORS closest/most relevant players with zero allocations.
    let picked = 0;
    const players = m.players;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      const dx = p.x - fx;
      const dz = p.z - fz;
      // Prioritize star, human, and flag carriers by giving them a tiny effective distance.
      let d2 = dx * dx + dz * dz;
      if (p.id === this.stageStarId) d2 = -1000;
      else if (p.id === myId) d2 = -500;
      else if (p.carrying >= 0) d2 *= 0.25;
      else if (p.out > 0) d2 += 9000;

      if (picked < REPLAY_ACTORS) {
        this.pickIds[picked] = i;
        this.pickDists[picked] = d2;
        picked++;
      } else {
        // Find worst current slot
        let worst = 0;
        let worstD = this.pickDists[0];
        for (let j = 1; j < REPLAY_ACTORS; j++) {
          if (this.pickDists[j] > worstD) {
            worstD = this.pickDists[j];
            worst = j;
          }
        }
        if (d2 < worstD) {
          this.pickIds[worst] = i;
          this.pickDists[worst] = d2;
        }
      }
    }

    const aBase = slot * REPLAY_ACTORS * ACTOR_STRIDE;
    for (let i = 0; i < picked; i++) {
      const p = players[this.pickIds[i]];
      const o = aBase + i * ACTOR_STRIDE;
      let af = visTeam(p.team) === 1 ? AF_TEAM : 0;
      if (p.carrying >= 0) af |= AF_CARRY;
      if (p.id === this.stageStarId) af |= AF_STAR;
      if (p.id === myId) af |= AF_ME;
      if (p.out > 0) af |= AF_OUT;
      if (p.turboT > 0 || p.boostOn) af |= AF_BOOST;
      this.ringActors[o] = p.x;
      this.ringActors[o + 1] = p.y;
      this.ringActors[o + 2] = p.z;
      this.ringActors[o + 3] = p.heading;
      this.ringActors[o + 4] = af;
      this.ringActors[o + 5] = p.id;
    }
    this.ringActorCounts[slot] = picked;

    // Record up to REPLAY_FLAGS active flags
    const fBase = slot * REPLAY_FLAGS * FLAG_STRIDE;
    const fCount = Math.min(REPLAY_FLAGS, m.flags.length);
    for (let i = 0; i < fCount; i++) {
      const fl = m.flags[i];
      const o = fBase + i * FLAG_STRIDE;
      this.ringFlags[o] = fl.x;
      this.ringFlags[o + 1] = fl.z;
      this.ringFlags[o + 2] = visTeam(fl.team);
      this.ringFlags[o + 3] = fl.carrier >= 0 ? 1 : 0;
    }
    this.ringFlagCounts[slot] = fCount;

    // Commit staged events for this frame
    const eBase = slot * REPLAY_EVENTS * EVENT_STRIDE;
    for (let i = 0; i < this.stageEventCount; i++) {
      const so = i * EVENT_STRIDE;
      const eo = eBase + so;
      this.ringEvents[eo] = this.stageEvents[so];
      this.ringEvents[eo + 1] = this.stageEvents[so + 1];
      this.ringEvents[eo + 2] = this.stageEvents[so + 2];
      this.ringEvents[eo + 3] = this.stageEvents[so + 3];
    }
    this.ringEventCounts[slot] = this.stageEventCount;
    this.ringScores[slot] = this.stageScore;
    this.ringKos[slot] = this.stageKos;
    this.ringBanks[slot] = this.stageBanks;
    this.ringReturns[slot] = this.stageReturns;
    this.ringStarIds[slot] = this.stageStarId;

    // Reset staging counters
    this.stageEventCount = 0;
    this.stageScore = 0;
    this.stageKos = 0;
    this.stageBanks = 0;
    this.stageReturns = 0;
    this.stageStarId = -1;
    this.stageStarWeight = 0;

    this.head = (this.head + 1) % REPLAY_FRAMES;
    if (this.filled < REPLAY_FRAMES) this.filled++;

    if (this.pendingCapture > 0) {
      this.pendingCapture--;
      if (this.pendingCapture === 0) {
        this.evaluateWindow(m, myId, visTeam, resolveName, false);
      }
    }
  }

  private evaluateWindow(
    m: Match,
    myId: number,
    visTeam: (team: 0 | 1) => 0 | 1,
    resolveName: (id: number) => string,
    forceFallback: boolean,
  ): void {
    const count = this.filled;
    if (count < 2) return;
    const start = this.filled === REPLAY_FRAMES ? this.head : 0;

    let total = 0;
    let kos = 0;
    let banks = 0;
    let returns = 0;
    let peakScore = -1;
    let peakFrame = Math.floor(count * 0.6);
    let starId = myId;

    for (let i = 0; i < count; i++) {
      const idx = (start + i) % REPLAY_FRAMES;
      const sc = this.ringScores[idx];
      total += sc;
      kos += this.ringKos[idx];
      banks += this.ringBanks[idx];
      returns += this.ringReturns[idx];
      if (sc > peakScore && this.ringStarIds[idx] >= 0) {
        peakScore = sc;
        peakFrame = i;
        starId = this.ringStarIds[idx];
      }
    }

    // Multi-KO streak bonuses
    if (kos >= 3) total += 60;
    else if (kos === 2) total += 28;
    if (banks > 0 && kos > 0) total += 20;

    if (!forceFallback && (total <= 0 || total <= this.bestScore)) return;

    // Copy ring chronologically into pre-allocated best arrays (0 allocations!)
    const aRow = REPLAY_ACTORS * ACTOR_STRIDE;
    const fRow = REPLAY_FLAGS * FLAG_STRIDE;
    const eRow = REPLAY_EVENTS * EVENT_STRIDE;
    for (let i = 0; i < count; i++) {
      const idx = (start + i) % REPLAY_FRAMES;
      this.bestActors.set(this.ringActors.subarray(idx * aRow, (idx + 1) * aRow), i * aRow);
      this.bestActorCounts[i] = this.ringActorCounts[idx];
      this.bestFlags.set(this.ringFlags.subarray(idx * fRow, (idx + 1) * fRow), i * fRow);
      this.bestFlagCounts[i] = this.ringFlagCounts[idx];
      this.bestEvents.set(this.ringEvents.subarray(idx * eRow, (idx + 1) * eRow), i * eRow);
      this.bestEventCounts[i] = this.ringEventCounts[idx];
    }

    const star = m.players[starId] ?? m.players[myId] ?? m.players[0];
    this.bestScore = total;
    this.bestFrames = count;
    this.bestStarId = star ? star.id : myId;
    this.bestStarName = star ? resolveName(star.id) : "YOU";
    this.bestStarAnimal = star ? star.def.name : "";
    this.bestStarTeam = star ? visTeam(star.team) : 0;
    this.bestPeakFrame = peakFrame;
    this.bestTag =
      kos >= 4
        ? "MEGA POP!"
        : kos === 3
          ? "TRIPLE POP!"
          : kos === 2
            ? "DOUBLE POP!"
            : banks > 0
              ? "FLAG CAPTURE!"
              : returns > 0
                ? "CLUTCH SAVE!"
                : kos === 1
                  ? m.timeLeft <= 10 || m.over
                    ? "FINAL POP!"
                    : "BIG POP!"
                  : "MATCH REPLAY";
  }

  /** Produce the best 3-second highlight clip when the podium starts. */
  snapshot(
    m: Match,
    myId: number,
    visTeam: (team: 0 | 1) => 0 | 1,
    resolveName: (id: number) => string,
  ): HighlightClip | null {
    // Flush any pending capture window at the whistle (catches buzzer-beaters!).
    if (this.pendingCapture > 0) {
      this.pendingCapture = 0;
      this.evaluateWindow(m, myId, visTeam, resolveName, false);
    }
    if (this.bestFrames < 2) {
      this.evaluateWindow(m, myId, visTeam, resolveName, true);
    }
    if (this.bestFrames < 2) return null;

    return {
      frameCount: this.bestFrames,
      hz: REPLAY_HZ,
      duration: Math.max(0.5, this.bestFrames / REPLAY_HZ),
      starId: this.bestStarId,
      starName: this.bestStarName,
      starAnimal: this.bestStarAnimal,
      starTeam: this.bestStarTeam,
      tag: this.bestTag,
      score: this.bestScore,
      peakFrame: this.bestPeakFrame,
      actors: this.bestActors,
      actorCounts: this.bestActorCounts,
      flags: this.bestFlags,
      flagCounts: this.bestFlagCounts,
      events: this.bestEvents,
      eventCounts: this.bestEventCounts,
    };
  }
}

const CANVAS_W = 480;
const CANVAS_H = 270;
const REDRAW_STEP = 1 / 30; // 30 Hz redraw keeps phone CPU <0.3 ms/frame

/**
 * 3D "Play of the Pop" jumbotron backdrop rendered directly behind the 5 podium
 * riders in Three.js world space. Depth-tested so the top-3 riders and their
 * hats leap cleanly in front of it, and never overlapping HUD cards or buttons.
 */
export class PodiumReplayBackdrop {
  readonly root = new THREE.Group();
  private readonly clip: HighlightClip;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly texture: THREE.CanvasTexture;
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];

  private playTime = 0;
  private redrawAcc = REDRAW_STEP;
  private camX = 0;
  private camZ = 0;
  private camReady = false;

  constructor(clip: HighlightClip) {
    this.clip = clip;
    this.canvas = document.createElement("canvas");
    this.canvas.width = CANVAS_W;
    this.canvas.height = CANVAS_H;
    this.ctx = this.canvas.getContext("2d");

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;

    // Outer ink frame + gold highlight trim + 16:9 screen plane (3 simple meshes, 1 texture)
    const frameGeo = new THREE.PlaneGeometry(1.06, 1.095);
    const frameMat = new THREE.MeshBasicMaterial({ color: PALETTE.ink, toneMapped: false });
    const frameMesh = new THREE.Mesh(frameGeo, frameMat);
    frameMesh.position.z = -0.02;

    const rimGeo = new THREE.PlaneGeometry(1.028, 1.055);
    const rimMat = new THREE.MeshBasicMaterial({ color: "#ffd166", toneMapped: false });
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.position.z = -0.01;

    const screenGeo = new THREE.PlaneGeometry(1, 1);
    const screenMat = new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false });
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);

    this.geos.push(frameGeo, rimGeo, screenGeo);
    this.mats.push(frameMat, rimMat, screenMat);
    this.root.add(frameMesh, rimMesh, screenMesh);
    this.root.name = "podium-play-of-the-pop";

    // Draw frame 0 immediately so it never flashes blank.
    this.draw(0, false);
  }

  update(
    dt: number,
    stage: PodiumStage,
    dist: number,
    fovDeg: number,
    aspect: number,
    groundY: number,
    reduceMotion: boolean,
  ): void {
    // Position cleanly behind the back row of the 5-player podium (slot.back = 2.2m)
    // and in front of the winners' base arch so the base never clips through the screen.
    const back = 3.35;
    const totalDist = dist + back;
    const halfH = Math.tan(((fovDeg * Math.PI) / 180) / 2) * totalDist;
    const halfW = halfH * aspect;

    // Responsive sizing: wide cinematic backdrop on desktop, crisp upper-backdrop on upright phones
    const upright = aspect < 0.85;
    const screenW = upright ? Math.min(halfW * 1.46, 8.4) : Math.min(halfW * 0.62, 7.2);
    const screenH = screenW * (CANVAS_H / CANVAS_W);

    // Sit right behind and slightly above the top-3 riders so they leap in front of it,
    // while staying completely clear of the top VICTORY banner and bottom stats cards.
    const lift = upright ? groundY + screenH * 0.56 + 2.35 : groundY + screenH * 0.5 + 0.95;
    this.root.position.set(stage.x - stage.dx * back, lift, stage.z - stage.dz * back);
    this.root.rotation.set(0, Math.atan2(stage.dx, stage.dz), 0);
    this.root.scale.set(screenW, screenH, 1);

    this.playTime = (this.playTime + dt) % this.clip.duration;
    this.redrawAcc += dt;
    if (this.redrawAcc >= REDRAW_STEP) {
      this.redrawAcc = 0;
      this.draw(this.playTime, reduceMotion);
    }
  }

  private draw(playT: number, reduceMotion: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const clip = this.clip;
    const maxF = Math.max(1, clip.frameCount - 1);
    const exactF = Math.min(maxF, (playT / clip.duration) * maxF);
    const f0 = Math.floor(exactF);
    const f1 = Math.min(maxF, f0 + 1);
    const frac = exactF - f0;

    // Locate star player (or frame centroid) for smooth camera follow
    const target = this.focusAt(f0, f1, frac);
    if (!this.camReady) {
      this.camX = target.x;
      this.camZ = target.z;
      this.camReady = true;
    } else {
      this.camX += (target.x - this.camX) * 0.22;
      this.camZ += (target.z - this.camZ) * 0.22;
    }

    // Gentle zoom punch around the climax frame
    const distFromPeak = Math.abs(exactF - clip.peakFrame);
    const peakPulse = reduceMotion ? 0 : Math.max(0, 1 - distFromPeak / 10);
    const scale = 7.4 + peakPulse * 1.4; // pixels per world meter

    const cx = CANVAS_W * 0.5;
    const cy = CANVAS_H * 0.52;
    const toX = (wx: number) => cx + (wx - this.camX) * scale;
    const toY = (wz: number) => cy + (wz - this.camZ) * scale;

    // 1. Broadcast arena backdrop
    const grad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    grad.addColorStop(0, "#1c2b59");
    grad.addColorStop(0.55, "#243b70");
    grad.addColorStop(1, "#182548");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle moving world-space grid so speed and motion read immediately!
    const gridWorld = 6;
    const offX = ((-this.camX % gridWorld) + gridWorld) % gridWorld;
    const offZ = ((-this.camZ % gridWorld) + gridWorld) % gridWorld;
    ctx.strokeStyle = "rgba(130, 185, 255, 0.14)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = offX - 36; gx <= 36; gx += gridWorld) {
      const px = cx + gx * scale;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, CANVAS_H);
    }
    for (let gz = offZ - 24; gz <= 24; gz += gridWorld) {
      const py = cy + gz * scale;
      ctx.moveTo(0, py);
      ctx.lineTo(CANVAS_W, py);
    }
    ctx.stroke();

    // Soft spotlight glow behind action center
    const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, 130);
    glow.addColorStop(0, "rgba(255, 214, 102, 0.18)");
    glow.addColorStop(1, "rgba(255, 214, 102, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // 2. Flags on the field
    const flCount = clip.flagCounts[f0];
    const flBase = f0 * REPLAY_FLAGS * FLAG_STRIDE;
    for (let i = 0; i < flCount; i++) {
      const o = flBase + i * FLAG_STRIDE;
      const fx = toX(clip.flags[o]);
      const fy = toY(clip.flags[o + 1]);
      const team = clip.flags[o + 2] >= 0.5 ? 1 : 0;
      const carried = clip.flags[o + 3] >= 0.5;
      if (fx < -20 || fx > CANVAS_W + 20 || fy < -20 || fy > CANVAS_H + 20) continue;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.lineTo(0, -11);
      ctx.stroke();
      ctx.fillStyle = TEAMS[team].light;
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(carried ? 13 : 11, -7);
      ctx.lineTo(0, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 3. Motion trails (last 5 frames)
    const trailFrames = 5;
    const count0 = clip.actorCounts[f0];
    const aBase0 = f0 * REPLAY_ACTORS * ACTOR_STRIDE;
    const count1 = clip.actorCounts[f1];
    const aBase1 = f1 * REPLAY_ACTORS * ACTOR_STRIDE;

    for (let i = 0; i < count0; i++) {
      const o0 = aBase0 + i * ACTOR_STRIDE;
      const id = clip.actors[o0 + 5];
      const af = clip.actors[o0 + 4];
      if (af & AF_OUT) continue;
      const team = af & AF_TEAM ? 1 : 0;
      const isStar = id === clip.starId || Boolean(af & AF_STAR);

      // Interpolate current position with matching actor in f1
      let x = clip.actors[o0];
      let z = clip.actors[o0 + 2];
      let heading = clip.actors[o0 + 3];
      for (let j = 0; j < count1; j++) {
        const o1 = aBase1 + j * ACTOR_STRIDE;
        if (clip.actors[o1 + 5] === id) {
          x += (clip.actors[o1] - x) * frac;
          z += (clip.actors[o1 + 2] - z) * frac;
          let dh = clip.actors[o1 + 3] - heading;
          while (dh > Math.PI) dh -= Math.PI * 2;
          while (dh < -Math.PI) dh += Math.PI * 2;
          heading += dh * frac;
          break;
        }
      }

      const sx = toX(x);
      const sy = toY(z);
      if (sx < -24 || sx > CANVAS_W + 24 || sy < -24 || sy > CANVAS_H + 24) continue;

      // Draw short ribbon trail
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      for (let back = 1; back <= trailFrames; back++) {
        const fb = f0 - back;
        if (fb < 0) break;
        const cb = clip.actorCounts[fb];
        const bb = fb * REPLAY_ACTORS * ACTOR_STRIDE;
        for (let k = 0; k < cb; k++) {
          const ob = bb + k * ACTOR_STRIDE;
          if (clip.actors[ob + 5] === id) {
            ctx.lineTo(toX(clip.actors[ob]), toY(clip.actors[ob + 2]));
            break;
          }
        }
      }
      ctx.strokeStyle = isStar ? "rgba(255, 224, 102, 0.75)" : team === 0 ? "rgba(84, 210, 255, 0.45)" : "rgba(255, 107, 138, 0.45)";
      ctx.lineWidth = isStar ? 5 : 3;
      ctx.lineCap = "round";
      ctx.stroke();

      // Draw rider token
      ctx.save();
      ctx.translate(sx, sy);
      if (isStar) {
        ctx.strokeStyle = "#ffe46b";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 12.5 + peakPulse * 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Heading arrow + body circle
      ctx.rotate(Math.atan2(Math.sin(heading), Math.cos(heading)));
      ctx.fillStyle = TEAMS[team].color;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, isStar ? 8.5 : 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Nose pointer (in world coords, heading=0 faces +Z which is +Y on screen)
      ctx.fillStyle = isStar ? "#ffe46b" : "#ffffff";
      ctx.beginPath();
      ctx.moveTo(0, isStar ? 11 : 9);
      ctx.lineTo(-4, 4);
      ctx.lineTo(4, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      if (af & AF_CARRY) {
        ctx.fillStyle = "#ffe46b";
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx + 8, sy - 8, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // 4. Recent highlight events (comic starbursts over ~0.55s = 11 frames)
    const evWindow = 11;
    const minEvF = Math.max(0, f0 - evWindow);
    for (let ef = minEvF; ef <= f0; ef++) {
      const ec = clip.eventCounts[ef];
      const eb = ef * REPLAY_EVENTS * EVENT_STRIDE;
      const age = (exactF - ef) / evWindow;
      if (age < 0 || age > 1) continue;
      for (let i = 0; i < ec; i++) {
        const o = eb + i * EVENT_STRIDE;
        const kind = clip.events[o];
        const ex = toX(clip.events[o + 1]);
        const ey = toY(clip.events[o + 2]);
        const team = clip.events[o + 3] >= 0.5 ? 1 : 0;
        const r = 8 + age * (kind === EV_BANK || kind === EV_POP ? 30 : 22);
        const alpha = 1 - age;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = kind === EV_BANK ? "#ffe46b" : kind === EV_POP ? "#ff6b9a" : TEAMS[team].light;
        ctx.lineWidth = 4 * (1 - age * 0.5);
        ctx.beginPath();
        ctx.arc(ex, ey, r, 0, Math.PI * 2);
        ctx.stroke();

        if (kind === EV_POP || kind === EV_BANK || kind === EV_RETURN) {
          const label = kind === EV_BANK ? "FLAG!" : kind === EV_RETURN ? "SAVE!" : "POP!";
          ctx.font = '900 15px "Bricolage Grotesque", system-ui, sans-serif';
          ctx.textAlign = "center";
          ctx.lineWidth = 4;
          ctx.strokeStyle = PALETTE.ink;
          ctx.strokeText(label, ex, ey - 10 - age * 14);
          ctx.fillStyle = kind === EV_BANK ? "#ffe46b" : "#ffffff";
          ctx.fillText(label, ex, ey - 10 - age * 14);
        }
        ctx.restore();
      }
    }

    // 5. Clean broadcast framing: "● PLAY OF THE POP" + star tag + 3.0s loop bar
    // Top-left live pill
    ctx.fillStyle = "rgba(43, 35, 64, 0.88)";
    this.roundRect(ctx, 12, 12, 206, 30, 15);
    ctx.fill();
    ctx.fillStyle = "#ff4b5f";
    ctx.beginPath();
    ctx.arc(28, 27, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = '900 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("PLAY OF THE POP", 40, 27.5);

    // Top-right timer pill
    const tLabel = `${playT.toFixed(1)}s / ${clip.duration.toFixed(1)}s`;
    ctx.fillStyle = "rgba(43, 35, 64, 0.82)";
    this.roundRect(ctx, CANVAS_W - 114, 12, 102, 28, 14);
    ctx.fill();
    ctx.fillStyle = "#ffe46b";
    ctx.font = '800 13px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(tLabel, CANVAS_W - 63, 26.5);

    // Bottom-left star banner
    const footer = `${clip.starName.toUpperCase()} · ${clip.tag}`;
    ctx.font = '900 16px "Bricolage Grotesque", "Plus Jakarta Sans", system-ui, sans-serif';
    const tw = Math.min(CANVAS_W - 28, ctx.measureText(footer).width + 24);
    ctx.fillStyle = "rgba(43, 35, 64, 0.88)";
    this.roundRect(ctx, 12, CANVAS_H - 42, tw + 8, 28, 11);
    ctx.fill();
    ctx.fillStyle = TEAMS[clip.starTeam].light;
    ctx.fillRect(18, CANVAS_H - 36, 5, 16);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "left";
    ctx.fillText(footer, 30, CANVAS_H - 27.5, CANVAS_W - 48);

    // Bottom 3.0s loop progress bar
    ctx.fillStyle = "rgba(43, 35, 64, 0.85)";
    ctx.fillRect(0, CANVAS_H - 6, CANVAS_W, 6);
    ctx.fillStyle = "#ffd166";
    ctx.fillRect(0, CANVAS_H - 6, CANVAS_W * Math.min(1, playT / clip.duration), 6);

    this.texture.needsUpdate = true;
  }

  private focusAt(f0: number, f1: number, frac: number): { x: number; z: number } {
    const clip = this.clip;
    const c0 = clip.actorCounts[f0];
    const b0 = f0 * REPLAY_ACTORS * ACTOR_STRIDE;
    const c1 = clip.actorCounts[f1];
    const b1 = f1 * REPLAY_ACTORS * ACTOR_STRIDE;

    // Prefer star player if present in frame
    for (let i = 0; i < c0; i++) {
      const o0 = b0 + i * ACTOR_STRIDE;
      if (clip.actors[o0 + 5] === clip.starId) {
        let x = clip.actors[o0];
        let z = clip.actors[o0 + 2];
        for (let j = 0; j < c1; j++) {
          const o1 = b1 + j * ACTOR_STRIDE;
          if (clip.actors[o1 + 5] === clip.starId) {
            x += (clip.actors[o1] - x) * frac;
            z += (clip.actors[o1 + 2] - z) * frac;
            break;
          }
        }
        return { x, z };
      }
    }

    // Fallback: centroid of active actors
    if (c0 === 0) return { x: 0, z: 0 };
    let sx = 0;
    let sz = 0;
    for (let i = 0; i < c0; i++) {
      const o0 = b0 + i * ACTOR_STRIDE;
      sx += clip.actors[o0];
      sz += clip.actors[o0 + 2];
    }
    return { x: sx / c0, z: sz / c0 };
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.root);
    this.texture.dispose();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.geos.length = 0;
    this.mats.length = 0;
  }
}
