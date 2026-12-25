/**
 * How the iPhone app turns a web buzz into a Taptic Engine impact. iPhone has no
 * `navigator.vibrate`, so the app sends these through Capacitor Haptics instead.
 */

export type HapticImpact = "LIGHT" | "MEDIUM" | "HEAVY";

/** Total length of a vibrate pattern, in milliseconds. */
export function buzzLength(ms: number | number[]): number {
  return Array.isArray(ms) ? ms.reduce((sum, n, i) => (i % 2 === 0 ? sum + n : sum), 0) : ms;
}

/** Short taps stay light; longer hits kick harder. */
export function hapticImpact(ms: number | number[]): HapticImpact {
  const length = buzzLength(ms);
  if (length >= 80) return "HEAVY";
  if (length >= 30) return "MEDIUM";
  return "LIGHT";
}

/** Whether Settings should offer the Vibration toggle. */
export function showVibrateSetting(opts: { app: boolean; vibrateApi: boolean; padConnected: boolean }): boolean {
  return opts.app || opts.vibrateApi || opts.padConnected;
}

/** Low Power Mode holds 30 fps for this visit without rewriting the saved Battery saver choice. */
export function sessionBatterySaver(saved: boolean, lowPower: boolean): boolean {
  return saved || lowPower;
}
