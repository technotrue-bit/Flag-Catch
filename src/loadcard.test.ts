import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import { TIP_TEXT } from "./coach";
import { loadTip, loadWords } from "./loadcard";

const MODES = ["capture", "conquest", "horde", "deathmatch", "hoard", "playful"];

describe("the loading screen on the way to a match", () => {
  it("names every mode and says what to do there, in the coach's words", () => {
    const names = MODES.map((m) => loadWords(m).name);
    expect(new Set(names).size).toBe(MODES.length);
    expect(loadWords("capture").goal).toBe(TIP_TEXT.goal);
    expect(loadWords("horde").goal).toBe(TIP_TEXT.goalHorde);
  });

  it("tips take turns, name no button, and only talk of flags and zones where there are some", () => {
    for (const m of MODES) {
      const tips = [0, 1, 2, 3, 4, 5].map((n) => loadTip(m, n));
      expect(new Set(tips).size).toBeGreaterThan(1);
      for (const t of tips) expect(t).not.toContain("{");
    }
    expect([0, 1, 2].map((n) => loadTip("deathmatch", n)).join()).not.toMatch(/flag|zone/i);
  });

  it("the page draws its own scene, so the first picture needs no script and no download", () => {
    const scene = html.slice(html.indexOf('class="fc-load-scene"'), html.indexOf("</template>"));
    expect(scene).toContain("<svg");
    expect(scene).not.toMatch(/https?:|<image|\.png|\.jpg/);
  });
});
