/**
 * Date-aware holiday decor selector for Flag Pop.
 * Automatically activates festive accents around real-world holidays
 * (Christmas ornaments & lights in December, pumpkins & lanterns in late
 * October) and respects the Settings override ("auto" | "off" | "christmas" | "halloween").
 */
export type HolidayTheme = "none" | "christmas" | "halloween";
export type HolidaySetting = "auto" | "off" | "christmas" | "halloween";

export const HOLIDAY_OPTIONS: readonly HolidaySetting[] = ["auto", "off", "christmas", "halloween"];

/** Resolve active holiday from system clock + user preference. */
export function detectHoliday(setting: HolidaySetting = "auto", now: Date = new Date()): HolidayTheme {
  if (setting === "off") return "none";
  if (setting === "christmas") return "christmas";
  if (setting === "halloween") return "halloween";
  const month = now.getMonth() + 1; // 1..12
  const day = now.getDate();
  if (month === 12 || (month === 1 && day <= 3)) return "christmas";
  if (month === 10 && day >= 15) return "halloween";
  return "none";
}

export function holidayLabel(theme: HolidayTheme): string {
  if (theme === "christmas") return "Holiday Lights";
  if (theme === "halloween") return "Harvest Glow";
  return "";
}
