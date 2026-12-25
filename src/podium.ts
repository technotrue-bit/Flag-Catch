/**
 * The end of a match, the way a shooter ends one: the five best players line
 * up on the island they just played, facing you, with the island stretching
 * away behind them and each one's stats on a card under their feet. Who makes
 * it, where they stand and the cards live here; main.ts builds and animates
 * the animals and moves the camera.
 */
import { navigable } from "./nav";
import { PALETTE, TEAMS } from "./palette";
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

export interface PodiumTauntOption {
  label: string;
  onTaunt: () => string | void;
}

export interface PodiumOverlayOpts {
  taunt?: PodiumTauntOption;
}

export interface PodiumOverlay {
  readonly el: HTMLElement;
  /** Show place `rank`'s card. */
  reveal(rank: number): void;
  /** Put place `rank`'s card under a point on screen (page pixels). */
  place(rank: number, x: number, y: number): void;
  /** How long until it moves on by itself, 0 to 1 of the wait gone. */
  wait(k: number): void;
  /** Update the Top-3 taunt button label if present. */
  setTauntLabel?(label: string): void;
  remove(): void;
}

const CSS = `
.fc-podium{position:absolute;inset:0;pointer-events:auto;touch-action:none;color:#fff;font-family:"Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",sans-serif;overflow:hidden;--ink:${PALETTE.ink}}
.fc-podium .big{font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-weight:900;color:#fff;-webkit-text-stroke:5px var(--ink);paint-order:stroke fill}
.fc-podium .shade{position:absolute;left:0;right:0;bottom:0;height:40%;background:linear-gradient(to top,rgba(28,38,120,.72),rgba(28,38,120,0));pointer-events:none}
.fc-podium .top{position:absolute;left:0;right:0;top:max(8px,env(safe-area-inset-top));display:flex;flex-direction:column;align-items:center;pointer-events:none;opacity:0;transform:translateY(-14px) scale(.9);transition:opacity .3s,transform .5s cubic-bezier(.3,1.7,.5,1)}
.fc-podium .top.on{opacity:1;transform:none}
.fc-podium .top b{font-size:clamp(34px,6vw,68px);line-height:1;letter-spacing:.02em;-webkit-text-stroke-width:clamp(9px,1.1vw,13px);text-shadow:0 clamp(4px,.5vw,7px) 0 var(--ink)}
.fc-podium .top span{margin-top:8px;padding:4px 16px 5px;border-radius:999px;background:var(--ink);font-weight:800;font-size:clamp(12px,1.5vw,17px)}
.fc-podium .card{position:absolute;left:0;top:0;width:var(--w);box-sizing:border-box;padding:10px 8px 8px;border-radius:18px;border:3px solid var(--ink);background:linear-gradient(180deg,rgba(255,255,255,.22),rgba(255,255,255,0) 45%,rgba(43,35,64,.2)),var(--team);box-shadow:inset 0 3px 0 rgba(255,255,255,.35),0 5px 0 var(--ink);text-align:center;opacity:0;transition:opacity .2s;pointer-events:none}
.fc-podium .card.on{opacity:1}
.fc-podium .card .in{transform:translateY(16px);transition:transform .45s cubic-bezier(.2,1.6,.4,1)}
.fc-podium .card.on .in{transform:none}
.fc-podium .card .rank{position:absolute;left:50%;top:-20px;transform:translateX(-50%);min-width:48px;height:32px;padding:0 10px;display:flex;align-items:center;justify-content:center;border-radius:999px;border:3px solid var(--ink);font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-weight:900;font-size:16px;color:var(--ink);background:linear-gradient(180deg,rgba(255,255,255,.55),rgba(255,255,255,0) 55%),var(--medal);box-shadow:0 3px 0 var(--ink)}
.fc-podium .card.first{outline:4px solid #ffe46b;outline-offset:0}
.fc-podium .card.first .rank{top:-26px;min-width:62px;height:40px;font-size:21px}
.fc-podium .card.first .rank::before{content:"";position:absolute;left:50%;top:-23px;width:36px;height:26px;transform:translateX(-50%);background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 48 34'%3E%3Cpath d='M6 31 3 9l12 9L24 3l9 15 12-9-3 22z' fill='%23ffd166' stroke='%232b2340' stroke-width='4' stroke-linejoin='round'/%3E%3Ccircle cx='24' cy='23' r='4' fill='%23ff4b5f'/%3E%3C/svg%3E") center/contain no-repeat}
.fc-podium .card .name{margin-top:9px;font-size:clamp(13px,1.5vw,18px);line-height:1.15;-webkit-text-stroke-width:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fc-podium .card .you{display:inline-block;margin-left:5px;padding:2px 7px;border-radius:999px;background:#ffd166;color:var(--ink);font-size:10px;line-height:1;vertical-align:3px;-webkit-text-stroke:0}
.fc-podium .card .kind{font-weight:700;font-size:clamp(10px,1vw,12px);opacity:.92;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fc-podium .card .score{margin:5px 0 7px;font-size:clamp(26px,3.4vw,44px);line-height:1;-webkit-text-stroke-width:6px}
.fc-podium .card .score small{margin-left:5px;font-size:.36em;letter-spacing:.04em;-webkit-text-stroke-width:3px}
.fc-podium .card .stats{display:flex;border-radius:11px;background:#fffaf0;color:var(--ink);padding:4px 2px 5px}
.fc-podium .card .stats div{flex:1 1 auto;min-width:0;padding:0 2px}
.fc-podium .card .stats div+div{border-left:2px solid rgba(43,35,64,.12)}
.fc-podium .card .stats b{display:block;font-weight:900;font-size:clamp(14px,1.6vw,19px);line-height:1.1}
.fc-podium .card .stats small{display:block;font-size:9px;font-weight:800;opacity:.66}
.fc-podium .actions{position:absolute;right:max(16px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));display:flex;align-items:center;gap:10px;opacity:0;transition:opacity .4s}
.fc-podium .actions.on{opacity:1}
.fc-podium .taunt{display:inline-flex;align-items:center;gap:8px;padding:10px 18px 11px;border-radius:999px;border:3.5px solid var(--ink);background:linear-gradient(180deg,#9b8cff 0%,#6f5bf6 100%);color:#fff;font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-weight:900;font-size:17px;letter-spacing:.6px;cursor:pointer;box-shadow:inset 0 3px 0 rgba(255,255,255,.35),0 5px 0 var(--ink);white-space:nowrap}
.fc-podium .taunt:active{transform:translateY(2px)}
.fc-podium .taunt kbd{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 5px;border-radius:6px;background:var(--ink);color:#ffe46b;font-family:inherit;font-size:12px;line-height:1}
.fc-podium .go{position:relative;padding:10px 24px 11px;border-radius:999px;border:3.5px solid var(--ink);background:repeating-linear-gradient(-55deg,rgba(255,255,255,.17) 0 10px,rgba(255,255,255,0) 10px 22px),linear-gradient(180deg,#ffe46b 0%,#ffc61f 58%,#ffad0f 100%);color:var(--ink);font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-weight:900;font-size:19px;letter-spacing:1px;cursor:pointer;box-shadow:inset 0 3px 0 rgba(255,255,255,.6),0 5px 0 var(--ink);overflow:hidden;white-space:nowrap}
.fc-podium .go i{position:absolute;left:0;bottom:0;height:5px;background:var(--ink);opacity:.4;width:0}
@media (max-width:539px){
.fc-podium .top{top:max(18px,env(safe-area-inset-top))}
.fc-podium .card{padding:7px 6px 6px}
.fc-podium .card .kind{display:none}
.fc-podium .actions{right:auto;left:50%;transform:translateX(-50%);bottom:max(8px,env(safe-area-inset-bottom));gap:8px;max-width:calc(100vw - 16px)}
.fc-podium .taunt{padding:7px 14px 8px;font-size:14px}
.fc-podium .taunt kbd{display:none}
.fc-podium .go{padding:7px 18px 8px;font-size:16px}
}
/* A short phone held upright: small cards, so all five stand clear of the buttons. */
@media (max-width:539px) and (max-height:700px){
.fc-podium .card{padding:6px 5px 5px;border-radius:14px}
.fc-podium .card .rank{top:-15px;height:24px;min-width:38px;font-size:12px;border-width:2.5px}
.fc-podium .card.first .rank{top:-18px;height:27px;min-width:46px;font-size:14px}
.fc-podium .card.first .rank::before{top:-17px;width:27px;height:19px}
.fc-podium .card .name{margin-top:4px;font-size:12px;-webkit-text-stroke-width:3px}
.fc-podium .card .score{margin:1px 0 3px;font-size:21px;-webkit-text-stroke-width:4.5px}
.fc-podium .card .stats{padding:2px 1px 3px;border-radius:9px}
.fc-podium .card .stats b{font-size:12px}
.fc-podium .card .stats small{font-size:7px;letter-spacing:-.2px}
.fc-podium .card .stats div{padding:0 1px}
.fc-podium .taunt{font-size:13px;padding:6px 11px 7px}
.fc-podium .go{font-size:15px;padding:6px 14px 7px}
}
@media (max-height:520px){
.fc-podium .taunt kbd{display:none}
.fc-podium .top span{margin-top:6px;padding:3px 12px 4px}
.fc-podium .card{padding:6px 5px 5px;border-radius:14px}
.fc-podium .card .rank{top:-17px;height:26px;min-width:40px;font-size:13px}
.fc-podium .card.first .rank{top:-22px;height:32px;min-width:50px;font-size:17px}
.fc-podium .card.first .rank::before{top:-19px;width:30px;height:21px}
.fc-podium .card .name{margin-top:5px;font-size:12px;-webkit-text-stroke-width:3px}
.fc-podium .card .kind{display:none}
.fc-podium .card .score{margin:1px 0 4px;font-size:23px;-webkit-text-stroke-width:4.5px}
.fc-podium .card .score small{font-size:9px}
.fc-podium .card .stats{padding:2px 1px 3px;border-radius:9px}
.fc-podium .card .stats b{font-size:12px}
.fc-podium .card .stats small{font-size:7.5px}
.fc-podium .actions{bottom:max(8px,env(safe-area-inset-bottom));gap:8px}
.fc-podium .taunt{padding:6px 13px 7px;font-size:13px}
.fc-podium .go{padding:6px 18px 7px;font-size:15px}
}
`;
let styled = false;

const MEDALS = ["#ffd166", "#dfe4ee", "#e8a86b", "#b9c4d6", "#b9c4d6"];
/** Held upright: how many cards left or right of the middle each place sits. */
const UPRIGHT = [0, -1, 1, -0.5, 0.5];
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
  opts?: PodiumOverlayOpts,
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
  const title = add("b", "big", top);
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
    const name = add("div", "name big", inner);
    name.textContent = c.name;
    if (c.you && c.name !== "YOU") add("span", "you", name).textContent = "YOU";
    add("div", "kind", inner).textContent = `${c.animal}${c.medic ? " · MEDIC" : ""} · ${TEAMS[c.team].name.split(" ")[0].toUpperCase()}`;
    const score = add("div", "score big", inner);
    score.textContent = String(Math.round(c.score));
    add("small", "", score).textContent = "PTS";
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

  const actions = add("div", "actions", el);
  let tauntSpan: HTMLElement | null = null;
  let onKeyDown: ((e: KeyboardEvent) => void) | null = null;
  if (opts?.taunt) {
    const tauntOpt = opts.taunt;
    const tauntBtn = navigable(add("div", "taunt", actions), { press: "down" });
    tauntSpan = add("span", "", tauntBtn);
    tauntSpan.textContent = tauntOpt.label;
    add("kbd", "", tauntBtn).textContent = "T";
    const fireTaunt = (e?: Event) => {
      e?.stopPropagation();
      const nextLabel = tauntOpt.onTaunt();
      if (typeof nextLabel === "string" && tauntSpan) tauntSpan.textContent = nextLabel;
    };
    tauntBtn.addEventListener("pointerdown", fireTaunt);
    onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "t" || e.key === "T") {
        e.preventDefault();
        fireTaunt();
      }
    };
    window.addEventListener("keydown", onKeyDown);
  }

  // A or Enter presses it, and so do B or Escape: there's nothing to go back to.
  const go = navigable(add("div", "go", actions), { press: "down", primary: true, back: true });
  go.textContent = "CONTINUE ▸";
  const bar = add("i", "", go);
  window.setTimeout(() => actions.classList.add("on"), 900);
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
      // Held upright there's no room for five side by side: the top three in a row, 4th and 5th in a row under them.
      const upright = window.innerWidth < 540;
      const w = Math.round(upright ? (window.innerWidth - 40) / 3 : Math.min(196, Math.max(104, window.innerWidth * 0.175)));
      const h = n.card.offsetHeight || 120;
      if (upright) x = window.innerWidth / 2 + UPRIGHT[rank] * (w + 8);
      const left = Math.round(Math.min(window.innerWidth - w - 4, Math.max(4, x - w / 2)));
      // Under its feet, but kept on screen and clear of the CONTINUE button's row.
      const clear = window.innerHeight <= 520 ? 50 : 62;
      const [first, step] = window.innerHeight <= 700 ? [28, 22] : [40, 30];
      const top = Math.round(
        upright ? window.innerHeight * 0.5 + first + (rank > 2 ? h + step : 0) : Math.min(window.innerHeight - h - clear, Math.max(window.innerHeight * 0.5, y + 14)),
      );
      if (left === n.x && top === n.y) return;
      n.x = left;
      n.y = top;
      n.card.style.setProperty("--w", `${w}px`);
      n.card.style.transform = `translate(${left}px, ${top}px)`;
    },
    wait(k) {
      bar.style.width = `${Math.round(Math.min(1, Math.max(0, k)) * 100)}%`;
    },
    setTauntLabel(label) {
      if (tauntSpan) tauntSpan.textContent = label;
    },
    remove() {
      if (onKeyDown) window.removeEventListener("keydown", onKeyDown);
      el.remove();
    },
  };
}
