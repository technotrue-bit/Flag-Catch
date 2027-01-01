/**
 * Procedural Web Audio synth for Flag Pop v0.5.
 * Dedicated mixer buses (Master, Music, SFX, Pops/Weapons, Ambience/Weather)
 * with smooth inverse-distance rolloff so distant pops and confetti naturally
 * get quieter as they get farther away.
 */
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { buzzLength, hapticImpact } from "./haptics-app";
import { APP } from "./portal";
import { onSettings, settings } from "./settings";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicBus: GainNode | null = null;
let sfxBus: GainNode | null = null;
let popBus: GainNode | null = null;
let ambienceBus: GainNode | null = null;
let noise: AudioBuffer | null = null;
let ducked = false;

// Looping weather ambience nodes (filtered pink-ish rain/wind noise).
let rainSource: AudioBufferSourceNode | null = null;
let rainGain: GainNode | null = null;
let rainTarget = 0;

function masterLevel(): number {
  return settings.muted ? 0 : settings.master * 0.52;
}

function musicLevel(): number {
  return settings.music * MUSIC_VOLUME * (ducked ? 0.35 : 1);
}

/** Smooth inverse-distance attenuation: 1.0 up close, naturally fading out with distance. */
export function distanceGain(dist: number, refDist = 14, maxDist = 125): number {
  if (!Number.isFinite(dist) || dist <= 0) return 1;
  if (dist >= maxDist) return 0;
  const roll = refDist / (refDist + dist * 0.85);
  const fade = Math.max(0, 1 - dist / maxDist);
  return Math.max(0, Math.min(1, roll * Math.pow(fade, 0.65)));
}

/**
 * Starts sound again wherever the phone stopped it. iPhone WebKit leaves the context "interrupted" after a phone
 * call, Siri, an alarm or another app taking the speaker, and "suspended" after the page was hidden; resuming only
 * from "suspended" left the game silent until it was opened afresh. Called on every touch and key, and when the
 * game is seen again. Not on a timer: while a call or another app's music has the speaker, the game must not grab
 * it back on its own.
 */
function wakeAudio(): void {
  if (!ctx || ctx.state === "running" || ctx.state === "closed" || document.hidden) return;
  ctx.resume().catch(() => {
    // Still interrupted (the call goes on): the next touch tries again.
  });
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", wakeAudio);
  window.addEventListener("pageshow", wakeAudio);
  window.addEventListener("focus", wakeAudio);
}

/**
 * How the iPhone app shares the speaker (WebKit's Audio Session API, iOS 17 and later). "playback" keeps the game
 * audible with the ring/silent switch on silent, which players otherwise take for broken sound; the in-game Mute and
 * volume sliders are the way to quiet it. If the player was already listening to music or a podcast when the app
 * opened (the native shell sets __fcOtherAudio, see ios/App/App/GameViewController.swift), "ambient" plays the game
 * over it without stopping it, and then the silent switch does mute the game, as iOS players expect of a game played
 * over their music. The web builds keep the browser's own default.
 */
export function audioSessionType(otherAudio: boolean): "playback" | "ambient" {
  return otherAudio ? "ambient" : "playback";
}

function setAudioSession(): void {
  if (!APP) return;
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  if (!nav.audioSession) return;
  try {
    nav.audioSession.type = audioSessionType(!!(window as { __fcOtherAudio?: boolean }).__fcOtherAudio);
  } catch {
    // An older WebKit without the setter: iOS's default (muted by the silent switch) stays.
  }
}

export function unlockAudio(): void {
  if (ctx) {
    wakeAudio();
    return;
  }
  try {
    setAudioSession();
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = masterLevel();
    master.connect(ctx.destination);

    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    musicBus = ctx.createGain();
    musicBus.gain.value = musicLevel();
    musicBus.connect(master);

    sfxBus = ctx.createGain();
    sfxBus.gain.value = settings.sound;
    sfxBus.connect(master);

    popBus = ctx.createGain();
    popBus.gain.value = settings.pops;
    popBus.connect(master);

    ambienceBus = ctx.createGain();
    ambienceBus.gain.value = settings.ambience;
    ambienceBus.connect(master);

    if (wantLevel >= 0) startClock();
    if (rainTarget > 0) startAmbienceLoop();
  } catch {
    ctx = null;
  }
}

function startAmbienceLoop(): void {
  if (!ctx || !ambienceBus || !noise || rainSource) return;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const filt = ctx.createBiquadFilter();
  filt.type = "bandpass";
  filt.frequency.value = 1150;
  filt.Q.value = 0.45;
  const g = ctx.createGain();
  g.gain.value = rainTarget * 0.14;
  src.connect(filt).connect(g).connect(ambienceBus);
  src.start();
  rainSource = src;
  rainGain = g;
}

/** Smoothly adjust continuous rain / storm ambience (0 = silent, 1 = heavy storm). */
export function setWeatherAmbience(intensity: number): void {
  rainTarget = Math.max(0, Math.min(1, intensity));
  if (!ctx) return;
  if (rainTarget > 0.02 && !rainSource) startAmbienceLoop();
  if (rainGain) rainGain.gain.setTargetAtTime(rainTarget * 0.14, ctx.currentTime, 0.35);
}

// The wind rushing past a diving flyer: noise through a band that climbs in pitch as it gets louder.
let rushSource: AudioBufferSourceNode | null = null;
let rushGain: GainNode | null = null;
let rushFilter: BiquadFilterNode | null = null;
let rushLevel = 0;

/** The wind past your flyer, 0 (none) to 1 (a full-speed dive). Call each frame; cheap when nothing changes. */
export function setRushWind(level: number): void {
  const l = Math.max(0, Math.min(1, level));
  if (!ctx || !sfxBus || !noise) return;
  if (Math.abs(l - rushLevel) < 0.01 && !(l <= 0.02 && rushSource)) return;
  rushLevel = l;
  if (l > 0.02 && !rushSource) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    // Start somewhere else in the noise than the rain loop does, so the two never line up.
    const filt = ctx.createBiquadFilter();
    filt.type = "bandpass";
    filt.frequency.value = 500;
    filt.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(filt).connect(g).connect(sfxBus);
    src.start(0, 0.7);
    rushSource = src;
    rushGain = g;
    rushFilter = filt;
  }
  if (!rushGain || !rushFilter || !rushSource) return;
  rushGain.gain.setTargetAtTime(Math.pow(l, 1.4) * 0.3, ctx.currentTime, 0.12);
  rushFilter.frequency.setTargetAtTime(420 + 1500 * l, ctx.currentTime, 0.15);
  if (l <= 0.02) {
    // Gone quiet: stop the loop once it has faded, so an idle phone isn't mixing silence.
    const src = rushSource;
    rushSource = null;
    rushGain = null;
    rushFilter = null;
    src.stop(ctx.currentTime + 0.6);
  }
}

/*
 * Music: a sunny island loop in F major, written for this game.
 */
const MUSIC_VOLUME = 0.34;
let wantLevel = -1;
let level: 0 | 1 | 2 = 0;
let clock: number | undefined;
let nextTime = 0;
let stepIndex = 0;

const ROOTS = [53, 48, 50, 46];
const CHORDS = [
  [0, 4, 7],
  [0, 4, 7],
  [0, 3, 7],
  [0, 4, 7],
];
const TUNE = [
  [77, 0, 0, 79, 81, 0, 79, 0, 77, 0, 74, 0, 72, 0, 0, 0, 72, 0, 74, 0, 76, 0, 79, 0, 79, 0, 0, 0, 76, 0, 74, 0],
  [74, 0, 0, 72, 74, 0, 77, 0, 81, 0, 79, 0, 77, 0, 0, 0, 74, 0, 72, 0, 70, 0, 72, 0, 74, 0, 0, 0, 77, 0, 0, 0],
];

onSettings(() => {
  if (!ctx) return;
  master?.gain.setTargetAtTime(masterLevel(), ctx.currentTime, 0.05);
  musicBus?.gain.setTargetAtTime(musicLevel(), ctx.currentTime, 0.08);
  sfxBus?.gain.setTargetAtTime(settings.sound, ctx.currentTime, 0.05);
  popBus?.gain.setTargetAtTime(settings.pops, ctx.currentTime, 0.05);
  ambienceBus?.gain.setTargetAtTime(settings.ambience, ctx.currentTime, 0.08);
});

function hz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function note(type: OscillatorType, midi: number, when: number, dur: number, gain: number): void {
  if (!ctx || !musicBus) return;
  const o = ctx.createOscillator();
  const env = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(hz(midi), when);
  env.gain.setValueAtTime(0.0001, when);
  env.gain.exponentialRampToValueAtTime(gain, when + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  o.connect(env).connect(musicBus);
  o.start(when);
  o.stop(when + dur + 0.02);
}

function drum(kind: "kick" | "snare" | "hat", when: number): void {
  if (!ctx || !musicBus || !noise) return;
  if (kind === "kick") {
    const o = ctx.createOscillator();
    const env = ctx.createGain();
    o.frequency.setValueAtTime(140, when);
    o.frequency.exponentialRampToValueAtTime(45, when + 0.12);
    env.gain.setValueAtTime(0.5, when);
    env.gain.exponentialRampToValueAtTime(0.0001, when + 0.18);
    o.connect(env).connect(musicBus);
    o.start(when);
    o.stop(when + 0.2);
    return;
  }
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = kind === "hat" ? "highpass" : "bandpass";
  f.frequency.value = kind === "hat" ? 7000 : 1800;
  const env = ctx.createGain();
  const dur = kind === "hat" ? 0.04 : 0.14;
  env.gain.setValueAtTime(kind === "hat" ? 0.08 : 0.22, when);
  env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  src.connect(f).connect(env).connect(musicBus);
  src.start(when);
  src.stop(when + dur + 0.01);
}

function scheduleStep(i: number, when: number): void {
  const bar = Math.floor(i / 16) % 4;
  const s = i % 16;
  const root = ROOTS[bar];
  const chord = CHORDS[bar];
  const sixteenth = 60 / [104, 124, 134][level] / 4;
  if (s === 0 || s === 6 || s === 8 || s === 14) note("triangle", root - 12 + (s === 6 || s === 14 ? 7 : 0), when, sixteenth * 2.2, 0.32);
  if (s % 2 === 0) {
    const tonePitch = chord[(s / 2) % 3] + 12 * (1 + (Math.floor(s / 6) % 2));
    note("triangle", root + tonePitch, when, 0.22, level === 0 ? 0.1 : 0.13);
    note("sine", root + tonePitch + 12, when, 0.12, 0.04);
  }
  if (level >= 1) {
    if (s === 0 || s === 8 || (level === 2 && (s === 4 || s === 12)) || (level === 1 && s === 10)) drum("kick", when);
    if (s === 4 || s === 12) drum("snare", when);
    if (level === 2 || s % 2 === 0) drum("hat", when);
    const phrase = TUNE[Math.floor(i / 32) % 2];
    const m = phrase[i % 32];
    if (m) note("square", m + (level === 2 ? 12 : 0) - 12, when, sixteenth * 2.6, 0.055);
  }
}

function startClock(): void {
  if (!ctx || clock !== undefined) return;
  nextTime = ctx.currentTime + 0.08;
  stepIndex = 0;
  clock = window.setInterval(() => {
    if (!ctx) return;
    if (nextTime < ctx.currentTime - 0.2) nextTime = ctx.currentTime + 0.05;
    while (nextTime < ctx.currentTime + 0.2) {
      if (stepIndex % 16 === 0 && wantLevel >= 0) level = wantLevel as 0 | 1 | 2;
      scheduleStep(stepIndex, nextTime);
      nextTime += 60 / [104, 124, 134][level] / 4;
      stepIndex++;
    }
  }, 50);
}

export const music = {
  play(l: 0 | 1 | 2) {
    if (clock === undefined) level = l;
    wantLevel = l;
    startClock();
  },
  stop() {
    wantLevel = -1;
    if (clock !== undefined) window.clearInterval(clock);
    clock = undefined;
  },
  get level(): number {
    return wantLevel;
  },
  /** How many beats in it is, as you hear it now, for anybody keeping time to it; null with no music to hear. */
  get beat(): number | null {
    if (!ctx || clock === undefined || ctx.state !== "running" || settings.music <= 0) return null;
    return (stepIndex - ((nextTime - ctx.currentTime) * [104, 124, 134][level] * 4) / 60) / 4;
  },
  duck(on: boolean) {
    ducked = on;
    if (ctx && musicBus) musicBus.gain.setTargetAtTime(musicLevel(), ctx.currentTime, 0.1);
  },
};

/** Whether a sound is loud enough to play, and comes from somewhere: the browser throws on a pan or gain that isn't a number. */
export function audible(pan: number, gain: number): boolean {
  return gain > 0.008 && Number.isFinite(gain) && Number.isFinite(pan);
}

function out(pan: number, gain: number, bus: "sfx" | "pop" = "sfx"): AudioNode | null {
  const target = bus === "pop" ? popBus : sfxBus;
  if (!ctx || !target || !audible(pan, gain)) return null;
  const g = ctx.createGain();
  g.gain.value = gain;
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  g.connect(p).connect(target);
  return g;
}

const MAX_VOICES = 16;
let activeVoices = 0;
const sfxLastAt: Record<string, number> = {};
function allowSfx(name: string, near: number, cdSec: number): boolean {
  if (!ctx || near >= 0.99) return true;
  const now = ctx.currentTime;
  if (now - (sfxLastAt[name] ?? -1) < cdSec) return false;
  sfxLastAt[name] = now;
  return true;
}

function tone(type: OscillatorType, from: number, to: number, dur: number, pan: number, gain: number, delay = 0, bus: "sfx" | "pop" = "sfx"): void {
  const dest = out(pan, gain, bus);
  if (!ctx || !dest || activeVoices >= MAX_VOICES) return;
  activeVoices++;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const env = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(1, t + 0.01);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(env).connect(dest);
  o.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
  o.start(t);
  o.stop(t + dur + 0.02);
}

function hiss(dur: number, freq: number, pan: number, gain: number, bus: "sfx" | "pop" = "sfx", delay = 0): void {
  const dest = out(pan, gain, bus);
  if (!ctx || !dest || !noise || activeVoices >= MAX_VOICES) return;
  activeVoices++;
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = 0.8;
  const env = ctx.createGain();
  env.gain.setValueAtTime(1, t);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(env).connect(dest);
  s.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
  s.start(t);
  s.stop(t + dur);
}

let alertAt = 0;

export const sfx = {
  throw(pan: number, near: number) {
    if (!allowSfx("throw", near, 0.06)) return;
    hiss(0.18, 2400, pan, 0.25 * near, "pop");
    tone("triangle", 700, 1400, 0.12, pan, 0.12 * near, 0, "pop");
  },
  pop(pan: number, near: number) {
    if (!allowSfx("pop", near, 0.06)) return;
    hiss(0.35, 900, pan, 0.6 * near, "pop");
    tone("square", 320, 60, 0.25, pan, 0.18 * near, 0, "pop");
    tone("sine", 1200, 2400, 0.08, pan, 0.12 * near, 0.03, "pop");
  },
  spray(pan: number, near: number) {
    if (!allowSfx("spray", near, 0.045)) return;
    hiss(0.05, 4200, pan, 0.08 * near, "pop");
    tone("triangle", 1500, 1900, 0.04, pan, 0.035 * near, 0, "pop");
  },
  sting(pan: number, near: number) {
    if (!allowSfx("sting", near, 0.045)) return;
    tone("square", 1900, 2400, 0.03, pan, 0.06 * near, 0, "pop");
  },
  /** A rival's plane tearing by right next to you: its engine's howl, dropping as it goes, and the air it drags after it. */
  flyBy(pan: number, near: number) {
    if (!allowSfx("flyBy", 0, 0.4)) return;
    tone("sawtooth", 680, 150, 0.5, pan, 0.17 * near);
    tone("triangle", 340, 80, 0.62, pan, 0.34 * near);
    hiss(0.5, 1700, pan, 0.62 * near);
    hiss(0.55, 600, pan * 0.5, 0.45 * near, "sfx", 0.1);
  },
  /** A round that just missed you, cracking past. */
  zip(pan: number, near: number) {
    if (!allowSfx("zip", 0, 0.07)) return;
    hiss(0.05, 5600, pan, 0.26 * near, "pop");
    tone("sine", 3400, 900, 0.1, pan, 0.11 * near, 0.01, "pop");
  },
  /** A plane's boost kicking in: a rushing whoosh and a rising engine note. */
  boost(pan: number, near: number) {
    if (!allowSfx("boost", near, 0.08)) return;
    hiss(0.45, 1400, pan, 0.4 * near);
    tone("sawtooth", 140, 420, 0.4, pan, 0.12 * near);
    tone("triangle", 600, 1500, 0.3, pan, 0.06 * near, 0.05);
  },
  /** Lion confetti shotgun: punchy wide crack + confetti burst. */
  shotgun(pan: number, near: number) {
    hiss(0.24, 1600, pan, 0.58 * near, "pop");
    tone("sawtooth", 240, 58, 0.18, pan, 0.24 * near, 0, "pop");
    tone("triangle", 1200, 2600, 0.07, pan, 0.1 * near, 0.015, "pop");
  },
  /** Lion Roar: deep resonant brassy growl + rallying overtone. */
  roar(pan: number, near: number) {
    tone("sawtooth", 190, 95, 0.45, pan, 0.28 * near);
    tone("triangle", 285, 142, 0.4, pan, 0.18 * near, 0.02);
    hiss(0.38, 650, pan, 0.25 * near);
  },
  /** Wolf Confetti SMG: crisp rapid staccato pop. */
  smg(pan: number, near: number) {
    if (!allowSfx("smg", near, 0.045)) return;
    hiss(0.045, 3400, pan, 0.14 * near, "pop");
    tone("square", 950, 520, 0.045, pan, 0.08 * near, 0, "pop");
  },
  /** The Dash Panther's pistols: a dry crack with a snap of the slide after it, the left one pitched a touch higher. */
  pistol(pan: number, near: number, left: boolean) {
    if (!allowSfx("pistol", near, 0.06)) return;
    const k = left ? 1.12 : 1;
    hiss(0.06, 4200 * k, pan, 0.22 * near, "pop");
    tone("square", 620 * k, 170 * k, 0.07, pan, 0.13 * near, 0, "pop");
    tone("sine", 190, 70, 0.09, pan, 0.2 * near, 0, "pop");
    tone("square", 2300 * k, 1700 * k, 0.018, pan, 0.035 * near, 0.075, "pop");
  },
  /** Loading them both again: two empties away, a twirl, and two clicks home at the end of the second. */
  pistolLoad(pan: number, near: number) {
    [0, 0.07].forEach((d) => tone("square", 760, 420, 0.03, pan, 0.07 * near, d, "pop"));
    [0.2, 0.4, 0.6].forEach((d) => hiss(0.09, 2600, pan, 0.06 * near, "pop", d));
    [0.84, 0.94].forEach((d, i) => {
      tone("square", 520 + i * 160, 900 + i * 160, 0.035, pan, 0.09 * near, d, "pop");
      hiss(0.03, 5200, pan, 0.08 * near, "pop", d);
    });
  },
  /** Its sticky bomb: a tick as it's lined up, quicker and higher the closer it is to on (`k` 0 to 1)... */
  bombTick(pan: number, near: number, k: number) {
    tone("square", 700 + 700 * k, 700 + 700 * k, 0.035, pan, 0.075 * near);
  },
  /** ...a wet slap as it goes on, and the fuse's rising chirps... */
  bombStick(pan: number, near: number) {
    tone("sine", 420, 130, 0.09, pan, 0.34 * near, 0, "pop");
    hiss(0.07, 900, pan, 0.3 * near, "pop");
    [0.14, 0.27, 0.38, 0.47, 0.55, 0.62].forEach((d, i) => tone("square", 1250 + i * 130, 1250 + i * 130, 0.035, pan, 0.09 * near, d));
  },
  /** ...and going off: a sharp crack over a fat, close thump. */
  bombBlow(pan: number, near: number) {
    tone("sine", 165, 36, 0.42, pan, 0.55 * near, 0, "pop");
    hiss(0.3, 1500, pan, 0.44 * near, "pop");
    tone("square", 900, 180, 0.09, pan, 0.12 * near, 0, "pop");
    hiss(0.5, 420, pan, 0.2 * near, "pop", 0.05);
  },
  /** Its wheels folding flat over the water and blowing (`on`), or coming down onto land again. */
  hoverFold(on: boolean, pan: number, near: number) {
    tone("sawtooth", on ? 170 : 520, on ? 560 : 150, 0.3, pan, 0.055 * near, 0, "pop");
    tone("square", on ? 520 : 300, on ? 700 : 240, 0.04, pan, 0.05 * near, 0.05, "pop");
    hiss(0.34, on ? 1900 : 900, pan, 0.13 * near, "pop");
  },
  /** The Sled Penguin's guns come up out of the hood: a clack, and a whirr; and tuck away again, lower. */
  sledGuns(out: boolean, pan: number, near: number) {
    tone("square", out ? 420 : 640, out ? 760 : 300, 0.05, pan, 0.07 * near, 0, "pop");
    tone("sawtooth", out ? 240 : 420, out ? 520 : 170, 0.12, pan, 0.05 * near, 0.03, "pop");
    tone("square", out ? 980 : 520, out ? 700 : 380, 0.03, pan, 0.06 * near, out ? 0.12 : 0.17, "pop");
  },
  /** A pair of rounds from them: icy and quick. */
  sledGun(pan: number, near: number) {
    if (!allowSfx("sledGun", near, 0.09)) return;
    hiss(0.055, 5200, pan, 0.19 * near, "pop");
    tone("triangle", 1250, 340, 0.075, pan, 0.16 * near, 0, "pop");
    tone("square", 260, 90, 0.06, pan, 0.09 * near, 0.01, "pop");
  },
  /** The Patrol Python's siren: two quick whoops as its lights come on, and one falling away as they go off. */
  copSiren(on: boolean, pan: number, near: number) {
    if (on) {
      for (const at of [0, 0.2]) {
        tone("triangle", 560, 1180, 0.17, pan, 0.14 * near, at, "pop");
        tone("sawtooth", 562, 1186, 0.17, pan, 0.035 * near, at, "pop");
      }
    } else {
      tone("triangle", 920, 380, 0.3, pan, 0.11 * near, 0, "pop");
      tone("square", 420, 300, 0.05, pan, 0.05 * near, 0.28, "pop");
    }
  },
  /** One round from a side gun: a deep crack with a brass ring to it. */
  copShot(pan: number, near: number) {
    if (!allowSfx("copShot", near, 0.07)) return;
    hiss(0.085, 2600, pan, 0.3 * near, "pop");
    tone("square", 340, 70, 0.1, pan, 0.16 * near, 0, "pop");
    tone("triangle", 1500, 520, 0.05, pan, 0.1 * near, 0, "pop");
    tone("sine", 3300, 3100, 0.09, pan, 0.02 * near, 0.09, "pop");
  },
  /** The grapple: its frame whirrs down off the bumper; the strap goes out and bites; they tug at it; and it lets go. */
  grabReady(pan: number, near: number) {
    tone("sawtooth", 300, 130, 0.34, pan, 0.055 * near, 0, "pop");
    tone("square", 180, 120, 0.05, pan, 0.09 * near, 0.33, "pop");
  },
  grapple(pan: number, near: number) {
    hiss(0.16, 3800, pan, 0.2 * near, "pop");
    tone("sawtooth", 900, 240, 0.14, pan, 0.08 * near, 0, "pop");
    tone("square", 150, 62, 0.16, pan, 0.2 * near, 0.13, "pop");
    tone("triangle", 1900, 1500, 0.1, pan, 0.07 * near, 0.13, "pop");
  },
  tug(pan: number, near: number) {
    if (!allowSfx("tug", near, 0.06)) return;
    tone("sawtooth", 210, 300, 0.07, pan, 0.08 * near, 0, "pop");
    hiss(0.05, 1500, pan, 0.08 * near, "pop");
  },
  grappleEnd(pan: number, near: number) {
    tone("triangle", 260, 980, 0.13, pan, 0.13 * near, 0, "pop");
    hiss(0.12, 4200, pan, 0.11 * near, "pop");
  },
  /** It settles into a cruise, or comes out of one; and a teammate is swept up in its slipstream. */
  cruise(on: boolean, pan: number, near: number) {
    [0, 0.09].forEach((d, i) => tone("sine", on ? [520, 780][i] : [640, 430][i], on ? [520, 780][i] : [640, 430][i], 0.1, pan, 0.1 * near, d, "pop"));
    hiss(on ? 0.45 : 0.2, on ? 1300 : 800, pan, 0.09 * near, "pop");
  },
  draft(pan: number, near: number) {
    hiss(0.42, 2100, pan, 0.16 * near, "pop");
    tone("sine", 360, 880, 0.3, pan, 0.07 * near, 0, "pop");
  },
  /** It fades from sight, or back; a hit on it while it's hidden, like a drop in still water; and a rival marked. */
  camo(on: boolean, pan: number, near: number) {
    [0, 0.07, 0.14, 0.21].forEach((d, i) => tone("sine", on ? 1500 - i * 260 : 720 + i * 260, on ? 1380 - i * 260 : 840 + i * 260, 0.12, pan, 0.05 * near, d, "pop"));
  },
  ripple(pan: number, near: number) {
    if (!allowSfx("ripple", near, 0.08)) return;
    tone("sine", 620, 1150, 0.16, pan, 0.1 * near, 0, "pop");
    tone("sine", 930, 1500, 0.2, pan, 0.05 * near, 0.05, "pop");
    hiss(0.18, 5200, pan, 0.05 * near, "pop");
  },
  mark(pan: number, near: number) {
    tone("square", 1400, 1400, 0.05, pan, 0.06 * near, 0, "pop");
    tone("square", 1870, 1870, 0.1, pan, 0.07 * near, 0.08, "pop");
  },
  /** A strip of spikes rattles out across the road; and a tire goes on one and squeals all the way round. */
  spikes(pan: number, near: number) {
    for (let i = 0; i < 6; i++) tone("square", 2300 - i * 130, 1700 - i * 110, 0.03, pan, 0.05 * near, i * 0.035, "pop");
    hiss(0.2, 4600, pan, 0.08 * near, "pop");
  },
  /** No ground to lay one on. */
  nope() {
    tone("square", 220, 160, 0.09, 0, 0.1, 0, "pop");
    tone("square", 180, 120, 0.12, 0, 0.1, 0.1, "pop");
  },
  spinOut(pan: number, near: number) {
    hiss(0.07, 900, pan, 0.34 * near, "pop");
    tone("square", 200, 60, 0.09, pan, 0.18 * near, 0, "pop");
    for (const [d, f] of [[0.06, 1250], [0.42, 1120], [0.84, 960]] as const) tone("sawtooth", f, f * 0.8, 0.36, pan, 0.045 * near, d, "pop");
    hiss(0.9, 2600, pan, 0.06 * near, "pop");
  },
  /** It tucks down over the bars: the engine opens up, with a shake of its sleigh bells. */
  sledTuck(pan: number, near: number) {
    tone("sawtooth", 90, 300, 0.42, pan, 0.075 * near, 0, "pop");
    hiss(0.4, 2400, pan, 0.12 * near, "pop");
    [0, 0.09, 0.18, 0.3].forEach((d, i) => [2350, 3140, 3960].forEach((f) => tone("sine", f * (1 + (i % 2) * 0.03), f * 0.99, 0.13, pan, 0.03 * near, d, "pop")));
  },
  /** A snowball, thrown; and bursting into a sheet of ice that creaks as it spreads. */
  snowball(pan: number, near: number) {
    hiss(0.16, 1500, pan, 0.24 * near, "pop");
    tone("sine", 320, 620, 0.12, pan, 0.14 * near, 0, "pop");
  },
  iceBurst(pan: number, near: number) {
    hiss(0.22, 1100, pan, 0.42 * near, "pop");
    tone("sine", 180, 70, 0.16, pan, 0.3 * near, 0, "pop");
    [0.05, 0.11, 0.16, 0.24, 0.31].forEach((d, i) => tone("triangle", 1500 + ((i * 733) % 1400), 900 + ((i * 419) % 900), 0.1, pan, 0.07 * near, d, "pop"));
  },
  /** Lost in lava: a long hiss. */
  iceMelt(pan: number, near: number) {
    hiss(0.7, 5200, pan, 0.3 * near, "pop");
  },
  /** On their own team's ice: a glassy run up the scale. */
  iceRush(pan: number, near: number) {
    [0, 4, 7, 12].forEach((n, i) => tone("sine", 880 * 2 ** (n / 12), 900 * 2 ** (n / 12), 0.12, pan, 0.09 * near, i * 0.045, "pop"));
    hiss(0.3, 3800, pan, 0.1 * near, "pop");
  },
  /** On a rival's: a skid and a squeak. */
  iceSlip(pan: number, near: number) {
    tone("sine", 1500, 760, 0.17, pan, 0.11 * near, 0, "pop");
    hiss(0.24, 2600, pan, 0.18 * near, "pop");
  },
  /** One of its snowflakes taken: a warm chime for a teammate, a cold crackle for a rival. */
  flake(heals: boolean, pan: number, near: number) {
    if (heals) [0, 4, 7].forEach((n, i) => tone("sine", 1047 * 2 ** (n / 12), 1047 * 2 ** (n / 12), 0.2, pan, 0.12 * near, i * 0.07, "pop"));
    else {
      [0, 0.04, 0.09, 0.13].forEach((d, i) => tone("triangle", 2600 - i * 310, 1900 - i * 260, 0.07, pan, 0.09 * near, d, "pop"));
      tone("sine", 620, 330, 0.24, pan, 0.12 * near, 0.03, "pop");
    }
  },
  /** Flippers clapped together. */
  clap(pan: number, near: number) {
    hiss(0.05, 1900, pan, 0.34 * near, "pop");
    tone("square", 340, 180, 0.03, pan, 0.08 * near, 0, "pop");
  },
  /** Mammoth Forward Bash: heavy stampede thud. */
  bash(pan: number, near: number) {
    tone("sine", 145, 42, 0.26, pan, 0.42 * near, 0, "pop");
    hiss(0.22, 520, pan, 0.36 * near, "pop");
  },
  /** The Mech Frog's sword: a quick bright swish. */
  slash(pan: number, near: number) {
    if (!allowSfx("slash", near, 0.05)) return;
    hiss(0.13, 5200, pan, 0.2 * near, "pop");
    tone("triangle", 1500, 620, 0.1, pan, 0.07 * near, 0, "pop");
  },
  /** The Mech Frog's shield opening out: a clack of plates and a rising hum. */
  guard(pan: number, near: number) {
    tone("square", 520, 760, 0.05, pan, 0.06 * near, 0, "pop");
    tone("sine", 210, 420, 0.24, pan, 0.2 * near, 0.03, "pop");
  },
  /** The Mech Frog's third hit: its servos wind up through the spin... */
  smashSpin(pan: number, near: number) {
    tone("sawtooth", 220, 900, 0.36, pan, 0.06 * near, 0, "pop");
    hiss(0.3, 3600, pan, 0.2 * near, "pop");
  },
  /** ...and the sword comes down: a heavy thud with a ring of steel. */
  smash(pan: number, near: number) {
    tone("sine", 150, 42, 0.3, pan, 0.5 * near, 0, "pop");
    hiss(0.2, 700, pan, 0.34 * near, "pop");
    tone("square", 640, 420, 0.12, pan, 0.07 * near, 0.01, "pop");
    tone("triangle", 1900, 1500, 0.22, pan, 0.06 * near, 0.02, "pop");
  },
  /** The Mech Frog charging behind its shield: a rush of air and a ringing clank. */
  shieldBash(pan: number, near: number) {
    hiss(0.3, 1400, pan, 0.26 * near, "pop");
    tone("sine", 190, 70, 0.22, pan, 0.32 * near, 0, "pop");
    tone("square", 880, 700, 0.09, pan, 0.06 * near, 0.03, "pop");
  },
  /**
   * The Mech Frog changing form: motors whirring down as it folds into a frog and up as it stands, a rattle of plates
   * and a clunk as they lock.
   */
  morph(frog: boolean, pan: number, near: number) {
    tone("sawtooth", frog ? 620 : 180, frog ? 160 : 680, 0.26, pan, 0.07 * near, 0, "pop");
    for (let i = 0; i < 5; i++) {
      const hz = frog ? 900 - i * 120 : 420 + i * 120;
      tone("square", hz, hz * 0.7, 0.03, pan, 0.06 * near, 0.02 + i * 0.05, "pop");
    }
    tone("sine", 170, 60, 0.16, pan, 0.3 * near, 0.28, "pop");
    hiss(0.06, 2400, pan, 0.16 * near, "pop");
  },
  /** The Mammoth's grenade launcher: a hollow thoonk as the grenade leaves the tube. */
  grenade(pan: number, near: number) {
    tone("sine", 180, 70, 0.16, pan, 0.4 * near, 0, "pop");
    tone("triangle", 420, 160, 0.09, pan, 0.16 * near, 0, "pop");
    hiss(0.12, 900, pan, 0.22 * near, "pop");
  },
  /** Water animal timed hop boost (higher pitch on 2nd chain). */
  hopBoost(chain: number, pan: number, near: number) {
    const base = chain >= 2 ? 520 : 380;
    tone("triangle", base, base * 1.9, 0.16, pan, 0.22 * near);
    if (chain >= 2) tone("sine", 980, 1560, 0.14, pan, 0.14 * near, 0.04);
  },
  /** Conquest mini rocket tower launch. */
  towerFire(pan: number, near: number) {
    if (!allowSfx("towerFire", near, 0.06)) return;
    tone("sawtooth", 440, 1420, 0.19, pan, 0.11 * near, 0, "pop");
    hiss(0.14, 2800, pan, 0.16 * near, "pop");
  },
  /** One round from the Jet Raven's minigun: a short, deep brrt (throttled, so a stream reads as one roar). */
  minigun(pan: number, near: number) {
    if (!allowSfx("minigun", near, 0.05)) return;
    hiss(0.05, 1400, pan, 0.16 * near, "pop");
    tone("square", 210, 120, 0.05, pan, 0.07 * near, 0, "pop");
  },
  /** The Stealth Eagle's mini gun: a tearing growl, deeper and denser than the Jet Raven's (throttled the same way). */
  gatling(pan: number, near: number) {
    if (!allowSfx("minigun", near, 0.045)) return;
    hiss(0.06, 950, pan, 0.2 * near, "pop");
    tone("sawtooth", 150, 84, 0.055, pan, 0.09 * near, 0, "pop");
    tone("square", 420, 190, 0.03, pan, 0.035 * near, 0, "pop");
  },
  /** Its laser taking hold of someone: a whine that climbs for as long as the lock takes. */
  laserCharge(gain: number) {
    tone("sawtooth", 180, 1500, 1.5, 0, 0.05 * gain);
    tone("sine", 360, 3000, 1.5, 0, 0.045 * gain);
  },
  /** And firing: a crack, a scream falling away, and the thump of what it hit. */
  laser(pan: number, near: number) {
    hiss(0.3, 4200, pan, 0.4 * near, "pop");
    tone("sawtooth", 2600, 190, 0.42, pan, 0.2 * near, 0, "pop");
    tone("square", 1300, 90, 0.36, pan, 0.12 * near, 0.01, "pop");
    tone("sine", 110, 30, 0.7, pan, 0.42 * near, 0.05, "pop");
  },
  /** Run along the ground: the same beam sizzling as it goes, then the fire catching behind it. */
  laserLine(pan: number, near: number) {
    tone("sawtooth", 1900, 620, 0.55, pan, 0.15 * near, 0, "pop");
    hiss(0.6, 3200, pan, 0.34 * near, "pop");
    hiss(1.9, 520, pan, 0.4 * near, "pop");
    tone("sine", 90, 34, 0.8, pan, 0.3 * near, 0, "pop");
  },
  /** Now is the moment to dodge it: two hard high notes. */
  dodgeNow() {
    tone("square", 2100, 2100, 0.09, 0, 0.15);
    tone("square", 2800, 2800, 0.22, 0, 0.15, 0.1);
  },
  /** Its cloak: on, a shimmer sinking away to nothing; off, the same rising back, with a snap as the last of it goes. */
  cloak(pan: number, near: number, on: boolean) {
    if (on) {
      tone("sine", 1500, 240, 0.9, pan, 0.09 * near);
      tone("triangle", 2300, 420, 0.75, pan, 0.05 * near, 0.06);
      hiss(0.9, 900, pan, 0.09 * near);
    } else {
      tone("sine", 300, 1700, 0.34, pan, 0.12 * near);
      tone("triangle", 520, 2600, 0.3, pan, 0.07 * near, 0.05);
      hiss(0.12, 3800, pan, 0.2 * near, "pop");
    }
  },
  /** Its bay doors: a hydraulic whirr and a clunk. */
  bayDoors(pan: number, near: number) {
    tone("sawtooth", 90, 210, 0.4, pan, 0.08 * near);
    tone("square", 130, 60, 0.12, pan, 0.18 * near, 0.4, "pop");
  },
  /** Its talons: a cry and a clamp as they take hold, or springing open to let go. */
  talons(pan: number, near: number, hold: boolean) {
    if (!allowSfx("talons", near, 0.08)) return;
    if (hold) {
      tone("sawtooth", 1750, 2500, 0.1, pan, 0.045 * near);
      tone("sawtooth", 2450, 1150, 0.34, pan, 0.055 * near, 0.09);
      tone("square", 210, 95, 0.1, pan, 0.24 * near, 0.03, "pop");
      hiss(0.22, 1300, pan, 0.2 * near, "pop");
    } else {
      tone("square", 150, 330, 0.09, pan, 0.18 * near, 0, "pop");
      hiss(0.34, 700, pan, 0.2 * near, "pop");
    }
  },
  /** A bomb off its rack: a click and a drop. */
  bombAway(pan: number, near: number) {
    if (!allowSfx("bombAway", near, 0.08)) return;
    tone("square", 260, 110, 0.07, pan, 0.12 * near, 0, "pop");
  },
  /** One of its little fat bombs going off: a deep, round boom with a crackle over it. */
  miniNuke(pan: number, near: number) {
    if (!allowSfx("miniNuke", near, 0.07)) return;
    hiss(0.14, 2600, pan, 0.42 * near, "pop");
    hiss(0.95, 300, pan, 0.85 * near, "pop");
    tone("sine", 118, 26, 0.95, pan, 0.55 * near, 0, "pop");
    tone("square", 170, 36, 0.34, pan, 0.16 * near, 0, "pop");
  },
  /** The Tank Turtle's sniper cannon: a sharp crack with a deep boom under it. */
  sniper(pan: number, near: number) {
    hiss(0.09, 3600, pan, 0.3 * near, "pop");
    tone("square", 160, 55, 0.32, pan, 0.2 * near, 0, "pop");
    tone("triangle", 900, 300, 0.08, pan, 0.1 * near, 0, "pop");
  },
  /** A round from the Night Bat's belly turret: heavier and slower than a minigun's, a hammering bark. */
  belly(pan: number, near: number) {
    if (!allowSfx("belly", near, 0.07)) return;
    hiss(0.06, 1100, pan, 0.17 * near, "pop");
    tone("square", 165, 78, 0.07, pan, 0.1 * near, 0, "pop");
  },
  /** The Night Bat's side gun, a cannon each time: rounds 1, 2 and 3 crack a little higher as they go; the big one (4) roars. */
  snipe(pan: number, near: number, n: number) {
    if (n < 4) {
      hiss(0.07, 3000 + n * 350, pan, 0.3 * near, "pop");
      hiss(0.26, 620, pan, 0.42 * near, "pop");
      tone("square", 150 + n * 25, 42, 0.26, pan, 0.2 * near, 0, "pop");
      tone("sine", 95, 36, 0.34, pan, 0.34 * near, 0, "pop");
      return;
    }
    hiss(0.12, 3400, pan, 0.36 * near, "pop");
    hiss(0.8, 480, pan, 0.7 * near, "pop");
    tone("square", 130, 28, 0.65, pan, 0.28 * near, 0, "pop");
    tone("sine", 80, 26, 0.9, pan, 0.5 * near, 0, "pop");
    tone("sawtooth", 620, 90, 0.3, pan, 0.08 * near, 0, "pop");
  },
  /** One of its shells bursting: a crack and a deep thump that rolls, longer for the big one. */
  shell(pan: number, near: number, big: boolean) {
    hiss(0.1, 2600, pan, 0.3 * near, "pop");
    hiss(big ? 1.1 : 0.5, big ? 360 : 520, pan, (big ? 0.95 : 0.65) * near, "pop");
    tone("sine", big ? 88 : 110, big ? 24 : 38, big ? 1 : 0.45, pan, (big ? 0.5 : 0.34) * near, 0, "pop");
    tone("square", big ? 170 : 210, 36, big ? 0.5 : 0.32, pan, 0.18 * near, 0, "pop");
  },
  /** The Night Bat switching guns: the old one folding away and the other locking in. */
  gunSwap(pan: number, near: number, toSniper: boolean) {
    tone("square", toSniper ? 300 : 460, toSniper ? 240 : 380, 0.05, pan, 0.07 * near, 0, "pop");
    tone("square", toSniper ? 620 : 260, toSniper ? 780 : 200, 0.07, pan, 0.08 * near, 0.13, "pop");
    hiss(0.14, toSniper ? 2200 : 1000, pan, 0.08 * near, "pop");
  },
  /** Its nuke earned: three brass-like steps up. */
  nukeReady() {
    [196, 262, 392].forEach((f, i) => tone("sawtooth", f, f, i === 2 ? 0.5 : 0.16, 0, 0.13, i * 0.15));
    tone("square", 98, 98, 0.8, 0, 0.09);
  },
  /** The bomber climbing with it: an air raid siren, heard by everyone. */
  siren(gain: number) {
    [0, 0.9, 1.8].forEach((d) => {
      tone("sawtooth", 330, 740, 0.48, 0, 0.1 * gain, d);
      tone("sawtooth", 740, 330, 0.44, 0, 0.1 * gain, d + 0.46);
    });
  },
  /** The nuke whistling down. */
  nukeFall(pan: number, near: number) {
    tone("sine", 1900, 420, 2.1, pan, 0.13 * near);
    tone("triangle", 950, 210, 2.1, pan, 0.06 * near);
  },
  /** The nuke going off: a crack, then a boom that rolls on and on. */
  nuke(pan: number, near: number) {
    hiss(0.25, 2600, pan, 0.6 * near, "pop");
    hiss(3.2, 260, pan, 1.1 * near, "pop");
    hiss(1.6, 700, pan, 0.6 * near, "pop");
    tone("sine", 96, 24, 2.8, pan, 0.6 * near, 0, "pop");
    tone("square", 150, 28, 1.1, pan, 0.26 * near, 0, "pop");
    tone("sine", 60, 30, 2.2, pan, 0.4 * near, 0.7, "pop");
  },
  /** The Shark Carrier's deck gun: a hollow thump you feel, and the shell whistling away up. */
  mortar(pan: number, near: number) {
    if (!allowSfx("mortar", near, 0.1)) return;
    tone("sine", 150, 38, 0.42, pan, 0.5 * near, 0, "pop");
    tone("square", 92, 44, 0.2, pan, 0.16 * near, 0, "pop");
    hiss(0.3, 900, pan, 0.5 * near, "pop");
    tone("sine", 620, 1500, 0.55, pan, 0.045 * near, 0.08);
  },
  /** Its shell coming down: a whistle that falls for `t` seconds till it lands. */
  shellFall(pan: number, near: number, t: number) {
    tone("sine", 2100, 520, t, pan, 0.1 * near);
    tone("triangle", 1050, 260, t, pan, 0.05 * near);
  },
  /** And bursting: a crack, then a heavy boom that rolls on. `wet` out at sea, with the water coming down after it. */
  shellBurst(pan: number, near: number, wet: boolean) {
    if (!allowSfx("shellBurst", near, 0.08)) return;
    hiss(0.16, 2300, pan, 0.6 * near, "pop");
    hiss(1.25, wet ? 480 : 330, pan, 1.0 * near, "pop");
    tone("sine", 120, 27, 1.15, pan, 0.6 * near, 0, "pop");
    tone("square", 180, 34, 0.5, pan, 0.22 * near, 0, "pop");
    if (wet) hiss(1.1, 1500, pan, 0.3 * near, "sfx");
  },
  /** The Shark Carrier's jaws coming open: steel creaking, a growl that climbs, and the sea running off them. */
  jaws(pan: number, near: number) {
    if (!allowSfx("jaws", near, 0.1)) return;
    tone("sawtooth", 54, 108, 0.46, pan, 0.2 * near, 0, "pop");
    tone("triangle", 82, 190, 0.44, pan, 0.16 * near, 0.03, "pop");
    for (const [f, d] of [[330, 0.02], [392, 0.13], [466, 0.24]] as const) tone("square", f, f * 1.16, 0.09, pan, 0.035 * near, d);
    hiss(0.5, 820, pan, 0.3 * near, "sfx");
  },
  /** And the ship going: a rush of water. */
  lunge(pan: number, near: number) {
    if (!allowSfx("lunge", near, 0.1)) return;
    hiss(0.36, 1700, pan, 0.55 * near, "pop");
    tone("sawtooth", 110, 290, 0.26, pan, 0.12 * near, 0, "pop");
  },
  /** SNAP: two rows of teeth, a thud under them and the water coming down; `caught`, a gulp as well. */
  chomp(pan: number, near: number, caught: boolean) {
    if (!allowSfx("chomp", near, 0.06)) return;
    tone("square", 2100, 420, 0.045, pan, 0.26 * near, 0, "pop");
    tone("square", 1250, 240, 0.06, pan, 0.22 * near, 0.022, "pop");
    hiss(0.05, 3600, pan, 0.5 * near, "pop");
    // (The bow comes down and the water goes up a beat after the teeth: see CLAMP in bitelook.ts.)
    tone("sine", 176, 36, 0.34, pan, 0.62 * near, 0.13, "pop");
    hiss(0.75, 1150, pan, 0.42 * near, "sfx", 0.14);
    if (caught) tone("sine", 190, 520, 0.13, pan, 0.26 * near, 0.16, "pop");
  },
  /** Off its deck: the catapult's steam and slam, and engines winding up (or, `heli`, blades coming up to speed). */
  catapult(pan: number, near: number, heli: boolean) {
    if (heli) {
      [0, 0.16, 0.3, 0.42, 0.52, 0.61, 0.69, 0.76].forEach((d, i) => tone("triangle", 120 + i * 12, 70, 0.1, pan, 0.2 * near, d, "pop"));
      hiss(0.9, 900, pan, 0.22 * near, "pop");
      return;
    }
    hiss(0.35, 3200, pan, 0.36 * near, "pop");
    tone("square", 110, 60, 0.12, pan, 0.2 * near, 0, "pop");
    tone("sawtooth", 130, 720, 1.05, pan, 0.12 * near, 0.04, "pop");
    hiss(1.0, 1500, pan, 0.3 * near, "pop");
  },
  /** The ship's horn: its captain's back aboard. */
  horn(pan: number, near: number) {
    for (const f of [110, 138.6, 165]) tone("sawtooth", f, f * 0.995, 0.75, pan, 0.07 * near);
  },
  /**
   * The harbor's horn, before the tide turns: two long, low blasts from across the water, the second higher when the
   * sea's coming in and lower when it's going out.
   */
  tideHorn(comingIn: boolean) {
    const blast = (k: number, dur: number, at: number) => {
      for (const [f, g] of [
        [73.4, 0.1],
        [110, 0.07],
        [146.8, 0.05],
      ])
        tone("sawtooth", f * k, f * k * 0.992, dur, 0, g, at);
      hiss(dur * 0.9, 380, 0, 0.05);
    };
    blast(1, 1, 0);
    blast(comingIn ? 1.189 : 0.841, 1.5, 1.15);
  },
  /** The Big Rig Duck's two machine guns: a pair of heavy thuds, one a hair after the other. */
  rigGun(pan: number, near: number) {
    if (!allowSfx("rigGun", near, 0.09)) return;
    hiss(0.07, 1900, pan, 0.22 * near, "pop");
    tone("square", 190, 62, 0.085, pan, 0.15 * near, 0, "pop");
    tone("square", 230, 74, 0.07, pan, 0.1 * near, 0.035, "pop");
  },
  /** Its bash: the engine howls and the grill slams out. */
  ram(pan: number, near: number) {
    tone("sawtooth", 70, 210, 0.34, pan, 0.16 * near, 0, "pop");
    hiss(0.3, 700, pan, 0.3 * near, "pop");
    tone("square", 520, 190, 0.07, pan, 0.12 * near, 0.08, "pop");
  },
  /** And somebody going over in front of it: a great clang of steel, and a crunch as they land on their side. */
  tip(pan: number, near: number) {
    tone("sine", 130, 34, 0.4, pan, 0.5 * near, 0, "pop");
    hiss(0.26, 480, pan, 0.55 * near, "pop");
    for (const f of [410, 617, 988]) tone("triangle", f, f * 0.96, 0.32, pan, 0.08 * near, 0, "pop");
    tone("square", 160, 60, 0.14, pan, 0.14 * near, 0.22, "pop");
  },
  /** Its rocket leaving the tube: a cough, then a roar that climbs away and thins out. */
  rigRocket(pan: number, near: number) {
    tone("sine", 140, 44, 0.24, pan, 0.4 * near, 0, "pop");
    hiss(0.95, 1500, pan, 0.42 * near, "pop");
    tone("sawtooth", 170, 1150, 1.1, pan, 0.09 * near, 0.05, "pop");
  },
  /** The rocket coming apart: a crack and a patter of little bombs let go. */
  cluster(pan: number, near: number) {
    hiss(0.12, 3000, pan, 0.4 * near, "pop");
    tone("square", 340, 120, 0.1, pan, 0.14 * near, 0, "pop");
    [0.06, 0.11, 0.15, 0.2, 0.24].forEach((d, i) => tone("triangle", 1500 - i * 140, 620, 0.16, pan, 0.06 * near, d, "pop"));
  },
  /** One of its bomblets going off: a boom with a snap to it, short enough for eight in a row. */
  bomblet(pan: number, near: number) {
    if (!allowSfx("bomblet", near, 0.03)) return;
    hiss(0.3, 760, pan, 0.55 * near, "pop");
    tone("square", 240, 48, 0.24, pan, 0.18 * near, 0, "pop");
  },
  /** The semi's air horn: two long blasts of a big, brassy chord. */
  rigHorn(pan: number, near: number) {
    for (const [d, len] of [[0, 0.24], [0.3, 0.85]] as const) {
      for (const f of [185, 233, 277, 370]) tone("sawtooth", f * 0.985, f, len, pan, 0.075 * near, d, "pop");
      tone("square", 92.5, 92.5, len, pan, 0.07 * near, d, "pop");
    }
  },
  /** The ship you left at anchor is being hit: two quick klaxon notes. */
  klaxon() {
    if (!allowSfx("klaxon", 0.5, 1.4)) return;
    tone("sawtooth", 440, 330, 0.18, 0, 0.09);
    tone("sawtooth", 440, 330, 0.18, 0, 0.09, 0.24);
  },
  /** A ship going down: a long groan of steel and the sea closing over it. */
  sinking(pan: number, near: number) {
    tone("sawtooth", 96, 36, 1.7, pan, 0.16 * near, 0.1, "pop");
    tone("triangle", 210, 70, 1.4, pan, 0.12 * near, 0.35, "pop");
    hiss(2.2, 420, pan, 0.4 * near, "sfx");
  },
  /** A heavy round from the Tank Turtle's close-in gun: a short, deep thump with a bark on top. */
  closeGun(pan: number, near: number) {
    if (!allowSfx("closeGun", near, 0.08)) return;
    tone("square", 130, 58, 0.11, pan, 0.13 * near, 0, "pop");
    hiss(0.07, 2100, pan, 0.17 * near, "pop");
  },
  /** Up to the Tank Turtle's scope (a soft mechanical clack and the lens sliding in) or back out of it. */
  scope(inward: boolean) {
    tone("square", inward ? 520 : 380, inward ? 380 : 520, 0.035, 0, 0.05, 0, "pop");
    hiss(0.12, inward ? 1800 : 1200, 0, 0.05, "pop");
  },
  /** A SALVO: every missile off the turret at once, one big roar of a launch. */
  salvo(pan: number, near: number) {
    hiss(0.7, 1900, pan, 0.3 * near, "pop");
    tone("sawtooth", 160, 760, 0.5, pan, 0.11 * near, 0, "pop");
    tone("sawtooth", 200, 980, 0.42, pan, 0.08 * near, 0.06, "pop");
  },
  /** A smoke screen going down: a long soft hiss. */
  smoke(pan: number, near: number) {
    hiss(0.9, 900, pan, 0.22 * near, "pop");
    tone("sine", 180, 120, 0.3, pan, 0.06 * near, 0, "pop");
  },
  /** The anti-air turret rising (a whirr climbing) or folding away (falling). */
  turret(pan: number, near: number, up: boolean) {
    tone("sawtooth", up ? 180 : 420, up ? 420 : 160, 0.45, pan, 0.06 * near, 0, "pop");
    tone("square", up ? 880 : 660, up ? 1320 : 440, 0.06, pan, 0.05 * near, 0.42, "pop");
  },
  /** The Jet Raven's missile leaving the rail: a whoosh climbing away. */
  jetMissile(pan: number, near: number) {
    hiss(0.42, 2400, pan, 0.22 * near, "pop");
    tone("sawtooth", 220, 900, 0.36, pan, 0.08 * near, 0, "pop");
  },
  /** The missile sights: a short beep while locking, a high double tone once locked. */
  lockBeep(locked: boolean) {
    if (locked) {
      tone("square", 1660, 1660, 0.08, 0, 0.08);
      tone("square", 1980, 1980, 0.12, 0, 0.08, 0.09);
    } else tone("square", 980, 980, 0.035, 0, 0.05);
  },
  /** Incoming missile lock-on warning ping (throttled). */
  missileAlert() {
    if (!ctx) return;
    if (ctx.currentTime - alertAt < 0.32) return;
    alertAt = ctx.currentTime;
    tone("square", 1320, 1320, 0.06, 0, 0.11);
    tone("square", 1760, 1760, 0.07, 0, 0.11, 0.08);
  },
  /** Medic 2.5s revive completed. */
  revive(pan: number, near: number) {
    [523, 659, 784, 1046].forEach((f, i) => tone("triangle", f, f * 1.01, 0.14, pan, 0.16 * near, i * 0.055));
  },
  /** Axolotl heal beam / healing flag heart tick. */
  healTick(pan: number, near: number) {
    tone("sine", 660, 880, 0.11, pan, 0.13 * near);
    tone("triangle", 990, 1320, 0.09, pan, 0.09 * near, 0.03);
  },
  /** Gift-box wrench heal pickup chime. */
  healPickup(pan: number, near: number) {
    [784, 1046, 1318].forEach((f, i) => tone("triangle", f, f * 1.02, 0.12, pan, 0.18 * near, i * 0.045));
  },
  /** Axolotl special healing flag plant. */
  healFlag(pan: number, near: number) {
    tone("triangle", 440, 880, 0.16, pan, 0.18 * near);
    [659, 987, 1318].forEach((f, i) => tone("sine", f, f, 0.18, pan, 0.13 * near, 0.05 + i * 0.05));
  },
  /** Glide Fish summons 3 mini fish escort. */
  escort(pan: number, near: number) {
    hiss(0.24, 1500, pan, 0.22 * near);
    [523, 659, 784].forEach((f, i) => tone("sine", f, f * 1.25, 0.14, pan, 0.16 * near, i * 0.055));
  },
  /** Helicopter throws out a wide capture net: crisp rope snap + billow whoosh. */
  netThrow(pan: number, near: number) {
    hiss(0.22, 1900, pan, 0.24 * near, "pop");
    tone("triangle", 420, 220, 0.16, pan, 0.18 * near, 0, "pop");
    tone("sine", 680, 960, 0.1, pan, 0.12 * near, 0.03, "pop");
  },
  /** Helicopter capture net wraps a rival: weighted thwack + tangling cinch chime. */
  netCatch(pan: number, near: number) {
    hiss(0.18, 1200, pan, 0.3 * near, "pop");
    tone("triangle", 260, 140, 0.18, pan, 0.26 * near, 0, "pop");
    [523, 659, 784].forEach((f, i) => tone("triangle", f, f * 1.03, 0.13, pan, 0.15 * near, 0.03 + i * 0.04, "pop"));
  },
  /** Knocking out the kill-leader crown wearer grants speed + fire-rate surge. */
  crownSlay() {
    [587, 740, 880, 1175].forEach((f, i) => tone("triangle", f, f * 1.02, 0.16, 0, 0.18, i * 0.05));
    tone("sawtooth", 440, 880, 0.22, 0, 0.08, 0.08);
  },
  /** Rival Nemesis Revenge Pop: bright, unmistakable rising arcade bell-chime fanfare (clean mix, zero clipping). */
  revengePop() {
    const notes = [659.25, 830.61, 987.77, 1318.51, 1661.22];
    notes.forEach((f, i) => {
      const d = i * 0.042;
      tone("triangle", f, f * 1.012, 0.17, 0, 0.13, d);
      tone("sine", f * 2, f * 2.008, 0.13, 0, 0.055, d + 0.01);
    });
    tone("sine", 329.63, 659.25, 0.14, 0, 0.09, 0);
  },
  /** Cow-Piloted Stryker arrives: heavy armored rumble + playful cow-horn brass fanfare. */
  strykerSpawn() {
    tone("sawtooth", 145, 112, 0.42, 0, 0.14);
    tone("triangle", 196, 164, 0.45, 0, 0.16, 0.04);
    [294, 370, 440, 587].forEach((f, i) => tone("triangle", f, f * 1.01, 0.2, 0, 0.14, 0.16 + i * 0.06));
  },
  /** Stryker outriggers & missile launchers deploying or stowing: hydraulic hiss + steel clunk. */
  strykerDeploy(pan: number, near: number, up: boolean) {
    hiss(0.28, up ? 1400 : 1000, pan, 0.22 * near);
    tone("square", up ? 140 : 210, up ? 240 : 120, 0.22, pan, 0.14 * near);
    tone("triangle", up ? 310 : 190, up ? 480 : 140, 0.16, pan, 0.14 * near, 0.12);
  },
  /** Stryker fires its locked-on tracking missile salvo. */
  strykerSalvo(pan: number, near: number) {
    [0, 0.09, 0.18].forEach((d) => {
      hiss(0.2, 2200, pan, 0.28 * near, "pop");
      tone("sawtooth", 320, 1280, 0.24, pan, 0.09 * near, d, "pop");
    });
  },
  /** Stryker close-range coaxial machine gun burst. */
  strykerMg(pan: number, near: number) {
    if (!allowSfx("strykerMg", near, 0.08)) return;
    hiss(0.06, 2600, pan, 0.18 * near, "pop");
    tone("square", 240, 90, 0.055, pan, 0.14 * near, 0, "pop");
  },
  /** Defeated Stryker flips teams to escort its captors! */
  strykerFlip() {
    tone("sawtooth", 155, 122, 0.36, 0, 0.13);
    [392, 494, 587, 784, 988].forEach((f, i) => tone("triangle", f, f * 1.02, 0.2, 0, 0.16, 0.06 + i * 0.055));
  },
  /** Apache Parrot dual side machine guns: punchy twin autocannon chatter. */
  dualMg(pan: number, near: number) {
    if (!allowSfx("dualMg", near, 0.06)) return;
    hiss(0.055, 2900, pan, 0.18 * near, "pop");
    tone("square", 280, 115, 0.05, pan, 0.14 * near, 0, "pop");
    tone("triangle", 420, 180, 0.04, pan, 0.1 * near, 0.015, "pop");
  },
  /** Apache Parrot air-to-ground rocket launch: sharp ignition whoosh. */
  groundMissile(pan: number, near: number) {
    hiss(0.24, 2100, pan, 0.3 * near, "pop");
    tone("sawtooth", 340, 980, 0.22, pan, 0.12 * near, 0, "pop");
  },
  /** Apache Parrot flares & chaff deployment: rapid pop-pop-pop magnesium ejections + metallic hiss. */
  flares(pan: number, near: number) {
    hiss(0.32, 4400, pan, 0.26 * near, "pop");
    [0, 0.06, 0.12, 0.19].forEach((d, i) => {
      tone("triangle", 760 + i * 110, 320, 0.08, pan, 0.16 * near, d, "pop");
      hiss(0.08, 3600 + i * 300, pan, 0.14 * near, "pop");
    });
  },
  boom(pan: number, near: number) {
    hiss(0.55, 600, pan, 0.75 * near, "pop");
    tone("square", 220, 40, 0.4, pan, 0.22 * near, 0, "pop");
    tone("sine", 900, 1800, 0.1, pan, 0.1 * near, 0.04, "pop");
  },
  ko(pan: number, near: number) {
    tone("sine", 170, 42, 0.34, pan, 0.42 * near, 0, "pop");
    hiss(0.32, 1300, pan, 0.55 * near, "pop");
    tone("square", 480, 960, 0.08, pan, 0.12 * near, 0.02, "pop");
    [1568, 2093, 2637].forEach((f, i) => tone("triangle", f, f * 1.01, 0.12, pan, 0.11 * near, 0.06 + i * 0.045, "pop"));
  },
  streak(streakLevel: number) {
    const lift = 2 ** (Math.min(streakLevel, 8) / 12);
    tone("sawtooth", 260 * lift, 1040 * lift, 0.3, 0, 0.07);
    [523, 659, 784, 1046].forEach((f, i) => tone("square", f * lift, f * lift, 0.1, 0, 0.09, 0.05 + i * 0.06));
  },
  missiles(pan: number, near: number) {
    [0, 0.07, 0.14].forEach((d) => {
      tone("sawtooth", 380, 1500, 0.22, pan, 0.07 * near, d, "pop");
      tone("triangle", 900, 1800, 0.12, pan, 0.08 * near, d, "pop");
    });
  },
  fizzle(pan: number, near: number) {
    hiss(0.2, 3200, pan, 0.08 * near, "pop");
  },
  /** A tree gives way: a creaking crack. */
  treeCrack(pan: number, near: number) {
    if (!allowSfx("treeCrack", near, 0.25)) return;
    tone("sawtooth", 210, 70, 0.55, pan, 0.08 * near);
    hiss(0.12, 1800, pan, 0.3 * near);
  },
  /** A tree hits the ground: a heavy, leafy thud. */
  treeThud(pan: number, near: number) {
    if (!allowSfx("treeThud", near, 0.25)) return;
    tone("sine", 110, 32, 0.45, pan, 0.4 * near, 0, "pop");
    hiss(0.5, 500, pan, 0.45 * near, "pop");
  },
  /** A tree catches fire: a whoosh with a crackle. */
  treeFire(pan: number, near: number) {
    if (!allowSfx("treeFire", near, 0.3)) return;
    hiss(0.7, 420, pan, 0.5 * near);
    [0.05, 0.16, 0.3].forEach((d) => tone("square", 1400 + d * 900, 300, 0.04, pan, 0.06 * near, d));
  },
  grab(pan: number, near: number) {
    tone("triangle", 520, 1040, 0.12, pan, 0.25 * near);
    tone("triangle", 780, 1560, 0.12, pan, 0.2 * near, 0.07);
  },
  drop(pan: number, near: number) {
    tone("triangle", 600, 200, 0.25, pan, 0.2 * near);
  },
  bank(pan: number, near: number) {
    [523, 659, 784, 1046].forEach((f, i) => tone("square", f, f, 0.16, pan, 0.12 * near, i * 0.08));
    hiss(0.5, 5000, pan, 0.12 * near);
  },
  jump(pan: number, near: number) {
    tone("sine", 260, 620, 0.18, pan, 0.22 * near);
  },
  splash(pan: number, near: number) {
    hiss(0.4, 700, pan, 0.3 * near);
  },
  tick(urgent: boolean) {
    tone("square", urgent ? 1175 : 880, urgent ? 1175 : 880, 0.07, 0, 0.09);
  },
  count() {
    tone("square", 660, 660, 0.14, 0, 0.12);
  },
  go() {
    tone("square", 990, 990, 0.12, 0, 0.12);
    tone("square", 1320, 1320, 0.3, 0, 0.12, 0.1);
  },
  pick() {
    tone("triangle", 880, 1320, 0.08, 0, 0.15);
  },
  /** Moving the focus ring round a menu: a quiet tick. */
  hover() {
    tone("sine", 1480, 1480, 0.035, 0, 0.05);
  },
  whistle() {
    tone("sine", 1800, 1800, 0.12, 0, 0.18);
    tone("sine", 1800, 2200, 0.3, 0, 0.18, 0.16);
  },
  item(pan: number, near: number) {
    [880, 1175, 1568].forEach((f, i) => tone("triangle", f, f * 1.02, 0.1, pan, 0.18 * near, i * 0.05));
  },
  use(pan: number, near: number) {
    tone("sawtooth", 300, 900, 0.22, pan, 0.12 * near);
    hiss(0.25, 3000, pan, 0.12 * near);
  },
  /** Your hit landing on a rival: a short, dry thwack under the spark. */
  confirm(pan: number, big = false) {
    if (!allowSfx("confirm", 0.5, 0.05)) return;
    tone("square", big ? 220 : 300, big ? 70 : 110, big ? 0.12 : 0.08, pan, big ? 0.3 : 0.22, 0, "pop");
    hiss(big ? 0.1 : 0.06, 2000, pan, big ? 0.45 : 0.32, "pop");
  },
  /** A shot coming at you from off screen: a quick rising whistle. */
  incoming(pan: number) {
    if (!allowSfx("incoming", 0.5, 0.25)) return;
    tone("sine", 900, 1900, 0.22, pan, 0.07);
  },
  block(pan: number, near: number) {
    if (!allowSfx("block", near, 0.06)) return;
    tone("sine", 1600, 1400, 0.15, pan, 0.2 * near);
    tone("sine", 2400, 2200, 0.12, pan, 0.1 * near, 0.03);
  },
  /** A hit stopped by a Mammoth's steel blade: a clang that rings, deeper and louder for a big one; a small round just tinks. */
  clang(pan: number, near: number, power: number) {
    if (!allowSfx("clang", near, 0.05)) return;
    if (power <= 0) {
      tone("triangle", 2300, 1900, 0.06, pan, 0.09 * near);
      return;
    }
    const g = near * (0.6 + 0.4 * power);
    hiss(0.05, 3200, pan, 0.3 * g, "pop");
    tone("square", 330 - 90 * power, 210 - 60 * power, 0.12, pan, 0.16 * g, 0, "pop");
    // Steel rings at odd intervals, the high ones dying first.
    tone("triangle", 620, 604, 0.5, pan, 0.2 * g);
    tone("sine", 1490, 1470, 0.32, pan, 0.12 * g);
    tone("sine", 2710, 2680, 0.18, pan, 0.07 * g);
    if (power > 0.8) tone("sine", 120, 52, 0.22, pan, 0.36 * g, 0, "pop");
  },
  zap(pan: number, near: number) {
    hiss(0.5, 4500, pan, 0.5 * near, "pop");
    tone("square", 90, 40, 0.4, pan, 0.2 * near, 0, "pop");
  },
  end() {
    [784, 659, 523, 784, 1046].forEach((f, i) => tone("triangle", f, f, 0.22, 0, 0.2, i * 0.12));
  },
  ping(medic = false) {
    if (medic) {
      tone("sine", 1046, 1318, 0.07, 0, 0.065);
      tone("sine", 1318, 1568, 0.09, 0, 0.055, 0.06);
    } else {
      tone("triangle", 880, 1175, 0.06, 0, 0.06);
      tone("sine", 1175, 1397, 0.07, 0, 0.045, 0.05);
    }
  },
  /** Delicious tactile chime fanfare when a Daily Challenge drops down complete. */
  challengeComplete() {
    // Crisp warm pop as the banner springs down
    tone("sine", 260, 560, 0.09, 0, 0.16);
    // Lush major-9th ascending marimba + sparkling bell bloom
    chime(
      [
        { m: 72, at: 0.02, dur: 0.24, kind: "pluck" }, // C5
        { m: 76, at: 0.08, dur: 0.26, kind: "pluck" }, // E5
        { m: 79, at: 0.14, dur: 0.3, kind: "pluck" },  // G5
        { m: 83, at: 0.2, dur: 0.42, kind: "bell" },   // B5
        { m: 86, at: 0.26, dur: 0.56, kind: "bell" },  // D6
        { m: 91, at: 0.33, dur: 0.72, kind: "bell" },  // G6 sparkle crest
      ],
      0.24,
      0,
    );
    // Airy shimmer puff synced with confetti burst
    hiss(0.22, 6400, 0, 0.07);
  },
  /** Grand golden arpeggio when all 4 Daily Challenges are swept in a single day. */
  dailySweep() {
    tone("sine", 293, 660, 0.11, 0, 0.18);
    chime(
      [
        { m: 72, at: 0.02, dur: 0.22, kind: "pluck" },
        { m: 76, at: 0.07, dur: 0.24, kind: "pluck" },
        { m: 79, at: 0.12, dur: 0.28, kind: "pluck" },
        { m: 84, at: 0.18, dur: 0.36, kind: "bell" },
        { m: 88, at: 0.25, dur: 0.45, kind: "bell" },
        { m: 91, at: 0.32, dur: 0.58, kind: "bell" },
        { m: 96, at: 0.4, dur: 0.9, kind: "bell" },
      ],
      0.28,
      0,
    );
    hiss(0.32, 7000, 0, 0.09);
  },
  /** Pitch-escalating hit-confirm tick. */
  hitConfirm(combo: number, pan = 0) {
    const step = Math.min(10, Math.max(0, combo - 1));
    const midi = scaleStep(76, step);
    const freq = hz(midi);
    tone("triangle", freq * 0.96, freq * 1.18, 0.055, pan, 0.16);
    hiss(0.032, 3400, pan, 0.08);
  },
  /** Crunchy low-mid KO impact thump + combo-scaled harmonic confirm. */
  koPunch(combo: number, pan = 0) {
    const step = Math.min(8, Math.max(0, combo - 1));
    const root = scaleStep(72, step);
    tone("sine", 165, 48, 0.22, pan, 0.36, 0, "pop");
    hiss(0.14, 1600, pan, 0.22, "pop");
    chime(
      [
        { m: root, at: 0.01, dur: 0.16, kind: "pluck" },
        { m: root + 7, at: 0.065, dur: 0.28, kind: "bell" },
      ],
      0.22,
      pan,
    );
  },
  /** Mid-match Hot-Zone Drop incoming warning or live activation flare. */
  hotZone(start: boolean) {
    if (!start) {
      tone("triangle", 520, 780, 0.16, 0, 0.16);
      tone("sine", 780, 1040, 0.22, 0, 0.15, 0.12);
    } else {
      tone("sine", 180, 80, 0.24, 0, 0.26);
      chime(
        [
          { m: 74, at: 0.0, dur: 0.22, kind: "pluck" },
          { m: 81, at: 0.07, dur: 0.28, kind: "bell" },
          { m: 86, at: 0.14, dur: 0.44, kind: "bell" },
        ],
        0.24,
        0,
      );
    }
  },
  /** Airy whip-arc whoosh when a flag carrier tosses the flag forward. */
  flagToss(pan: number, near: number) {
    hiss(0.2, 2600, pan, 0.28 * near);
    tone("triangle", 340, 980, 0.18, pan, 0.22 * near);
  },
  /** Snappy triumphant catch chime on a Teammate Clutch Pass! */
  flagCatch(pan: number, near: number) {
    chime(
      [
        { m: 76, at: 0.0, dur: 0.16, kind: "pluck" },
        { m: 81, at: 0.055, dur: 0.22, kind: "pluck" },
        { m: 88, at: 0.11, dur: 0.38, kind: "bell" },
      ],
      0.26 * near,
      pan,
    );
  },
  /** Tight adrenaline speed-burst whoosh for Flag Carrier Sprint-Burst. */
  carrierSprint(pan: number, near: number) {
    hiss(0.24, 2100, pan, 0.26 * near);
    tone("sawtooth", 220, 660, 0.22, pan, 0.14 * near);
    tone("triangle", 540, 1280, 0.18, pan, 0.14 * near, 0.03);
  },
  /** Heroic fanfare stab for Clutch Plays (Intercept, Last-Second Save, Comeback Surge). */
  clutch() {
    chime(
      [
        { m: 77, at: 0.0, dur: 0.18, kind: "pluck" },
        { m: 81, at: 0.06, dur: 0.22, kind: "pluck" },
        { m: 84, at: 0.12, dur: 0.34, kind: "bell" },
        { m: 89, at: 0.19, dur: 0.48, kind: "bell" },
      ],
      0.24,
      0,
    );
  },
};

export interface ChimeNote {
  m: number;
  at: number;
  dur: number;
  kind: "bell" | "pluck";
}

export function chime(notes: readonly ChimeNote[], gain: number, pan = 0): void {
  const dest = out(pan, gain);
  if (!ctx || !dest) return;
  const t0 = ctx.currentTime + 0.02;
  for (const x of notes) {
    const t = t0 + x.at;
    const f = hz(x.m);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(1, t + (x.kind === "pluck" ? 0.004 : 0.008));
    env.gain.exponentialRampToValueAtTime(0.0001, t + x.dur);
    env.connect(dest);
    const body = ctx.createOscillator();
    body.type = x.kind === "pluck" ? "triangle" : "sine";
    body.frequency.setValueAtTime(f, t);
    body.connect(env);
    body.start(t);
    body.stop(t + x.dur + 0.02);
    const over = ctx.createOscillator();
    const og = ctx.createGain();
    over.type = "sine";
    over.frequency.setValueAtTime(f * (x.kind === "pluck" ? 2 : 3), t);
    og.gain.setValueAtTime(x.kind === "pluck" ? 0.25 : 0.18, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + x.dur * 0.5);
    over.connect(og).connect(env);
    over.start(t);
    over.stop(t + x.dur + 0.02);
  }
}

export type Mood = "happy" | "cheer" | "sad" | "ouch";
const ANIMAL_NOTE: Record<string, number> = {
  lion: 77,
  wolf: 74,
  penguin: 84,
  croc: 69,
  bird: 89,
  eagle: 81,
  mammoth: 65,
  shark: 72,
  goldfish: 91,
  panther: 79,
  flyfish: 86,
  bat: 93,
  frog: 81,
  axolotl: 88,
  raven: 72,
  turtle: 62,
  parrot: 86,
  python: 67,
};
const PENTA = [0, 2, 4, 7, 9];

export function scaleStep(midi: number, steps: number): number {
  const rel = midi - 53;
  const oct = Math.floor(rel / 12);
  let idx = PENTA.indexOf(rel - oct * 12);
  if (idx < 0) idx = 0;
  const k = oct * 5 + idx + steps;
  return 53 + Math.floor(k / 5) * 12 + PENTA[((k % 5) + 5) % 5];
}

export function moodNotes(animal: string, mood: Mood): ChimeNote[] {
  const base = ANIMAL_NOTE[animal] ?? 77;
  const p = (steps: number, at: number, dur: number): ChimeNote => ({ m: scaleStep(base, steps), at, dur, kind: "pluck" });
  if (mood === "happy") return [p(0, 0, 0.12), p(2, 0.08, 0.2)];
  if (mood === "cheer") return [p(0, 0, 0.12), p(2, 0.07, 0.12), p(5, 0.14, 0.3)];
  if (mood === "sad") return [p(1, 0, 0.16), p(-1, 0.12, 0.3)];
  return [p(1, 0, 0.08), p(-1, 0.05, 0.16)];
}

let moodAt = 0;

export function moodTone(animal: string, mood: Mood, pan = 0, near = 1): void {
  if (!ctx || !settings.chimes || near < 0.15) return;
  if (ctx.currentTime - moodAt < 0.18) return;
  moodAt = ctx.currentTime;
  chime(moodNotes(animal, mood), 0.1 * near, pan);
}

export function buzz(ms: number | number[]): void {
  if (!settings.vibrate) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    // No vibration here.
  }
  // iPhone has no Vibration API: the app uses the Taptic Engine instead.
  if (APP) {
    const style = hapticImpact(ms);
    const impact = style === "HEAVY" ? ImpactStyle.Heavy : style === "MEDIUM" ? ImpactStyle.Medium : ImpactStyle.Light;
    void Haptics.impact({ style: impact }).catch(() => {
      // Simulator or a phone with haptics off: the game still plays.
    });
  }
  // A pad with rumble motors shakes too, for the buzz's total length.
  const length = buzzLength(ms);
  try {
    for (const p of navigator.getGamepads?.() ?? []) {
      const motor = p?.vibrationActuator as { playEffect?: (kind: string, o: object) => Promise<unknown> } | null | undefined;
      if (p?.connected && motor?.playEffect) void motor.playEffect("dual-rumble", { duration: Math.min(400, length), strongMagnitude: 0.45, weakMagnitude: 0.3 }).catch(() => {});
    }
  } catch {
    // No pads here.
  }
}
