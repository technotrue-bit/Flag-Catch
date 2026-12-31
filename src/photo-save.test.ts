import { describe, expect, it } from "vitest";
import { photoSaveKind } from "./photo-save";

describe("photo save", () => {
  it("uses the native share sheet in the iPhone app", () => {
    expect(photoSaveKind(true, false)).toBe("native");
    expect(photoSaveKind(true, true)).toBe("native");
  });

  it("shares on the web when the browser can, otherwise downloads", () => {
    expect(photoSaveKind(false, true)).toBe("web-share");
    expect(photoSaveKind(false, false)).toBe("download");
  });
});
