/**
 * The end of a match, the way a shooter ends one: the five best players line
 * up on the island they just played, facing you, with the island stretching
 * away behind them and each one's stats on a card under their feet. Who makes
 * it, where they stand and the cards live here; main.ts builds and animates
 * the animals and moves the camera.
 */
import { navigable } from "./nav";
import { TEAMS } from "./palette";
import type { Match, Player } from "./sim";
import { isWater, surfaceHeight } from "./terrain";

export const PODIUM_SIZE = 5;

/**
 * The best players, best first: most points, then most knockouts, then
 * fewest times knocked out. In Horde only the defenders count.
 */
export function topPlayers(m: Match, n = PODIUM_SIZE): Player[] {
  return m.players
    .filter((p) => !(m.mode === "horde" && p.team !== 0))
    .sort((a, b) => b.score - a.score || b.kos - a.kos || a.outs - b.outs || a.id - b.id)
    .slice(0, n);
}

/**
 * Where on screen each place stands, across the screen from 0 (left edge)
 * to 1 (right edge), and how far behind the front it is, in meters: 1st in
 * the middle at the front, 2nd and 3rd either side a step back, 4th and 5th
 * outside them.
 */
export const PODIUM_SLOTS: ReadonlyArray<{ across: number; back: number }> = [
  { across: 0.5, back: 0 },
  { across: 0.31, back: 1.1 },
  { across: 0.69, back: 1.1 },
  { across: 0.12, back: 2.2 },
  { across: 0.88, back: 2.2 },
];

/** Where the lineup stands, and `dx, dz`: the way it faces (toward the camera), a unit vector. */
export interface PodiumStage {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

/**
 * Just in front of the winners' base (yours on a draw), in the clearing
 * round it, facing out over the island: the camera looks back at them with
 * their base and banner behind.
 */
export function podiumStage(m: Match, winner: 0 | 1): PodiumStage {
  const base = m.bases.find((b) => b.team === winner && b.main) ?? m.bases[0];
  let dx = -base.x;
  let dz = -base.z;
  const len = Math.hypot(dx, dz);
  if (len < 1) {
    // Horde's base stands in the middle: face south.
    dx = 0;
    dz = 1;
  } else {
    dx /= len;
    dz /= len;
  }
  const at = (r: number) => ({ x: base.x + dx * r, z: base.z + dz * r, dx, dz });
  for (let k = 0; k < 10; k++) {
    const s = at(m.baseRadius + 2.5 + k * 2);
    if (!isWater(s.x, s.z) && !isWater(s.x + dx * 9, s.z + dz * 9)) return s;
  }
  return at(m.baseRadius + 2.5);
}

/** How far the camera stands in front of 1st place, so the five stand far enough apart on screen not to overlap. */
export function podiumDistance(fovDeg: number, aspect: number): number {
  const halfWide = Math.tan(((fovDeg * Math.PI) / 180) / 2) * aspect;
  // About 2.6 m between neighbors across the screen; a tall, narrow screen
  // stands back further, but not so far they shrink to specks.
  return Math.min(20, Math.max(7, 2.6 / (0.19 * 2 * halfWide)));
}

/**
 * Where place `rank` stands in the world, so that from a camera `dist` in
 * front of 1st (looking back along the stage's facing), it lands in its
 * column across the screen.
 */
export function podiumSpot(stage: PodiumStage, rank: number, dist: number, fovDeg: number, aspect: number): [number, number] {
  const slot = PODIUM_SLOTS[rank];
  const halfWide = Math.tan(((fovDeg * Math.PI) / 180) / 2) * aspect;
  const side = (slot.across - 0.5) * 2 * halfWide * (dist + slot.back);
  // The camera looks along -facing; its right is (dz, -dx).
  return [stage.x + stage.dz * side - stage.dx * slot.back, stage.z - stage.dx * side - stage.dz * slot.back];
}

/** Ground height under a spot, never below the sea. */
export function podiumGround(x: number, z: number): number {
  return Math.max(0, surfaceHeight(x, z));
}

/** One player's card. `team` is as you see it: 0 your team (blue), 1 the rivals (red). */
export interface PodiumCard {
  name: string;
  animal: string;
  team: 0 | 1;
  score: number;
  kos: number;
  outs: number;
  assists: number;
  you: boolean;
  medic: boolean;
}

export interface PodiumOverlay {
  readonly el: HTMLElement;
  /** Show place `rank`'s card. */
  reveal(rank: number): void;
  /** Put place `rank`'s card under a point on screen (page pixels). */
  place(rank: number, x: number, y: number): void;
  /** How long until it moves on by itself, 0 to 1 of the wait gone. */
  wait(k: number): void;
  remove(): void;
}

const CSS = `
.fc-podium{position:absolute;inset:0;pointer-events:auto;touch-action:none;color:#fff;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden}
.fc-podium .shade{position:absolute;left:0;right:0;bottom:0;height:46%;background:linear-gradient(to top,rgba(20,16,34,.78),rgba(20,16,34,0));pointer-events:none}
.fc-podium .top{position:absolute;left:0;right:0;top:max(12px,env(safe-area-inset-top));text-align:center;pointer-events:none;opacity:0;transform:translateY(-14px);transition:opacity .4s,transform .4s}
.fc-podium .top.on{opacity:1;transform:none}
.fc-podium .top small{display:inline-block;font-weight:900;font-size:clamp(11px,1.6vw,15px);letter-spacing:.32em;color:#ffd166;background:rgba(20,16,34,.62);padding:5px 12px 5px 16px;border-radius:999px}
.fc-podium .top b{display:block;font-weight:900;font-size:clamp(26px,5vw,50px);line-height:1.05;letter-spacing:.04em;text-shadow:0 3px 0 rgba(20,16,34,.55),0 0 24px rgba(20,16,34,.35);margin-top:4px}
.fc-podium .top span{display:inline-block;font-weight:900;font-size:clamp(12px,1.9vw,17px);background:rgba(20,16,34,.62);padding:4px 12px;border-radius:999px;margin-top:2px}
.fc-podium .card{position:absolute;left:0;top:0;width:var(--w);box-sizing:border-box;padding:8px 8px 9px;border-radius:12px;background:rgba(20,16,34,.84);border-top:4px solid var(--team);box-shadow:0 6px 18px rgba(0,0,0,.28);text-align:center;opacity:0;transition:opacity .35s;pointer-events:none}
.fc-podium .card.on{opacity:1}
.fc-podium .card .in{transform:translateY(16px);transition:transform .45s cubic-bezier(.2,1.4,.4,1)}
.fc-podium .card.on .in{transform:none}
.fc-podium .card .rank{position:absolute;left:50%;top:-15px;transform:translateX(-50%);min-width:42px;padding:3px 9px;border-radius:999px;font-weight:900;font-size:13px;color:#2b2340;background:var(--medal);box-shadow:0 2px 0 rgba(0,0,0,.25)}
.fc-podium .card.first{border-top-width:5px;box-shadow:0 0 0 2px #ffd166,0 8px 22px rgba(0,0,0,.32)}
.fc-podium .card .name{margin-top:7px;font-weight:900;font-size:clamp(11px,1.5vw,15px);text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fc-podium .card .you{display:inline-block;margin-left:4px;padding:1px 6px;border-radius:6px;background:#ffd166;color:#2b2340;font-size:10px;vertical-align:2px}
.fc-podium .card .kind{font-weight:700;font-size:clamp(9px,1.1vw,12px);opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fc-podium .card .score{margin:4px 0 2px;font-weight:900;font-size:clamp(20px,3.3vw,32px);line-height:1;color:var(--teamLight)}
.fc-podium .card .score small{display:block;font-size:9px;letter-spacing:.2em;color:#fff;opacity:.7;margin-top:2px}
.fc-podium .card .stats{display:flex;justify-content:space-between;gap:2px;margin-top:5px;padding-top:5px;border-top:1px solid rgba(255,255,255,.14)}
.fc-podium .card .stats div{flex:1}
.fc-podium .card .stats b{display:block;font-weight:900;font-size:clamp(12px,1.7vw,16px)}
.fc-podium .card .stats small{display:block;font-size:8px;letter-spacing:.08em;opacity:.7}
.fc-podium .go{position:absolute;right:max(16px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));padding:11px 20px 12px;border-radius:999px;background:#ffd166;color:#2b2340;font-weight:900;font-size:15px;cursor:pointer;box-shadow:0 4px 0 rgba(20,16,34,.35);overflow:hidden;opacity:0;transition:opacity .4s}
.fc-podium .go.on{opacity:1}
.fc-podium .go i{position:absolute;left:0;bottom:0;height:4px;background:#2b2340;opacity:.35;width:0}
@media (max-height:520px){
.fc-podium .top small{font-size:10px;padding:3px 10px 3px 13px}
.fc-podium .top b{font-size:clamp(22px,4vw,34px);margin-top:2px}
.fc-podium .top span{font-size:11px;padding:3px 10px}
.fc-podium .card{padding:5px 6px 6px;border-radius:10px}
.fc-podium .card .rank{top:-12px;font-size:11px;padding:2px 8px;min-width:34px}
.fc-podium .card .name{margin-top:5px;font-size:11px}
.fc-podium .card .kind{display:none}
.fc-podium .card .score{margin:2px 0 0;font-size:20px}
.fc-podium .card .score small{font-size:8px;margin-top:1px}
.fc-podium .card .stats{margin-top:3px;padding-top:3px}
.fc-podium .card .stats b{font-size:12px}
.fc-podium .card .stats small{font-size:7px}
.fc-podium .go{padding:8px 15px 9px;font-size:13px}
}
`;
let styled = false;

const MEDALS = ["#ffd166", "#dfe4ee", "#e8a86b", "#b9c4d6", "#b9c4d6"];
const PLACES = ["1ST", "2ND", "3RD", "4TH", "5TH"];

/**
 * The cards and the title over the lineup, and a CONTINUE button (it also
 * moves on by itself; see main.ts). Cards start hidden: reveal them one by one.
 * The menu ring (nav.ts) brings the keys and the pad to CONTINUE.
 */
export function buildPodiumOverlay(
  parent: HTMLElement,
  cards: readonly PodiumCard[],
  head: { title: string; color: string; line: string },
  onContinue: () => void,
): PodiumOverlay {
  if (!styled) {
    const st = document.createElement("style");
    st.textContent = CSS;
    document.head.appendChild(st);
    styled = true;
  }
  const el = document.createElement("div");
  el.className = "fc-podium";
  parent.appendChild(el);
  const add = (tag: string, cls: string, to: HTMLElement) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    to.appendChild(n);
    return n;
  };
  add("div", "shade", el);
  const top = add("div", "top", el);
  add("small", "", top).textContent = "TOP PLAYERS";
  const title = add("b", "", top);
  title.textContent = head.title;
  title.style.color = head.color;
  add("span", "", top).textContent = head.line;
  requestAnimationFrame(() => top.classList.add("on"));

  const nodes = cards.map((c, rank) => {
    const card = add("div", `card${rank === 0 ? " first" : ""}`, el);
    card.style.setProperty("--team", TEAMS[c.team].color);
    card.style.setProperty("--teamLight", TEAMS[c.team].light);
    card.style.setProperty("--medal", MEDALS[rank]);
    add("div", "rank", card).textContent = PLACES[rank];
    const inner = add("div", "in", card);
    const name = add("div", "name", inner);
    name.textContent = c.name;
    if (c.you && c.name !== "YOU") add("span", "you", name).textContent = "YOU";
    add("div", "kind", inner).textContent = `${c.animal}${c.medic ? " · MEDIC" : ""} · ${TEAMS[c.team].name.split(" ")[0].toUpperCase()}`;
    const score = add("div", "score", inner);
    score.textContent = String(Math.round(c.score));
    add("small", "", score).textContent = "SCORE";
    const stats = add("div", "stats", inner);
    for (const [n, label] of [
      [c.kos, "KOS"],
      [c.outs, "OUTS"],
      [c.assists, "ASSISTS"],
    ] as const) {
      const s = add("div", "", stats);
      add("b", "", s).textContent = String(Math.round(n));
      add("small", "", s).textContent = label;
    }
    return { card, x: NaN, y: NaN };
  });

  // A or Enter presses it, and so do B or Escape: there's nothing to go back to.
  const go = navigable(add("div", "go", el), { press: "down", primary: true, back: true });
  go.textContent = "CONTINUE ▸";
  const bar = add("i", "", go);
  window.setTimeout(() => go.classList.add("on"), 900);
  let done = false;
  const finish = (e?: Event) => {
    e?.stopPropagation();
    if (done) return;
    done = true;
    onContinue();
  };
  go.addEventListener("pointerdown", finish);
  el.addEventListener("pointerdown", (e) => e.stopPropagation());

  return {
    el,
    reveal(rank) {
      nodes[rank]?.card.classList.add("on");
    },
    place(rank, x, y) {
      const n = nodes[rank];
      if (!n) return;
      const w = Math.round(Math.min(196, Math.max(104, window.innerWidth * 0.175)));
      const h = n.card.offsetHeight || 120;
      const left = Math.round(Math.min(window.innerWidth - w - 4, Math.max(4, x - w / 2)));
      // Under its feet, but kept on screen and clear of the CONTINUE button's row.
      const clear = window.innerHeight <= 520 ? 50 : 62;
      const top = Math.round(Math.min(window.innerHeight - h - clear, Math.max(window.innerHeight * 0.5, y + 14)));
      if (left === n.x && top === n.y) return;
      n.x = left;
      n.y = top;
      n.card.style.setProperty("--w", `${w}px`);
      n.card.style.transform = `translate(${left}px, ${top}px)`;
    },
    wait(k) {
      bar.style.width = `${Math.round(Math.min(1, Math.max(0, k)) * 100)}%`;
    },
    remove() {
      el.remove();
    },
  };
}
