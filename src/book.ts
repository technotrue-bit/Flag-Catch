/**
 * The collection book, from the main menu: everything there is to earn after
 * the points track, in one place.
 * - Worlds: each world's three stars (win, win on Hard, golden acorn).
 * - Animals: each animal's mastery level and how close the next one is.
 * - Wardrobe: every hat, trail and dance, what it takes to open the locked
 *   ones, and a tap to wear the ones you have.
 */
import { navigable } from "./nav";
import { PALETTE } from "./palette";
import {
  COSMETICS,
  type CosmeticKind,
  cosmeticsOpen,
  levelProgress,
  MAX_LEVEL,
  masteryLevel,
  masteryOf,
  needText,
  secretsFound,
  STAR,
  totalLevels,
  totalStars,
} from "./mastery";
import type { Progress } from "./progress";

export interface BookSetup {
  progress: Progress;
  worlds: ReadonlyArray<{ id: string; name: string; open: boolean }>;
  animals: ReadonlyArray<{ id: string; name: string; open: boolean }>;
  /** What you wear now. */
  look: { hat: string; trail: string; dance: string };
  wear(kind: CosmeticKind, id: string): void;
  /** A tap sound. */
  tap(): void;
  close(): void;
}

const CSS = `
.fc-book .box{width:min(94vw,760px);max-height:min(88vh,640px);display:flex;flex-direction:column;gap:8px}
.fc-book .sum{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}
.fc-book .sum span{padding:5px 10px;border-radius:999px;background:rgba(43,35,64,.08);font-weight:900;font-size:12px}
.fc-book .tabs{display:flex;gap:6px;justify-content:center}
.fc-book .tabs div{pointer-events:auto;padding:7px 14px;border-radius:999px;font-weight:900;font-size:12px;cursor:pointer;background:rgba(43,35,64,.08);border:2px solid transparent}
.fc-book .tabs div.on{background:#fff;border-color:${PALETTE.ink}}
.fc-book .page{overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;padding:2px}
.fc-book .tile{padding:8px 10px;border-radius:12px;background:rgba(255,250,240,.95);box-shadow:0 2px 0 rgba(43,35,64,.18);font-size:12px;text-align:left;border:2.5px solid transparent}
.fc-book .tile b{display:block;font-size:13px;margin-bottom:3px}
.fc-book .tile.locked{opacity:.55}
.fc-book .tile.wear{pointer-events:auto;cursor:pointer}
.fc-book .tile.on{border-color:#ffd166}
.fc-book .stars{font-size:16px;letter-spacing:2px;color:#e0a000}
.fc-book .stars i{font-style:normal;color:rgba(43,35,64,.2)}
.fc-book .bar{height:7px;border-radius:9px;background:rgba(43,35,64,.12);overflow:hidden;margin-top:5px}
.fc-book .bar u{display:block;height:100%;background:#7ee36b}
.fc-book h3{grid-column:1/-1;margin:6px 0 0;font-size:12px;letter-spacing:.6px;opacity:.7}
`;

let styled = false;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  parent.appendChild(e);
  return e;
}

export function openBook(root: HTMLElement, s: BookSetup): void {
  if (!styled) {
    const st = document.createElement("style");
    st.textContent = CSS;
    document.head.appendChild(st);
    styled = true;
  }
  const p = s.progress;
  const c = el("div", "fc-card fc-book", root);
  c.addEventListener("pointerdown", (e) => e.stopPropagation());
  const box = el("div", "box", c);
  el("h1", "sm", box).textContent = "COLLECTION";
  const sum = el("div", "sum", box);
  el("span", "", sum).textContent = `★ ${totalStars(p)} / ${s.worlds.length * 3}`;
  el("span", "", sum).textContent = `🌰 ${secretsFound(p)} / ${s.worlds.length} ACORNS`;
  el("span", "", sum).textContent = `${totalLevels(p)} MASTERY`;
  el("span", "", sum).textContent = `${cosmeticsOpen(p).size} / ${COSMETICS.length} LOOKS`;
  const tabs = el("div", "tabs", box);
  const page = el("div", "page", box);
  const pages: Array<[string, () => void]> = [
    ["WORLDS", worlds],
    ["ANIMALS", animals],
    ["WARDROBE", wardrobe],
  ];
  const tabEls = pages.map(([name, draw], i) => {
    const t = navigable(el("div", "", tabs));
    t.textContent = name;
    t.setAttribute("role", "tab");
    t.addEventListener("click", () => {
      s.tap();
      show(i);
    });
    return { t, draw };
  });
  function show(i: number): void {
    tabEls.forEach((x, k) => x.t.classList.toggle("on", k === i));
    page.replaceChildren();
    tabEls[i].draw();
  }

  function worlds(): void {
    for (const w of s.worlds) {
      const bits = p.stars[w.id] ?? 0;
      const t = el("div", `tile${w.open ? "" : " locked"}`, page);
      el("b", "", t).textContent = w.name;
      const st = el("div", "stars", t);
      st.innerHTML = [STAR.win, STAR.hard, STAR.secret].map((b) => (bits & b ? "★" : "<i>★</i>")).join("");
      el("div", "", t).textContent = [bits & STAR.win ? "" : "Win here", bits & STAR.hard ? "" : "Win on Hard", bits & STAR.secret ? "" : "Find the acorn"]
        .filter(Boolean)
        .join(" · ") || "All stars!";
    }
  }

  function animals(): void {
    for (const a of s.animals) {
      const pts = masteryOf(p, a.id);
      const level = masteryLevel(pts);
      const t = el("div", `tile${a.open ? "" : " locked"}`, page);
      el("b", "", t).textContent = a.name;
      el("div", "", t).textContent = level >= MAX_LEVEL ? `Level ${level} · MAX` : `Level ${level}`;
      const bar = el("div", "bar", t);
      el("u", "", bar).style.width = `${Math.round(levelProgress(pts) * 100)}%`;
    }
  }

  function wardrobe(): void {
    const open = cosmeticsOpen(p);
    for (const [kind, title] of [
      ["hat", "HATS"],
      ["trail", "TRAILS"],
      ["dance", "VICTORY DANCES"],
    ] as const) {
      el("h3", "", page).textContent = title;
      for (const c of COSMETICS.filter((x) => x.kind === kind)) {
        const have = open.has(c.id);
        const on = s.look[kind] === c.id;
        const t = el("div", `tile${have ? " wear" : " locked"}${on ? " on" : ""}`, page);
        el("b", "", t).textContent = c.name;
        el("div", "", t).textContent = on ? "Wearing" : have ? "Tap to wear" : needText(c);
        if (have) {
          navigable(t);
          t.addEventListener("click", () => {
            s.tap();
            s.look = { ...s.look, [kind]: c.id };
            s.wear(kind, c.id);
            show(2);
          });
        }
      }
    }
  }

  show(0);
  const back = navigable(el("div", "go", box), { back: true });
  back.textContent = "BACK";
  back.addEventListener("click", () => {
    s.tap();
    c.remove();
    s.close();
  });
}
