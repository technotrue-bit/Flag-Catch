/**
 * Haptics: a short buzz under your thumbs for the moments that matter (hits taken, shots, stuns, flags) and a tick on
 * every button tap. Each device gets what it can do:
 *
 * - Android (and any browser with the Vibration API): navigator.vibrate patterns.
 * - iPhone: Safari has no Vibration API, but toggling an `<input type="checkbox" switch>` (iOS 18+) plays the system's
 *   tick. A real tap on a label wired to a hidden switch always ticks, so every button carries one (`tapTargets`).
 *   Up to iOS 26.4 a script may also click such a label, so game moments tick too; from 26.5 WebKit only lets a real
 *   tap through, and the scripted ticks quietly do nothing.
 * - Game controllers with rumble motors: vibrationActuator "dual-rumble".
 *
 * The Settings > CONTROLS "Haptics" toggle (settings.vibrate) turns all of it off.
 */
import { activePad } from "./input";
import { settings } from "./settings";

/** A buzz: one length in ms, or a pattern of on, off, on... lengths, as navigator.vibrate takes. */
export type Buzz = number | number[];

/** How this device can buzz the player's hands. */
export type Way = "vibrate" | "switch" | "none";

/** The "on" lengths of a buzz. */
export function pulses(ms: Buzz): number[] {
  if (!Array.isArray(ms)) return ms > 0 ? [ms] : [];
  return ms.filter((_, i) => i % 2 === 0).filter((v) => v > 0);
}

/** Total time the motor runs, in ms. */
export function totalOn(ms: Buzz): number {
  return pulses(ms).reduce((sum, v) => sum + v, 0);
}

/** The shortest gap between two iPhone ticks that still feels like two ticks. */
export const TICK_GAP = 70;

/**
 * When to play iPhone ticks for a buzz, in ms from now. A switch tick has one fixed strength and length, so a buzz
 * becomes one tick at the start of each pulse; a long single pulse (a big hit) gets a second tick so it feels heavier.
 */
export function tickTimes(ms: Buzz): number[] {
  if (!Array.isArray(ms)) return ms <= 0 ? [] : ms >= 100 ? [0, TICK_GAP] : [0];
  const out: number[] = [];
  let at = 0;
  for (let i = 0; i < ms.length; i++) {
    const v = Math.max(0, ms[i]);
    if (i % 2 === 0 && v > 0) {
      const t = out.length ? Math.max(at, out[out.length - 1] + TICK_GAP) : at;
      out.push(t);
    }
    at += v;
  }
  return out;
}

/** Spaces out buzzes that come in a stream (a minigun's shots) so they don't blur into one long hum. */
export class Gate {
  private last = new Map<string, number>();
  allow(key: string, now: number, gap: number): boolean {
    const was = this.last.get(key);
    if (was !== undefined && now - was < gap) return false;
    this.last.set(key, now);
    return true;
  }
}

type Nav = { userAgent?: string; platform?: string; maxTouchPoints?: number; vibrate?: unknown };

/** iPhone, iPod, or an iPad that says it's a Mac. */
export function isIos(nav: Nav): boolean {
  const ua = nav.userAgent ?? "";
  return /iPad|iPhone|iPod/.test(ua) || (nav.platform === "MacIntel" && (nav.maxTouchPoints ?? 0) > 1);
}

/** Pick the device's way to buzz: the Vibration API where it exists, the switch tick on iPhone, otherwise none. */
export function detectWay(nav: Nav | undefined): Way {
  if (!nav) return "none";
  if (typeof nav.vibrate === "function") return "vibrate";
  if (isIos(nav)) return "switch";
  return "none";
}

const way: Way = typeof navigator === "undefined" ? "none" : detectWay(navigator);
const gate = new Gate();

/** Whether this device can buzz at all (a rumble pad counts once one is plugged in). */
export function hapticsAvailable(padConnected = false): boolean {
  return way !== "none" || padConnected;
}

// --- iPhone switch tick --------------------------------------------------------------------------------------------

let scriptLabel: HTMLLabelElement | null = null;

/** A hidden switch wired to a label; clicking the label toggles it, which ticks. */
function makeSwitch(label: HTMLLabelElement): HTMLInputElement {
  const sw = document.createElement("input");
  sw.type = "checkbox";
  sw.setAttribute("switch", "");
  sw.tabIndex = -1;
  // Never under the finger: WebKit treats a touch that starts on a switch as handled, which would cancel scrolling.
  Object.assign(sw.style, { position: "absolute", width: "1px", height: "1px", margin: "0", visibility: "hidden", pointerEvents: "none" });
  // The label re-sends its click to the switch; keep that copy from reaching the button's click handlers twice.
  sw.addEventListener("click", (e) => e.stopPropagation());
  label.appendChild(sw);
  return sw;
}

/** One scripted tick (iOS 18 to 26.4; later iPhones ignore it). */
function scriptTick(): void {
  if (typeof document === "undefined" || !document.body) return;
  if (!scriptLabel) {
    scriptLabel = document.createElement("label");
    scriptLabel.setAttribute("aria-hidden", "true");
    scriptLabel.style.display = "none";
    makeSwitch(scriptLabel);
    document.body.appendChild(scriptLabel);
  }
  try {
    scriptLabel.click();
  } catch {
    // No switch here.
  }
}

// --- Buzzing -------------------------------------------------------------------------------------------------------

export type HapticOptions = {
  /** Rumble strength on a game controller, 0 to 1 (default 0.45). */
  strength?: number;
  /** Stream key and least ms between two buzzes with that key (for rapid fire). */
  gate?: [key: string, gap: number];
};

/** Buzz the player's hands, by whatever this device has. Quietly does nothing where nothing can. */
export function haptic(ms: Buzz, o: HapticOptions = {}): void {
  if (!settings.vibrate) return;
  if (o.gate && !gate.allow(o.gate[0], typeof performance !== "undefined" ? performance.now() : Date.now(), o.gate[1])) return;
  if (way === "vibrate") {
    try {
      (navigator as Navigator).vibrate(ms);
    } catch {
      // No vibration here.
    }
  } else if (way === "switch") {
    for (const t of tickTimes(ms)) {
      if (t <= 0) scriptTick();
      else setTimeout(scriptTick, t);
    }
  }
  rumble(totalOn(ms), o.strength ?? 0.45);
}

/** The pad you're playing with shakes too, for the buzz's total length, if it has rumble motors. */
function rumble(length: number, strength: number): void {
  if (length <= 0) return;
  try {
    const p = activePad();
    const motor = p?.vibrationActuator as { playEffect?: (kind: string, o: object) => Promise<unknown> } | null | undefined;
    if (p?.connected && motor?.playEffect) {
      const s = Math.max(0, Math.min(1, strength));
      void motor.playEffect("dual-rumble", { duration: Math.min(400, length), strongMagnitude: s, weakMagnitude: s * 0.66 }).catch(() => {});
    }
  } catch {
    // No pads here.
  }
}

// --- Button taps ---------------------------------------------------------------------------------------------------

/** What counts as a button: the in-match buttons and chips, and everything the menus let you move to (data-nav). */
export const TAP_TARGETS = "button, .fc-btn, .fc-chip, .fc-tile, [data-nav], [role=button]";

/** Give a button a transparent label over it, wired to a hidden switch, so a real tap on it ticks on iPhone. */
function armForTicks(node: HTMLElement): void {
  if (node.querySelector(":scope > label[data-haptic]")) return;
  const label = document.createElement("label");
  label.setAttribute("data-haptic", "");
  label.setAttribute("aria-hidden", "true");
  Object.assign(label.style, { position: "absolute", inset: "0", borderRadius: "inherit", touchAction: "manipulation", background: "transparent" });
  label.style.setProperty("-webkit-tap-highlight-color", "transparent");
  makeSwitch(label);
  if (getComputedStyle(node).position === "static") node.style.position = "relative";
  node.appendChild(label);
}

let tapsInstalled = false;

/**
 * Every button tap gets a tiny tick: on Android a 8 ms buzz as the finger lands; on iPhone the button gets its switch
 * label the first time it's touched, so the tap's own click ticks (the label is in place before the finger lifts).
 */
export function installTapHaptics(): void {
  if (tapsInstalled || typeof window === "undefined" || way === "none") return;
  tapsInstalled = true;
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (!settings.vibrate || e.pointerType === "mouse") return;
      const node = (e.target as Element | null)?.closest?.(TAP_TARGETS) as HTMLElement | null;
      // Sliders and text boxes keep their own touch: a label over them would steal the drag or the caret.
      if (!node || (node as HTMLButtonElement).disabled || node.matches("input, select, textarea") || node.querySelector("input, select, textarea")) return;
      if (way === "switch") armForTicks(node);
      else haptic(8, { gate: ["tap", 40] });
    },
    { capture: true, passive: true },
  );
}

/** Turning haptics back on (or off) adds or idles the iPhone labels: a label whose switch is disabled never ticks. */
export function syncTapHaptics(): void {
  if (typeof document === "undefined") return;
  for (const sw of document.querySelectorAll<HTMLInputElement>("label[data-haptic] > input")) sw.disabled = !settings.vibrate;
}
