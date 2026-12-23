import { describe, expect, it } from "vitest";
import { hasPortrait, setPortrait, showPortrait } from "./portraits";

/** Just enough of an element for the portrait store. */
function tile(isConnected = true) {
  const classes = new Set<string>();
  return { isConnected, style: { backgroundImage: "" }, classList: { add: (c: string) => void classes.add(c) }, classes };
}
const asNode = (t: ReturnType<typeof tile>) => t as unknown as HTMLElement;

describe("rider portraits", () => {
  it("fills a tile that was waiting as soon as its picture is taken", () => {
    const t = tile();
    showPortrait("lion", asNode(t));
    expect(hasPortrait("lion")).toBe(false);
    expect(t.classes.has("ready")).toBe(false);
    setPortrait("lion", "data:lion");
    expect(t.style.backgroundImage).toBe("url(data:lion)");
    expect(t.classes.has("ready")).toBe(true);
  });

  it("fills a later tile at once, and only with its own rider", () => {
    const [lion, frog] = [tile(), tile()];
    showPortrait("lion", asNode(lion));
    showPortrait("frog", asNode(frog));
    expect(lion.style.backgroundImage).toBe("url(data:lion)");
    expect(frog.style.backgroundImage).toBe("");
  });
});
