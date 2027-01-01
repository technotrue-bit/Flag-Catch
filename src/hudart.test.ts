import { describe, expect, it } from "vitest";
import { artFor, countsDown, hudArt, ownColor, plainArt, tintArt } from "./hudart";
import hud from "./hud.ts?raw";

describe("thumb button pictures", () => {
  it("picks a picture from a button's words", () => {
    const cases: Array<[string, string]> = [
      ["JUMP", "jump"], ["SUPER JUMP", "jump"], ["THROW", "cracker"], ["ITEM", "gift"], ["SHOTGUN", "shotgun"], ["SMG", "bullets"],
      ["CONFETTIMINIGUN", "bullets"], ["CONFETTIFIRE", "bullets"], ["DUALMG", "bullets"], ["HOLD: AIMSNIPE", "scope"], ["LET GOFIRE", "scope"],
      ["HOLD: LOCKNET", "net"], ["HOLD: LOCKMISSILE", "rocket"], ["MISSILESFIRE", "rocket"], ["ROCKETS2/4", "rocket"], ["LOCKEDSALVO!", "rocket"],
      ["TURRET3 LEFT", "tower"], ["TOWER", "tower"], ["HEALFLAG", "medflag"], ["HOLD TOHEAL", "heal"], ["HEALINGHOLD", "heal"], ["WATERDIVE", "dive"],
      ["BOOST3", "dive"], ["»BOOST", "turbo"], ["TURBO", "turbo"], ["CHAFFFLARES", "flare"], ["GRENADE●●○", "grenade"], ["BLADE", "shield"],
      ["🛡︎COVER", "shield"], ["▲UP", "up"], ["▼DOWN", "down"], ["⚡BURST", "bolt"], ["⚡SHIFT", "bolt"], ["➦TOSS [G]", "toss"], ["➦TOSS", "toss"],
      ["SWORD", "sword"], ["FIGHT", "sword"], ["HOP", "frog"], ["SHIELDBASH", "shield"], ["BASH", "bash"],
      ["BELLYGUN", "bullets"], ["SWITCH TOTURRET", "bullets"], ["SWITCH TOSNIPER", "scope"], ["HOLD: SNIPE○○○", "scope"], ["SNIPING●●○", "scope"], ["BIG SHOT●●●", "scope"],
      ["BOMBNUKE 12/30", "bomb"], ["DROP THENUKE", "nuke"], ["CLIMBINGNUKE", "nuke"], ["NUKEAWAY!", "nuke"],
      ["LAUNCHJETS", "jet"], ["LAUNCHHELI", "heli"], ["HOLD FORSHIP", "ship"], ["BANK THEFLAG", "ship"], ["HOLD: AIMMORTAR", "mortar"], ["LET GO TOFIRE", "mortar"], ["TAPBITE", "bite"], ["MACHINEGUNS", "bullets"], ["ROCKETS6/6", "rocket"], ["ROCKET", "rocket"], ["HORN", "horn"], ["HORN12", "horn"],
      ["HOLD: LOCKLASER", "laser"], ["LASERLOCKING", "laser"], ["BRING THERAIN", "rain"], ["BOMBS7 LEFT", "rain"], ["RAIN42", "rain"], ["MINIGUN", "bullets"], ["GRAB", "grab"], ["GRAB12", "grab"], ["DROP", "down"], ["DROPBOTH", "down"], ["LETGO", "down"],
      ["PISTOL7/10", "pistols"], ["PISTOLS7 | 10", "pistols"], ["PISTOLSRELOAD", "pistols"], ["HOLD: STICKBOMB", "bomb"],
    ];
    for (const [label, id] of cases) expect([label, artFor(label)]).toEqual([label, id]);
  });

  it("keeps the picture it has while a button locks on, cools or counts", () => {
    for (const label of ["LET GOLOCKED!", "HOLDLOCKING", "FIND ATARGET", "COOL2", "7s", "12", "RELOAD5", "STAYCLOSE", "GETCLOSER"]) expect([label, artFor(label)]).toEqual([label, null]);
  });

  it("tells a countdown from ammo and names", () => {
    for (const label of ["7s", "12", "MISSILE4", "7sBURST", "RELOAD5s", "NET3", "+12", "RAIN42", "FLARES6s", "7NUKE 3/30", "GRAB12"]) expect([label, countsDown(label)]).toEqual([label, true]);
    for (const label of ["JUMP", "ROCKETS2/4", "TURRET3 LEFT", "GRENADE●●○", "SHOTGUN", "BOMBS7 LEFT", "BOMBNUKE 12/30", "SNIPING●●○", "PISTOL7/10", "PISTOLS7 | 10"]) expect([label, countsDown(label)]).toEqual([label, false]);
  });

  it("draws every picture as an inline image, so nothing downloads", () => {
    expect(hudArt("jump")).toMatch(/^url\("data:image\/svg\+xml,/);
  });

  it("a quiet button's picture is white and ink alone, and otherwise the same drawing", () => {
    for (const id of ["jump", "laser", "bomb", "rain", "medflag", "tower", "turbo", "grab", "nuke", "horn"] as const) {
      const colors = (art: string) => new Set([...decodeURIComponent(art).matchAll(/#([0-9a-f]{3,6})\b/gi)].map((c) => c[1].toLowerCase()));
      expect([id, [...colors(plainArt(id))].sort()]).toEqual([id, ["2b2340", "fffaf0"]]);
      expect(plainArt(id).replace(/(%23|#)[0-9a-f]{3,6}\b/gi, "")).toBe(hudArt(id).replace(/(%23|#)[0-9a-f]{3,6}\b/gi, ""));
    }
  });

  it("the attack is always in color, and so is a button that wants you", () => {
    const loud = /^const LOUD = "([^"]+)"/m.exec(hud)?.[1].split(",") ?? [];
    for (const state of [".fc-throw", ".has", ".near", ".shake", ".salvo", ".down", ".on", ".tugs"]) expect(loud).toContain(state);
  });

  it("once the match is going, a button is its picture and its name: how to work it goes, unless you're holding it", () => {
    expect(hud).toContain(".fc-hud:not(.fc-fresh) .fc-pad .fc-btn:not(.down) .how{display:none}");
    const lines = [...hud.matchAll(/<small( class=how)?>((?:HOLD|TAP|SWITCH|LAUNCH|BRING|DROP|CHAFF|WATER|LET GO)[^<]*)<\/small>([A-Z]*)/g)].map(([, how, small, name]) => ({ how: !!how, says: `${small} ${name}`.trim() }));
    expect(lines.length).toBeGreaterThan(15);
    // These say what to do this moment, so they stay: a lock coming on, a grapple to shake off, a shot or a passenger to let go.
    const now = ["HOLD LOCKING", "TAP: BREAK FREE", "DROP BOTH", "DROP THE NUKE", "LET GO LOCKED", "LET GO FIRE", "LET GO TO FIRE"];
    expect(lines.filter((l) => !l.how && !now.includes(l.says)).map((l) => l.says)).toEqual([]);
    expect(lines.filter((l) => l.how && now.includes(l.says)).map((l) => l.says)).toEqual([]);
  });

  it("a button that's reloading counts down in big numbers, the medic's too", () => {
    // The styles that could size its count: whichever names the most classes wins, then the most tags, then the last one.
    const sizes = [...hud.matchAll(/^(\.fc-pad [^{}\n]+)\{([^}\n]*)\}/gm)].flatMap(([, names, body], at) => {
      const size = Number(/font-size:(\d+)px/.exec(body)?.[1]);
      const ours = names.split(",").filter((n) => /\.cd (b\+)?span$/.test(n) && !/\.fc-(?!pad|btn|medic)/.test(n));
      return size ? ours.map((n) => ({ size, rank: (n.match(/\./g)?.length ?? 0) * 1e6 + (n.match(/(^|[ +])[a-z]/g)?.length ?? 0) * 1e3 + at })) : [];
    });
    expect(sizes.length).toBeGreaterThan(1);
    expect(sizes.sort((a, b) => b.rank - a.rank)[0].size).toBe(24);
  });

  it("with Reduce motion on, no button pulses, shakes or flashes", () => {
    const moving = [...new Set([...hud.matchAll(/^(?:\.fc-pad )?\.fc-btn\.(\w+)\{[^}\n]*animation:fc/gm)].map((m) => m[1]))];
    expect(moving).toEqual(expect.arrayContaining(["shake", "tugs", "ready"]));
    expect(moving.filter((state) => !new RegExp(`^\\.fc-still (?:\\.fc-pad )?\\.fc-btn\\.${state}\\{animation:none\\}`, "m").test(hud))).toEqual([]);
  });

  it("a button that's ready is in its own color, which stands out from its disc over the brightest sky", () => {
    const painted = [...hud.matchAll(/(?:paintBtn\(\w+, |jumpBg = )[^;]*;/g)].map(([call]) => call).filter((call) => !call.includes("thr,"));
    const colors = [...new Set([...painted.flatMap((call) => call.match(/#[0-9a-f]{6}/gi) ?? []), ...(/^const OWN[^;]*/m.exec(hud)?.[0].match(/#[0-9a-f]{6}/gi) ?? [])])];
    expect(colors.length).toBeGreaterThan(20);
    const alpha = Number(/conic-gradient\(rgba\(30,23,54,([\d.]+)\)/.exec(hud)?.[1]);
    const disc = [30, 23, 54].map((v) => v * alpha + 255 * (1 - alpha));
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const light = (c: number[]) => c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    expect(colors.filter((c) => (light(rgb(ownColor(c))) + 0.05) / (light(disc) + 0.05) < 3)).toEqual([]);
    // Its paint's first color is its own: the rest is how far it has loaded.
    expect(ownColor("conic-gradient(#46b4e8 90deg, #8fa3b8 90deg)")).toBe("#46b4e8");
    expect(ownColor("")).toBe("#fffaf0");
  });

  it("white and grey are for a button that's reloading, or can't be used: SMOKE has a color too", () => {
    const vivid = (hex: string) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return (Math.max(...c) - Math.min(...c)) / Math.max(...c); };
    for (const c of ["#7d8794", "#e8455b", "#8a74d6", "#5b6ee1", "#3f6fb0"]) expect([c, vivid(ownColor(c)) > 0.25]).toEqual([c, true]);
    expect(vivid(ownColor("#8fa3b8"))).toBeLessThan(0.25);
    expect(hud).toMatch(/\.fc-btn:not\(\$\{LOUD\}\)\{[^}]*border:[\d.]+px solid var\(--own/);
    expect(hud).toMatch(/\.fc-btn\.cd:not\(\$\{LOUD\}\)::before\{background-image:var\(--plain\)\}/);
    expect(tintArt("jump", "#46b4e8")).toBe(hudArt("jump").replace(/%23fffaf0/g, "%2346b4e8"));
  });

  it("ROLL and LOOP are two shapes, not one turned over", () => {
    const steps = (id: "roll" | "loop") => [...decodeURIComponent(hudArt(id)).matchAll(/ d="([^"]+)"/g)].map(([, d]) => d.replace(/[^a-z]/gi, "").toLowerCase()).join(" ");
    expect(steps("roll")).not.toBe(steps("loop"));
  });

  it("white reads on a quiet button's disc over the brightest sky, and over the darkest night", () => {
    const alpha = Number(/conic-gradient\(rgba\(30,23,54,([\d.]+)\)/.exec(hud)?.[1]);
    const light = (c: number[]) => c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    for (const sky of [[255, 255, 255], [20, 24, 48]]) {
      const disc = sky.map((v, i) => v * (1 - alpha) + [30, 23, 54][i] * alpha);
      expect((light([255, 250, 240]) + 0.05) / (light(disc) + 0.05)).toBeGreaterThan(3);
    }
  });
});
