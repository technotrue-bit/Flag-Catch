import { describe, expect, it } from "vitest";
import { artFor, countsDown, hudArt } from "./hudart";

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
});
