/**
 * Daily Challenges UI:
 * 1. The "satisfactory & delicious" top drop-down completion notification (springy drop-in,
 *    glossy light sheen, animated scalloped star-medal + check draw-in, CSS micro-confetti burst,
 *    unique reward strip, smart queue, DS & reduced-motion support).
 * 2. The Daily Challenges modal panel showing today's rotating Capture-the-Flag & Conquest Control
 *    objectives, live progress bars, daily reset countdown, unique cosmetic rewards, and one-tap equip.
 */
import { challengeModeLabel, type ChallengeMode, timeUntilDailyReset } from "./daily";
import { cosmetic, type CosmeticKind } from "./mastery";
import { navigable } from "./nav";
import { PALETTE } from "./palette";
import { type ChallengeCompletion, challengeStatusFor, type Progress } from "./progress";

export interface DailyChallengesPanelSetup {
  progress: Progress;
  look: { hat: string; trail: string; dance: string };
  wear(kind: CosmeticKind, id: string): void;
  /** Optional quick-launch straight into Capture-the-Flag or Conquest Control (menu screens only). */
  onPlayMode?(mode: ChallengeMode): void;
  tap(): void;
  close(): void;
}

const KIND_LABEL: Record<CosmeticKind, string> = {
  hat: "Hat",
  trail: "Trail",
  dance: "Victory Dance",
};

const CSS = `
/* ── DELICIOUS DROP-DOWN COMPLETION NOTIFICATION ─────────────────────────── */
.fc-chal-host{position:absolute;top:max(12px,var(--fc-sa-top,0px));left:50%;transform:translateX(-50%);z-index:200;pointer-events:none;width:min(92vw,420px);display:flex;flex-direction:column;align-items:center}
.fc-ds .fc-chal-host{top:calc(var(--dst,0px) + 6px);width:min(calc(var(--dsw,320px) - 14px),350px)}
.fc-chal-drop{position:relative;pointer-events:auto;cursor:pointer;width:100%;overflow:hidden;border-radius:20px;background:linear-gradient(180deg,#fffef9 0%,#fff3d4 100%);border:2.5px solid ${PALETTE.ink};box-shadow:inset 0 2px 0 rgba(255,255,255,.95),0 6px 0 rgba(43,35,64,.26),0 18px 36px rgba(43,35,64,.28);color:${PALETTE.ink};font-family:'Plus Jakarta Sans','Nunito',system-ui,sans-serif;will-change:transform,opacity;animation:fcChalDropIn .56s cubic-bezier(.22,1.36,.36,1) both}
.fc-chal-drop.out{animation:fcChalDropOut .32s cubic-bezier(.42,0,.85,.25) forwards}
.fc-chal-drop.sweep,.fc-chal-drop.daily{background:linear-gradient(180deg,#fffef4 0%,#ffe9a8 100%);border-color:#2b2340;box-shadow:inset 0 2px 0 rgba(255,255,255,.96),0 6px 0 rgba(43,35,64,.3),0 20px 44px rgba(245,184,46,.38)}
.fc-chal-ribbon{height:5px;width:100%;background:linear-gradient(90deg,#3aa4e6,#7fd8ff)}
.fc-chal-drop.conquest .fc-chal-ribbon{background:linear-gradient(90deg,#ff6b5b,#ffaa33)}
.fc-chal-drop.sweep .fc-chal-ribbon,.fc-chal-drop.daily .fc-chal-ribbon{height:6px;background:linear-gradient(90deg,#ff9f1c,#ffd166,#fff3a6,#ff9f1c)}
.fc-chal-sheen{position:absolute;inset:-20% -40%;pointer-events:none;background:linear-gradient(108deg,transparent 38%,rgba(255,255,255,.78) 50%,transparent 62%);transform:translateX(-115%);animation:fcChalSheen .85s ease-out .22s both}
.fc-chal-body{position:relative;display:flex;align-items:center;gap:12px;padding:11px 14px 10px}
.fc-chal-medal{position:relative;flex:none;width:48px;height:48px;display:grid;place-items:center;animation:fcChalMedalPop .55s cubic-bezier(.2,1.55,.4,1) .1s both}
.fc-chal-medal svg{position:relative;z-index:1;width:48px;height:48px;overflow:visible;filter:drop-shadow(0 3px 0 rgba(43,35,64,.22))}
.fc-chal-check{stroke-dasharray:38;stroke-dashoffset:38;animation:fcChalCheck .38s cubic-bezier(.25,.9,.35,1) .28s forwards}
.fc-chal-burst{position:absolute;left:50%;top:50%;width:0;height:0;z-index:2;pointer-events:none}
.fc-chal-burst i{position:absolute;left:0;top:0;width:7px;height:7px;border-radius:2px;background:var(--c,#ffd166);transform:translate(-50%,-50%);animation:fcChalConfetti .78s cubic-bezier(.16,.88,.34,1) .14s both}
.fc-chal-burst i.dot{width:5px;height:5px;border-radius:50%}
.fc-chal-copy{flex:1;min-width:0;text-align:left}
.fc-chal-kicker{font-size:10px;font-weight:900;letter-spacing:.9px;text-transform:uppercase;color:#1f7db8;line-height:1.2}
.fc-chal-drop.conquest .fc-chal-kicker{color:#c94235}
.fc-chal-drop.sweep .fc-chal-kicker,.fc-chal-drop.daily .fc-chal-kicker{color:#9e5a00}
.fc-chal-title{font-family:'Bricolage Grotesque','Plus Jakarta Sans',system-ui,sans-serif;font-size:18px;font-weight:800;line-height:1.15;color:${PALETTE.ink};margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fc-chal-desc{font-size:12px;font-weight:700;color:rgba(43,35,64,.72);line-height:1.25;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fc-chal-reward{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:7px 14px 8px;background:rgba(245,184,46,.16);border-top:1.5px solid rgba(43,35,64,.1);font-size:11.5px;font-weight:800;font-variant-numeric:tabular-nums}
.fc-chal-drop.sweep .fc-chal-reward{background:rgba(255,159,28,.2)}
.fc-chal-pts{color:#7c4a00;white-space:nowrap}
.fc-chal-unlock{display:inline-flex;align-items:center;gap:5px;color:${PALETTE.ink};font-weight:900;min-width:0}
.fc-chal-unlock svg{flex:none;width:14px;height:14px}
.fc-chal-rail{height:3.5px;width:100%;background:rgba(43,35,64,.09);overflow:hidden}
.fc-chal-rail u{display:block;height:100%;width:100%;transform-origin:left center;background:linear-gradient(90deg,#f5b82e,#ff9f1c);animation:fcChalRail var(--dur,4.6s) linear forwards}
.fc-chal-drop.capture .fc-chal-rail u{background:linear-gradient(90deg,#3aa4e6,#7fd8ff)}
.fc-chal-drop.conquest .fc-chal-rail u{background:linear-gradient(90deg,#ff6b5b,#ffaa33)}
.fc-ds .fc-chal-drop{border-radius:15px;border-width:2px;box-shadow:inset 0 1.5px 0 rgba(255,255,255,.92),0 4px 0 rgba(43,35,64,.24),0 10px 22px rgba(43,35,64,.25)}
.fc-ds .fc-chal-body{padding:8px 10px 7px;gap:9px}
.fc-ds .fc-chal-medal,.fc-ds .fc-chal-medal svg{width:38px;height:38px}
.fc-ds .fc-chal-kicker{font-size:9px;letter-spacing:.7px}
.fc-ds .fc-chal-title{font-size:14.5px}
.fc-ds .fc-chal-desc{font-size:10.5px}
.fc-ds .fc-chal-reward{padding:5px 10px 6px;font-size:10px}
@keyframes fcChalDropIn{0%{transform:translateY(-135%) scale(.9);opacity:0}100%{transform:translateY(0) scale(1);opacity:1}}
@keyframes fcChalDropOut{0%{transform:translateY(0) scale(1);opacity:1}100%{transform:translateY(-130%) scale(.94);opacity:0}}
@keyframes fcChalMedalPop{0%{transform:scale(.3) rotate(-26deg);opacity:0}65%{transform:scale(1.12) rotate(5deg);opacity:1}100%{transform:scale(1) rotate(0deg);opacity:1}}
@keyframes fcChalCheck{to{stroke-dashoffset:0}}
@keyframes fcChalSheen{0%{transform:translateX(-115%)}100%{transform:translateX(125%)}}
@keyframes fcChalConfetti{0%{transform:translate(-50%,-50%) scale(.4) rotate(0deg);opacity:0}18%{opacity:1}100%{transform:translate(calc(-50% + var(--dx)),calc(-50% + var(--dy))) scale(1) rotate(var(--rot));opacity:0}}
@keyframes fcChalRail{from{transform:scaleX(1)}to{transform:scaleX(0)}}
.fc-still .fc-chal-drop,.fc-still .fc-chal-drop.out,.fc-still .fc-chal-medal,.fc-still .fc-chal-sheen,.fc-still .fc-chal-burst i,.fc-still .fc-chal-check{animation:none!important}
.fc-still .fc-chal-check{stroke-dashoffset:0!important}
.fc-still .fc-chal-burst{display:none!important}
@media (prefers-reduced-motion:reduce){.fc-chal-drop,.fc-chal-drop.out,.fc-chal-medal,.fc-chal-sheen,.fc-chal-burst i,.fc-chal-check{animation:none!important}.fc-chal-check{stroke-dashoffset:0!important}.fc-chal-burst{display:none!important}}

/* ── DAILY CHALLENGES MODAL PANEL ────────────────────────────────────────── */
.fc-dchal .box{width:min(94vw,760px);max-height:min(88vh,660px);display:flex;flex-direction:column;gap:10px;text-align:left}
.fc-dchal .dhead{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap}
.fc-dchal .dhead h1{margin:0}
.fc-dchal .dmeta{font-size:12px;font-weight:800;color:rgba(43,35,64,.68);font-variant-numeric:tabular-nums}
.fc-dchal .dscroll{overflow:auto;display:flex;flex-direction:column;gap:12px;padding:2px 2px 4px}
.fc-dchal .dsec{display:flex;flex-direction:column;gap:7px}
.fc-dchal .dsec-hd{display:flex;align-items:center;justify-content:space-between;gap:8px}
.fc-dchal .dsec-title{display:flex;align-items:center;gap:7px;font-family:'Bricolage Grotesque','Plus Jakarta Sans',system-ui,sans-serif;font-size:14px;font-weight:800;letter-spacing:.4px;text-transform:uppercase;color:${PALETTE.ink}}
.fc-dchal .dsec-bar{width:10px;height:10px;border-radius:3px;flex:none}
.fc-dchal .dsec-play{pointer-events:auto;padding:5px 12px;border-radius:999px;background:#46b4e8;color:#fff;font-size:11px;font-weight:900;letter-spacing:.4px;cursor:pointer;box-shadow:0 2px 0 rgba(43,35,64,.22);border:2px solid transparent}
.fc-dchal .dsec-play.conquest{background:#ff6b5b}
.fc-dchal .dgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
@media (max-width:580px){.fc-dchal .dgrid{grid-template-columns:1fr}}
.fc-dchal .dtile{display:flex;flex-direction:column;gap:6px;padding:11px 12px;border-radius:14px;background:#fffaf0;border:2px solid rgba(43,35,64,.14);box-shadow:0 3px 0 rgba(43,35,64,.12)}
.fc-dchal .dtile.done{background:linear-gradient(180deg,#f5fff4 0%,#e8fae8 100%);border-color:#49c46c}
.fc-dchal .dtile-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.fc-dchal .dtile b{font-family:'Bricolage Grotesque','Plus Jakarta Sans',system-ui,sans-serif;font-size:15px;font-weight:800;color:${PALETTE.ink};line-height:1.15}
.fc-dchal .dtile .dcount{font-size:12px;font-weight:900;font-variant-numeric:tabular-nums;color:rgba(43,35,64,.72);white-space:nowrap}
.fc-dchal .dtile.done .dcount{color:#1f8a42}
.fc-dchal .dtile .ddesc{font-size:12px;font-weight:700;color:rgba(43,35,64,.74);line-height:1.3}
.fc-dchal .dbar{height:8px;border-radius:99px;background:rgba(43,35,64,.11);overflow:hidden}
.fc-dchal .dbar u{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#46b4e8,#7fd8ff);transition:width .35s cubic-bezier(.25,1,.5,1)}
.fc-dchal .dtile.conquest .dbar u{background:linear-gradient(90deg,#ff6b5b,#ffaa33)}
.fc-dchal .dtile.done .dbar u{background:linear-gradient(90deg,#3ec96b,#7ee36b)}
.fc-dchal .drew{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:4px;border-top:1px solid rgba(43,35,64,.08);font-size:11.5px;font-weight:800;color:#7a4b00;flex-wrap:wrap}
.fc-dchal .drew-equip{pointer-events:auto;padding:3px 10px;border-radius:999px;background:#ffd166;color:${PALETTE.ink};font-size:10.5px;font-weight:900;cursor:pointer;border:1.5px solid ${PALETTE.ink};white-space:nowrap}
.fc-dchal .drew-equip.on{background:#e8fae8;color:#1b7a3a;border-color:#49c46c;cursor:default}
.fc-dchal .dsweep{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:11px 14px;border-radius:15px;background:linear-gradient(135deg,#fff8e2 0%,#ffe9ad 100%);border:2px solid #e0a000;box-shadow:0 3px 0 rgba(43,35,64,.14)}
.fc-dchal .dsweep.done{background:linear-gradient(135deg,#f1ffef 0%,#d7f8dc 100%);border-color:#3ec96b}
.fc-dchal .dsweep-info{display:flex;flex-direction:column;gap:2px;min-width:0}
.fc-dchal .dsweep-info b{font-family:'Bricolage Grotesque','Plus Jakarta Sans',system-ui,sans-serif;font-size:15px;font-weight:800;color:${PALETTE.ink}}
.fc-dchal .dsweep-info span{font-size:12px;font-weight:700;color:rgba(43,35,64,.76)}
.fc-dchal .dpips{display:flex;align-items:center;gap:5px}
.fc-dchal .dpips i{display:block;width:22px;height:8px;border-radius:99px;background:rgba(43,35,64,.16)}
.fc-dchal .dpips i.on{background:#f5a623}
.fc-dchal .dsweep.done .dpips i.on{background:#3ec96b}
.fc-dchal .dfoot{display:flex;justify-content:center;padding-top:2px}
.fc-dchal .dfoot .go{margin-top:0}
.fc-ds .fc-dchal .box{gap:6px;max-height:min(82vh,520px)}
.fc-ds .fc-dchal .dgrid{grid-template-columns:1fr;gap:6px}
.fc-ds .fc-dchal .dtile{padding:8px 10px;gap:4px}
.fc-ds .fc-dchal .dtile b{font-size:13px}
.fc-ds .fc-dchal .dtile .ddesc,.fc-ds .fc-dchal .drew,.fc-ds .fc-dchal .dsweep-info span{font-size:10.5px}
.fc-ds .fc-dchal .dsweep{padding:8px 10px;gap:6px}
`;

let styled = false;

function ensureStyle(): void {
  if (styled) return;
  const st = document.createElement("style");
  st.textContent = CSS;
  document.head.appendChild(st);
  styled = true;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  parent.appendChild(e);
  return e;
}

const CONFETTI_SPECS: ReadonlyArray<{ dx: number; dy: number; rot: number; color: string; dot?: boolean }> = [
  { dx: -36, dy: -26, rot: -120, color: "#ffd166" },
  { dx: -44, dy: 4, rot: 95, color: "#ff6b9a", dot: true },
  { dx: -30, dy: 30, rot: 140, color: "#46b4e8" },
  { dx: -10, dy: -38, rot: -80, color: "#7ee36b", dot: true },
  { dx: 14, dy: -36, rot: 110, color: "#ff9f1c" },
  { dx: 36, dy: -24, rot: 155, color: "#7fd8ff" },
  { dx: 44, dy: 6, rot: -135, color: "#ffd166", dot: true },
  { dx: 32, dy: 28, rot: 88, color: "#ff6b5b" },
  { dx: 4, dy: 38, rot: -115, color: "#7ee36b" },
  { dx: -18, dy: 36, rot: 130, color: "#fff3a6", dot: true },
];

export interface ChallengeNotifier {
  /** Queue a completed challenge to drop down from the top with delicious visual polish. */
  notify(item: ChallengeCompletion): void;
  /** Clear any visible or queued notification (e.g. if resetting state). */
  clear(): void;
}

/**
 * Mounts the top-center drop-down notification queue inside `root`.
 * Plays back-to-back completions sequentially so each reward lands cleanly.
 */
export function createChallengeNotifier(root: HTMLElement): ChallengeNotifier {
  ensureStyle();
  const host = el("div", "fc-chal-host", root);
  host.setAttribute("aria-live", "polite");
  host.setAttribute("aria-atomic", "true");

  const queue: ChallengeCompletion[] = [];
  let active: HTMLElement | null = null;
  let hideTimer = 0;
  let nextTimer = 0;

  function dismissCurrent(): void {
    if (!active) return;
    window.clearTimeout(hideTimer);
    const card = active;
    active = null;
    card.classList.add("out");
    window.setTimeout(() => card.remove(), 340);
    window.clearTimeout(nextTimer);
    nextTimer = window.setTimeout(pump, 280);
  }

  function pump(): void {
    if (active || queue.length === 0) return;
    const item = queue.shift()!;
    const isSweep = item.mode === "sweep";
    const durMs = isSweep ? 5400 : 4600;
    const card = el("div", `fc-chal-drop ${item.mode}`, host);
    card.style.setProperty("--dur", `${(durMs / 1000).toFixed(2)}s`);
    card.setAttribute("role", "status");
    card.title = "Tap to dismiss";

    el("div", "fc-chal-ribbon", card);
    el("div", "fc-chal-sheen", card);

    const body = el("div", "fc-chal-body", card);

    // Scalloped golden star medal with check draw-in + micro-confetti burst
    const medal = el("div", "fc-chal-medal", body);
    const medalFill = isSweep || item.mode === "daily" ? "#ff9f1c" : item.mode === "conquest" ? "#ff6b5b" : "#ffd166";
    const medalRim = isSweep || item.mode === "daily" ? "#ffd166" : item.mode === "conquest" ? "#ffd166" : "#fff3a6";
    medal.innerHTML = `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d="M24 2.5L28.7 6.8L35 5.4L36.8 11.5L42.8 13.7L41.1 19.9L45.5 24.5L41.1 29.1L42.8 35.3L36.8 37.5L35 43.6L28.7 42.2L24 46.5L19.3 42.2L13 43.6L11.2 37.5L5.2 35.3L6.9 29.1L2.5 24.5L6.9 19.9L5.2 13.7L11.2 11.5L13 5.4L19.3 6.8L24 2.5Z" fill="${medalFill}" stroke="${PALETTE.ink}" stroke-width="2.4" stroke-linejoin="round"/>
      <circle cx="24" cy="24.5" r="14.5" fill="${medalRim}" stroke="${PALETTE.ink}" stroke-width="1.8"/>
      <path class="fc-chal-check" d="M16.5 24.8L21.7 30L32 19.2" stroke="${PALETTE.ink}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
    // Append micro-confetti burst AFTER setting SVG so innerHTML never removes the particles!
    const burst = el("div", "fc-chal-burst", medal);
    for (const p of CONFETTI_SPECS) {
      const speck = el("i", p.dot ? "dot" : "", burst);
      speck.style.setProperty("--dx", `${p.dx}px`);
      speck.style.setProperty("--dy", `${p.dy}px`);
      speck.style.setProperty("--rot", `${p.rot}deg`);
      speck.style.setProperty("--c", p.color);
    }

    const copy = el("div", "fc-chal-copy", body);
    const kicker = el("div", "fc-chal-kicker", copy);
    kicker.textContent =
      item.mode === "sweep"
        ? "DAILY SWEEP · ALL 4 CLEARED"
        : item.mode === "daily"
          ? "TODAY'S FLAG · DAILY COMPLETE"
          : `${challengeModeLabel(item.mode).toUpperCase()} · DAILY COMPLETE`;
    el("div", "fc-chal-title", copy).textContent = item.title;
    el("div", "fc-chal-desc", copy).textContent = item.description;

    // Delicious reward shelf
    const reward = el("div", "fc-chal-reward", card);
    const pts = el("span", "fc-chal-pts", reward);
    pts.textContent =
      item.points > 0
        ? item.mastery > 0
          ? `+${item.points} PTS · +${item.mastery} MASTERY`
          : `+${item.points} PTS`
        : "CHALLENGE COMPLETED";

    const unlock = el("span", "fc-chal-unlock", reward);
    if (item.unlockedCosmetic) {
      unlock.innerHTML = `<svg viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M9 1L11.1 6.3L16.8 6.8L12.4 10.5L13.8 16.1L9 13L4.2 16.1L5.6 10.5L1.2 6.8L6.9 6.3L9 1Z" fill="#ffd166" stroke="${PALETTE.ink}" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
      const label = el("span", "", unlock);
      label.textContent = `NEW ${KIND_LABEL[item.unlockedCosmetic.kind].toUpperCase()}: ${item.unlockedCosmetic.name}`;
    } else {
      const label = el("span", "", unlock);
      label.textContent = item.badgeText ?? (isSweep ? "SWEEP BONUS PAID" : "BONUS REWARD PAID");
    }

    const rail = el("div", "fc-chal-rail", card);
    el("u", "", rail);

    card.addEventListener("pointerdown", (e) => e.stopPropagation());
    card.addEventListener("click", (e) => {
      e.stopPropagation();
      dismissCurrent();
    });

    active = card;
    hideTimer = window.setTimeout(dismissCurrent, durMs);
  }

  return {
    notify(item) {
      queue.push(item);
      pump();
    },
    clear() {
      queue.length = 0;
      window.clearTimeout(hideTimer);
      window.clearTimeout(nextTimer);
      if (active) {
        active.remove();
        active = null;
      }
    },
  };
}

/**
 * Opens the Daily Challenges modal card showing today's 2 Capture-the-Flag + 2 Conquest Control
 * challenges, live progress, unique rewards, one-tap cosmetic equip, and quick-play buttons.
 */
export function openDailyChallenges(root: HTMLElement, s: DailyChallengesPanelSetup): void {
  ensureStyle();
  const c = el("div", "fc-card fc-dchal", root);
  c.addEventListener("pointerdown", (e) => e.stopPropagation());
  const box = el("div", "box", c);

  let look = { ...s.look };

  function render(): void {
    box.replaceChildren();
    const snap = challengeStatusFor(s.progress, new Date());

    const head = el("div", "dhead", box);
    el("h1", "sm", head).textContent = "DAILY CHALLENGES";
    el("div", "dmeta", head).textContent = `${snap.completedCount} / ${snap.totalCount} Completed · Resets in ${timeUntilDailyReset()}`;

    const scroll = el("div", "dscroll", box);

    for (const mode of ["capture", "conquest"] as const) {
      const sec = el("div", "dsec", scroll);
      const secHd = el("div", "dsec-hd", sec);
      const titleWrap = el("div", "dsec-title", secHd);
      const bar = el("span", "dsec-bar", titleWrap);
      bar.style.background = mode === "capture" ? "#46b4e8" : "#ff6b5b";
      el("span", "", titleWrap).textContent = challengeModeLabel(mode);

      if (s.onPlayMode) {
        const playBtn = navigable(el("div", `dsec-play ${mode}`, secHd));
        playBtn.textContent = mode === "capture" ? "PLAY CAPTURE" : "PLAY CONQUEST";
        playBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          s.tap();
          c.remove();
          s.onPlayMode!(mode);
        });
      }

      const grid = el("div", "dgrid", sec);
      for (const entry of snap.items.filter((x) => x.challenge.mode === mode)) {
        const ch = entry.challenge;
        const tile = el("div", `dtile ${mode}${entry.done ? " done" : ""}`, grid);
        const topRow = el("div", "dtile-top", tile);
        el("b", "", topRow).textContent = ch.title;
        el("span", "dcount", topRow).textContent = entry.done ? "✓ DONE" : `${entry.have} / ${ch.target}`;
        el("div", "ddesc", tile).textContent = ch.description;

        const pbar = el("div", "dbar", tile);
        const pct = Math.min(100, Math.round((entry.have / Math.max(1, ch.target)) * 100));
        el("u", "", pbar).style.width = `${pct}%`;

        const rew = el("div", "drew", tile);
        const item = cosmetic(ch.reward.cosmeticId);
        const ptsTotal = entry.cosmeticOwned && !entry.done ? ch.reward.points + ch.reward.ownedBonusPoints : ch.reward.points;
        const rewText = el("span", "", rew);
        if (item) {
          rewText.textContent =
            entry.cosmeticOwned && !entry.done
              ? `+${ptsTotal} pts · +${ch.reward.mastery} mastery (${item.name} owned)`
              : `${item.name} (${KIND_LABEL[item.kind]}) · +${ch.reward.points} pts`;
        } else {
          rewText.textContent = `+${ptsTotal} pts · +${ch.reward.mastery} mastery`;
        }

        if (item && entry.cosmeticOwned) {
          const wearing = look[item.kind] === item.id;
          const equip = navigable(el("div", `drew-equip${wearing ? " on" : ""}`, rew));
          equip.textContent = wearing ? "WEARING" : "EQUIP";
          if (!wearing) {
            equip.addEventListener("click", (e) => {
              e.stopPropagation();
              s.tap();
              look = { ...look, [item.kind]: item.id };
              s.wear(item.kind, item.id);
              render();
            });
          }
        }
      }
    }

    // Daily Sweep Grand Bonus row
    const sweep = el("div", `dsweep${snap.sweepDone ? " done" : ""}`, scroll);
    const sweepInfo = el("div", "dsweep-info", sweep);
    const sweepCos = cosmetic(snap.sweepCosmeticId);
    el("b", "", sweepInfo).textContent = snap.sweepDone ? "✓ DAILY SWEEP COMPLETE" : "DAILY SWEEP GRAND BONUS";
    el("span", "", sweepInfo).textContent = sweepCos
      ? snap.sweepCosmeticOwned && !snap.sweepDone
        ? `Clear all 4 today for +${snap.sweepPoints + snap.sweepOwnedBonusPoints} pts · +${snap.sweepMastery} mastery (${sweepCos.name} owned)`
        : `Clear all 4 today to unlock ${sweepCos.name} (${KIND_LABEL[sweepCos.kind]}) + ${snap.sweepPoints} pts`
      : `Clear all 4 today for +${snap.sweepPoints} pts`;

    const rightSweep = el("div", "dpips", sweep);
    for (let i = 0; i < snap.totalCount; i++) {
      el("i", i < snap.completedCount ? "on" : "", rightSweep);
    }
    if (sweepCos && snap.sweepCosmeticOwned) {
      const wearing = look[sweepCos.kind] === sweepCos.id;
      const equip = navigable(el("div", `drew-equip${wearing ? " on" : ""}`, sweep));
      equip.textContent = wearing ? "WEARING" : "EQUIP";
      if (!wearing) {
        equip.addEventListener("click", (e) => {
          e.stopPropagation();
          s.tap();
          look = { ...look, [sweepCos.kind]: sweepCos.id };
          s.wear(sweepCos.kind, sweepCos.id);
          render();
        });
      }
    }

    const foot = el("div", "dfoot", box);
    const back = navigable(el("div", "go", foot), { back: true });
    back.textContent = "BACK";
    back.addEventListener("click", () => {
      s.tap();
      c.remove();
      s.close();
    });
  }

  render();
}
