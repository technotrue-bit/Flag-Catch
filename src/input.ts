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
 * and the stick move the menu ring (nav.ts) instead.
 */
import { type Action, DEFAULT_KEYS, DEFAULT_PAD, DPAD, type KeyBinds, type PadBinds, actionFor, bindableButton, bindableKey, resolve } from "./binds";
import { stickResponse } from "./feel";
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
  /** Special held down (keys, the on-screen button and the pad combine): the Mammoth holds it to fire every grenade. */
  specialDown: boolean;
  setButtonSpecial(down: boolean): void;
  /** Set by sliding up off the held SHIELD button (the Mech Frog's bash); cleared once used. */
  bashQueued: boolean;
  /** Set by a tap on Conquest Mini Rocket Tower deploy (or T); cleared once used. */
  towerQueued: boolean;
  /** Set by a tap on Flag Toss HUD button or B/G (while carrying a flag); cleared once consumed. */
  flagTossQueued: boolean;
  /** Set by a tap on Carrier Sprint-Burst HUD button or Z/Shift (while carrying a flag); cleared once consumed. */
  carrierSprintQueued: boolean;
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

/** Below this the pad's stick is resting. */
const PAD_DEADZONE = 0.2;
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

/** The pad in use: the one pressed most recently, standard layout first. */
export function activePad(): Gamepad | null {
  let best: Gamepad | null = null;
  let pads: ReadonlyArray<Gamepad | null> = [];
  try {
    pads = navigator.getGamepads?.() ?? [];
  } catch {
    // Blocked by the page's permissions: no pads.
  }
  for (const p of pads) {
    if (!p || !p.connected) continue;
    if (!best || (p.mapping === "standard" && best.mapping !== "standard") || (p.mapping === best.mapping && p.timestamp > best.timestamp)) best = p;
  }
  return best;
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
    flagTossQueued: false,
    carrierSprintQueued: false,
    setButtonJump(down: boolean) {
      if (down && !buttonJump && !keyJump) c.jumpQueued = true;
      buttonJump = down;
      combine();
    },
    specialDown: false,
    bashQueued: false,
    setButtonSpecial(down: boolean) {
      buttonSpecial = down;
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
  let keySpecial = false;
  let buttonSpecial = false;
  let padSpecial = false;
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
  let padPrev: boolean[] = [];
  let navHeld: Dir | null = null;
  let navWait = 0;
  let capture: { kind: "key" | "pad"; take: (code: string | number | null) => void; armed: boolean } | null = null;
  const keys = new Set<string>();

  /** Keys, the on-screen buttons and the pad all count. */
  const combine = () => {
    c.jump = keyJump || buttonJump || padJump;
    c.fire = keyFire || buttonFire || padFire;
    c.dive = keyDive || buttonDive || padDive;
    c.specialDown = keySpecial || buttonSpecial || padSpecial;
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
    else if (act === "tower") {
      c.towerQueued = true;
      // G also acts as Flag Toss when carrying a flag in Capture/Hoard/Playful modes.
      if (e.code === "KeyG") c.flagTossQueued = true;
    } else if (act === "dive") {
      c.diveQueued = true;
      // Shift also triggers Flag Carrier Sprint-Burst when carrying on land.
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") c.carrierSprintQueued = true;
    } else if (act === "roll") c.rollQueued = 2;
    else if (act === "loop") c.loopQueued = true;
    else if (act === "pause") {
      c.pauseQueued = true;
      // The pause card opens with the ring already on Resume.
      c.nav?.wake();
    } else if (e.code === "KeyB") {
      c.flagTossQueued = true;
    } else if (e.code === "KeyZ") {
      c.carrierSprintQueued = true;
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
    buttonSpecial = false;
    padSpecial = false;
    buttonLift = 0;
    padJump = padFire = padDive = padBoard = padBoost = padSpecial = false;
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
    keySpecial = held("special");
    keyBoard = held("board");
    keyLift = (held("loop") ? 1 : 0) - (held("roll") ? 1 : 0);
    combine();
  }

  window.addEventListener("gamepadconnected", () => (c.padConnected = true));
  window.addEventListener("gamepaddisconnected", () => {
    c.padConnected = !!activePad();
    if (!c.padConnected && c.device === "pad") c.device = "keys";
  });

  function poll(dt: number): void {
    const gp = activePad();
    if (!gp) {
      if (padSteering) {
        c.steerX = 0;
        c.steerY = 0;
        padSteering = false;
      }
      if (padPrev.length) {
        padPrev = [];
        padJump = padFire = padDive = padBoard = padBoost = padSpecial = false;
        padLift = 0;
        combine();
      }
      return;
    }
    c.padConnected = true;
    const now = gp.buttons.map((b) => b.pressed || b.value > 0.5);
    const edge = (i: number) => !!now[i] && !padPrev[i];
    const lx = gp.axes[0] ?? 0;
    const ly = gp.axes[1] ?? 0;
    const mag = Math.hypot(lx, ly);
    const dx = (now[DPAD.right] ? 1 : 0) - (now[DPAD.left] ? 1 : 0);
    const dy = (now[DPAD.up] ? 1 : 0) - (now[DPAD.down] ? 1 : 0);
    const pressedAny = now.some((b, i) => b && !padPrev[i]);
    if (pressedAny || mag > 0.5) c.device = "pad";

    if (capture?.kind === "pad" && capture.armed) {
      // Remapping: the first fresh press is the answer.
      for (let i = 0; i < now.length; i++) {
        if (!edge(i) || !bindableButton(i)) continue;
        const take = capture.take;
        capture = null;
        take(i);
        break;
      }
      padPrev = now;
      return;
    }

    const nav = c.nav;
    if (c.menu() && nav) {
      if (padSteering) {
        c.steerX = 0;
        c.steerY = 0;
        padSteering = false;
      }
      padJump = padFire = padDive = padBoard = padBoost = padSpecial = false;
      padLift = 0;
      combine();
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
      padPrev = now;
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
    } else if (mag > PAD_DEADZONE) {
      const k = stickResponse(Math.min(1, (mag - PAD_DEADZONE) / (1 - PAD_DEADZONE))) / mag;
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
    if (fresh("tower")) {
      c.towerQueued = true;
      c.flagTossQueued = true;
    }
    if (fresh("dive") && !keyDive && !buttonDive) {
      c.diveQueued = true;
      c.carrierSprintQueued = true;
    }
    if (fresh("pause")) {
      c.pauseQueued = true;
      nav?.wake();
    }
    padJump = held("jump");
    padFire = held("fire");
    padDive = held("dive");
    padSpecial = held("special");
    padBoard = held("board");
    if (fresh("roll")) c.rollQueued = 2;
    if (fresh("loop")) c.loopQueued = true;
    // A flick of the right stick: left or right barrel rolls that way, back loops.
    const rx = gp.axes[2] ?? 0;
    const ry = gp.axes[3] ?? 0;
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
    padPrev = now;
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
