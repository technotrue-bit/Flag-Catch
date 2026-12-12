import { describe, expect, it } from "vitest";
import { audioSessionType } from "./audio";

describe("iOS audio session", () => {
  it("uses playback unless other audio was already playing", () => {
    expect(audioSessionType(false)).toBe("playback");
    expect(audioSessionType(true)).toBe("ambient");
  });
});
