/**
 * Thumbs, keys and pads. The left thumb points where to go: drag from wherever
 * it lands, and the animal heads that way relative to the camera, like the
 * original's stylus. The right thumb has Jump, Throw and Item; for flyers
 * those are Bomb and Fire (held for the confetti gun). Pulling the stick
 * straight back reverses (see reverseStick). Flyers steer like a plane
 * instead (see flyStick): always flying forward, stick up and down climbs
 * and dives, left and right turns. Helicopters fly like helicopters (see
 * heliStick): stick up flies forward, down backs up, left and right spin it
 * round on the spot, let go and it hovers; UP and DOWN set its height.
 * Left handed players can swap the sides in Settings.
 *
 * Keys and pad buttons go through binds.ts, so they can be moved. A pad's
 * left stick and d-pad steer; when a menu is up the arrows, WASD, the d-pad
 * and the stick move the menu ring (nav.ts) instead. Any make of pad works:
 * gamepad.ts reads each one into the standard layout and says which family
 * it is, for the button names on screen. With several pads plugged in, the
 * one pressed last plays.
 */
import { type Action, DEFAULT_KEYS, DEFAULT_PAD, DPAD, type KeyBinds, type PadBinds, actionFor, bindableButton, bindableKey, resolve } from "./binds";
import { stickResponse } from "./feel";
import { DEADZONES, type Layout, type PadFrame, type PadInfo, type PadStyle, layoutFor, padInfo, radialDeadzone, readPad, styleFor } from "./gamepad";
import { applyStickDeadzone, latencyProfile } from "./latency";
import type { Dir, MenuNav } from "./nav";
import { settings } from "./settings";

/** What the player last touched: the HUD shows key or pad hints to match. */
export type Device = "touch" | "keys" | "pad";

export interface Controls {
  /** Screen space steer: x right, y forward, length 0..1. */
  steerX: number;
  steerY: number;
  jump: boolean;
  /** Set on a fresh Jump press (keyboard Space or HUD Jump); cleared by input buffer. */
  jumpQueued: boolean;
  throwQueued: boolean;
  /** Throw held down (Fire for flyers' confetti gun); keys and button combine. */
  fire: boolean;
  setButtonFire(down: boolean): void;
  /** Set by a tap on Item (or E); the game clears it once used. */
  itemQueued: boolean;
  /** Set by a tap on the medic's FLAG button (or R); cleared once used. */
  plantQueued: boolean;
  /** Set by a tap on Special ability (Trunk Cannon / Lion Roar / Escort / Heal Flag) or Q/F; cleared once used. */
  specialQueued: boolean;
  /** Set by a tap on Conquest Mini Rocket Tower deploy (or T); cleared once used. */
  towerQueued: boolean;
  /** Held to stay under water (swimmers only), or tapped as Axolotl's Heal Cluster Bomb (Shift / L). */
  dive: boolean;
  /** Set on a fresh Dive/Bomb press (Shift / L / HUD button); cleared once consumed. */
  diveQueued: boolean;
  /** The on-screen Jump button calls this; keys and button combine. */
  setButtonJump(down: boolean): void;
  setButtonDive(down: boolean): void;
  /**
   * Helicopters: held height, 1 to rise, -1 to sink, 0 to hold. From the on-screen UP and DOWN buttons (which stand
   * where ROLL and LOOP do for other flyers), the LOOP and ROLL keys held (V up, C down), or a pad's right stick.
   */
  lift: number;
  /** The on-screen UP (1) and DOWN (-1) buttons, held; 0 when let go. */
  setButtonLift(dir: number): void;
  /**
   * Flyers: set by a tap on ROLL (C, L3) to 2 (the game picks the side from the stick), or by a flick of a pad's
   * right stick to 1 (right) or -1 (left); the game clears it once used.
   */
  rollQueued: number;
  /** Flyers: set by a tap on LOOP (V, R3, or the pad's right stick flicked back); cleared once used. */
  loopQueued: boolean;
  /**
   * Planes: BOOST held (the on-screen button, or a pad's right stick pushed up). The Dive key and button (Shift, LB)
   * boost a plane too, as it has nothing to dive with: see main.ts.
   */
  boost: boolean;
  setButtonBoost(down: boolean): void;
  /** Where the left thumb started and is now, for drawing the stick. */
  stick: { active: boolean; ox: number; oy: number; x: number; y: number };
  /** Whether a thumb landing at (x, y) steers; DS mode keeps it to the bottom screen. */
  canSteer(x: number, y: number): boolean;
  /** Set by Escape, P or the pad's Menu button in a match; the game clears it. */
  pauseQueued: boolean;
  /** Tab or the pad's View button, held: the full scoreboard. */
  boardHeld: boolean;
  /** Keyboard, pad or touch, whichever was used last. */
  device: Device;
  /** Whether a pad is plugged in. */
  padConnected: boolean;
  /** The pad in use's family, for its button names (Settings can pick one). */
  padStyle: PadStyle;
  /** The pad in use's name, "Controller" when it's not known. */
  padName: string;
  /** A pad's right stick, past its dead zone: x right, y up, length 0..1. The Tank Turtle's scope looks round with it. */
  look: { x: number; y: number };
  /** Told when a pad is plugged in or taken away. Set by the HUD. */
  onPad: ((connected: boolean, name: string) => void) | null;
  /** Whether a menu is up: keys and the pad then move round it rather than play. Set by the game. */
  menu: () => boolean;
  /** The menu ring the keys and the pad drive. Set by the HUD. */
  nav: MenuNav | null;
  /** Read the pad; called once a frame. */
  poll(dt: number): void;
  /**
   * The next key (or pad button) pressed goes to `take` instead of the game,
   * for remapping; null when Escape cancels. Returns a function that stops listening.
   */
  listen(kind: "key" | "pad", take: (code: string | number | null) => void): () => void;
}

/** A held direction repeats in menus after this long, then this often. */
const NAV_DELAY = 0.38;
const NAV_REPEAT = 0.12;

const NAV_KEYS: Record<string, Dir> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  KeyW: "up",
  KeyS: "down",
  KeyA: "left",
  KeyD: "right",
};

/** Key tables, worked out again only when the player changes a binding. */
let keyChoice: KeyBinds | null = null;
let keyTable: Record<Action, string[]> = resolve(DEFAULT_KEYS, {});
let padChoice: PadBinds | null = null;
let padTable: Record<Action, number[]> = resolve(DEFAULT_PAD, {});
export function keyBinds(): Record<Action, string[]> {
  if (keyChoice !== settings.keys) {
    keyChoice = settings.keys;
    keyTable = resolve(DEFAULT_KEYS, settings.keys);
  }
  return keyTable;
}
export function padBinds(): Record<Action, number[]> {
  if (padChoice !== settings.pad) {
    padChoice = settings.pad;
    padTable = resolve(DEFAULT_PAD, settings.pad);
  }
  return padTable;
}

/** A pad seen so far: how to read it, what it is, and when it was last used. */
interface Seen {
  id: string;
  layout: Layout;
  info: PadInfo;
  prev: boolean[];
  frame: PadFrame | null;
  lastUse: number;
  standard: boolean;
}
const seen = new Map<number, Seen>();
let activeIndex = -1;

function allPads(): ReadonlyArray<Gamepad | null> {
  try {
    return navigator.getGamepads?.() ?? [];
  } catch {
    // Blocked by the page's permissions: no pads.
    return [];
  }
}

/**
 * Reads every pad, and returns the one in use: the one pressed or pushed most recently (a pad nobody has touched yet
 * counts from when it was found, standard layout first).
 */
function scanPads(now: number): { gp: Gamepad; pad: Seen } | null {
  const pads = allPads();
  const live = new Set<number>();
  let best: { gp: Gamepad; pad: Seen } | null = null;
  for (const gp of pads) {
    if (!gp || !gp.connected) continue;
    live.add(gp.index);
    let pad = seen.get(gp.index);
    if (!pad || pad.id !== gp.id) {
      // First sight: its axes now are its resting values (a pad shows up on its first press, sticks let go).
      pad = { id: gp.id, layout: layoutFor(gp, [...gp.axes]), info: padInfo(gp.id), prev: [], frame: null, lastUse: 0, standard: gp.mapping === "standard" };
      seen.set(gp.index, pad);
    }
    const f = readPad(gp, pad.layout, pad.prev);
    const used = f.pressed.some((b, i) => b && !pad.prev[i]) || Math.hypot(f.lx, f.ly) > 0.5 || Math.hypot(f.rx, f.ry) > 0.5;
    if (used) pad.lastUse = now;
    pad.frame = f;
    if (!best || pad.lastUse > best.pad.lastUse || (pad.lastUse === best.pad.lastUse && pad.standard && !best.pad.standard)) best = { gp, pad };
  }
  for (const i of [...seen.keys()]) if (!live.has(i)) seen.delete(i);
  // The pads not in use move on to this frame now; the one in use does once poll has seen what's fresh on it.
  for (const pad of seen.values()) if (pad !== best?.pad && pad.frame) pad.prev = pad.frame.pressed;
  activeIndex = best ? best.gp.index : -1;
  return best;
}

/** The pad in use: the one pressed most recently. */
export function activePad(): Gamepad | null {
  const pads = allPads();
  const p = activeIndex >= 0 ? pads[activeIndex] : null;
  if (p?.connected) return p;
  for (const q of pads) if (q?.connected) return q;
  return null;
}

const STICK_RANGE = 64;

/**
 * `surface` hears every touch that no button or card has taken, so a thumb
 * can land on the game view or, in DS mode, on the bottom screen.
 */
export function createControls(surface: HTMLElement): Controls {
  const c: Controls = {
    steerX: 0,
    steerY: 0,
    jump: false,
    jumpQueued: false,
    throwQueued: false,
    fire: false,
    setButtonFire(down: boolean) {
      buttonFire = down;
      combine();
    },
    itemQueued: false,
    plantQueued: false,
    specialQueued: false,
    towerQueued: false,
    setButtonJump(down: boolean) {
      if (down && !buttonJump && !keyJump) c.jumpQueued = true;
      buttonJump = down;
      combine();
    },
    dive: false,
    diveQueued: false,
    setButtonDive(down: boolean) {
      if (down && !buttonDive && !keyDive) c.diveQueued = true;
      buttonDive = down;
      combine();
    },
    rollQueued: 0,
    loopQueued: false,
    lift: 0,
    setButtonLift(dir: number) {
      buttonLift = dir;
      combine();
    },
    boost: false,
    setButtonBoost(down: boolean) {
      buttonBoost = down;
      combine();
    },
    stick: { active: false, ox: 0, oy: 0, x: 0, y: 0 },
    canSteer: (x) => (x > window.innerWidth * 0.5) === settings.leftHanded,
    pauseQueued: false,
    boardHeld: false,
    device: typeof matchMedia === "function" && matchMedia("(pointer: fine)").matches ? "keys" : "touch",
    padConnected: false,
    padStyle: "xbox",
    padName: "Controller",
    look: { x: 0, y: 0 },
    onPad: null,
    menu: () => false,
    nav: null,
    poll,
    listen(kind, take) {
      const entry = { kind, take, armed: false };
      capture = entry;
      // The press that asked to listen is not the answer.
      window.setTimeout(() => (entry.armed = true), 0);
      return () => {
        if (capture === entry) capture = null;
      };
    },
  };
  let stickId: number | null = null;
  let keyJump = false;
  let buttonJump = false;
  let keyFire = false;
  let buttonFire = false;
  let keyDive = false;
  let buttonDive = false;
  let keyBoard = false;
  let buttonBoost = false;
  let padBoost = false;
  /** Where a pad's right stick was flicked last poll, so a flick counts once. */
  let flickX = 0;
  let flickBack = false;
  let padJump = false;
  let padFire = false;
  let padDive = false;
  let padBoard = false;
  let buttonLift = 0;
  let keyLift = 0;
  let padLift = 0;
  let padSteering = false;
  let navHeld: Dir | null = null;
  let navWait = 0;
  let capture: { kind: "key" | "pad"; take: (code: string | number | null) => void; armed: boolean } | null = null;
  const keys = new Set<string>();

  /** Keys, the on-screen buttons and the pad all count. */
  const combine = () => {
    c.jump = keyJump || buttonJump || padJump;
    c.fire = keyFire || buttonFire || padFire;
    c.dive = keyDive || buttonDive || padDive;
    c.boardHeld = keyBoard || padBoard;
    c.lift = Math.max(-1, Math.min(1, buttonLift || keyLift || padLift));
    c.boost = buttonBoost || padBoost;
  };

  window.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType === "touch" || e.pointerType === "pen") c.device = "touch";
      else if (c.device === "pad" && e.isTrusted) c.device = "keys";
    },
    { capture: true, passive: true },
  );
  surface.addEventListener("pointerdown", (e) => {
    if (stickId !== null || !c.canSteer(e.clientX, e.clientY)) return;
    stickId = e.pointerId;
    c.stick.active = true;
    c.stick.ox = c.stick.x = e.clientX;
    c.stick.oy = c.stick.y = e.clientY;
    try {
      surface.setPointerCapture?.(e.pointerId);
    } catch {
      // A pointer the browser has already let go of; the stick still works.
    }
  });
  surface.addEventListener("pointermove", (e) => {
    if (e.pointerId !== stickId) return;
    c.stick.x = e.clientX;
    c.stick.y = e.clientY;
    updateStick();
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    c.stick.active = false;
    c.steerX = 0;
    c.steerY = 0;
  };
  surface.addEventListener("pointerup", end);
  surface.addEventListener("pointercancel", end);

  function updateStick(): void {
    // The base stays where the thumb landed; the knob is held inside its ring.
    let dx = c.stick.x - c.stick.ox;
    let dy = c.stick.y - c.stick.oy;
    const len = Math.hypot(dx, dy);
    if (len > STICK_RANGE) {
      dx = (dx / len) * STICK_RANGE;
      dy = (dy / len) * STICK_RANGE;
      c.stick.x = c.stick.ox + dx;
      c.stick.y = c.stick.oy + dy;
    }
    const deadzone = latencyProfile(settings.responsiveness).stickDeadzone;
    const [sx, sy] = applyStickDeadzone(dx, dy, STICK_RANGE, deadzone);
    // A gentle curve: a small push is a fine, slow touch; a full push is full speed.
    const mag = Math.hypot(sx, sy);
    const k = mag > 1e-6 ? stickResponse(mag) / mag : 0;
    c.steerX = sx * k;
    c.steerY = sy * k;
  }

  window.addEventListener("keydown", (e) => {
    if (capture?.kind === "key" && capture.armed) {
      // Remapping: this key is the answer (Escape cancels).
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      const take = capture.take;
      if (e.code === "Escape") {
        capture = null;
        take(null);
      } else if (bindableKey(e.code)) {
        capture = null;
        take(e.code);
      }
      return;
    }
    const nav = c.nav;
    if (nav?.typing()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    c.device = "keys";
    if (c.menu() && nav) {
      const dir = NAV_KEYS[e.code];
      let used = true;
      if (dir) nav.move(dir);
      else if (e.repeat) used = e.code === "Tab";
      else if (e.code === "Enter" || e.code === "Space" || e.code === "NumpadEnter") nav.choose();
      else if (e.code === "Escape" || e.code === "Backspace" || keyBinds().pause.includes(e.code)) {
        nav.wake();
        // Nothing to go back from (down in a match): the pause key pauses.
        if (!nav.back() && e.code !== "Backspace") c.pauseQueued = true;
      } else if (e.code === "BracketLeft" || e.code === "PageUp" || e.code === "KeyQ") nav.tab(-1);
      else if (e.code === "BracketRight" || e.code === "PageDown" || e.code === "KeyE") nav.tab(1);
      else used = false;
      if (e.code === "Tab") {
        nav.step(e.shiftKey ? -1 : 1);
        used = true;
      }
      if (used) e.preventDefault();
      return;
    }
    // In a match: keep Space and Tab from scrolling the page or moving the browser's focus.
    if (e.code === "Space" || e.code === "Tab" || e.code.startsWith("Arrow")) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    const act = actionFor(keyBinds(), e.code);
    if (act === "jump") c.jumpQueued = true;
    else if (act === "fire") c.throwQueued = true;
    else if (act === "item") c.itemQueued = true;
    else if (act === "plant") c.plantQueued = true;
    else if (act === "special") c.specialQueued = true;
    else if (act === "tower") c.towerQueued = true;
    else if (act === "dive") c.diveQueued = true;
    else if (act === "roll") c.rollQueued = 2;
    else if (act === "loop") c.loopQueued = true;
    else if (act === "pause") {
      c.pauseQueued = true;
      // The pause card opens with the ring already on Resume.
      c.nav?.wake();
    }
    syncKeys();
  });
  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
    syncKeys();
  });
  const clearAll = () => {
    keys.clear();
    buttonJump = false;
    buttonFire = false;
    buttonDive = false;
    buttonLift = 0;
    padJump = padFire = padDive = padBoard = padBoost = false;
    padLift = 0;
    syncKeys();
  };
  window.addEventListener("blur", clearAll);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearAll();
  });

  let keysSteering = false;
  function syncKeys(): void {
    const x = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
    const y = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
    if (x || y) {
      const l = Math.hypot(x, y);
      c.steerX = x / l;
      c.steerY = y / l;
      keysSteering = true;
    } else if (keysSteering) {
      c.steerX = 0;
      c.steerY = 0;
      keysSteering = false;
    }
    const table = keyBinds();
    const held = (a: Action) => table[a].some((k) => keys.has(k));
    keyJump = held("jump");
    keyFire = held("fire");
    keyDive = held("dive");
    keyBoard = held("board");
    keyLift = (held("loop") ? 1 : 0) - (held("roll") ? 1 : 0);
    combine();
  }

  window.addEventListener("gamepadconnected", (e) => {
    c.padConnected = true;
    const gp = (e as GamepadEvent).gamepad;
    c.onPad?.(true, gp ? padInfo(gp.id).name : "Controller");
  });
  window.addEventListener("gamepaddisconnected", (e) => {
    const gp = (e as GamepadEvent).gamepad;
    const wasActive = !!gp && gp.index === activeIndex;
    if (gp) seen.delete(gp.index);
    c.padConnected = allPads().some((p) => !!p?.connected);
    if (wasActive) {
      activeIndex = -1;
      // The pad playing went flat or came unplugged in the middle of a match: hold the match, like a console does.
      if (c.device === "pad" && !c.menu()) {
        c.pauseQueued = true;
        c.nav?.wake();
      }
    }
    if (!c.padConnected && c.device === "pad") c.device = "keys";
    c.onPad?.(false, gp ? padInfo(gp.id).name : "Controller");
  });

  function releasePad(): void {
    if (padSteering) {
      c.steerX = 0;
      c.steerY = 0;
      padSteering = false;
    }
    c.look.x = c.look.y = 0;
    padJump = padFire = padDive = padBoard = padBoost = false;
    padLift = 0;
    flickX = 0;
    flickBack = false;
    combine();
  }

  let lastActive: Seen | null = null;
  function poll(dt: number): void {
    const found = scanPads(performance.now());
    if (!found || !found.pad.frame) {
      if (lastActive) {
        lastActive = null;
        releasePad();
      }
      return;
    }
    const { pad } = found;
    const f = pad.frame as PadFrame;
    if (pad !== lastActive) {
      // Another pad took over: nothing the old one held carries on.
      if (lastActive) releasePad();
      lastActive = pad;
    }
    c.padConnected = true;
    c.padName = pad.info.name;
    c.padStyle = styleFor(settings.padStyle, pad.info.style);
    const padPrev = pad.prev;
    const now = f.pressed;
    pad.prev = now;
    const edge = (i: number) => !!now[i] && !padPrev[i];
    const dz = DEADZONES[settings.padDeadzone] ?? DEADZONES.normal;
    const [lx, ly] = radialDeadzone(f.lx, f.ly, dz);
    const mag = Math.hypot(lx, ly);
    const [rx, ry] = radialDeadzone(f.rx, f.ry, dz);
    const dx = (now[DPAD.right] ? 1 : 0) - (now[DPAD.left] ? 1 : 0);
    const dy = (now[DPAD.up] ? 1 : 0) - (now[DPAD.down] ? 1 : 0);
    const pressedAny = now.some((b, i) => b && !padPrev[i]);
    if (pressedAny || mag > 0.5 || Math.hypot(rx, ry) > 0.5) c.device = "pad";

    if (capture?.kind === "pad" && capture.armed) {
      // Remapping: the first fresh press is the answer.
      for (let i = 0; i < now.length; i++) {
        if (!edge(i) || !bindableButton(i)) continue;
        const take = capture.take;
        capture = null;
        take(i);
        break;
      }
      return;
    }

    const nav = c.nav;
    if (c.menu() && nav) {
      releasePad();
      let dir: Dir | null = dy > 0 ? "up" : dy < 0 ? "down" : dx > 0 ? "right" : dx < 0 ? "left" : null;
      if (!dir && mag > 0.55) dir = Math.abs(lx) > Math.abs(ly) ? (lx > 0 ? "right" : "left") : ly > 0 ? "down" : "up";
      if (dir !== navHeld) {
        navHeld = dir;
        navWait = NAV_DELAY;
        if (dir) nav.move(dir);
      } else if (dir && (navWait -= dt) <= 0) {
        navWait = NAV_REPEAT;
        nav.move(dir);
      }
      if (edge(0)) nav.choose();
      if (edge(1) || edge(9)) {
        nav.wake();
        if (!nav.back() && edge(9)) c.pauseQueued = true;
      }
      if (edge(4)) nav.tab(-1);
      if (edge(5)) nav.tab(1);
      if (pressedAny) nav.wake();
      return;
    }
    navHeld = null;

    // Steering: the d-pad goes full speed, the stick has the same soft start as a thumb.
    let sx = 0;
    let sy = 0;
    if (dx || dy) {
      const l = Math.hypot(dx, dy);
      sx = dx / l;
      sy = dy / l;
    } else if (mag > 0) {
      const k = stickResponse(Math.min(1, mag)) / mag;
      sx = lx * k;
      sy = -ly * k;
    }
    if (sx || sy) {
      c.steerX = sx;
      c.steerY = sy;
      padSteering = true;
    } else if (padSteering) {
      c.steerX = 0;
      c.steerY = 0;
      padSteering = false;
    }

    const table = padBinds();
    const held = (a: Action) => table[a].some((i) => !!now[i]);
    const fresh = (a: Action) => table[a].some((i) => edge(i));
    if (fresh("jump") && !keyJump && !buttonJump) c.jumpQueued = true;
    if (fresh("fire")) c.throwQueued = true;
    if (fresh("item")) c.itemQueued = true;
    if (fresh("plant")) c.plantQueued = true;
    if (fresh("special")) c.specialQueued = true;
    if (fresh("tower")) c.towerQueued = true;
    if (fresh("dive") && !keyDive && !buttonDive) c.diveQueued = true;
    if (fresh("pause")) {
      c.pauseQueued = true;
      nav?.wake();
    }
    padJump = held("jump");
    padFire = held("fire");
    padDive = held("dive");
    padBoard = held("board");
    if (fresh("roll")) c.rollQueued = 2;
    if (fresh("loop")) c.loopQueued = true;
    c.look.x = rx;
    c.look.y = -ry;
    // A flick of the right stick: left or right barrel rolls that way, back loops.
    const fx = rx > 0.7 ? 1 : rx < -0.7 ? -1 : 0;
    const fb = ry > 0.7;
    if (fx && fx !== flickX) c.rollQueued = fx;
    if (fb && !flickBack) c.loopQueued = true;
    flickX = fx;
    flickBack = fb;
    // Helicopters: the right stick up rises, down sinks; or hold the LOOP (up) and ROLL (down) buttons.
    padLift = ry < -0.35 ? 1 : ry > 0.35 ? -1 : (held("loop") ? 1 : 0) - (held("roll") ? 1 : 0);
    // Pushed up and held: boost.
    padBoost = ry < -0.7;
    combine();
  }

  return c;
}

/**
 * Whether the stick asks to back up: pulled back, within about 45 degrees of straight down the screen. Once backing
 * up it carries on until the stick comes most of the way back to the middle or swings round to the front, so the
 * line between turning round and reversing doesn't flicker. Pure, so the tests can run it.
 */
export function reverseStick(steerX: number, steerY: number, was: boolean): boolean {
  if (was) return steerY < -0.15 && Math.abs(steerX) < -steerY * 1.7;
  return steerY < -0.4 && Math.abs(steerX) < -steerY;
}

/**
 * A flyer's stick, plane style: it always flies forward at full speed. Left and right turn it (a full push turns as
 * fast as it can, a small one gently); up climbs and down dives, with a little dead zone so a turn doesn't also
 * climb. Returns the world direction to fly in (length 1, for full speed) and the climb (-1 to 1).
 * `turnStep` is how far it can turn in one step (turn rate x step). Stick right turns to the screen's right, which is
 * a smaller heading (right of heading h is (-cos h, sin h)). `invert` flips both ways (Settings, "Invert flying"):
 * stick down climbs, stick up dives, stick right turns left. Pure, so the tests can run it.
 */
export function flyStick(steerX: number, steerY: number, heading: number, turnStep: number, invert = false): [number, number, number] {
  const flip = invert ? -1 : 1;
  const sx = Math.max(-1, Math.min(1, steerX * flip));
  const sy = Math.max(-1, Math.min(1, steerY * flip));
  const turn = Math.abs(sx) < 0.08 ? 0 : sx;
  const want = heading - turn * turnStep;
  const climb = Math.abs(sy) < 0.2 ? 0 : (sy - Math.sign(sy) * 0.2) / 0.8;
  return [Math.sin(want), Math.cos(want), climb];
}

/**
 * The Tank Turtle's stick while it aims its cannon (FIRE held): it looks round rather than drives. Left and right swing
 * the barrel round, up and down tilt it up and down. A light touch moves it gently for a fine aim, a full push swings
 * it as fast as it goes. Returns the world direction to face (length 1, as flyStick) and the tilt (-1 down to 1 up).
 * `turnStep` is how far the hull can turn in one step while aiming. Pure, so the tests can run it.
 */
export function scopeStick(steerX: number, steerY: number, heading: number, turnStep: number): [number, number, number] {
  const fine = (v: number) => {
    const a = Math.min(1, Math.abs(v));
    return a < 0.08 ? 0 : Math.sign(v) * Math.pow((a - 0.08) / 0.92, 1.7);
  };
  const want = heading - fine(steerX) * turnStep;
  return [Math.sin(want), Math.cos(want), fine(steerY)];
}

/** heliStick's push for a turn on the spot (the sim turns a helicopter for any push over 0.01, and moves it over 0.06). */
export const HELI_YAW_ONLY = 0.04;
/** The least push that moves a helicopter: just past the stick's dead zone it creeps. */
export const HELI_CREEP = 0.08;

/**
 * A helicopter's stick: stick up flies forward (the further, the faster), down backs up slowly, left and right yaw it
 * round (on the spot when hovering, so it turns far tighter than a plane), and let go it slows to a hover and sits
 * there. Returns the world direction for the sim (its length is the throttle; a bare turn is a sliver of a push,
 * under the speed the sim moves for) and whether it's backing up. `yawStep` is how far it can turn in one step.
 * `invert` flips both ways, like flyStick. Pure, so the tests can run it.
 */
export function heliStick(steerX: number, steerY: number, heading: number, yawStep: number, invert = false): [number, number, boolean] {
  const flip = invert ? -1 : 1;
  const sx = Math.max(-1, Math.min(1, steerX * flip));
  const sy = Math.max(-1, Math.min(1, steerY * flip));
  const turn = Math.abs(sx) < 0.1 ? 0 : (sx - Math.sign(sx) * 0.1) / 0.9;
  const want = heading - turn * yawStep;
  const push = Math.abs(sy) < 0.18 ? 0 : (sy - Math.sign(sy) * 0.18) / 0.82;
  const back = push < 0;
  const mag = push ? Math.max(HELI_CREEP, Math.abs(push)) : turn ? HELI_YAW_ONLY : 0;
  const s = back ? -1 : 1;
  return [Math.sin(want) * mag * s, Math.cos(want) * mag * s, back];
}
