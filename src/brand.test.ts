import { describe, expect, it } from "vitest";
import { GAME_NAME } from "./brand";
import html from "../index.html?raw";
import manifestText from "../public/manifest.webmanifest?raw";
import readme from "../README.md?raw";

describe("display name", () => {
  it("README, HTML title, and the web manifest all use GAME_NAME", () => {
    const manifest = JSON.parse(manifestText) as { name: string; short_name: string };
    const title = html.match(/<title>([^<]*)<\/title>/)?.[1];

    expect(GAME_NAME.length).toBeGreaterThan(0);
    expect(readme.split("\n", 1)[0]).toBe(`# ${GAME_NAME}`);
    expect(title).toBe(GAME_NAME);
    expect(manifest.name).toBe(GAME_NAME);
    expect(manifest.short_name).toBe(GAME_NAME);
  });
});
