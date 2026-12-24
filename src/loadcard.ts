/**
 * What the loading screen shows while a match is built: a model of the island you're going to, its name, what to do
 * there, and one thing worth knowing.
 */
import { GOAL_TIP, TIP_TEXT } from "./coach";
import { mapModel } from "./hud";
import type { Mode } from "./sim";
import { worldById } from "./worlds";

/** Each mode's name and color, as on its card. */
const MODE_LOOK: Record<string, readonly [name: string, color: string]> = {
  capture: ["CAPTURE", "#2f8ff0"],
  conquest: ["CONQUEST CONTROL", "#e8455b"],
  horde: ["HORDE", "#ff9f1c"],
  deathmatch: ["DEATHMATCH", "#9b7be8"],
  hoard: ["HOARD", "#3cbf7a"],
  playful: ["PLAYFUL", "#ff6b9a"],
};

/** Tips that are true in every mode and name no button. */
const EVERYWHERE = [
  "Down to your last heart? Back off for a moment: hearts grow back",
  "Land riders are slow in deep water: head for the shore or a bridge",
];
const MORE: Record<string, readonly string[]> = {
  capture: ["If they take your flag, knock out the carrier to send it home"],
  conquest: ["Take a zone with your teammates: together it goes faster"],
};
let turn = 0;

/** The next tip to show for a mode: they take turns. */
export function loadTip(mode: string, n = turn++): string {
  const list = [...(MORE[mode] ?? []), ...EVERYWHERE];
  return list[n % list.length];
}

/** The words on the card. */
export function loadWords(mode: string): { name: string; color: string; goal: string } {
  const [name, color] = MODE_LOOK[mode] ?? MODE_LOOK.capture;
  return { name, color, goal: TIP_TEXT[GOAL_TIP[mode] ?? "goal"] };
}

export function matchCard(worldId: string, mode: Mode): HTMLElement {
  const w = worldById(worldId);
  const words = loadWords(mode);
  const root = document.createElement("div");
  root.className = "fc-load-card";
  const add = (cls: string, text: string, parent: HTMLElement = root) => {
    const n = document.createElement("div");
    n.className = cls;
    n.textContent = text;
    parent.append(n);
    return n;
  };
  // The sea round the island, or the ground where there's no sea.
  const dry = w.ground === "land";
  root.style.setProperty("--shallow", dry ? w.palette.grassLow : w.palette.waterShallow);
  root.style.setProperty("--deep", dry ? w.palette.rock : w.palette.waterDeep);
  // Only a picture that's already painted, so the screen is up at once. Without one, the opening scene shows behind.
  const model = mapModel(worldId, mode);
  if (model) {
    // Its own copy: the map cards keep theirs.
    const pic = document.createElement("canvas");
    pic.width = model.width;
    pic.height = model.height;
    pic.getContext("2d")?.drawImage(model, 0, 0);
    root.append(pic);
  } else root.classList.add("bare");
  const text = add("words", "");
  add("mode", words.name, text).style.background = words.color;
  add(w.name.length > 12 ? "name long" : "name", w.name, text);
  add("goal", words.goal, text);
  const tip = add("tip", "");
  add("t", "TIP", tip);
  tip.append(loadTip(mode));
  return root;
}
