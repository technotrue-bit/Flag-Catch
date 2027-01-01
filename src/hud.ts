/**
 * Everything drawn over the 3D view: the title screen, score bar, timer,
 * which land you are in, minimap, thumb buttons, the stick ring, call outs,
 * the pick your animal screen, the 3, 2, 1, GO! countdown, the pause menu,
 * Settings, How to play and the results card.
 * Big, soft and tucked into the corners so the middle stays clear.
 */
import { SIDE_WORDS, laserWords, lightUp, outWord, stillThere, threat } from "./dogfight";
import { ANIMALS, ANIMAL_IDS, type AnimalDef, STYLE_NAMES, canBoost, isHeli, isMedicAnimal } from "./animals";
import { GAME_NAME } from "./brand";
import { type Controls, type Device, keyBinds, padBinds } from "./input";
import { ACTIONS, ACTION_NAMES, type Action, DEFAULT_KEYS, DEFAULT_PAD, keyLabel, padLabel, rebind } from "./binds";
import { FLAG_FREE, ME_GLOW, PALETTE, TEAMS } from "./palette";
import { music, sfx } from "./audio";
import { MAP_ZOOMS, type Settings, TEXT_SCALE, onSettings, setSetting, settings } from "./settings";
import { createMenuNav, navigable } from "./nav";
import { cue } from "./cues";
import { CONQUEST_TARGET, type Difficulty, HOARD_TARGET, ITEMS, type ItemKind, type Match, type Mode, type Player, type QuickChatKind, setSpawnTarget, tune, turretLocked, coverCallFor, coverOf, coveredBy, evading, grenadesLeft } from "./sim";
import { flies } from "./animals";
import { FLEET, isCarrier, shipAt, shipHearts } from "./carrier";
import { LIFT, lifted, liftable, underCloak } from "./lift";
import { RAIN_TIME, STEALTH, cloaked, laserBeaten } from "./stealth";
import { MOTO, dualWielding, isMoto } from "./moto";
import { SLED, hunched, isSled } from "./sled";
import { COP, camouflaged, held, inSlipstream, isPatrol, spinning, streaming } from "./patrol";
import { RIG } from "./bigrig";
import { type Award, type ChallengeCompletion, type Progress, UNLOCKS, costOf, nextUnlock } from "./progress";
import { DAILY_BONUS } from "./daily";
import { createChallengeNotifier } from "./challenges-ui";
import { CELEBRATIONS } from "./celebrate";
import { allowedAnimals, allowedOn, allowedPick, whoPlays } from "./lineup";
import { BASE_Z, MAPS, type MapDef, presetFor, WORLD_HALF_X, WORLD_HALF_Z, currentMap, currentWorld, groundHeight, isWater, landOf, onBridge, outposts, roadStrength, setMap, setWorld } from "./terrain";
import { WORLDS, type WorldDef, worldById, worldsForMode } from "./worlds";
import { brimOf, brimWide, DS_SHORT, FAR_LINE, GOAL_SHOW, isPhone, isTiny, LAND_SHOW, type Line, lineOn, middle, pickLine, type ThumbSpot, thumbsOf, TIDE_SHOW, TIDE_WAIT, type ViewBoxes, viewBoxes } from "./clearview";
import { allThumbs, type Thumb, thumbBoxes } from "./thumbs";
import { BOARD_ROW_DS, type DsLayout, boardReserve, mapSpan, readInsets, type Rect } from "./ds";
import { GlassLens } from "./lens";
import { showVibrateSetting } from "./haptics-app";
import { APP, PORTAL, UPRIGHT_NAME } from "./portal";
import { type BoardEntry, boardColumns, boardKey, formatKos } from "./board";
import { TickerQueue, type TickerNews, inkOn } from "./ticker";
import type { HitArrow, Warning } from "./underfire";
import { shortName } from "./streaks";
import { artFor, countsDown, hudArt, type HudArt, ownColor, plainArt, tintArt } from "./hudart";
import { type Diorama, paintDiorama } from "./diorama";
import { HOLIDAY_OPTIONS } from "./holiday";
import { DAYTIME_OPTIONS } from "./daytime";
import { cosmetic, MAX_LEVEL } from "./mastery";
import { RESPONSIVENESS_OPTIONS, latencyProfile } from "./latency";
import { type Box, type Goal, type Quarry, distanceText, glides, markerBand, standClear, stepsAside } from "./wayfind";
import { bestOn, pointsToGo, riderFacts } from "./rider";
import { SlideUp } from "./slideup";
import { showPortrait } from "./portraits";

/** Conquest point labels by control-flag index (0-2 are the v1.0 diagonal, 3-4 the v1.1 flanks). */
const CFLAG_LABELS = ["FLAG 1", "CENTER", "FLAG 3", "W FLANK", "E FLANK"];
const CFLAG_BADGES = ["1", "C", "3", "W", "E"];
/** Left-to-right order of the points in the Conquest strip and the respawn picker. */
const CFLAG_STRIP_ORDER = [3, 0, 1, 2, 4];

const MAP_W = 164;
/** The islands on the map cards, in pixels: the shape of the world, sharp enough for the biggest card. */
const MAP_PIC_W = typeof matchMedia === "function" && matchMedia("(min-height:561px) and (min-width:900px)").matches ? 700 : 400;
/** What only helps over the match sits on this: a quiet indigo that leaves color to the teams and the buttons. */
const QUIET = "linear-gradient(180deg,#554b88,#3e3568)";
/** What color a thumb button is (the same as in the styles) while nothing else has painted it. */
const OWN: Readonly<Record<string, string>> = { jump: "#46b4e8", special: "#f0820f", roll: "#4a9be0", loop: "#8a74d6", boost: "#ff9f1c", toss: "#27c785", sprint: "#ff9f1c", tower: "#5b6ee1", dive: "#2fb5b0", medic: "#3cbf7a" };
/** The thumb buttons that are in color all over: the attack, and any other while it wants you (or you want it). */
const LOUD = ".fc-throw,.has,.on,.down,.near,.salvo,.nuke,.shake,.tugs,.go,.fc-coverbtn";
/** The one on the loading screen, which fills it. */
const LOAD_PIC_W = 1100;
const MAP_H = Math.round((MAP_W * WORLD_HALF_X) / WORLD_HALF_Z);

const CSS = `
/* The notch margins. Framed on TrueAIGaming.com the page already keeps the frame clear of the notch,
   and iPhones can hand a frame stale margins after a turn, so a framed game uses none. */
:root{--fc-sa-top:env(safe-area-inset-top,0px);--fc-sa-right:env(safe-area-inset-right,0px);--fc-sa-bottom:env(safe-area-inset-bottom,0px);--fc-sa-left:env(safe-area-inset-left,0px)}
html.fc-framed{--fc-sa-top:0px;--fc-sa-right:0px;--fc-sa-bottom:0px;--fc-sa-left:0px}
.fc-hud{position:fixed;inset:0;pointer-events:none;font-family:"Plus Jakarta Sans",ui-rounded,"SF Pro Rounded",system-ui,sans-serif;color:${PALETTE.ink};-webkit-font-smoothing:antialiased}
.fc-hud h1,.fc-hud h2,.fc-logo,.fc-play,.fc-title .item,.fc-btn,.fc-call,.fc-count,.fc-koban b,.fc-team,.fc-timer{font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif}
.fc-hud *{box-sizing:border-box}
.fc-team.moon .ic{background-image:${hudArt("moon")}}
.fc-timer.low{color:#e8455b}
.fc-cflag.hot i{animation:fcbreath .6s ease-in-out infinite}
.fc-cflag.hz i{border-color:#ffd166!important;box-shadow:0 0 0 2px rgba(255,209,102,.85),0 0 10px rgba(255,209,102,.95);animation:fcbreath .55s ease-in-out infinite}
.fc-stryker .badge{padding:1px 6px;border-radius:4px;font-size:10px;font-weight:900;color:#fff;letter-spacing:.4px}
.fc-stryker .hp{font-variant-numeric:tabular-nums;color:#fde68a}
.fc-stryker .bar u{display:block;height:100%;border-radius:4px;transition:width .12s linear}
/* A rival flyer on your tail: the missile alert's shape in amber, and a ring round the button that shakes it off, which shakes. (By its translate: a transform would turn its words over in left-handed play.) */
.fc-btn.shake{outline:3px solid #ffd166;outline-offset:2px;animation:fcgetout .5s ease-in-out infinite alternate}
@keyframes fcgetout{20%{translate:-6px}40%{translate:6px}60%{translate:-4px}80%{translate:3px}}
.fc-still .fc-btn.shake{animation:none}
.fc-alert .tip{color:#ffd166}
.fc-alert :is(.word,.tip):empty{display:none}
.fc-alert .face{display:contents}
.fc-alert .face i{display:none;width:26px;height:26px;margin:-5px 0;border-radius:50%;background:#e8455b center 30%/150%;border:2px solid #fff3d6}
.fc-alert .face i.ready{display:block}
.fc-alert .far{min-width:30px;text-align:right}
.fc-alert .dir{display:inline-block;width:14px;height:15px;background:#ffd166;clip-path:polygon(50% 0,100% 100%,50% 72%,0 100%)}
@keyframes fcalert{50%{background:rgba(245,62,74,.98)}}
.fc-goal.done{background:#7ee36b;color:#fff}
.fc-cover.in{background:#3d8bff;color:#fff;border-color:#fff}
.fc-team,.fc-timer{transition:transform .2s}
/* One kit for everything over the match: an ink outline, a solid lip under it and a light along the top, like the score
   and the thumb buttons. What only helps is this quiet indigo; color is for the teams, the time and what you press.
   Drawn with shadows, so nothing changes size. */
.fc-hud{--kit:inset 0 2px 0 rgba(255,255,255,.22),0 0 0 2.5px ${PALETTE.ink},0 3px 0 2.5px ${PALETTE.ink}}
.fc-hud :is(.fc-pause,.fc-qbtn:not(.on),.fc-map-mag,.fc-qbar){background:${QUIET};border-color:transparent;background-origin:border-box;box-shadow:var(--kit)}
.fc-hud :is(.fc-pause,.fc-qbtn:not(.on),.fc-map-mag):hover{background:linear-gradient(180deg,#665b9e,#4a4079)}
.fc-hud :is(.fc-qbtn.on,.fc-scope .al),.fc-hud .fc-special[data-tip]::after{box-shadow:var(--kit)}
.fc-hud .fc-special[data-tip]:not(.bashready)::after{background:${QUIET}}
.fc-hud .fc-map{box-shadow:0 0 0 2.5px ${PALETTE.ink},0 3px 0 2.5px ${PALETTE.ink}}
html:not(.fc-ds) .fc-hud:not(.fc-tipping) .fc-sb.wide{opacity:1}
html:not(.fc-ds) .fc-hud .fc-sb.wide .col{background:linear-gradient(180deg,rgba(85,75,136,.9),rgba(62,53,104,.9));box-shadow:0 0 0 2px ${PALETTE.ink},0 2px 0 2px ${PALETTE.ink}}
html:not(.fc-ds) .fc-hud .fc-sb.wide::after{bottom:-10px;border-top-color:${PALETTE.ink}}
.bump{animation:fcbump .45s cubic-bezier(.3,1.8,.5,1)}
@keyframes fcbump{0%{transform:scale(1)}35%{transform:scale(1.28)}100%{transform:scale(1)}}
.fc-map-mag:hover{background:${PALETTE.ink}}
.fc-map-mag:active{transform:scale(.93)}
.fc-map-mag svg{width:14px;height:14px;flex:none;stroke:currentColor;fill:none;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.fc-tick .face.ink{color:${PALETTE.ink}}
.fc-tick .face.news::before{content:"";flex:none;width:6px;height:6px;border-radius:2px;background:currentColor;opacity:.75}
@media (prefers-reduced-motion:reduce){.fc-tick,.fc-tick .cube.roll{transition:none}}
.fc-still .fc-tick,.fc-still .fc-tick .cube.roll,.fc-still .fc-call,.fc-still .fc-way .chip{transition:none}
.fc-still .bump,.fc-still .fc-coach.pop,.fc-still .fc-results .box,.fc-still .fc-results h1,.fc-still .fc-mapview canvas,.fc-still .shake,.fc-still .fc-logo,.fc-still .fc-today.hot,.fc-still .fc-cflag.hot i,.fc-still .fc-cflag.hz i,.fc-still .fc-item.has,.fc-still .fc-streak,.fc-still .fc-combo,.fc-still .fc-alert,.fc-still .fc-threat i,.fc-still .fc-rotate .phone,.fc-still .fc-title .item.play,.fc-still .fc-title.out{animation:none!important}
.fc-still .fc-pop,.fc-still .fc-pop.hit,.fc-still .fc-pop.ko,.fc-still .fc-pop.streak,.fc-still .fc-pop.shutdown,.fc-still .fc-pop.boom{animation:fcfade 1s ease-out forwards!important}
@keyframes fcfade{0%{transform:translate(-50%,-80%);opacity:0}15%{transform:translate(-50%,-80%);opacity:1}100%{transform:translate(-50%,-80%);opacity:0}}
.fc-still .fc-feed div,.fc-still .fc-comms .line{animation-name:fcfadeonly!important}
@keyframes fcfadeonly{0%{opacity:0}6%{opacity:1}85%{opacity:1}100%{opacity:0}}
.fc-still .fc-count.show{animation:fcfadeonly .8s linear forwards!important;transform:translate(-50%,-50%)}
.fc-sb{position:absolute;display:none;gap:5px;pointer-events:none;font-weight:900;font-size:12px;line-height:1;color:${PALETTE.ink};opacity:.88;cursor:pointer}
.fc-sb.on{display:flex;pointer-events:auto}
.fc-sb.slim .col+.col{display:none}
.fc-sb .col{flex:1 1 0;min-width:0;display:flex;flex-direction:column;padding:4px 6px 5px;border-radius:9px;background:rgba(255,255,255,.45);box-shadow:inset 0 0 0 1.5px rgba(43,35,64,.07)}
.fc-sb .hd,.fc-sb .r{display:grid;grid-template-columns:minmax(0,1fr) 26px;align-items:center;column-gap:2px;height:16px;padding:0 3px}
.fc-sb.open .hd,.fc-sb.open .r{grid-template-columns:minmax(0,1fr) 26px 20px 30px 20px}
.fc-sb:not(.open) .hd span:nth-of-type(n+2),.fc-sb:not(.open) .r span:nth-of-type(n+3){display:none}
.fc-sb .hd{font-size:11px;letter-spacing:.5px;color:rgba(43,35,64,.5)}
.fc-sb .hd b{display:flex;align-items:center;gap:4px;min-width:0;padding-right:3px;overflow:hidden;white-space:nowrap;color:var(--tc)}
.fc-sb .hd b::before{content:"";flex:none;width:8px;height:8px;border-radius:2px;background:var(--tc)}
.fc-sb .hd b small{font-size:11px;color:rgba(43,35,64,.45)}
.fc-sb:not(.open)::after{content:"";position:absolute;right:50%;bottom:-7px;width:0;height:0;margin-right:-6px;border-left:6px solid transparent;border-right:6px solid transparent;border-top:6px solid rgba(30,24,48,.46)}
.fc-sb.open{opacity:.97;z-index:6;pointer-events:none}
.fc-sb.open .hd{pointer-events:auto}
.fc-tipping .fc-sb.wide:not(.open){opacity:0;pointer-events:none;transition:opacity .25s}
.fc-sb span{text-align:center;font-variant-numeric:tabular-nums}
.fc-sb .r .n{text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc-sb .r .cr{color:#f5a623;margin-right:2px}
.fc-sb .r.me{border-radius:4px;background:rgba(255,209,102,.65)}
.fc-sb .r.down{opacity:.45}
.fc-sb .r .f{color:#f0820f}
.fc-sb .r .z{opacity:.35}
.fc-sb.wide{opacity:.92;color:#fff}
.fc-sb.wide .col{background:rgba(30,24,48,.46);box-shadow:none}
.fc-sb.wide .hd,.fc-sb.wide .hd b small{color:rgba(255,255,255,.7)}
.fc-sb.wide .hd b{color:var(--tl)}
.fc-sb.wide .r.me{background:rgba(255,209,102,.88);color:${PALETTE.ink}}
.fc-sb.wide .r .f{color:#ffd166}
.fc-sb.wide .r.me .f{color:#d9640a}
.fc-btn{position:absolute;pointer-events:auto;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;color:#fff;letter-spacing:.4px;white-space:nowrap;user-select:none;-webkit-user-select:none;touch-action:none;flex-direction:column;isolation:isolate;line-height:1;-webkit-text-stroke:4px ${PALETTE.ink};paint-order:stroke fill;--gloss:inset 0 4px 0 rgba(255,255,255,.4),inset 0 -7px 0 rgba(43,35,64,.2);box-shadow:var(--gloss),0 5px 0 ${PALETTE.ink};border:3px solid ${PALETTE.ink}}
/* The attack is the loudest: the rest have a finer outline and a lower lip. */
html:not(.fc-ds) .fc-pad .fc-btn:not(.fc-throw,.fc-sprint,.fc-toss,.fc-coverbtn,.salvo){border-width:2.5px;-webkit-text-stroke-width:3.5px;--gloss:inset 0 3px 0 rgba(255,255,255,.3),inset 0 -5px 0 rgba(43,35,64,.16)}
html:not(.fc-ds) .fc-pad .fc-btn:not(.fc-throw,.fc-sprint,.fc-toss,.fc-coverbtn,.salvo,.has,.on,.down){box-shadow:var(--gloss),0 3px 0 ${PALETTE.ink}}
/* The picture fills the middle and the words sit on the rim under it. While it counts down, the number takes over. */
.fc-pad .fc-btn{justify-content:flex-end;padding:0 0 5px}
.fc-pad .fc-btn::before{content:"";position:absolute;z-index:-1;left:50%;top:41%;width:62%;height:62%;transform:translate(-50%,-50%);background:var(--art) center/contain no-repeat;pointer-events:none}
.fc-pad .fc-btn small{font-size:.72em;letter-spacing:.3px;line-height:1}
.fc-pad .fc-btn:not(.cd)>b,.fc-pad .fc-medic>b{display:none}
.fc-pad .fc-btn.cd{justify-content:center;padding:0;font-size:24px}
.fc-pad .fc-btn.cd small,.fc-pad .fc-btn.cd b+span{font-size:10px}
.fc-pad .fc-btn.fc-medic.cd b+span{font-size:24px}
.fc-pad .fc-btn.cd b{font-size:24px;line-height:1}
.fc-pad .fc-btn.cd::before{top:50%;opacity:.3}
.fc-btn.down{transform:translateY(3px);box-shadow:var(--gloss),0 2px 0 ${PALETTE.ink}}
.fc-throw{width:104px;height:104px;right:max(18px,calc(var(--fc-sa-right) + 10px));bottom:max(20px,var(--fc-sa-bottom));background:#ff6b5b;font-size:14px}
.fc-special{width:82px;height:82px;right:max(134px,calc(var(--fc-sa-right) + 126px));bottom:max(114px,calc(var(--fc-sa-bottom) + 104px));background:#f0820f;font-size:12px;flex-direction:column;line-height:1.05;display:none}
.fc-jump{width:76px;height:76px;right:max(138px,calc(var(--fc-sa-right) + 130px));bottom:max(24px,var(--fc-sa-bottom));background:#46b4e8;font-size:14px}
.fc-tower{width:64px;height:64px;right:max(226px,calc(var(--fc-sa-right) + 216px));bottom:max(188px,calc(var(--fc-sa-bottom) + 178px));background:#5b6ee1;font-size:11px;flex-direction:column;line-height:1.05;display:none}
.fc-dive{width:64px;height:64px;right:max(226px,calc(var(--fc-sa-right) + 216px));bottom:max(116px,calc(var(--fc-sa-bottom) + 106px));background:#2fb5b0;font-size:13px;display:none}
.fc-item{width:64px;height:64px;right:max(38px,calc(var(--fc-sa-right) + 28px));bottom:max(138px,calc(var(--fc-sa-bottom) + 128px));background:rgba(43,35,64,.42);font-size:11px;text-align:center}
.fc-item.has{background:linear-gradient(135deg,#ff6b9a,#ffb347);opacity:1;animation:fcglow 1.2s ease-in-out infinite}
@keyframes fcglow{50%{box-shadow:var(--gloss),0 5px 0 ${PALETTE.ink},0 0 18px 4px rgba(255,209,102,.9)}}
.fc-medic{width:64px;height:64px;right:max(226px,calc(var(--fc-sa-right) + 216px));bottom:max(32px,calc(var(--fc-sa-bottom) + 22px));background:#3cbf7a;font-size:11px;text-align:center;line-height:1.05;flex-direction:column;display:none}
.fc-medic b{font-size:20px;line-height:1}
/* Flyers' escapes sit right over FIRE, under the right thumb: ROLL, and LOOP above it. The Axolotl's bomb moves up
   over Item to make room. */
.fc-roll,.fc-loop{width:62px;height:62px;right:max(142px,calc(var(--fc-sa-right) + 132px));font-size:12px;flex-direction:column;line-height:1;display:none}
.fc-roll b,.fc-loop b{font-size:19px;line-height:.95}
.fc-coverbtn{width:70px;height:70px;right:max(222px,calc(var(--fc-sa-right) + 212px));bottom:max(28px,calc(var(--fc-sa-bottom) + 18px));background:#3d8bff;font-size:12px;flex-direction:column;line-height:1;display:none;animation:fccover 1.1s ease-in-out infinite alternate}
.fc-coverbtn.up{bottom:max(188px,calc(var(--fc-sa-bottom) + 178px))}
.fc-coverbtn b{font-size:18px;line-height:1}
.fc-coverbtn.go{animation:none;background:#1d5fc4}
@keyframes fccover{from{box-shadow:var(--gloss),0 5px 0 ${PALETTE.ink},0 0 0 0 rgba(61,139,255,.7)}to{box-shadow:var(--gloss),0 5px 0 ${PALETTE.ink},0 0 0 9px rgba(61,139,255,0)}}
.fc-big .fc-coverbtn{width:76px;height:76px;right:max(248px,calc(var(--fc-sa-right) + 238px));bottom:max(30px,calc(var(--fc-sa-bottom) + 20px))}
.fc-big .fc-coverbtn.up{bottom:max(196px,calc(var(--fc-sa-bottom) + 186px))}
.fc-ds .fc-coverbtn,.fc-ds .fc-big .fc-coverbtn,.fc-ds .fc-coverbtn.up{width:54px;height:54px;right:20px;bottom:176px;top:auto;font-size:10px;background:rgba(61,139,255,.6)}
.fc-ds .fc-coverbtn b{font-size:14px}
.fc-roll{bottom:max(120px,calc(var(--fc-sa-bottom) + 110px));background:#4a9be0}
.fc-loop{bottom:max(192px,calc(var(--fc-sa-bottom) + 182px));background:#8a74d6}
.fc-pad.air .fc-roll,.fc-pad.air .fc-loop{display:flex}
/* The Big Rig Duck's HORN: LOOP's button, down in the medic's slot by JUMP (it's never a medic), so TOSS and BURST keep
   theirs. Upright it keeps LOOP's own spot, and moves up under the board while a flag's TOSS needs the room. */
.fc-pad.rig .fc-loop{display:flex}
html:not(.fc-ds) .fc-pad.rig .fc-loop{width:64px;height:64px;right:max(226px,calc(var(--fc-sa-right) + 216px));bottom:max(32px,calc(var(--fc-sa-bottom) + 22px))}
html:not(.fc-ds) .fc-big .fc-pad.rig .fc-loop{width:74px;height:74px;right:max(248px,calc(var(--fc-sa-right) + 238px));bottom:max(30px,calc(var(--fc-sa-bottom) + 20px))}
.fc-ds .fc-hud .fc-pad.rig.flag .fc-loop{width:50px;height:50px;left:10px;right:auto;top:var(--under);bottom:auto}
.fc-grab.near,.fc-throw.near{animation:fcglow 1s ease-in-out infinite}
/* Riding in a Stealth Eagle's talons, only the button that lets go works. */
.fc-pad.riding .fc-btn:not(.fc-jump){opacity:0!important;scale:.5;pointer-events:none}
.fc-pad.air .fc-dive{right:max(48px,calc(var(--fc-sa-right) + 38px));bottom:max(204px,calc(var(--fc-sa-bottom) + 194px));width:60px;height:60px}
html:not(.fc-ds) .fc-pad.air .fc-special:not(.cd){font-size:11px}
/* A flyer's special sits left of ROLL, between TOWER and the bottom row: in its usual spot ROLL would cover it. */
html:not(.fc-ds) .fc-pad.air .fc-special{width:66px;height:66px;right:max(225px,calc(var(--fc-sa-right) + 215px));bottom:max(110px,calc(var(--fc-sa-bottom) + 100px))}
html:not(.fc-ds) .fc-big .fc-pad.air .fc-special{width:72px;height:72px;right:max(249px,calc(var(--fc-sa-right) + 239px));bottom:max(112px,calc(var(--fc-sa-bottom) + 102px))}
.fc-big .fc-roll,.fc-big .fc-loop{width:72px;height:72px;right:max(152px,calc(var(--fc-sa-right) + 142px))}
.fc-big .fc-roll{bottom:max(130px,calc(var(--fc-sa-bottom) + 120px))}
.fc-big .fc-loop{bottom:max(212px,calc(var(--fc-sa-bottom) + 202px))}
/* Big Buttons on a short screen: ROLL and LOOP sit closer, so LOOP stays under the score, the map and its zoom. */
@media (max-height:380px){html:not(.fc-ds) .fc-big .fc-roll{bottom:max(124px,calc(var(--fc-sa-bottom) + 114px))}html:not(.fc-ds) .fc-big .fc-loop{bottom:max(200px,calc(var(--fc-sa-bottom) + 190px))}}
@media (max-height:340px){html:not(.fc-ds) .fc-big .fc-loop{width:62px;height:62px}}
.fc-big .fc-pad.air .fc-dive{right:max(44px,calc(var(--fc-sa-right) + 34px));bottom:max(228px,calc(var(--fc-sa-bottom) + 218px));width:66px;height:66px}
.fc-ds .fc-roll,.fc-ds .fc-loop,.fc-ds .fc-big .fc-roll,.fc-ds .fc-big .fc-loop{width:48px;height:48px;right:180px;font-size:11px}
.fc-ds .fc-roll,.fc-ds .fc-big .fc-roll{bottom:14px}
.fc-ds .fc-loop,.fc-ds .fc-big .fc-loop{bottom:68px}
/* Planes' BOOST: hold it. It sits left of FIRE on the same row, for the right thumb; its fill is the meter, filling up
   from the bottom as it recharges and draining as you hold it. (The Axolotl, which can't boost, keeps this spot for
   its medic flag.) */
.fc-boost{width:70px;height:70px;right:max(222px,calc(var(--fc-sa-right) + 212px));bottom:max(28px,calc(var(--fc-sa-bottom) + 18px));font-size:12px;display:none;--fill:100%;background:linear-gradient(to top,#ff9f1c var(--fill),#8fa3b8 var(--fill))}
.fc-boost b{font-size:19px;line-height:.95}
.fc-boost.on{background:linear-gradient(to top,#ffd166 var(--fill),#8fa3b8 var(--fill));box-shadow:var(--gloss),0 2px 0 ${PALETTE.ink},0 0 16px 4px rgba(255,170,60,.85)}
.fc-boost.dry{opacity:.7}
.fc-pad.plane .fc-boost{display:flex}
.fc-big .fc-boost{width:76px;height:76px;right:max(248px,calc(var(--fc-sa-right) + 238px));bottom:max(30px,calc(var(--fc-sa-bottom) + 20px))}
/* DS mode: in the right hand column, straight over FIRE (the map's zoom chip sits by ROLL). */
.fc-ds .fc-boost{width:54px;height:54px;right:20px;bottom:176px;font-size:10px}
.fc-ds .fc-big .fc-boost{width:56px;height:56px;right:19px;bottom:179px}
.fc-ds .fc-boost b{font-size:14px}
.fc-btn.fly{flex-direction:column;line-height:1;text-align:center}
.fc-btn.fly small{font-size:.62em;letter-spacing:.5px;opacity:.9}
.fc-btn.fly b{font-size:1.35em}
.fc-hearts i{position:relative;font-style:normal;color:#ff4b5f;transition:transform .15s}
.fc-hearts i.half{color:#8d86a6}
.fc-hearts i.half::after{content:"\\2665";position:absolute;left:0;top:0;width:52%;overflow:hidden;color:#e8455b}
.fc-hearts i.gone{color:#8d86a6;transform:scale(.82)}
.fc-myship.on{display:flex}
.fc-myship u{display:block;position:relative;width:56px;height:8px;border-radius:5px;background:rgba(255,255,255,.24);overflow:hidden;text-decoration:none}
.fc-myship u b{position:absolute;inset:0 auto 0 0;background:#7ee36b;border-radius:5px;transition:width .2s}
.fc-myship.low u b{background:#ff4b5f}
.fc-myship.hit{background:rgba(218,38,56,.94);animation:fcalert .35s ease-in-out 4}
.fc-menu .fc-myship{display:none!important}
.fc-revbar u{display:block;height:100%;background:#3cbf7a;width:0%}
/* On a small phone the zone's bar stands left of the thumb buttons, and over the steering hint. */
.fc-spawnbar.on{display:flex}
.fc-spawnbar small{font-size:11px;font-weight:800;letter-spacing:.7px;opacity:.8}
.fc-spawnbar .row{display:flex;flex-wrap:wrap;justify-content:center;gap:5px}
.fc-spawnbar button{appearance:none;border:2px solid rgba(255,255,255,.35);border-radius:8px;padding:5px 10px;background:rgba(255,255,255,.12);color:#fff;font:inherit;font-size:11px;font-weight:900;letter-spacing:.4px;cursor:pointer;white-space:nowrap}
.fc-spawnbar button.on{background:${TEAMS[0].color};border-color:#ffd166;box-shadow:0 0 0 1px #ffd166}
.fc-spawnbar button:disabled{opacity:.32;cursor:not-allowed}
@keyframes fcflame{50%{transform:scale(1.07) rotate(-2deg)}}
/* Center Hit-Marker X & Directional Incoming Damage Arcs */
.fc-hitmark{position:absolute;left:50%;top:50%;width:44px;height:44px;margin:-22px 0 0 -22px;pointer-events:none;opacity:0;z-index:8;transform:scale(.72);filter:drop-shadow(0 1px 2px rgba(20,16,32,.85))}
.fc-hitmark.show{animation:fchm .2s cubic-bezier(.16,1,.3,1) forwards}
.fc-hitmark.ko{width:62px;height:62px;margin:-31px 0 0 -31px;animation:fchm .36s cubic-bezier(.16,1,.3,1) forwards;filter:drop-shadow(0 0 10px rgba(255,90,95,.95))}
@keyframes fchm{0%{opacity:1;transform:scale(1.22)}35%{opacity:1;transform:scale(.96)}100%{opacity:0;transform:scale(.82)}}
.fc-dmglayer{position:absolute;left:50%;top:50%;width:188px;height:188px;margin:-94px 0 0 -94px;pointer-events:none;z-index:7}
.fc-dmgdir{position:absolute;inset:0;pointer-events:none;animation:fcdmg .68s ease-out forwards}
.fc-dmgdir::before{content:"";position:absolute;left:50%;top:0;width:54px;height:14px;margin-left:-27px;border-radius:999px;background:linear-gradient(180deg,#ff3b5c,rgba(255,130,67,.9) 65%,transparent);box-shadow:0 0 14px rgba(255,59,92,.85)}
@keyframes fcdmg{0%{opacity:.95;transform:rotate(var(--ang,0rad)) scale(1.06)}100%{opacity:0;transform:rotate(var(--ang,0rad)) scale(.96)}}
/* Escalating Live Combo Chain Counter */
.fc-combo.pop{animation:fccombopop .22s cubic-bezier(.22,1.4,.36,1)}
@keyframes fccombopop{0%{transform:scale(1.18)}100%{transform:scale(1)}}
/* Contextual Flag Carrier Buttons (visible only while carrying an enemy flag) */
.fc-toss,.fc-sprint{width:64px;height:64px;font-size:11px;flex-direction:column;line-height:1.05;display:none}
.fc-toss b,.fc-sprint b{font-size:17px;line-height:.95}
.fc-toss{right:max(136px,calc(var(--fc-sa-right) + 126px));bottom:max(204px,calc(var(--fc-sa-bottom) + 194px));background:linear-gradient(135deg,#27c785,#149e6b)}
/* A flyer's LOOP and UP sit where TOSS goes, so theirs stands above the special button. */
html:not(.fc-ds) .fc-pad.air .fc-toss{right:max(227px,calc(var(--fc-sa-right) + 217px));bottom:max(190px,calc(var(--fc-sa-bottom) + 180px))}
html:not(.fc-ds) .fc-big .fc-pad.air .fc-toss{right:max(248px,calc(var(--fc-sa-right) + 238px));bottom:max(212px,calc(var(--fc-sa-bottom) + 202px))}
.fc-sprint{right:max(46px,calc(var(--fc-sa-right) + 36px));bottom:max(204px,calc(var(--fc-sa-bottom) + 194px));background:linear-gradient(135deg,#ff9f1c,#ff6b5b)}
.fc-sprint.on{box-shadow:var(--gloss),0 5px 0 ${PALETTE.ink},0 0 18px 3px rgba(255,209,102,.95)}
.fc-feed i{font-style:normal;margin:0 5px;color:#ffd166}
.fc-feed em{font-style:normal;margin-left:6px;padding:0 6px;border-radius:999px;background:#ff9f1c;color:#fff}
@keyframes fcfeed{0%{opacity:0;transform:translateX(-14px)}6%{opacity:1;transform:none}85%{opacity:1}100%{opacity:0}}
.fc-comms .line b{font-weight:800}
.fc-comms .line .sep{opacity:.5;margin:0 5px}
@keyframes fccomms{0%{opacity:0;transform:translateY(6px)}6%{opacity:1;transform:none}86%{opacity:1}100%{opacity:0}}
.fc-qwrap{position:relative;display:flex;align-items:center;gap:6px}
.fc-qbtn{appearance:none;height:40px;min-width:44px;padding:0 12px;border-radius:12px;background:rgba(43,35,64,.86);border:0;color:#fff;font:inherit;font-size:12px;font-weight:800;letter-spacing:.4px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap;flex-shrink:0;transition:transform .14s,background .14s}
.fc-qbtn.ping::before{content:"";flex:none;width:20px;height:20px;margin-left:-4px;background:${hudArt("ping")} center/contain no-repeat}
.fc-qbtn:hover{background:${PALETTE.ink}}
.fc-qbtn.on{background:#ffd166;color:${PALETTE.ink}}
.fc-qbtn:focus-visible,.fc-qbar button:focus-visible{outline:2px solid #ffd166;outline-offset:2px}
.fc-qbar{display:none;align-items:center;gap:4px;padding:4px;border-radius:12px;background:rgba(22,24,38,.86);border:1px solid rgba(255,255,255,.16);box-shadow:0 4px 12px rgba(16,14,28,.28)}
.fc-qbar.on{display:flex}
.fc-qbar button{appearance:none;min-height:32px;padding:5px 10px;border:1px solid rgba(255,255,255,.16);border-radius:8px;background:rgba(255,255,255,.1);color:#fff;font:inherit;font-size:11px;font-weight:800;letter-spacing:.25px;cursor:pointer;white-space:nowrap;flex-shrink:0;transition:background .12s,transform .12s}
.fc-qbar button:hover{background:rgba(255,255,255,.22)}
.fc-qbar button:active{transform:translateY(1px)}
.fc-qbar button small{opacity:.65;margin-right:4px;font-variant-numeric:tabular-nums}
.fc-koban{display:none!important}
.fc-stick{position:absolute;width:128px;height:128px;margin:-64px 0 0 -64px;border-radius:50%;border:4px solid #fff;background:rgba(43,35,64,.22);box-shadow:0 0 0 3px ${PALETTE.ink},inset 0 0 0 3px rgba(43,35,64,.5);display:none}
.fc-knob{position:absolute;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:#fffaf0;box-shadow:inset 0 0 0 3px ${PALETTE.ink},inset 0 -8px 0 3px rgba(43,35,64,.16),0 4px 0 ${PALETTE.ink};display:none}
.fc-coach.pop{animation:fcin .35s cubic-bezier(.3,1.5,.5,1)}
.fc-coach.praise{color:#a9f59a}
.fc-menu .fc-coach{display:none!important}
.fc-threat{position:absolute;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;pointer-events:none;z-index:2;display:none}
.fc-threat i{position:absolute;inset:0;background:#ff4f5e;clip-path:polygon(100% 50%,15% 8%,32% 50%,15% 92%);filter:drop-shadow(0 0 3px rgba(0,0,0,.5));animation:fc-threat .35s ease-in-out infinite alternate}
@keyframes fc-threat{from{transform:scale(.85)}to{transform:scale(1.1)}}
.fc-menu .fc-threat,.fc-hold .fc-threat{display:none!important}
.fc-scope{position:absolute;left:0;top:0;pointer-events:none;display:none;overflow:hidden}
.fc-scope .m{position:absolute;inset:0}
.fc-scope svg{position:absolute;overflow:visible}
.fc-scope .halo{stroke:rgba(255,255,255,.42);fill:none}
.fc-scope .post{stroke:#0d1014;stroke-width:3.4;fill:none}
.fc-scope .hair{stroke:#0d1014;stroke-width:.75;fill:none}
.fc-scope .mil{fill:#0d1014}
.fc-scope .c{fill:none;stroke:rgba(255,255,255,.9);stroke-width:1.1;stroke-dasharray:3 2.2}
.fc-scope.steady .c{stroke:#8dffa6;stroke-dasharray:none}
.fc-scope.on .c{stroke:#ff4f5e;stroke-width:1.8;stroke-dasharray:none}
.fc-scope .d{fill:#ff4f5e}
.fc-scope .rg,.fc-scope .tl{position:absolute;color:#f4fff0;font-weight:900;font-size:12px;letter-spacing:1px;white-space:nowrap;text-shadow:0 1px 2px #000,0 0 4px rgba(0,0,0,.8)}
.fc-scope .tl{transform:translateY(-100%)}
.fc-scope .tu{position:absolute;transform:translate(-50%,-50%);padding:3px 9px;border-radius:7px;background:#e8455b;color:#fff;font-weight:900;font-size:12px;letter-spacing:1px;white-space:nowrap;display:none;animation:fc-tupulse .35s ease-in-out infinite alternate}
@keyframes fc-tupulse{from{transform:translate(-50%,-50%) scale(1)}to{transform:translate(-50%,-50%) scale(1.08)}}
.fc-scope .t{position:absolute;transform:translate(-50%,-50%);padding:3px 9px;border-radius:7px;background:rgba(43,35,64,.82);color:#fff;font-weight:900;font-size:13px;letter-spacing:1px;white-space:nowrap}
.fc-scope.on .t{background:#e8455b}
.fc-scope .hits g{display:none}
.fc-scope .hits path{fill:#ff3b4e;stroke:rgba(20,6,10,.75);stroke-width:1.2;stroke-linejoin:round}
.fc-scope .hits .fighter path{fill:#ffb020}
.fc-scope .sp{position:absolute;left:0;top:0;width:0;height:0;display:none}
.fc-scope .sp::before{content:"";position:absolute;left:-8px;top:-19px;width:16px;height:12px;background:#ff4f5e;clip-path:polygon(0 0,50% 42%,100% 0,50% 100%);filter:drop-shadow(0 0 2px #000)}
.fc-scope .sp.off::before{top:-15px;opacity:.85}
.fc-scope .al{position:absolute;transform:translate(-50%,-50%);display:none;text-align:center;white-space:nowrap;font-weight:900;letter-spacing:1px;color:#fff;font-size:16px;padding:5px 13px 6px;border-radius:10px;background:rgba(196,28,48,.92);box-shadow:0 2px 8px rgba(0,0,0,.45)}
.fc-scope .al small{display:block;font-size:11.5px;letter-spacing:.7px;color:#ffe3a8;margin-top:1px}
.fc-scope .al small:empty{display:none}
.fc-special.gren small.fc-gpips{font-size:10px;letter-spacing:1px;margin-top:2px;order:2}
/* The Mech Frog's SHIELD: its hits left as pips, and over the thumb while it's up, how to bash (or how long till you can). */
.fc-special.guard .fc-gpips{font-size:11px;letter-spacing:2px;margin-top:1px}
.fc-special[data-tip]::after{content:attr(data-tip);position:absolute;left:50%;bottom:calc(100% + 8px);transform:translateX(-50%);padding:4px 9px;border-radius:9px;background:rgba(43,35,64,.86);color:#fff;font-size:13px;letter-spacing:.6px;white-space:nowrap;-webkit-text-stroke:0;pointer-events:none}
.fc-special[data-tip].bashready::after{background:#3f7fe0;animation:fc-tipup .5s ease-in-out infinite alternate}
@keyframes fc-tipup{to{transform:translate(-50%,-5px)}}
.fc-special.gren.down{animation:fc-gcharge .28s ease-out forwards}
@keyframes fc-gcharge{from{box-shadow:0 0 0 0 rgba(255,209,102,0)}to{box-shadow:0 0 0 5px rgba(255,209,102,.95),0 0 18px 4px rgba(255,159,28,.75)}}
.fc-special.salvo{background:#ff2d55!important;animation:fc-salvo .32s ease-in-out infinite alternate}
.fc-jump.nuke{animation:fc-salvo .32s ease-in-out infinite alternate}
@keyframes fc-salvo{from{box-shadow:var(--gloss),0 5px 0 ${PALETTE.ink},0 0 0 0 rgba(255,45,85,0)}to{box-shadow:var(--gloss),0 5px 0 ${PALETTE.ink},0 0 16px 6px rgba(255,79,94,.85)}}
.fc-menu .fc-scope,.fc-hold .fc-scope{display:none!important}
.fc-lock{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2;display:none}
.fc-lock .box{position:absolute;left:calc(var(--s) * -1);top:calc(var(--s) * -1);width:calc(var(--s) * 2);height:calc(var(--s) * 2);box-sizing:border-box;border:3px solid #ffd166;border-radius:6px;clip-path:polygon(0 0,32% 0,32% 8%,8% 8%,8% 32%,0 32%,0 68%,8% 68%,8% 92%,32% 92%,32% 100%,68% 100%,68% 92%,92% 92%,92% 68%,100% 68%,100% 32%,92% 32%,92% 8%,68% 8%,68% 0,100% 0,100% 100%,0 100%);filter:drop-shadow(0 0 2px rgba(0,0,0,.6))}
.fc-lock .tag{position:absolute;left:0;top:calc(var(--s) + 6px);transform:translateX(-50%);padding:2px 7px;border-radius:6px;background:rgba(43,35,64,.82);color:#ffd166;font-weight:900;font-size:12px;letter-spacing:1px;white-space:nowrap}
.fc-lock.locked .box{border-color:#ff4f5e;animation:fc-lockpulse .3s ease-in-out infinite alternate}
.fc-lock.locked .tag{background:#e8455b;color:#fff}
@keyframes fc-lockpulse{from{transform:scale(1)}to{transform:scale(1.12)}}
.fc-menu .fc-lock,.fc-hold .fc-lock{display:none!important}
.fc-gs{position:absolute;inset:0;pointer-events:none;z-index:2;display:none;--gc:#ffd166}
.fc-gs.on{--gc:#ff3b4e}
.fc-gs>i{position:absolute;left:0;top:0;width:0;height:0;will-change:transform}
.fc-gs .pip::before{content:"";position:absolute;left:-13px;top:-13px;width:26px;height:26px;box-sizing:border-box;border:2.5px solid var(--gc);border-radius:50%;filter:drop-shadow(0 0 1.5px rgba(0,0,0,.75))}
.fc-gs .pip::after{content:"";position:absolute;left:-2.5px;top:-2.5px;width:5px;height:5px;border-radius:50%;background:var(--gc);box-shadow:0 -17px 0 -1px var(--gc),0 17px 0 -1px var(--gc),-17px 0 0 -1px var(--gc),17px 0 0 -1px var(--gc),0 0 2px rgba(0,0,0,.8)}
.fc-gs.idle .pip{opacity:.6}
.fc-gs.on .pip::before{animation:fc-lockpulse .16s ease-in-out infinite alternate}
.fc-gs .lead::before{content:"";position:absolute;left:-7px;top:-7px;width:14px;height:14px;box-sizing:border-box;border:3px solid var(--gc);transform:rotate(45deg);filter:drop-shadow(0 0 1.5px rgba(0,0,0,.75))}
.fc-gs .box::before{content:"";position:absolute;left:calc(var(--s) * -1);top:calc(var(--s) * -1);width:calc(var(--s) * 2);height:calc(var(--s) * 2);box-sizing:border-box;border:2.5px solid var(--gc);border-radius:4px;clip-path:polygon(0 0,30% 0,30% 100%,70% 100%,70% 0,100% 0,100% 100%,0 100%);filter:drop-shadow(0 0 1.5px rgba(0,0,0,.6))}
.fc-gs .box::after{content:"MARKED";position:absolute;left:0;top:calc(var(--s) + 4px);transform:translateX(-50%);padding:1px 6px;border-radius:6px;background:rgba(43,35,64,.82);color:var(--gc);font:900 10.5px/1.35 inherit;letter-spacing:1px;white-space:nowrap}
.fc-gs.on .box::after{content:"ON TARGET";background:#e8455b;color:#fff}
.fc-menu .fc-gs,.fc-hold .fc-gs{display:none!important}
.fc-alert.laser .tip{color:#fff}
.fc-hud .fc-alert.laser.now{background:#fff27a!important;color:#2b2340;font-size:19px;animation-duration:.14s!important}
.fc-alert.laser.now .tip{color:#c4122a}
.fc-alert.laser.now .dir{background:#c4122a}
.fc-hud.fc-hold.fc-hold>*:not(.fc-keep):not(.fc-chal-host){display:none!important}
.fc-mastery{margin:6px auto 0;font-weight:900;font-size:13px;letter-spacing:.4px;color:${PALETTE.ink};opacity:.8}
.fc-mastery.up{color:#e0a000;opacity:1}
.fc-hint{position:absolute;left:max(18px,var(--fc-sa-left));bottom:max(18px,var(--fc-sa-bottom));display:flex;align-items:center;gap:9px;padding:5px 14px 5px 6px;border-radius:999px;background:rgba(43,35,64,.86);font-weight:800;font-size:13px;color:#fff}
.fc-hint::before{content:"";flex:none;width:28px;height:28px;border-radius:50%;box-sizing:border-box;border:3px solid #fff;background:radial-gradient(circle at 62% 40%,#ffd166 0 6px,${PALETTE.ink} 6.5px 8.5px,rgba(255,255,255,.2) 9px)}
.fc-way{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;display:none;z-index:2;will-change:transform}
.fc-way.on{display:block}
.fc-way .chip{position:absolute;left:0;top:0;transform:translate(-50%,-50%);display:flex;align-items:center;gap:5px;height:20px;padding:0 8px 0 7px;border-radius:999px;background:var(--wc,${FLAG_FREE});color:#fff;font-weight:900;font-size:11px;line-height:1;letter-spacing:.3px;white-space:nowrap;border:1.5px solid ${PALETTE.ink};opacity:.94;transition:opacity .2s}
.fc-ds .fc-way .chip{height:16px;padding:0 6px 0 5px;font-size:10px;gap:4px}
.fc-ds .fc-way .chip.word b{display:none}
.fc-way .chip.ink{color:${PALETTE.ink}}
.fc-way .chip span{font-weight:800;font-variant-numeric:tabular-nums;opacity:.92}
.fc-way i{flex:none;width:0;height:0;border-left:4.5px solid transparent;border-right:4.5px solid transparent;border-bottom:9px solid currentColor}
.fc-way:is(.near,.cramped) .chip,.fc-way:is(.near,.cramped) i{opacity:0}
.fc-call{position:absolute;left:50%;top:30%;transform:translate(-50%,-50%) scale(.6);font-weight:900;font-size:44px;color:#fff;-webkit-text-stroke:2px ${PALETTE.ink};paint-order:stroke fill;opacity:0;transition:transform .18s cubic-bezier(.3,1.6,.5,1),opacity .18s;white-space:nowrap}
.fc-call.show{transform:translate(-50%,-50%) scale(1);opacity:1}
.fc-top-left{position:absolute;top:max(10px,var(--fc-sa-top));left:max(10px,var(--fc-sa-left));display:flex;align-items:center;gap:6px;pointer-events:auto;z-index:2}
.fc-chip{padding:8px 12px;border-radius:12px;background:rgba(255,255,255,.82);font-weight:800;font-size:12px;border:2px solid transparent;box-shadow:0 2px 0 rgba(43,35,64,.15)}
.fc-chip.on{border-color:${PALETTE.ink}}
.fc-card{position:absolute;inset:0;z-index:3;display:flex;align-items:center;justify-content:center;background:rgba(104,176,226,.72);pointer-events:auto}
.fc-card .box{background:#fffaf0;border-radius:24px;padding:20px 28px;text-align:center;box-shadow:0 6px 0 rgba(43,35,64,.25);max-width:min(560px,90vw)}
.fc-card h1{margin:0 0 4px;font-size:40px;font-weight:900;letter-spacing:1px;color:#ffd166;-webkit-text-stroke:2px ${PALETTE.ink};paint-order:stroke fill}
.fc-card p{margin:6px 0;font-size:15px;font-weight:700;color:rgba(43,35,64,.75)}
.fc-card .go{margin-top:12px;display:inline-block;padding:12px 30px;border-radius:999px;background:#46b4e8;color:#fff;font-weight:900;font-size:20px;box-shadow:0 5px 0 rgba(43,35,64,.28)}
.fc-rotate{position:absolute;inset:0;z-index:5;display:none;align-items:center;justify-content:center;flex-direction:column;gap:12px;background:#7cc4f2;pointer-events:auto;font-weight:800;font-size:20px;color:#fff;text-align:center;padding:24px}
.fc-rotate .phone{position:relative;box-sizing:border-box;width:92px;height:156px;margin-bottom:14px;border:4px solid ${PALETTE.ink};border-radius:20px;background:#fffaf0;box-shadow:inset 0 0 0 7px #fffaf0,inset 0 0 0 10px ${PALETTE.ink},0 6px 0 ${PALETTE.ink};animation:fcrot 2.2s cubic-bezier(.5,0,.2,1) infinite}
.fc-rotate .phone::before{content:"";position:absolute;inset:10px;border-radius:9px;background:linear-gradient(90deg,#5dbb54 0 34%,#ffe2a0 34% 40%,#4fd0ee 40% 100%)}
.fc-rotate .phone::after{content:"";position:absolute;left:22px;top:50%;width:34px;height:34px;margin-top:-17px;transform:rotate(90deg);background:${hudArt("flag")} center/contain no-repeat}
.fc-rotate>:not(.fc-load-scene){position:relative;z-index:1}
.fc-rotate .say{max-width:9.5em;font:900 34px/1.05 "Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;-webkit-text-stroke:7px ${PALETTE.ink};paint-order:stroke fill;text-shadow:0 4px 0 ${PALETTE.ink}}
@keyframes fcrot{0%,20%{transform:rotate(0)}50%,80%{transform:rotate(-90deg)}100%{transform:rotate(0)}}
@media (orientation:portrait){.fc-rotate{display:flex}}
.fc-menu .fc-stick,.fc-menu .fc-knob{display:none!important}
.fc-sel{position:absolute;inset:0;pointer-events:none;display:flex;flex-direction:column;align-items:center;gap:8px;padding:max(10px,var(--fc-sa-top)) max(12px,var(--fc-sa-right)) max(10px,var(--fc-sa-bottom)) max(12px,var(--fc-sa-left))}
.fc-sel h2{flex:none;margin:0;text-align:center;font-size:28px;line-height:1.05;font-weight:900;letter-spacing:.6px;color:#fff;-webkit-text-stroke:2px ${PALETTE.ink};paint-order:stroke fill}
.fc-logo{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:0 10px;font-size:38px!important;letter-spacing:1.5px!important;animation:fclogo 3s ease-in-out infinite}
.fc-logo .a{color:${TEAMS[0].color}}
.fc-logo .b{color:${TEAMS[1].color}}
.fc-logo .flag{position:relative;width:30px;height:36px;display:inline-flex;align-items:center;justify-content:center}
.fc-logo small{flex-basis:100%}
@keyframes fclogo{50%{transform:translateY(-3px) rotate(-1deg)}}
.fc-sel h2 small{display:block;margin-top:2px;font-size:13px;letter-spacing:0;-webkit-text-stroke:0;color:#fff;text-shadow:0 1px 4px rgba(24,20,38,.7)}
/* Picking a mode: six big color cards, all on screen at once, each with its picture breaking out of the top. The island
   behind steps back into deep blue. */
.fc-sel:is(.modes,.maps)::before{content:"";position:absolute;inset:0;z-index:-1;background:radial-gradient(ellipse at 50% 40%,rgba(38,74,180,.62),rgba(20,24,84,.9))}
.fc-sel.modes .fc-step{justify-content:center}
.fc-modegrid{pointer-events:auto;width:min(980px,100%);flex:0 1 auto;min-height:0;overflow-y:auto;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:minmax(0,190px);gap:22px 14px;padding:20px 8px 12px;-webkit-overflow-scrolling:touch;touch-action:pan-y;scrollbar-width:none}
.fc-modecard{position:relative;display:flex;flex-direction:column;justify-content:flex-end;gap:3px;min-height:112px;padding:10px 14px 15px;border-radius:22px;background:radial-gradient(circle at 80% 34%,rgba(255,255,255,.62),rgba(255,255,255,0) 46%),linear-gradient(172deg,rgba(255,255,255,.14),rgba(43,35,64,.14)),var(--c);border:3px solid ${PALETTE.ink};box-shadow:inset 0 3px 0 rgba(255,255,255,.5),inset 0 -6px 0 rgba(43,35,64,.2),0 5px 0 ${PALETTE.ink},0 12px 20px rgba(12,12,48,.35);cursor:pointer;text-align:left;color:#fff;transition:transform .14s cubic-bezier(.3,1.6,.5,1)}
.fc-modecard:hover{transform:translateY(-3px)}
.fc-modecard:active{transform:translateY(3px)}
.fc-modecard.on{outline:4px solid #ffe46b;outline-offset:1px}
.fc-modecard .ic{position:absolute;right:12px;top:-20px;width:138px;height:138px;transform:rotate(6deg);filter:drop-shadow(0 5px 0 rgba(43,35,64,.28));transition:transform .18s cubic-bezier(.3,1.8,.5,1);pointer-events:none}
.fc-modecard .ic svg{display:block;width:100%;height:100%;overflow:visible}
.fc-modecard:hover .ic,.fc-modecard.on .ic{transform:rotate(-4deg) scale(1.08)}
.fc-modecard .tag{position:absolute;left:11px;top:11px;padding:4px 9px;border-radius:999px;background:rgba(43,35,64,.72);font-size:10.5px;font-weight:900;letter-spacing:.4px;line-height:1;white-space:nowrap}
.fc-modecard b{font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-size:30px;font-weight:900;line-height:1;letter-spacing:.4px;white-space:nowrap;-webkit-text-stroke:4.5px ${PALETTE.ink};paint-order:stroke fill;text-shadow:0 2px 0 ${PALETTE.ink}}
.fc-modecard .blurb{font-size:15px;white-space:nowrap;font-weight:800;line-height:1.2;text-shadow:0 1px 2px rgba(43,35,64,.55)}
.fc-modecard .meta{font-size:12px;font-weight:800;line-height:1;opacity:.88;text-shadow:0 1px 2px rgba(43,35,64,.5)}
.fc-modecard.locked{--c:#8781a0!important}
.fc-modecard.locked .ic{filter:grayscale(.85) drop-shadow(0 4px 0 rgba(43,35,64,.28));opacity:.75}
.fc-modecard.locked .tag{background:#e8455b}
/* Picking a rider: yours turns on the left with its name and numbers under it, everyone's picture on the right, the
   match below. */
.fc-rider{pointer-events:auto;position:relative;aspect-ratio:1/1.02;min-width:0;border-radius:15px;overflow:hidden;background:radial-gradient(circle at 50% 38%,rgba(255,255,255,.65),rgba(255,255,255,0) 66%),linear-gradient(180deg,rgba(255,255,255,.18),rgba(43,35,64,.22)),var(--c);border:3px solid ${PALETTE.ink};box-shadow:0 4px 0 ${PALETTE.ink};cursor:pointer;transition:transform .14s cubic-bezier(.3,1.6,.5,1)}
.fc-rider .pic{position:absolute;inset:0 0 5%;background:center/cover no-repeat;opacity:0;transition:opacity .25s,transform .18s cubic-bezier(.3,1.8,.5,1)}
.fc-rider .pic.ready{opacity:1}
.fc-rider:hover{transform:translateY(-3px)}
.fc-rider:hover .pic,.fc-rider.on .pic{transform:scale(1.08)}
.fc-rider.on{outline:4px solid #ffe46b;outline-offset:0;transform:translateY(-2px);z-index:1}
.fc-rider b{position:absolute;left:0;right:0;bottom:3px;text-align:center;font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-size:min(12.5px,1.36vw);font-weight:900;line-height:1;letter-spacing:0;color:#fff;white-space:nowrap;-webkit-text-stroke:3.5px ${PALETTE.ink};paint-order:stroke fill}
.fc-rider .star{display:none;position:absolute;left:4px;top:4px;width:18px;height:18px;align-items:center;justify-content:center;border-radius:50%;background:#ffd166;border:2px solid ${PALETTE.ink};color:${PALETTE.ink};font-style:normal;font-size:10px;line-height:1}
.fc-rider.best .star{display:flex}
.fc-rider.banned{--c:#8781a0!important}
.fc-rider.locked .pic.ready{filter:brightness(.93)}
.fc-rider.banned .pic.ready{filter:grayscale(.8);opacity:.6}
.fc-rider .lock{position:absolute;right:3px;top:3px;padding:3px 6px;border-radius:999px;background:${PALETTE.ink};color:#ffd166;font-size:10px;font-weight:900;line-height:1;white-space:nowrap}
.fc-rider .lock:not(.ban){display:flex;align-items:center;gap:3px}
.fc-rider .lock:not(.ban)::before{content:"";width:1em;height:1.1em;background:${hudArt("lock")} center/contain no-repeat}
.fc-rider .lock.ban{background:#e8455b;color:#fff}
html:not(.fc-ds) .fc-sel.riders::before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(to left,rgba(47,107,240,.95) 40%,rgba(54,120,246,.7) 57%,rgba(54,120,246,0) 70%),linear-gradient(to top,rgba(20,24,84,.8),rgba(20,24,84,0) 46%)}
html:not(.fc-ds) .riders .fc-mk-wrap{flex:1 1 0;margin-top:0;width:min(1200px,100%);display:grid;grid-template-columns:minmax(0,37fr) minmax(0,63fr);grid-template-rows:minmax(0,1fr) auto;gap:10px 14px}
html:not(.fc-ds) .riders .fc-mk-grid{grid-column:2;grid-row:1;align-self:center;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:11px 9px;padding:11px 11px 14px;border-radius:20px;border:3px solid ${PALETTE.ink};box-shadow:0 5px 0 ${PALETTE.ink},inset 0 3px 0 rgba(255,255,255,.35);background:repeating-linear-gradient(-55deg,rgba(255,255,255,.1) 0 16px,rgba(255,255,255,0) 16px 34px),linear-gradient(180deg,#7fd0ff,#4a9bf5);max-height:100%;overflow:visible}
html:not(.fc-ds) .riders .fc-mk-detail{grid-column:1;grid-row:1;align-self:end;padding:0 4px 2px;background:none;box-shadow:none;color:#fff}
html:not(.fc-ds) .riders .fc-mk-detail .hd b{flex-basis:100%;font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-size:min(38px,3.7vw);line-height:1;-webkit-text-stroke:6px ${PALETTE.ink};paint-order:stroke fill;text-shadow:0 3px 0 ${PALETTE.ink}}
html:not(.fc-ds) .riders .fc-mk-detail .chip{border:2px solid ${PALETTE.ink};box-shadow:none}
html:not(.fc-ds) .riders .fc-mk-detail .stats{margin-top:4px;max-width:270px}
html:not(.fc-ds) .riders .fc-mk-detail .perk{display:none}
html:not(.fc-ds) .riders .fc-mk-detail .kit{margin-top:4px;flex-direction:column;gap:1px;font-size:min(13px,1.42vw);text-shadow:0 1px 2px rgba(20,16,50,.8)}
html:not(.fc-ds) .riders .fc-mk-detail .kit em{color:#ffd166}
.fc-move{pointer-events:auto;display:inline-flex;align-items:center;gap:6px;width:max-content;max-width:100%;margin-top:6px;padding:5px 13px 6px;border-radius:999px;background:#ffd166;border:2.5px solid ${PALETTE.ink};box-shadow:0 3px 0 ${PALETTE.ink};color:${PALETTE.ink};font-size:13px;font-weight:900;line-height:1.1;text-shadow:none;cursor:pointer}
.fc-move::before{content:"";flex:none;border-left:9px solid ${PALETTE.ink};border-top:5.5px solid transparent;border-bottom:5.5px solid transparent}
.fc-move:active{transform:translateY(2px);box-shadow:0 1px 0 ${PALETTE.ink}}
.fc-mk-detail .stats .bar{display:flex;align-items:center;gap:8px;margin-top:3px;font-size:11px;font-weight:900;text-shadow:0 1px 2px rgba(20,16,50,.8)}
.fc-mk-detail .stats .bar span{width:34px}
.fc-mk-detail .stats .bar i{flex:1;height:9px;border-radius:5px;background:rgba(20,16,50,.55);border:2px solid ${PALETTE.ink};overflow:hidden}
.fc-mk-detail .stats .bar u{display:block;height:100%;border-radius:3px}
html:not(.fc-ds) .riders .fc-mk-dock{grid-column:1/-1;grid-row:2;border:3px solid ${PALETTE.ink};box-shadow:0 4px 0 ${PALETTE.ink};background:#fffaf0}
html:not(.fc-ds) .riders .fc-sum{border:3px solid ${PALETTE.ink};border-radius:14px;padding:4px 14px;background:#fff;box-shadow:0 3px 0 ${PALETTE.ink}}
@media (max-height:460px){html:not(.fc-ds) .riders .fc-mk-detail .kit{font-size:min(12px,1.36vw)}html:not(.fc-ds) .riders .fc-mk-detail{min-width:0}html:not(.fc-ds) .riders .fc-mk-detail .hd b{font-size:min(32px,3.4vw)}html:not(.fc-ds) .riders .fc-mk-grid{gap:7px 8px;padding:8px 9px 11px}html:not(.fc-ds) .riders .fc-rider{aspect-ratio:1/.95}}
/* The smallest phones: name and abilities only, and one row of settings. */
@media (max-height:350px),(max-width:700px){
html:not(.fc-ds) .fc-sel.riders{padding-top:max(8px,var(--fc-sa-top))}
html:not(.fc-ds) .riders .fc-mk-wrap{grid-template-columns:minmax(0,32fr) minmax(0,68fr);gap:8px}
html:not(.fc-ds) .riders .fc-mk-grid{gap:7px 6px;padding:7px 7px 9px;border-radius:15px}
html:not(.fc-ds) .riders .fc-rider{aspect-ratio:1/.98;border-width:2.5px;border-radius:12px}
html:not(.fc-ds) .riders .fc-rider b{font-size:9.5px;-webkit-text-stroke-width:3px;letter-spacing:-.35px}
html:not(.fc-ds) .riders .fc-rider .lock{font-size:8.5px;padding:2px 4px}
html:not(.fc-ds) .riders .fc-rider .star{width:15px;height:15px;font-size:8px;left:2px;top:2px}
html:not(.fc-ds) .riders .fc-mk-detail :is(.stats,.chip:not(.lock)){display:none}
html:not(.fc-ds) .riders .fc-mk-detail .kit{font-size:10px;line-height:1.2;margin-top:3px}
html:not(.fc-ds) .riders .fc-mk-detail .hd b{font-size:20px;-webkit-text-stroke-width:5px}
html:not(.fc-ds) .riders .fc-mk-dock{flex-wrap:nowrap;padding:4px 8px;gap:8px;border-radius:15px}
html:not(.fc-ds) .riders .fc-mk-dock .fc-group>label,html:not(.fc-ds) .riders .fc-sum{display:none}
html:not(.fc-ds) .riders .fc-size{padding:2px 5px;font-size:10px}
html:not(.fc-ds) .riders .fc-play{padding:7px 16px;font-size:15px;letter-spacing:1px}
}
.riders .fc-play{border:3.5px solid ${PALETTE.ink};color:${PALETTE.ink};background:repeating-linear-gradient(-55deg,rgba(255,255,255,.17) 0 10px,rgba(255,255,255,0) 10px 22px),linear-gradient(180deg,#ffe46b 0%,#ffc61f 58%,#ffad0f 100%);box-shadow:inset 0 3px 0 rgba(255,255,255,.6),0 5px 0 ${PALETTE.ink};letter-spacing:2px}
.riders .fc-play.locked{background:#9a93a8;color:#fff}
.fc-modechip{pointer-events:auto;flex:none;display:inline-flex;align-items:center;gap:8px;padding:5px 12px;border-radius:999px;background:rgba(255,250,240,.94);border:2.5px solid ${PALETTE.ink};box-shadow:0 3px 0 rgba(43,35,64,.2);font-size:12px;font-weight:900;color:${PALETTE.ink};cursor:pointer;white-space:nowrap}
.fc-modechip i{display:inline-block;width:10px;height:10px;border-radius:3px;flex:none}
.fc-modechip small{font-size:10px;font-weight:800;color:rgba(43,35,64,.6);margin-left:2px}
/* Picking a map: each card is that island from above, in its own colors, with its name over its sea. */
.fc-mapgrid{pointer-events:auto;width:min(1240px,100%);flex:1 1 auto;min-height:0;display:grid;align-content:center;grid-template-columns:repeat(var(--cols,4),minmax(0,1fr));grid-auto-rows:minmax(0,1fr);gap:18px 16px;padding:6px 6px 10px}
.fc-mcard{position:relative;display:flex;flex-direction:column;justify-content:flex-end;min-width:0;min-height:0;overflow:hidden;padding:8px 11px 10px;border-radius:18px;border:3px solid ${PALETTE.ink};background:linear-gradient(180deg,var(--deep) 30%,var(--shallow) 48%,var(--deep));box-shadow:0 5px 0 ${PALETTE.ink};color:#fff;cursor:pointer;text-align:left;transition:transform .14s cubic-bezier(.3,1.6,.5,1)}
@media (min-height:561px){html:not(.fc-ds) .fc-mapgrid{grid-auto-rows:minmax(0,var(--row,200px))}}
.fc-mappick{flex:1 1 auto;min-height:0;width:min(1240px,100%);display:flex;flex-direction:column}
.fc-maphero{display:none}
@media (min-height:561px) and (min-width:900px){
html:not(.fc-ds) .fc-mappick{display:grid;grid-template-columns:minmax(0,41fr) minmax(0,59fr);gap:18px;align-content:center;align-items:stretch}
html:not(.fc-ds) .fc-maphero{pointer-events:auto;position:relative;display:flex;flex-direction:column;justify-content:flex-end;overflow:hidden;min-height:440px;margin:6px 0 10px;padding:18px 20px 20px;border-radius:26px;border:4px solid ${PALETTE.ink};background:linear-gradient(180deg,var(--deep) 26%,var(--shallow) 50%,var(--deep));box-shadow:0 0 0 5px #ffe46b,0 12px 0 ${PALETTE.ink};color:#fff}
html:not(.fc-ds) .fc-maphero .map{position:absolute;inset:26px 0 auto}
html:not(.fc-ds) .fc-maphero canvas{display:block;width:100%;-webkit-mask-image:linear-gradient(#000 82%,transparent);mask-image:linear-gradient(#000 82%,transparent);animation:fcsnap .28s ease-out}
html:not(.fc-ds) .fc-maphero::after{content:"";position:absolute;inset:auto 0 0;height:46%;background:linear-gradient(180deg,rgba(43,35,64,0),rgba(43,35,64,.42))}
html:not(.fc-ds) .fc-maphero>*:not(.map){position:relative;z-index:1}
html:not(.fc-ds) .fc-maphero b{font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-size:min(46px,3vw);font-weight:900;line-height:1;-webkit-text-stroke:9px ${PALETTE.ink};paint-order:stroke fill;text-shadow:0 5px 0 ${PALETTE.ink}}
html:not(.fc-ds) .fc-maphero .blurb{margin:10px 0 12px;font-size:17px;font-weight:800;line-height:1.25;text-shadow:0 1px 3px rgba(20,16,50,.9)}
html:not(.fc-ds) .fc-maphero .facts{display:grid;gap:5px;padding:10px 14px 11px;border-radius:15px;background:rgba(43,35,64,.72);font-size:14px;font-weight:700}
html:not(.fc-ds) .fc-maphero em{display:inline-block;width:102px;font-style:normal;font-size:11px;font-weight:900;letter-spacing:.4px;color:#ffd166}
html:not(.fc-ds) .fc-mappick .fc-mapgrid{width:auto;grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:minmax(0,1fr);gap:14px;--row:auto}
html:not(.fc-ds) .fc-mappick .fc-mcard .blurb,html:not(.fc-ds) .fc-mappick .fc-mcard .who{display:none}
html:not(.fc-ds) .fc-mappick .fc-mcard .map{inset:-10px 0 auto 16%}
html:not(.fc-ds) .fc-mappick .few .map{inset:-22px 0 auto 54%}
html:not(.fc-ds) .fc-mappick .fc-mcard canvas{-webkit-mask-image:linear-gradient(90deg,transparent,#000 16%);mask-image:linear-gradient(90deg,transparent,#000 16%)}
html:not(.fc-ds) .fc-mappick .fc-mcard{background:linear-gradient(90deg,var(--deep),var(--shallow) 60%,var(--deep))}
html:not(.fc-ds) .fc-mappick .fc-mcard b{font-size:22px}
html:not(.fc-ds) .fc-mappick .fc-mapgrid.few{grid-template-columns:minmax(0,1fr)}
}
.fc-sel.maps::before{background:linear-gradient(180deg,rgba(47,107,240,.93),rgba(28,52,160,.96))!important}
.fc-mapgrid.few{grid-auto-rows:minmax(0,230px);--row:270px}
.fc-mcard .map{position:absolute;inset:0 0 auto;pointer-events:none}
.fc-mcard .map canvas{display:block;width:100%;height:auto;-webkit-mask-image:linear-gradient(transparent,#000 12%,#000 70%,transparent);mask-image:linear-gradient(transparent,#000 12%,#000 70%,transparent);animation:fcsnap .28s ease-out}
.fc-mcard::before{content:"";position:absolute;inset:38% 0 0;z-index:0;background:linear-gradient(180deg,transparent,var(--deep) 62%)}
.fc-mcard::after{content:"";position:absolute;inset:auto 0 0;height:62%;background:linear-gradient(180deg,rgba(43,35,64,0),rgba(43,35,64,.5));pointer-events:none}
.fc-mcard>*:not(.map){position:relative;z-index:1}
.fc-mcard:hover{transform:translateY(-3px)}
.fc-mcard:active{transform:translateY(2px);box-shadow:0 3px 0 ${PALETTE.ink}}
.fc-mcard.on{outline:4px solid #ffe46b;outline-offset:0}
.fc-mcard b{font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-size:27px;font-weight:900;line-height:1.05;-webkit-text-stroke:6px ${PALETTE.ink};paint-order:stroke fill}
.fc-mcard .tag{position:absolute!important;left:8px;top:8px;display:flex;align-items:center;gap:4px;padding:4px 9px;border-radius:999px;background:${PALETTE.ink};color:#fff;font-size:11px;font-weight:900;line-height:1;white-space:nowrap}
.fc-mcard .tag.rec{background:#2fae6c}
.fc-mcard .tag.lock{color:#ffd166}
.fc-mcard .tag.lock::before{content:"";width:1em;height:1.1em;background:${hudArt("lock")} center/contain no-repeat}
.fc-mcard .blurb{margin-top:4px;font-size:13px;font-weight:700;line-height:1.22;text-shadow:0 1px 2px rgba(20,16,50,.9)}
.fc-mcard .tag.who{left:auto;right:8px}
@media (max-height:560px){.fc-mapgrid{gap:11px 10px}.fc-mcard .map{top:7px}html:not(.fc-ds) .fc-mapgrid.few .map{top:14%}.fc-mcard{padding:5px 8px 6px;border-radius:15px}.fc-mcard b{font-size:min(17px,2vw);-webkit-text-stroke-width:4px}.fc-mcard .blurb{margin-top:2px;font-size:min(11px,1.32vw);line-height:1.15}.fc-mcard .tag{left:5px;top:5px;font-size:10px;padding:3px 7px}.fc-mcard .tag.who{display:none}}
@media (max-height:350px){html:not(.fc-ds) .fc-sel.maps .fc-modechip{align-self:flex-end}}
@media (max-width:620px){html:not(.fc-ds) .fc-mcard .map{top:32px}html:not(.fc-ds) .fc-mapgrid.few .map{top:24%}html:not(.fc-ds) .fc-mcard .blurb{display:none}html:not(.fc-ds) .fc-mcard b{font-size:13px}}
.fc-mk-wrap{flex:0 1 auto;min-height:0;margin-top:auto;width:min(980px,100%);display:flex;flex-direction:column;gap:8px;pointer-events:none}
.fc-mk-wrap>*{flex:none}
.fc-mk-wrap>.fc-mk-grid{flex:0 1 auto;min-height:0;overflow-y:auto;scrollbar-width:none}
.fc-mk-grid{pointer-events:auto;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;padding:6px;border-radius:18px;background:rgba(24,20,40,.62)}
@media (max-width:760px){.fc-mk-grid{display:flex;overflow-x:auto;touch-action:pan-x;scrollbar-width:none}.fc-mk-grid::-webkit-scrollbar{display:none}.fc-mk-grid .fc-tile{flex:0 0 112px}}
.fc-mk-dock{pointer-events:auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;padding:8px 12px;border-radius:20px;background:rgba(255,250,240,.94);box-shadow:0 5px 0 rgba(43,35,64,.24)}
.fc-mk-opts{display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px 12px;flex:1 1 auto;min-width:0}
.fc-mk-actions{display:flex;align-items:center;gap:8px;flex:none}
.fc-horde-ctrl{display:flex;align-items:center;gap:6px;padding:4px 10px;border-radius:12px;background:rgba(43,35,64,.08);font-size:12px;font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}
.fc-horde-ctrl input[type=range]{width:76px;accent-color:#e8455b}
.fc-setup{flex:none;pointer-events:auto;display:flex;flex-wrap:wrap;justify-content:center;align-items:flex-end;gap:8px 14px;padding:6px 12px 8px;border-radius:20px;background:rgba(255,250,240,.88);box-shadow:0 4px 0 rgba(43,35,64,.18)}
.fc-group{display:flex;flex-direction:column;align-items:flex-start;gap:3px}
.fc-group>label{font-size:10px;font-weight:900;letter-spacing:.9px;color:rgba(43,35,64,.55)}
.fc-seg{display:flex;flex-wrap:wrap;gap:3px;padding:3px;border-radius:12px;background:rgba(43,35,64,.09)}
.fc-mode,.fc-size{pointer-events:auto;min-height:34px;min-width:52px;padding:4px 10px;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:9px;background:transparent;border:2px solid transparent;font-weight:800;font-size:12px;line-height:1.05;text-align:center;color:${PALETTE.ink};white-space:nowrap;cursor:pointer;-webkit-tap-highlight-color:transparent}
.fc-mode small,.fc-size small{display:block;margin-top:1px;font-size:10px;font-weight:800;letter-spacing:.4px;color:rgba(43,35,64,.6)}
.fc-size.big small{color:#e8455b}
.fc-mode.on,.fc-size.on{background:#fffaf0;border-color:${PALETTE.ink};box-shadow:0 2px 0 rgba(43,35,64,.2)}
.fc-setup{max-width:min(760px,100%)}
@media (max-height:460px){.fc-mk-dock .fc-size small{display:none}.fc-mk-detail .perk,.fc-mk-detail .kit{font-size:11px}.fc-mk-wrap{gap:6px}.fc-sel{gap:5px}.fc-sel h2{font-size:20px}.fc-sel h2 small{display:none}.fc-mode,.fc-size{min-height:30px;padding:2px 8px;font-size:11px}.fc-mk-dock{padding:6px 10px}.fc-modegrid{gap:18px 11px;padding-top:16px}.fc-modecard{min-height:96px;padding:8px 11px 12px;gap:2px}.fc-modecard .ic{top:-15px;right:7px;width:70px;height:70px}.fc-modecard .tag{left:8px;top:8px;font-size:10.5px}.fc-modecard b{font-size:20px;-webkit-text-stroke-width:4px}.fc-modecard .blurb{font-size:min(12.5px,1.55vw)}.fc-modecard .meta{display:none}}
@media (max-height:350px){.fc-sel h2{display:none}.fc-sel.modes .fc-pts{display:none}.fc-sel.modes .fc-today-row{align-self:flex-end;flex-wrap:nowrap;max-width:calc(100% - 160px)}.fc-sel.modes .fc-today b{font-size:10.5px}.fc-sel.modes .fc-today em{font-size:10px}.fc-modecard .ic{width:46px;height:46px;top:-12px}.fc-modecard .tag{font-size:9px;padding:3px 7px}.fc-modecard b{font-size:17px}}
@media (max-height:520px){.fc-tile .perk{display:none}}
.fc-row{flex:none;margin-top:auto;max-width:100%;display:flex;justify-content:center;align-items:flex-end;gap:8px}
.fc-tiles{pointer-events:auto;display:flex;gap:8px;overflow-x:auto;overflow-y:hidden;touch-action:pan-x;padding:10px 4px 6px;min-width:0;flex:0 1 auto;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.fc-tiles::-webkit-scrollbar{display:none}
.fc-tile{pointer-events:auto;position:relative;padding:6px 7px 7px;border-radius:12px;background:rgba(255,250,240,.94);border:2.5px solid transparent;box-shadow:0 3px 0 rgba(43,35,64,.24);text-align:left;cursor:pointer;transition:transform .12s,border-color .12s}
.fc-tile.on{border-color:#ffd166;box-shadow:0 0 0 2px ${PALETTE.ink},0 4px 0 ${PALETTE.ink};transform:translateY(-3px)}
.fc-tile .toprow{display:flex;align-items:center;justify-content:space-between;gap:4px}
.fc-tile b{display:block;font-size:12px;font-weight:900;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fc-tile .cls{display:inline-block;width:8px;height:8px;border-radius:3px;flex:none}
.fc-tile .bar{display:flex;align-items:center;gap:4px;font-size:10px;font-weight:800;color:rgba(43,35,64,.62);margin-top:2px}
.fc-tile .bar span{width:24px}
.fc-tile .bar i{flex:1;height:5px;border-radius:3px;background:rgba(43,35,64,.12);overflow:hidden}
.fc-tile .bar i u{display:block;height:100%;border-radius:3px}
.fc-tile .perk{margin-top:3px;font-size:9px;font-weight:700;line-height:1.15;color:rgba(43,35,64,.75);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.fc-tile .perk strong{font-weight:900;color:${PALETTE.ink}}
.fc-play{pointer-events:auto;flex:0 0 auto;align-self:center;padding:13px 26px;border-radius:999px;background:linear-gradient(180deg,#4bc0f4,#2c95d6);color:#fff;font-weight:900;font-size:22px;letter-spacing:.8px;white-space:nowrap;cursor:pointer;box-shadow:0 5px 0 rgba(43,35,64,.28);border:3px solid rgba(255,255,255,.85)}
.fc-play:active{transform:translateY(2px);box-shadow:0 3px 0 rgba(43,35,64,.28)}
.fc-count{position:absolute;left:50%;top:42%;transform:translate(-50%,-50%) scale(.4);font-weight:900;font-size:120px;color:#fff;-webkit-text-stroke:4px ${PALETTE.ink};paint-order:stroke fill;opacity:0;pointer-events:none}
/* In Conquest the count stands under the zones and the land's name, and on a small phone beside TOWER, not on it. */
html:not(.fc-ds) .fc-conq .fc-count{top:54%}
@media (max-width:760px){html:not(.fc-ds) .fc-conq .fc-count{left:36%;font-size:84px}html:not(.fc-ds) .fc-conq.fc-left .fc-count{left:64%}}
.fc-count.show{animation:fcpop .8s cubic-bezier(.3,1.6,.5,1) forwards}
@keyframes fcpop{0%{transform:translate(-50%,-50%) scale(.4);opacity:0}25%{transform:translate(-50%,-50%) scale(1.08);opacity:1}70%{transform:translate(-50%,-50%) scale(1);opacity:1}100%{transform:translate(-50%,-50%) scale(1.25);opacity:0}}
.fc-card .row2{display:flex;gap:10px;justify-content:center}
/* The results card: the outcome in big letters over the card's top edge, your rider's picture beside your numbers. */
.fc-results{background:radial-gradient(ellipse at 50% 40%,rgba(54,120,246,.94),rgba(24,34,110,.97))}
.fc-results .box{border:3.5px solid ${PALETTE.ink};box-shadow:0 7px 0 ${PALETTE.ink};width:min(620px,92vw);max-width:none;padding:14px 22px 18px}
.fc-results h1{font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-size:46px;line-height:1.05;letter-spacing:.5px;-webkit-text-stroke:9px ${PALETTE.ink};text-shadow:0 5px 0 ${PALETTE.ink};margin-bottom:10px}
.fc-results .fc-board{gap:0;margin:6px 0 12px}
.fc-results .fc-pill{display:flex;align-items:center;gap:10px;min-width:150px;padding:5px 26px 6px 14px;border:3px solid ${PALETTE.ink};border-radius:18px 8px 8px 18px;margin-right:-10px;box-shadow:inset 0 3px 0 rgba(255,255,255,.35),inset 0 -5px 0 rgba(43,35,64,.18),0 4px 0 ${PALETTE.ink}}
.fc-results .fc-vs~.fc-pill{flex-direction:row-reverse;border-radius:8px 18px 18px 8px;padding:5px 14px 6px 26px;margin:0 0 0 -10px}
.fc-results .fc-pill small{flex:1;font-size:12px;letter-spacing:.4px;text-align:center}
.fc-results .fc-pill b{font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-size:36px;-webkit-text-stroke:6px ${PALETTE.ink};paint-order:stroke fill}
.fc-results .fc-vs{position:relative;z-index:1;padding:11px 12px;border:3px solid ${PALETTE.ink};border-radius:13px;background:#fffaf0;color:${PALETTE.ink};font-size:12px;box-shadow:0 4px 0 ${PALETTE.ink}}
.fc-results .fc-mine{display:flex;align-items:center;gap:14px;text-align:left}
.fc-results .fc-mine .pic{flex:none;width:104px;height:104px;border-radius:20px;border:3px solid ${PALETTE.ink};box-shadow:0 4px 0 ${PALETTE.ink};background:radial-gradient(circle at 50% 38%,rgba(255,255,255,.7),rgba(255,255,255,0) 66%),var(--c);background-size:cover}
.fc-results .fc-mine .pic i{display:block;width:100%;height:100%;background:center/cover no-repeat;border-radius:16px}
.fc-results .fc-mine .side{flex:1;min-width:0}
.fc-results .fc-mine p{margin:0 0 6px;color:${PALETTE.ink};font-weight:900;font-size:16px}
.fc-results .fc-stats{margin:0;gap:7px}
.fc-results .fc-stats div{flex:1;min-width:0;padding:6px 3px 7px;border-radius:13px;text-align:center;background:rgba(61,139,255,.14)}
.fc-results .fc-stats div:last-child{background:#ffd166}
.fc-results .fc-stats b{font-family:"Bricolage Grotesque","Plus Jakarta Sans",system-ui,sans-serif;font-size:26px}
.fc-results .fc-stats small{letter-spacing:.2px;color:rgba(43,35,64,.72)}
.fc-results .fc-earn{margin-top:10px;font-size:17px}
.fc-results .fc-next{max-width:none}
.fc-results .fc-next i{height:16px;border:2.5px solid ${PALETTE.ink};border-radius:9px;background:#fff}
.fc-results .fc-next small{font-size:12px;letter-spacing:.2px;color:rgba(43,35,64,.78)}
.fc-results .go{border:3.5px solid ${PALETTE.ink};color:${PALETTE.ink};letter-spacing:.5px;padding:9px 28px 10px;background:repeating-linear-gradient(-55deg,rgba(255,255,255,.17) 0 10px,rgba(255,255,255,0) 10px 22px),linear-gradient(180deg,#ffe46b 0%,#ffc61f 58%,#ffad0f 100%);box-shadow:inset 0 3px 0 rgba(255,255,255,.6),0 5px 0 ${PALETTE.ink}}
.fc-results.fc-card .go.alt{background:#fff}
@media (max-height:460px){
.fc-results .box{width:min(700px,90vw);padding:6px 18px 12px}
.fc-results h1{font-size:32px;-webkit-text-stroke-width:7px;text-shadow:0 4px 0 ${PALETTE.ink};margin-bottom:4px}
.fc-results .fc-board{margin:3px 0 9px}
.fc-results .fc-pill b{font-size:25px;-webkit-text-stroke-width:5px}
.fc-results .fc-board .fc-pill{padding-top:2px;padding-bottom:3px}
.fc-results .fc-vs{padding:7px 10px;font-size:11px}
.fc-results .fc-mine .pic{width:78px;height:78px;border-radius:16px}
.fc-results .fc-mine p{font-size:13px;margin-bottom:4px}
.fc-results .fc-stats b{font-size:20px}
.fc-results .fc-stats div{padding:3px 2px 4px;border-radius:10px}
.fc-results .fc-earn{margin-top:6px;font-size:14px}
.fc-results .fc-next{margin-top:3px}
.fc-results .fc-next i{height:12px}
.fc-results .fc-next small{font-size:10.5px}
.fc-results .go{margin-top:8px;padding:6px 22px 7px;font-size:16px}
}
/* PLAY AGAIN and CHANGE SETUP stay on screen however much a match paid: the rest scrolls under them. */
.fc-results .row2{position:sticky;bottom:-18px;z-index:2;margin:0 -22px -18px;padding:0 22px 18px;background:linear-gradient(180deg,rgba(255,250,240,0),#fffaf0 14px)}
@media (max-height:460px){.fc-results .row2{padding-top:10px!important;background:linear-gradient(180deg,rgba(255,250,240,0),rgba(255,250,240,.85) 14px,#fffaf0 26px)}}
.fc-ds .fc-results .row2{bottom:-12px;margin:0 -14px -12px;padding:0 14px 12px}
@media (max-height:460px){
.fc-results .row2{bottom:-12px;margin:0 -18px -12px;padding:0 18px 12px}
.fc-results .fc-rewards{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:3px 14px;margin-top:5px}
.fc-results .fc-rewards>*{margin:0}
.fc-results .fc-rewards .fc-next{flex:1 1 100%}
.fc-results .fc-rewards .fc-new{margin:0 2px}
}
.fc-results .box{animation:fcin .45s cubic-bezier(.3,1.5,.5,1)}
@keyframes fcin{0%{transform:scale(.7) translateY(30px);opacity:0}100%{transform:none;opacity:1}}
.fc-board{display:flex;align-items:center;justify-content:center;gap:10px;margin:8px 0 6px}
.fc-pill{min-width:96px;padding:6px 14px 8px;border-radius:18px;color:#fff;box-shadow:0 4px 0 rgba(43,35,64,.25)}
.fc-pill small{display:block;font-size:10px;font-weight:900;letter-spacing:1px;opacity:.9}
.fc-pill b{display:block;font-size:34px;font-weight:900;line-height:1}
.fc-vs{font-size:11px;font-weight:900;letter-spacing:1px;color:rgba(43,35,64,.5)}
.fc-stats{display:flex;justify-content:center;gap:6px;margin:6px 0 2px}
.fc-stats div{min-width:58px;padding:5px 6px;border-radius:12px;background:rgba(43,35,64,.07)}
.fc-stats b{display:block;font-size:20px;font-weight:900;line-height:1.1}
.fc-stats small{display:block;font-size:10px;font-weight:900;letter-spacing:.6px;color:rgba(43,35,64,.55)}
@media (max-height:380px){.fc-card .box{padding:10px 18px}.fc-card h1{font-size:30px}.fc-pill b{font-size:26px}.fc-stats b{font-size:16px}.fc-card .go{margin-top:6px;padding:9px 22px;font-size:17px}}
.fc-card .go.alt{background:#ff8a4c}
.fc-players{display:flex;flex-wrap:wrap;gap:5px;justify-content:center;margin:4px 0}
.fc-players span{padding:3px 10px;border-radius:999px;color:#fff;font-weight:900;font-size:12px}
.fc-players span.you{box-shadow:0 0 0 3px #ffd166}
.fc-tune{display:none;margin-top:8px;text-align:left;font-size:11px;font-weight:700;max-height:34vh;overflow:auto}
.fc-set{display:flex;align-items:center;gap:10px;margin:10px 0 4px;font-weight:800;font-size:15px}
.fc-set span{font-size:12px;color:rgba(43,35,64,.6)}
.fc-set input{flex:1;min-width:180px;height:28px}
.fc-card .small{margin-top:6px;display:inline-block;padding:6px 14px;border-radius:999px;background:rgba(43,35,64,.1);font-weight:800;font-size:13px}
.fc-tune label{display:flex;justify-content:space-between;gap:8px;align-items:center}
.fc-tune input{width:110px}
.fc-pts{flex:none;padding:3px 12px;border-radius:999px;background:rgba(43,35,64,.55);color:#fff;font-size:12px;font-weight:900;letter-spacing:.3px}
.fc-pts b{color:#ffd166}
.fc-world{display:flex;align-items:center;gap:4px;padding:3px;border-radius:999px;background:rgba(43,35,64,.1)}
.fc-world .arw{pointer-events:auto;width:34px;height:40px;display:flex;align-items:center;justify-content:center;border-radius:999px;font-weight:900;font-size:20px;color:${PALETTE.ink};cursor:pointer;-webkit-tap-highlight-color:transparent}
.fc-world .name{min-width:132px;min-height:40px;padding:3px 10px;display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:999px;background:#fffaf0;border:3px solid ${PALETTE.ink};font-weight:900;font-size:15px;line-height:1.05;text-align:center}
.fc-world .name small{display:block;margin-top:1px;font-size:10px;font-weight:800;letter-spacing:.3px;color:rgba(43,35,64,.6)}
.fc-world .name.locked{background:#e9e4ee;color:rgba(43,35,64,.55)}
.fc-mode.locked,.fc-size.locked{opacity:.45}
.fc-tile{position:relative}
.fc-tile.locked{background:rgba(233,228,238,.94)}
.fc-tile.locked>*{opacity:.4}
.fc-tile .lock{position:absolute;left:5px;right:5px;bottom:6px;opacity:1!important;padding:3px 4px;border-radius:9px;background:${PALETTE.ink};color:#fff;font-size:10px;font-weight:900;line-height:1.15;text-align:center;white-space:normal}
.fc-tile .lock b{display:block;font-size:10px;letter-spacing:.6px;overflow:visible}
.fc-tile .lock span{display:block;font-size:9.5px;font-weight:800;opacity:.85}
.fc-tile .star{display:none;flex:none;align-items:center;justify-content:center;width:14px;height:14px;margin-left:auto;border-radius:50%;background:#ffd166;color:${PALETTE.ink};font-size:9px;font-style:normal;line-height:1;box-shadow:0 0 0 1.5px ${PALETTE.ink}}
.fc-tile.best .star{display:inline-flex}
.fc-tile .role{margin-top:3px;font-size:10px;font-weight:900;line-height:1.1;color:rgba(43,35,64,.68);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fc-mk-grid .fc-tile .perk{display:none}
.fc-mk-detail{pointer-events:auto;flex:none;padding:6px 12px 7px;border-radius:16px;background:rgba(255,250,240,.94);box-shadow:0 4px 0 rgba(43,35,64,.22);text-align:left;color:${PALETTE.ink}}
.fc-mk-detail .hd{display:flex;align-items:center;flex-wrap:wrap;gap:4px 6px}
.fc-mk-detail .hd b{font-size:15px;font-weight:900;margin-right:2px}
.fc-mk-detail .chip{padding:2px 8px;border-radius:999px;color:#fff;font-size:10px;font-weight:900;letter-spacing:.5px}
.fc-mk-detail .chip.best{background:#ffd166;color:${PALETTE.ink};box-shadow:inset 0 0 0 1.5px ${PALETTE.ink}}
.fc-mk-detail .chip.lock{background:#e8455b}
.fc-mk-detail .perk{margin-top:2px;font-size:12px;font-weight:700;line-height:1.25;color:rgba(43,35,64,.82)}
.fc-mk-detail .kit{display:flex;flex-wrap:wrap;gap:0 16px;margin-top:1px;font-size:12px;font-weight:700;line-height:1.3}
.fc-mk-detail .kit em{margin-right:5px;font-style:normal;font-weight:900;font-size:10px;letter-spacing:.6px;color:rgba(43,35,64,.5)}
.fc-play.locked{background:#9a93a8}
.fc-step{display:contents}
.fc-plays{margin-top:2px;font-size:10px;font-weight:900;letter-spacing:.4px;color:rgba(43,35,64,.62);text-align:center}
.fc-tile.banned{background:rgba(233,228,238,.94)}
.fc-tile.banned>*{opacity:.4}
.fc-tile .lock.ban{background:#e8455b}
.fc-mapview{display:none}
/* On the top screen, under your animal: the bottom screen is too short on a real phone. */
.fc-ds .fc-mapview{display:block;position:absolute;left:50%;top:calc(var(--dst) + var(--dsh) - 12px);transform:translate(-50%,-100%);width:min(calc(var(--dsw) - 24px),calc(var(--dsh) * .48 * var(--fc-ar,2.3)));aspect-ratio:var(--fc-ar,2.3);border-radius:14px;overflow:hidden;background:#fffaf0;box-shadow:0 0 0 3px rgba(255,255,255,.85),0 4px 0 3px rgba(43,35,64,.18)}
.fc-mapview canvas{display:block;width:100%;height:100%;animation:fcsnap .28s ease-out}
.fc-mapview.locked canvas{filter:grayscale(.75) brightness(.92)}
.fc-mapview b{position:absolute;bottom:6px;padding:3px 9px;border-radius:999px;color:#fff;font-size:11px;font-weight:900;letter-spacing:.4px}
.fc-mapview i{position:absolute;top:5px;left:50%;transform:translateX(-50%);padding:2px 9px;border-radius:999px;background:rgba(43,35,64,.6);color:#fff;font-style:normal;font-size:10px;font-weight:900;letter-spacing:.4px;white-space:nowrap}
@keyframes fcsnap{0%{opacity:0;transform:scale(1.06)}60%{opacity:1}100%{transform:none}}
.fc-step[hidden]{display:none}
.fc-sel h2.fc-logo>span{display:block}
@media (max-height:420px){.fc-sel h2.fc-logo{font-size:28px!important;letter-spacing:1px!important}}
.fc-sum{flex:none;pointer-events:auto;cursor:pointer;align-self:center;display:flex;flex-direction:column;align-items:flex-start;padding:6px 16px;border-radius:18px;background:rgba(255,250,240,.9);box-shadow:0 3px 0 rgba(43,35,64,.18);font-weight:900;font-size:15px;line-height:1.2}
.fc-sum small{font-size:10px;font-weight:900;letter-spacing:.6px;color:rgba(43,35,64,.55)}
.shake{animation:fcshake .35s}
@keyframes fcshake{20%{transform:translateX(-6px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(3px)}}
.fc-earn{margin:6px 0 0;font-weight:900;font-size:15px}
.fc-earn b{color:#e8a700}
.fc-new{display:inline-block;margin:4px 3px 0;padding:3px 10px;border-radius:999px;background:#7ee36b;color:#fff;font-size:12px;font-weight:900;-webkit-text-stroke:0;box-shadow:0 2px 0 rgba(43,35,64,.2)}
@media (max-height:420px){.fc-world .arw{height:36px;width:30px}.fc-world .name{min-height:36px;min-width:120px;font-size:14px}}
.fc-pad{position:absolute;inset:0;pointer-events:none}
.fc-left .fc-pad{transform:scaleX(-1)}
.fc-left .fc-pad .fc-btn{transform:scaleX(-1)}
.fc-left .fc-pad .fc-btn.down{transform:scaleX(-1) translateY(3px)}
.fc-big .fc-throw{width:118px;height:118px;right:max(14px,calc(var(--fc-sa-right) + 6px));bottom:max(16px,var(--fc-sa-bottom));font-size:16px}
.fc-big .fc-special{width:92px;height:92px;right:max(144px,calc(var(--fc-sa-right) + 134px));bottom:max(122px,calc(var(--fc-sa-bottom) + 112px));font-size:13px}
.fc-big .fc-jump{width:88px;height:88px;right:max(146px,calc(var(--fc-sa-right) + 136px));bottom:max(22px,var(--fc-sa-bottom));font-size:16px}
.fc-big .fc-item{width:74px;height:74px;right:max(34px,calc(var(--fc-sa-right) + 24px));bottom:max(148px,calc(var(--fc-sa-bottom) + 138px));font-size:11px}
.fc-big .fc-dive{width:76px;height:76px;right:max(248px,calc(var(--fc-sa-right) + 238px));bottom:max(132px,calc(var(--fc-sa-bottom) + 122px));font-size:15px}
/* The Patrol Python's PURSUIT stands a little lower, clear of TOWER. */
.fc-big .cop .fc-dive{bottom:max(112px,calc(var(--fc-sa-bottom) + 102px))}
.fc-big .fc-medic{width:74px;height:74px;right:max(248px,calc(var(--fc-sa-right) + 238px));bottom:max(30px,calc(var(--fc-sa-bottom) + 20px))}
.fc-left .fc-hint{left:auto;right:max(18px,var(--fc-sa-right))}
.fc-menu .fc-pause,.fc-pause.hide{display:none!important}
.fc-pause i{width:6px;height:16px;border-radius:2px;background:#fff}
.fc-card .box{max-height:calc(100% - 16px);overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y}
.fc-card .box.wide{max-width:min(720px,94vw);width:min(720px,94vw)}
.fc-card h1.sm{font-size:28px}
.fc-menu-list{display:flex;flex-direction:column;align-items:stretch;gap:8px;margin-top:8px;min-width:220px}
.fc-menu-list .go.alt{background:#fff;color:${PALETTE.ink};box-shadow:0 4px 0 rgba(43,35,64,.22);border:2px solid rgba(43,35,64,.1)}
.fc-tabs{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin:4px 0 10px}
.fc-tabs .tab{padding:8px 14px;border-radius:999px;background:rgba(43,35,64,.08);color:rgba(43,35,64,.75);font-weight:900;font-size:12px;letter-spacing:.8px;cursor:pointer;user-select:none}
.fc-tabs .tab.on{background:#46b4e8;color:#fff;box-shadow:0 3px 0 rgba(43,35,64,.22)}
.fc-panes{min-height:120px}
.fc-keys{display:grid;grid-template-columns:1fr 1fr;gap:4px 22px;margin:8px 0 6px;text-align:left}
.fc-keys .krow{display:flex;align-items:center;gap:8px;min-height:30px}
.fc-keys .krow span{flex:1;font-weight:800;font-size:13px}
.fc-keys .krow.hd{min-height:14px}
.fc-keys .krow.hd i{width:84px;text-align:center;font-style:normal;font-weight:900;font-size:10px;letter-spacing:1px;color:rgba(43,35,64,.5)}
.fc-keys .kchip{width:84px;box-sizing:border-box;padding:6px 4px;border-radius:9px;background:rgba(43,35,64,.08);text-align:center;font-weight:900;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;box-shadow:inset 0 -2px 0 rgba(43,35,64,.12)}
.fc-keys .kchip.moved{background:#e2f3fc;color:#1d6f99}
.fc-keys .kchip.wait{background:#ffd166;color:${PALETTE.ink};font-size:10px;animation:fcwait .9s ease-in-out infinite alternate}
@keyframes fcwait{from{opacity:1}to{opacity:.55}}
@media (max-width:560px){.fc-keys{grid-template-columns:1fr}}
.fc-ds .fc-keys{grid-template-columns:1fr;gap:2px}
.fc-ring{position:fixed;display:none;z-index:2147483000;pointer-events:none;box-sizing:border-box;border:3px solid #ffd166;box-shadow:0 0 0 2px ${PALETTE.ink},inset 0 0 0 2px ${PALETTE.ink};border-radius:14px;animation:fcring 1.1s ease-in-out infinite alternate}
.fc-ring.still{animation:none}
@keyframes fcring{from{border-color:#ffd166}to{border-color:#fff3c4}}
/* The key for a button: a small cap on its lower rim, made like the rest of the kit. */
.fc-kh{-webkit-text-stroke:0;position:absolute;left:50%;bottom:-16px;transform:translateX(-50%);display:none;min-width:22px;height:18px;padding:0 6px;box-sizing:border-box;border-radius:7px;background:${QUIET};color:#fff;font-family:inherit;font-weight:900;font-size:11px;line-height:18px;letter-spacing:.2px;text-align:center;white-space:nowrap;pointer-events:none;box-shadow:inset 0 1.5px 0 rgba(255,255,255,.22),0 0 0 2px ${PALETTE.ink}}
/* Where the buttons keep their cluster, ROLL's and LOOP's caps hang on their left side, clear of the button under them. */
:is(.fc-roll,.fc-loop)>.fc-kh{left:1px;bottom:50%;transform:translate(-50%,50%)}
/* With keys or a gamepad on a big screen no thumb decides where the buttons go: they stand in one row, the attack last and
   largest. What comes and goes (ITEM, GRAB, a flag's TOSS) is at the far end, so the rest never move. */
@media (min-width:1000px) and (min-height:500px){
html:not(.fc-ds) :is(.fc-dev-keys,.fc-dev-pad) .fc-pad{display:flex;justify-content:flex-end;align-items:flex-end;gap:10px;padding:0 max(20px,calc(var(--fc-sa-right) + 12px)) max(28px,calc(var(--fc-sa-bottom) + 20px))}
html:not(.fc-ds) :is(.fc-dev-keys,.fc-dev-pad) .fc-pad .fc-btn{position:relative;inset:auto!important;flex:none;order:2;width:61px!important;height:61px!important}
html:not(.fc-ds) :is(.fc-dev-keys,.fc-dev-pad) .fc-pad :is(.fc-toss,.fc-sprint,.fc-coverbtn,.fc-grab,.fc-item){order:0}
html:not(.fc-ds) :is(.fc-dev-keys,.fc-dev-pad) .fc-pad :is(.fc-tower,.fc-medic){order:1}
html:not(.fc-ds) :is(.fc-dev-keys,.fc-dev-pad) .fc-pad .fc-btn:not(.cd){padding-bottom:7px;font-size:10.5px}
html:not(.fc-ds) :is(.fc-dev-keys,.fc-dev-pad) .fc-pad .fc-btn:not(.cd)::before{top:37%;width:54%;height:54%}
html:not(.fc-ds) :is(.fc-dev-keys,.fc-dev-pad) .fc-pad .fc-throw:not(.cd){padding-bottom:12px;font-size:13px}
html:not(.fc-ds) :is(.fc-dev-keys,.fc-dev-pad) .fc-pad .fc-kh{left:50%;bottom:-16px;transform:translateX(-50%)}
html:not(.fc-ds) :is(.fc-dev-keys,.fc-dev-pad) .fc-pad .fc-jump{order:3}
html:not(.fc-ds) :is(.fc-dev-keys,.fc-dev-pad) .fc-pad .fc-special{order:4}
html:not(.fc-ds) :is(.fc-dev-keys,.fc-dev-pad) .fc-pad .fc-throw{order:5;width:90px!important;height:90px!important}
}
.fc-dev-keys .fc-kh,.fc-dev-pad .fc-kh{display:block}
.fc-kh.pad{border-radius:999px}
.fc-kh.b0{background:#3cbf7a;color:#fff}
.fc-kh.b1{background:#e8455b;color:#fff}
.fc-kh.b2{background:#46b4e8;color:#fff}
.fc-kh.b3{background:#ffd166;color:${PALETTE.ink}}
.fc-menu .fc-kh{display:none!important}
.fc-card .foot{display:flex;flex-direction:column;align-items:center}
@media (max-height:440px){.fc-card .foot{flex-direction:row;justify-content:center;gap:14px;margin-top:6px}.fc-card .foot .small,.fc-card .foot .go{margin-top:0}}
.fc-link{padding:7px 14px;border-radius:999px;background:${PALETTE.ink};color:#fff;font-weight:900;font-size:12px;letter-spacing:.6px;cursor:pointer;white-space:nowrap}
.fc-menu-list .go{margin-top:0}
.fc-swap{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:6px;margin:8px 0 4px;padding:10px 6px 6px;max-height:calc(100vh - 190px);overflow-y:auto;-webkit-overflow-scrolling:touch;border-radius:16px;background:rgba(24,20,40,.62);text-align:left}
.fc-swap .fc-tile .perk{display:none}
.fc-swap .fc-tile .tag{position:absolute;top:-8px;right:6px;padding:1px 6px;border-radius:999px;background:${PALETTE.ink};color:#fff;font-size:9px;font-weight:900;letter-spacing:.5px}
.fc-swap .fc-tile.on .tag{background:#ffd166;color:${PALETTE.ink}}
.fc-grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 18px;text-align:left}
@media (max-width:560px){.fc-grid{grid-template-columns:1fr}}
.fc-grid h3{grid-column:1/-1;margin:8px 0 0;font-size:11px;font-weight:900;letter-spacing:1px;color:rgba(43,35,64,.5)}
.fc-opt{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:40px;font-weight:800;font-size:14px}
.fc-opt input[type=range]{flex:1;max-width:170px;height:28px;accent-color:#46b4e8}
.fc-opt .fc-seg{flex:none}
.fc-opt .seg{pointer-events:auto;padding:6px 10px;border-radius:999px;font-weight:900;font-size:11px;letter-spacing:.3px;border:2px solid transparent;cursor:pointer}
.fc-note{grid-column:1/-1;margin:-4px 0 2px;font-size:11px;font-weight:700;opacity:.6}
.fc-opt .seg.on{background:#fffaf0;border-color:${PALETTE.ink}}
.fc-tog{pointer-events:auto;position:relative;flex:none;width:52px;height:30px;border-radius:999px;background:rgba(43,35,64,.2);transition:background .15s;cursor:pointer}
.fc-tog::after{content:"";position:absolute;left:3px;top:3px;width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 2px 0 rgba(43,35,64,.2);transition:transform .15s}
.fc-tog.on{background:#3cbf7a}
.fc-tog.on::after{transform:translateX(22px)}
/* The title: the cast (titlecast.ts) on the left, and down the right the name, a line, a big PLAY and chunky tiles
   (each an icon on a colored disc), with Leave tucked in the corner. A soft shade behind the menu keeps it readable
   over any island. */
.fc-title{--col:min(49vw,480px);--gut:max(3.2vw,var(--fc-sa-right));position:absolute;inset:0;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:max(12px,var(--fc-sa-top)) var(--gut) max(18px,var(--fc-sa-bottom)) calc(100vw - var(--col) - var(--gut))}
.fc-title::before{content:"";position:absolute;top:0;right:0;bottom:0;width:66%;z-index:-1;pointer-events:none;background:linear-gradient(to left,rgba(24,34,92,.26),rgba(24,34,92,.12) 55%,rgba(24,34,92,0))}
.fc-title .fc-logo{margin:2px 0 0;flex-wrap:nowrap;font-size:min(68px,6.4vw)!important;line-height:1;font-weight:900;color:#fff;-webkit-text-stroke:10px ${PALETTE.ink};paint-order:stroke fill;text-shadow:0 6px 0 ${PALETTE.ink},0 12px 18px rgba(30,22,56,.35);gap:0 4px}
.fc-title .fc-logo .a{color:#5aa6ff}
.fc-title .fc-logo .b{color:#ff5f6d}
.fc-title .fc-logo .flag{transform:scale(1.6) rotate(6deg);margin:0 10px}
.fc-title .tag{font-weight:800;font-size:14px;letter-spacing:.3px;color:#fff;-webkit-text-stroke:0;padding:5px 16px;border-radius:999px;background:rgba(43,35,64,.62);box-shadow:0 3px 0 rgba(43,35,64,.2)}
.fc-title .menu{pointer-events:auto;margin-top:6px;display:flex;flex-direction:column;align-items:stretch;gap:20px;width:100%}
.fc-title .row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 12px}
.fc-title .item{position:relative;display:flex;align-items:center;min-width:0;border-radius:20px;color:#fff;font-weight:900;line-height:1;white-space:nowrap;border:3px solid ${PALETTE.ink};cursor:pointer;outline:none;transition:transform .14s cubic-bezier(.3,1.6,.5,1),box-shadow .14s}
.fc-title .item .lb{display:block;font-size:17px;letter-spacing:.6px;-webkit-text-stroke:4px ${PALETTE.ink};paint-order:stroke fill;text-shadow:0 2px 0 ${PALETTE.ink}}
.fc-title .item svg{display:block;flex:none;overflow:visible}
/* One grid for all four: the name bottom left, its picture big and breaking out of the top right. */
.fc-title .row .item{--edge:0 5px 0 ${PALETTE.ink};--art:72px;--lb:min(19px,2.05vw);height:88px;padding:0 10px 13px 13px;align-items:flex-end;background:radial-gradient(circle at 80% 30%,rgba(255,255,255,.55),rgba(255,255,255,0) 52%),linear-gradient(175deg,var(--c1),var(--c2));box-shadow:inset 0 3px 0 rgba(255,255,255,.5),inset 0 -6px 0 rgba(43,35,64,.2),var(--edge),0 11px 18px rgba(30,22,56,.3)}
.fc-title .item.online{--c1:#5cc0ff;--c2:#2373ea}
.fc-title .item.chal{--c1:#ffb04a;--c2:#f0621c}
.fc-title .item.book{--c1:#ff8fb6;--c2:#e93a7b}
.fc-title .item.gear{--c1:#4fd9c4;--c2:#12938f}
.fc-title .row .lb{position:relative;z-index:1;font-size:var(--lb)}
.fc-title .row .ic{position:absolute;right:5px;top:-22px;width:var(--art);height:var(--art);transform:rotate(7deg);filter:drop-shadow(0 4px 0 rgba(43,35,64,.28));transition:transform .18s cubic-bezier(.3,1.8,.5,1);pointer-events:none}
.fc-title .item .ic svg{width:100%;height:100%}
.fc-title .row .item.book,.fc-title .row .item.gear{--art:54px;--lb:min(16px,1.8vw);height:60px}
.fc-title .row .item.book .ic,.fc-title .row .item.gear .ic{top:-12px}
.fc-title .item .badge{position:absolute;top:-11px;left:-7px;padding:4px 9px 5px;border-radius:999px;background:#fff;color:${PALETTE.ink};font-size:13px;letter-spacing:.2px;border:2.5px solid ${PALETTE.ink};box-shadow:0 2px 0 ${PALETTE.ink};transform:rotate(-6deg)}
.fc-title .row .item.sel,.fc-title .row .item:hover{--edge:0 8px 0 ${PALETTE.ink};transform:translateY(-3px)}
.fc-title .item.sel .ic,.fc-title .item:hover .ic{transform:rotate(-4deg) scale(1.12)}
.fc-title .row .item:active{--edge:0 2px 0 ${PALETTE.ink};transform:translateY(3px)}
.fc-title .item.play{justify-content:center;color:${PALETTE.ink};gap:12px;padding:15px 20px 18px;border-radius:26px;border-width:4px;background:repeating-linear-gradient(-55deg,rgba(255,255,255,.17) 0 12px,rgba(255,255,255,0) 12px 26px),linear-gradient(180deg,#ffe46b 0%,#ffc61f 58%,#ffad0f 100%);box-shadow:inset 0 4px 0 rgba(255,255,255,.6),inset 0 -7px 0 rgba(200,104,0,.32),0 7px 0 ${PALETTE.ink},0 16px 26px rgba(30,22,56,.36);animation:fcplay 1.8s ease-in-out infinite}
.fc-title .item.play svg{width:36px;height:36px}
.fc-title .item.play .lb{padding-left:4px;font-size:44px;letter-spacing:4px;-webkit-text-stroke:0;text-shadow:0 2px 0 rgba(255,255,255,.45)}
.fc-title .item.play:active{transform:translateY(4px);animation:none}
.fc-title .item.play.sel{background:repeating-linear-gradient(-55deg,rgba(255,255,255,.22) 0 12px,rgba(255,255,255,0) 12px 26px),linear-gradient(180deg,#fff08f 0%,#ffcf33 58%,#ffb21a 100%)}
@keyframes fcplay{50%{transform:scale(1.04)}}
.fc-title .item.leave{position:absolute;top:max(12px,var(--fc-sa-top));left:max(12px,var(--fc-sa-left));gap:6px;padding:7px 14px 7px 10px;border-radius:999px;border:2.5px solid rgba(255,255,255,.85);background:rgba(43,35,64,.66);color:#fff;box-shadow:0 3px 0 rgba(43,35,64,.3)}
.fc-title .item.leave svg{width:16px;height:16px}
.fc-title .item.leave .lb{font-size:12px;-webkit-text-stroke:0;text-shadow:none}
.fc-title .item.leave.sel,.fc-title .item.leave:hover{transform:none;background:rgba(43,35,64,.86);box-shadow:0 3px 0 rgba(43,35,64,.3)}
@keyframes fcbreath{50%{transform:scale(1.05)}}
.fc-today-row{flex:none;display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;max-width:min(94vw,680px)}
.fc-today{flex:none;pointer-events:auto;display:flex;align-items:center;gap:8px;padding:6px 7px 6px 16px;border-radius:999px;background:#fffaf0;border:3px solid #ffd166;box-shadow:0 4px 0 rgba(43,35,64,.2);cursor:pointer;max-width:min(92vw,480px)}
.fc-today b{font-size:15px;font-weight:900;letter-spacing:.3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fc-today em{font-style:normal;font-size:12px;font-weight:900;padding:3px 9px;border-radius:999px;background:#ffd166;white-space:nowrap}
.fc-today.done{border-color:#7ee36b}
.fc-today.done em{background:#7ee36b;color:#fff}
.fc-today.hot{animation:fcbreath 1.8s ease-in-out infinite}
.fc-today.chal{border-color:#46b4e8}
.fc-today.chal em{background:#46b4e8;color:#fff}
.fc-today.chal.done{border-color:#7ee36b}
.fc-today.chal.done em{background:#7ee36b;color:#fff}
.fc-daily{margin:8px 0 0;padding:6px 10px;border-radius:14px;background:rgba(255,209,102,.25);font-weight:900;font-size:13px}
.fc-daily.done{background:rgba(126,227,107,.3)}
.fc-title .foot{position:absolute;right:max(14px,var(--fc-sa-right));bottom:max(6px,var(--fc-sa-bottom));font-size:10px;font-weight:800;letter-spacing:.4px;color:rgba(255,255,255,.62)}
.fc-title.out{animation:fcout .3s ease-in forwards}
@keyframes fcout{to{opacity:0;transform:scale(1.08)}}
@media (max-height:420px){.fc-today{padding:3px 5px 3px 12px}.fc-today b{font-size:13px}.fc-title{gap:6px}.fc-title .fc-logo{font-size:44px!important}.fc-title .fc-logo .flag{transform:scale(1.1)}.fc-title .menu{gap:18px}.fc-title .row{gap:15px 10px}.fc-title .row .item{--art:58px;height:72px;padding-bottom:11px}.fc-title .row .item.book,.fc-title .row .item.gear{--art:46px;height:50px}.fc-title .row .ic{top:-18px}.fc-title .item.play{padding:9px 18px 12px}.fc-title .item.play svg{width:28px;height:28px}.fc-title .item.play .lb{font-size:33px}.fc-title .tag{font-size:12px}}
@media (max-height:320px){.fc-title{gap:4px}.fc-title .fc-logo{font-size:min(34px,6.4vw)!important}.fc-title .tag{display:none}.fc-title .menu{gap:14px}.fc-title .row{gap:12px 8px}.fc-title .row .item{--art:42px;height:54px;padding:0 6px 9px 9px;border-radius:15px}.fc-title .row .item.book,.fc-title .row .item.gear{--art:35px;height:38px}.fc-title .row .ic{top:-13px}.fc-title .row .item.book .ic,.fc-title .row .item.gear .ic{top:-9px}.fc-title .item .lb{-webkit-text-stroke-width:3px}.fc-title .item .badge{padding:2px 6px 3px;font-size:10.5px}.fc-title .item.play{padding:5px 14px 8px}.fc-title .item.play svg{width:20px;height:20px}.fc-title .item.play .lb{font-size:24px;-webkit-text-stroke:0}}
.fc-how{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:8px 0}
@media (max-width:560px){.fc-how{grid-template-columns:repeat(2,1fr)}}
.fc-how div{padding:8px;border-radius:14px;background:rgba(43,35,64,.06);font-size:12px;font-weight:700;line-height:1.25;color:rgba(43,35,64,.8)}
.fc-how>div>div{padding:0;background:none;border-radius:0}
.fc-tabs.tight{gap:5px}
.fc-tabs.tight .tab{padding:7px 10px;font-size:11px;letter-spacing:.5px}
.fc-how b{display:inline-flex;align-items:center;justify-content:center;min-width:44px;height:26px;margin-bottom:4px;padding:0 8px;border-radius:999px;color:#fff;font-size:11px;font-weight:900}
.fc-steps{text-align:left;margin:8px auto;padding-left:22px;font-size:15px;font-weight:800;line-height:1.6;max-width:360px}
.fc-back{pointer-events:auto}
.fc-sel .fc-back{background:#fffaf0;color:${PALETTE.ink};border:2.5px solid ${PALETTE.ink};box-shadow:0 3px 0 ${PALETTE.ink}}
.fc-vig{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .5s ease-out}
.fc-pops{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.fc-pop{position:absolute;font-weight:900;font-size:22px;-webkit-text-stroke:2px ${PALETTE.ink};paint-order:stroke fill;white-space:nowrap;animation:fcfloat 1s ease-out forwards}
.fc-pop.hit{font-size:15px;-webkit-text-stroke:1.4px ${PALETTE.ink};letter-spacing:.6px;text-transform:lowercase;animation:fchit .65s ease-out forwards}
.fc-pop.ko{font-size:26px;-webkit-text-stroke:2.4px ${PALETTE.ink};letter-spacing:1px;animation:fcfloat 1.15s cubic-bezier(.2,1.35,.4,1) forwards}
.fc-pop.streak{font-size:23px;-webkit-text-stroke:2px ${PALETTE.ink};text-shadow:0 0 14px rgba(255,159,28,.85);animation:fcfloat 1.25s ease-out forwards}
.fc-pop.shutdown{font-size:25px;-webkit-text-stroke:2.2px ${PALETTE.ink};text-shadow:0 0 16px rgba(70,180,232,.9);animation:fcfloat 1.25s ease-out forwards}
@keyframes fchit{0%{transform:translate(-50%,-10%) scale(.7);opacity:0}22%{transform:translate(-50%,-65%) scale(1.12);opacity:1}100%{transform:translate(-50%,-150%) scale(.95);opacity:0}}
.fc-pop.boom{font-size:30px;-webkit-text-stroke:2.6px ${PALETTE.ink};letter-spacing:1px;text-shadow:0 3px 0 rgba(43,35,64,.25);animation:fcboom 1s cubic-bezier(.2,1.5,.45,1) forwards}
@keyframes fcboom{0%{transform:translate(-50%,-50%) rotate(var(--tilt,0deg)) scale(.3);opacity:0}18%{transform:translate(-50%,-70%) rotate(var(--tilt,0deg)) scale(1.18);opacity:1}35%{transform:translate(-50%,-80%) rotate(calc(var(--tilt,0deg) * -.5)) scale(.96);opacity:1}100%{transform:translate(-50%,-150%) rotate(var(--tilt,0deg)) scale(1.02);opacity:0}}
.fc-fuse{position:absolute;left:0;top:0;font-weight:900;font-size:17px;line-height:1;color:#fff;-webkit-text-stroke:1.6px ${PALETTE.ink};paint-order:stroke fill;font-variant-numeric:tabular-nums;white-space:nowrap;pointer-events:none;transform-origin:50% 100%;will-change:transform;transition:color .15s}
.fc-ds .fc-fuse{font-size:12px;-webkit-text-stroke:1.2px ${PALETTE.ink}}
.fc-ds .fc-pop.boom{font-size:20px!important;-webkit-text-stroke:1.8px ${PALETTE.ink}}
@keyframes fcfloat{0%{transform:translate(-50%,-30%) scale(.5);opacity:0}20%{transform:translate(-50%,-80%) scale(1.15);opacity:1}100%{transform:translate(-50%,-220%) scale(1);opacity:0}}
.fc-results .fc-stats b,.fc-results .fc-pill b{font-variant-numeric:tabular-nums}
.fc-results h1{animation:fcwiggle 1.2s ease-in-out .4s 2}
@keyframes fcwiggle{25%{transform:rotate(-4deg) scale(1.06)}75%{transform:rotate(4deg) scale(1.06)}}
.fc-next{margin:6px auto 0;max-width:340px}
.fc-next small{display:block;font-size:10px;font-weight:900;letter-spacing:.5px;color:rgba(43,35,64,.6)}
.fc-next i{display:block;height:10px;margin-top:3px;border-radius:5px;background:rgba(43,35,64,.12);overflow:hidden}
.fc-next u{display:block;height:100%;border-radius:5px;background:linear-gradient(90deg,#ffd166,#ff9f1c);transition:width 1s cubic-bezier(.3,1,.5,1)}
@media (max-height:380px){.fc-menu-list{flex-direction:row;flex-wrap:wrap;justify-content:center}.fc-card h1.sm{font-size:22px}.fc-how div{padding:6px;font-size:11px}}
@media (max-height:300px){.fc-mode small,.fc-size small,.fc-world .name small{display:none}.fc-mode,.fc-size{min-height:30px;padding:2px 10px;font-size:13px}.fc-world .name{min-height:30px}.fc-world .arw{height:30px}.fc-tile .bar{display:none}.fc-tiles{padding-top:6px}.fc-play{padding:10px 18px;font-size:18px}}
@media (max-height:260px){.fc-group>label{display:none}.fc-pts{display:none}}

/* DS mode: phone upright, the game on a top screen and the map and buttons on a bottom one. */
html.fc-ds,html.fc-ds body{background:linear-gradient(180deg,#f1edf7,#d9d2e8)}
html.fc-ds #app{border-radius:10px;overflow:hidden;box-shadow:0 0 0 5px ${PALETTE.ink},0 0 0 7px rgba(255,255,255,.65),0 8px 18px 6px rgba(43,35,64,.16)}
.fc-dsb,.fc-hinge{display:none;position:absolute}
.fc-ds .fc-dsb{display:block;left:var(--dsx);top:var(--dsb);width:var(--dsw);height:var(--dsbh);border-radius:10px;background:radial-gradient(circle at 2px 2px,rgba(43,35,64,.07) 1.2px,transparent 1.8px) 0 0/16px 16px,linear-gradient(180deg,#f7fbfe,#e2edf7);box-shadow:0 0 0 5px ${PALETTE.ink},0 0 0 7px rgba(255,255,255,.65),inset 0 2px 8px rgba(43,35,64,.12),0 8px 18px 6px rgba(43,35,64,.16)}
.fc-ds .fc-hinge{display:block;left:calc(var(--dsx) + 18px);width:calc(var(--dsw) - 36px);top:calc(var(--dst) + var(--dsh) + 11px);height:8px;border-radius:999px;background:linear-gradient(180deg,#d6cee6,#b9afd0);box-shadow:inset 0 1px 0 rgba(255,255,255,.8),0 1px 0 rgba(43,35,64,.18)}
.fc-hinge i{position:absolute;top:50%;width:6px;height:6px;margin-top:-3px;border-radius:50%}
.fc-hinge .on{left:10px;background:#7ee36b;box-shadow:0 0 6px 1px #7ee36b}
.fc-hinge .chg{right:10px;background:#ffb347;opacity:.75}
.fc-ds .fc-chip{padding:4px 8px;border-radius:9px;font-size:11px}
.fc-ds .fc-map-mag{height:26px;padding:0 7px 0 6px;font-size:11px;border-width:1.5px}
.fc-ds .fc-map-mag svg{width:12px;height:12px}
.fc-ds .fc-qbtn{height:30px;min-width:34px;padding:0 8px;font-size:11px;border-radius:9px}
.fc-ds .fc-qbar button{min-height:26px;padding:3px 7px;font-size:11px}
.fc-ds .fc-call{top:calc(var(--dst) + var(--dsh) * .36);width:calc(var(--dsw) - 20px);font-size:22px;-webkit-text-stroke:1.5px ${PALETTE.ink};line-height:1.05;text-align:center;white-space:normal}
.fc-ds .fc-count{top:calc(var(--dst) + var(--dsh) * .5);font-size:68px;-webkit-text-stroke:3px ${PALETTE.ink}}
.fc-ds .fc-pop{font-size:15px;-webkit-text-stroke:1.4px ${PALETTE.ink}}
.fc-ds .fc-pop.hit{font-size:11px;-webkit-text-stroke:1px ${PALETTE.ink}}
.fc-ds .fc-pop.ko{font-size:18px;-webkit-text-stroke:1.6px ${PALETTE.ink}}
.fc-ds .fc-pop.streak{font-size:16px;-webkit-text-stroke:1.5px ${PALETTE.ink}}
.fc-ds .fc-pop.shutdown{font-size:17px;-webkit-text-stroke:1.5px ${PALETTE.ink}}
.fc-ds .fc-vig{left:var(--dsx);top:var(--dst);width:var(--dsw);height:var(--dsh);right:auto;bottom:auto;border-radius:10px}
.fc-ds .fc-sb{font-size:11px;gap:4px}
.fc-ds .fc-sb .col{padding:2px 4px 3px;border-radius:7px}
.fc-ds .fc-sb .hd,.fc-ds .fc-sb .r{grid-template-columns:minmax(0,1fr) 22px;height:14px;padding:0 2px}
.fc-ds .fc-sb.open .hd,.fc-ds .fc-sb.open .r{grid-template-columns:minmax(0,1fr) 20px 16px 24px 16px}
.fc-ds .fc-sb .hd{font-size:11px}
.fc-ds .fc-sb .hd b small{font-size:11px}
.fc-ds .fc-map{right:auto;border-radius:10px;background:transparent;box-shadow:none}
/* The map fills the bottom screen; the buttons float over it as tinted glass, and the lens canvas under them (lens.ts)
   bends the map through each one so nothing on it is ever hidden. */
.fc-lens{position:absolute;display:none;pointer-events:none;border-radius:10px}
.fc-ds .fc-lens{display:block}
.fc-menu .fc-lens{display:none!important}
.fc-ds .fc-btn{opacity:1;border:2px solid rgba(255,255,255,.85);box-shadow:inset 0 1px 1px rgba(255,255,255,.7),inset 0 -2px 4px rgba(43,35,64,.18),0 3px 8px rgba(43,35,64,.22);text-shadow:0 1px 2px rgba(43,35,64,.9),0 0 3px rgba(43,35,64,.6);transition:transform .18s cubic-bezier(.3,1.6,.5,1)}
.fc-ds .fc-btn.down{transform:scale(.92);box-shadow:inset 0 1px 1px rgba(255,255,255,.7),inset 0 -1px 3px rgba(43,35,64,.18),0 1px 4px rgba(43,35,64,.22)}
.fc-ds .fc-jump{background:rgba(70,180,232,.46)}
.fc-ds .fc-throw{background:rgba(255,107,91,.46)}
.fc-ds .fc-special{background:rgba(240,130,15,.46)}
.fc-ds .fc-tower{background:rgba(91,110,225,.46)}
.fc-ds .fc-dive{background:rgba(47,181,176,.46)}
.fc-ds .fc-item{background:rgba(150,150,170,.3)}
.fc-ds .fc-pad .fc-item.has{background:linear-gradient(135deg,rgba(255,107,154,.55),rgba(255,179,71,.55))}
.fc-ds .fc-medic{background:rgba(60,191,122,.46)}
.fc-ds .fc-roll{background:rgba(74,155,224,.46)}
.fc-ds .fc-loop{background:rgba(138,116,214,.46)}
.fc-ds .fc-pad .fc-boost{background:linear-gradient(to top,rgba(255,159,28,.6) var(--fill),rgba(143,163,184,.3) var(--fill))}
.fc-ds .fc-pad .fc-boost.on{background:linear-gradient(to top,rgba(255,209,102,.7) var(--fill),rgba(143,163,184,.3) var(--fill))}
.fc-ds .fc-stick{border:2px solid rgba(255,255,255,.8);background:transparent}
.fc-ds .fc-knob{background:rgba(255,255,255,.12);border:2px solid rgba(255,255,255,.9);box-sizing:border-box;box-shadow:0 3px 8px rgba(43,35,64,.25)}
.fc-ds .fc-sb .col{background:rgba(255,255,255,.64);box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.9),0 2px 6px rgba(43,35,64,.18)}
.fc-ds .fc-sb.open .col{background:rgba(255,255,255,.86)}
.fc-ds .fc-pad{left:var(--dsx);top:var(--dsb);width:var(--dsw);height:var(--dsbh);right:auto;bottom:auto}
.fc-ds .fc-throw{width:88px;height:88px;right:6px;bottom:8px;font-size:13px}
.fc-ds .fc-special{width:72px;height:72px;right:102px;bottom:10px;font-size:11.5px}
.fc-ds .fc-jump{width:62px;height:62px;right:16px;bottom:104px;font-size:12px}
.fc-ds .fc-tower{width:52px;height:52px;right:108px;bottom:90px;font-size:11px}
.fc-ds .fc-item{width:54px;height:54px;right:20px;top:10px;bottom:auto;font-size:11px}
.fc-ds .fc-dive{width:54px;height:54px;right:20px;top:70px;bottom:auto;font-size:11px}
/* The medic's FLAG button sits in the right hand column, under Item; a medic who can dive gets Dive in the top corner instead. */
.fc-ds .fc-medic{width:54px;height:54px;right:20px;top:70px;left:auto;bottom:auto;font-size:11px}
.fc-ds .fc-medic b{font-size:15px}
.fc-ds .fc-pad.medic .fc-dive{left:10px;top:var(--under);right:auto;width:50px;height:50px}
.fc-ds .fc-big .fc-throw{width:96px;height:96px;right:4px;bottom:6px;font-size:14px}
.fc-ds .fc-big .fc-special{width:78px;height:78px;right:108px;bottom:8px;font-size:12px}
.fc-ds .fc-big .fc-jump{width:66px;height:66px;right:14px;bottom:110px;font-size:12.5px}
.fc-ds .fc-big .fc-tower{width:56px;height:56px;right:114px;bottom:94px;font-size:11px}
.fc-ds .fc-big .fc-item{width:58px;height:58px;right:16px;top:8px;font-size:11px}
.fc-ds .fc-big .fc-dive{width:58px;height:58px;right:16px;top:72px;font-size:11px}
.fc-ds .fc-big .fc-medic{width:58px;height:58px;right:16px;top:72px;font-size:11px}
.fc-ds .fc-big .fc-pad.medic .fc-dive{left:10px;top:var(--under);width:52px;height:52px}
.fc-ds .fc-hitmark,.fc-ds .fc-dmglayer{top:calc(var(--dst) + var(--dsh) * .5)}
.fc-ds .fc-toss{width:50px;height:50px;right:108px;bottom:150px;font-size:10px;background:rgba(39,199,133,.6)}
.fc-ds .fc-sprint{width:50px;height:50px;right:108px;bottom:92px;font-size:10px;background:rgba(255,159,28,.6)}
.fc-ds .fc-toss b,.fc-ds .fc-sprint b{font-size:14px}
/* On all but the tallest phones the map is short, and its middle, where you are, reaches down to those buttons. There ROLL,
   LOOP and TOWER stand in a second column by the thumb instead, and what a flyer needs less often goes under the board. */
@media (max-height:860px){
.fc-ds .fc-hud :is(.fc-roll,.fc-loop,.fc-tower){width:49px;height:49px;right:83px;bottom:98px}
.fc-ds .fc-hud .fc-loop{bottom:152px}
.fc-ds .fc-hud.fc-big :is(.fc-roll,.fc-tower){bottom:106px}
.fc-ds .fc-hud.fc-big .fc-loop{bottom:159px}
.fc-ds .fc-hud .fc-pad.air :is(.fc-tower,.fc-sprint){left:10px;right:auto;top:var(--under);bottom:auto}
.fc-ds .fc-hud .fc-pad.air .fc-toss,.fc-ds .fc-hud .fc-pad.air.medic .fc-tower{left:66px;right:auto;top:var(--under);bottom:auto}
.fc-ds .fc-hud .fc-pad.air.medic .fc-sprint{top:calc(var(--under) + 56px)}
}
.fc-ds .fc-hint{left:calc(var(--dsx) + 8px);bottom:calc(var(--dsbb) + 44px);width:max(114px,calc(var(--dsw) * .28));text-align:center;font-size:11px;line-height:1.15}
.fc-ds .fc-left .fc-hint{left:auto;right:calc(var(--dsx) + 8px)}
.fc-ds .fc-rotate{display:none!important}
.fc-ds .fc-title{justify-content:flex-start;gap:6px;padding-left:16px;padding-right:16px;padding-top:calc(var(--dst) + var(--dsh) - 52px);padding-bottom:calc(var(--dsbb) + 28px)}
.fc-ds .fc-title .fc-logo{font-size:36px!important;-webkit-text-stroke:7px ${PALETTE.ink};text-shadow:0 4px 0 ${PALETTE.ink}}
.fc-ds .fc-title .fc-logo .flag{transform:scale(.95);margin:0 4px}
.fc-ds .fc-title .tag{margin-top:auto;font-size:11px;padding:3px 10px;max-width:calc(var(--dsw) - 20px);text-align:center}
.fc-ds .fc-title::before{display:none}
.fc-ds .fc-title .menu{margin-top:0;width:min(300px,calc(var(--dsw) - 24px));gap:8px}
.fc-ds .fc-title .menu{gap:18px}
.fc-ds .fc-title .row .item{--art:46px;--lb:13px;height:58px;padding:0 6px 10px 10px}
.fc-ds .fc-title .row .item.book,.fc-ds .fc-title .row .item.gear{--art:38px;--lb:12px;height:42px}
.fc-ds .fc-title .row .ic{top:-14px}
.fc-ds .fc-title .row .item.book .ic,.fc-ds .fc-title .row .item.gear .ic{top:-9px}
.fc-ds .fc-title .item.play{padding:9px 12px 12px}
.fc-ds .fc-title .item.play svg{width:26px;height:26px}
.fc-ds .fc-title .item.play .lb{font-size:31px}
@media (min-height:720px){.fc-ds .fc-title .menu{width:min(352px,calc(var(--dsw) - 24px));gap:22px}.fc-ds .fc-title .row{gap:18px 12px}.fc-ds .fc-title .row .item{--art:74px;--lb:16px;height:92px;padding:0 8px 13px 12px}.fc-ds .fc-title .row .item.book,.fc-ds .fc-title .row .item.gear{--art:52px;--lb:13.5px;height:60px}.fc-ds .fc-title .row .ic{top:-22px}.fc-ds .fc-title .item.play{padding:14px 12px 17px}.fc-ds .fc-title .item.play svg{width:32px;height:32px}.fc-ds .fc-title .item.play .lb{font-size:40px}}
.fc-ds .fc-title .item.leave .lb{font-size:11px}
.fc-ds .fc-title .item.leave{top:calc(var(--dst) + 8px);left:calc(var(--dsx) + 8px);padding:6px 11px 6px 8px;box-shadow:none}
.fc-ds .fc-title .item.leave svg{width:14px;height:14px}
.fc-ds .fc-title .foot{right:calc(var(--dsx) + 14px);bottom:calc(var(--dsbb) + 8px);font-size:9.5px;color:rgba(43,35,64,.5)}
.fc-ds .fc-sel{padding:calc(var(--dsb) + 5px) calc(var(--dsx) + 5px) calc(var(--dsbb) + 5px);gap:4px}
.fc-ds .fc-sel h2.fc-logo{display:none}
.fc-ds .fc-pts{font-size:9.5px;padding:2px 8px;max-width:100%;white-space:normal;text-align:center;line-height:1.25}
.fc-ds .fc-today{padding:4px 6px 4px 10px;gap:5px;max-width:100%;border-width:2px}
.fc-ds .fc-today b{font-size:11px}
.fc-ds .fc-today em{font-size:9.5px;padding:2px 6px}
.fc-ds .fc-modechip{font-size:10px;padding:3px 9px;gap:5px;max-width:100%;border-width:2px}
.fc-ds .fc-modechip i{width:8px;height:8px}
.fc-ds .fc-modechip small{font-size:9.5px}
.fc-ds .fc-mcard{padding:5px 7px 6px;border-radius:13px;border-width:2.5px;box-shadow:0 3px 0 ${PALETTE.ink}}
.fc-ds .fc-mcard b{font-size:14px;-webkit-text-stroke-width:4px}
.fc-ds .fc-mcard .tag{left:5px;top:5px;font-size:9.5px;padding:3px 6px}
.fc-ds .fc-mcard :is(.blurb,.who),.fc-ds .few .tag:not(.rec,.lock){display:none}
.fc-ds .fc-mapgrid{grid-template-columns:1fr 1fr;grid-auto-rows:104px;gap:9px 8px;padding:4px 4px 8px;overflow-y:auto;align-content:start;-webkit-overflow-scrolling:touch;touch-action:pan-y}
.fc-ds .fc-sel:is(.modes,.maps)::before{display:none}
.fc-ds .fc-modegrid{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 9px;padding:13px 5px 8px}
.fc-ds .fc-modecard{min-height:80px;padding:6px 8px 10px;border-radius:15px;gap:2px}
.fc-ds .fc-modecard .ic{top:-12px;right:4px;width:54px;height:54px}
.fc-ds .fc-modecard b{font-size:16px;-webkit-text-stroke-width:3.5px}
.fc-ds .fc-modecard .blurb{font-size:min(10.5px,2.4vw);letter-spacing:-.1px}
.fc-ds .fc-modecard .meta{display:none}
.fc-ds .fc-modecard .tag{left:7px;top:7px;padding:3px 6px;font-size:9px}
.fc-ds .fc-mapview i{font-size:9.5px;padding:2px 7px}
.fc-ds .fc-mapview b{font-size:9.5px;padding:2px 6px}
.fc-ds .fc-mk-detail .stats{display:none}
.fc-ds .fc-mk-wrap{gap:4px}
.fc-ds .fc-mk-detail{order:-1;padding:7px 10px;border-radius:12px}
.fc-ds .fc-mk-detail .hd b{font-size:14px}
.fc-ds .fc-mk-detail .perk,.fc-ds .fc-mk-detail .kit{font-size:11px}
.fc-ds .fc-mk-detail .kit{flex-direction:column}
.fc-ds .fc-tile .role{font-size:9.5px;margin-top:2px}
.fc-ds .fc-tile .lock{left:3px;right:3px;bottom:4px;padding:2px 3px}
.fc-ds .fc-tile .lock b,.fc-ds .fc-tile .lock span{font-size:9px}
.fc-ds .fc-mk-grid{display:flex;gap:6px;padding:6px;border-radius:12px;overflow-x:auto;touch-action:pan-x;scrollbar-width:none}
.fc-ds .fc-mk-grid::-webkit-scrollbar{display:none}
.fc-ds .fc-mk-grid .fc-tile{flex:0 0 92px;width:92px;padding:4px 5px 5px;border-radius:10px}
.fc-ds .fc-mk-grid .fc-rider{flex:0 0 84px;width:84px;border-radius:12px;border-width:2.5px}
.fc-ds .fc-mk-grid .fc-rider b{font-size:11px}
.fc-ds .fc-tile{width:92px}
.fc-ds .fc-tile b{font-size:10.5px}
.fc-ds .fc-tile .cls{width:6px;height:6px}
.fc-ds .fc-tile .bar{font-size:9px;gap:3px;margin-top:1.5px}
.fc-ds .fc-tile .bar span{width:20px}
.fc-ds .fc-tile .bar i{height:4px}
.fc-ds .fc-tile .perk{font-size:9.5px;line-height:1.1;margin-top:2px}
.fc-ds .fc-tile .lock{font-size:8.5px;padding:3px 6px}
.fc-ds .fc-mk-dock{padding:5px 7px;gap:5px;border-radius:14px;box-shadow:0 3px 0 rgba(43,35,64,.22)}
.fc-ds .fc-mk-opts{gap:4px 6px}
.fc-ds .fc-group{gap:2px}
.fc-ds .fc-group>label{font-size:9.5px;letter-spacing:.6px}
.fc-ds .fc-seg{gap:2px;padding:2px;border-radius:9px}
.fc-ds .fc-setup{margin-top:auto;gap:4px 8px;padding:4px 6px 6px;border-radius:14px}
.fc-ds .fc-mode,.fc-ds .fc-size{min-width:0;min-height:24px;padding:2px 6px;font-size:10.5px;border-radius:7px}
.fc-ds .fc-mode small,.fc-ds .fc-size small{display:none}
.fc-ds .fc-horde-ctrl{font-size:9.5px;padding:2px 6px;gap:4px;border-radius:8px}
.fc-ds .fc-horde-ctrl input[type=range]{width:48px}
.fc-ds .fc-mk-actions{width:100%;justify-content:space-between;gap:6px}
.fc-ds .fc-sum{padding:4px 9px;border-radius:11px;font-size:11px;min-width:0;flex:1 1 auto;max-width:100%}
.fc-ds .fc-sum small{font-size:9.5px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc-ds .fc-sum span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc-ds .fc-world .name{min-width:100px;min-height:28px;font-size:12px}
.fc-ds .fc-world .arw{width:26px;height:28px;font-size:16px}
.fc-ds .fc-row{margin-top:2px;width:100%}
.fc-ds .fc-play{margin-left:2px;padding:8px 14px;font-size:14px;border-width:2px;box-shadow:0 3px 0 rgba(43,35,64,.26)}
.fc-ds .fc-card .box{padding:12px 14px;border-radius:16px;max-width:min(calc(var(--dsw) - 6px),94vw);width:min(calc(var(--dsw) - 6px),94vw)}
.fc-ds .fc-card h1{font-size:24px;-webkit-text-stroke:1.5px ${PALETTE.ink}}
.fc-ds .fc-card h1.sm{font-size:19px}
.fc-ds .fc-card p{font-size:12px;margin:4px 0}
.fc-ds .fc-card .go{margin-top:8px;padding:8px 16px;font-size:14px;box-shadow:0 3px 0 rgba(43,35,64,.25)}
.fc-ds .fc-card .small{font-size:11px;padding:4px 10px}
.fc-ds .fc-menu-list{gap:6px;min-width:0}
.fc-ds .fc-board{gap:6px;margin:5px 0 4px}
.fc-ds .fc-pill{min-width:70px;padding:4px 10px 5px;border-radius:12px}
.fc-ds .fc-pill small{font-size:9.5px}
.fc-ds .fc-pill b{font-size:22px}
.fc-ds .fc-vs{font-size:9px}
.fc-ds .fc-stats{flex-wrap:wrap;gap:4px}
.fc-ds .fc-stats div{min-width:44px;padding:3px 5px;border-radius:9px}
.fc-ds .fc-stats b{font-size:14px}
.fc-ds .fc-stats small{font-size:9.5px}
.fc-ds .fc-earn{font-size:12px}
.fc-ds .fc-new{font-size:10px;padding:2px 7px}
.fc-ds .fc-next small{font-size:9.5px}
.fc-ds .fc-daily{font-size:11px;padding:4px 8px}
.fc-ds .fc-players span{font-size:10px;padding:2px 7px}
.fc-ds .fc-grid{grid-template-columns:1fr;gap:2px}
.fc-ds .fc-grid h3{font-size:9.5px;margin-top:6px}
.fc-ds .fc-opt{min-height:30px;font-size:11.5px;gap:6px}
.fc-ds .fc-opt .seg{padding:4px 7px;font-size:9.5px}
.fc-ds .fc-opt input[type=range]{max-width:115px;height:22px}
.fc-ds .fc-note{font-size:9.5px}
.fc-ds .fc-tog{width:40px;height:24px}
.fc-ds .fc-tog::after{width:18px;height:18px}
.fc-ds .fc-tog.on::after{transform:translateX(16px)}
.fc-ds .fc-set{font-size:12px}
.fc-ds .fc-set input{min-width:110px;height:22px}
.fc-ds .fc-how{gap:5px}
.fc-ds .fc-how div{padding:6px;font-size:10px}
.fc-ds .fc-how b{min-width:36px;height:20px;font-size:9.5px}
.fc-ds .fc-steps{font-size:12px;line-height:1.45}
@media (max-height:760px){.fc-ds .fc-tile .perk{display:none}}
.fc-rotate .ds{pointer-events:auto;margin-top:2px;padding:14px 24px;border:3px solid ${PALETTE.ink};border-radius:999px;background:repeating-linear-gradient(-55deg,rgba(255,255,255,.17) 0 10px,rgba(255,255,255,0) 10px 22px),linear-gradient(180deg,#ffe46b 0%,#ffc61f 58%,#ffad0f 100%);color:${PALETTE.ink};font-size:17px;font-weight:900;box-shadow:inset 0 3px 0 rgba(255,255,255,.6),0 5px 0 ${PALETTE.ink};cursor:pointer}
.fc-rotate small{display:block;font-size:13.5px;font-weight:800;opacity:.85}
.fc-rotate .or{font-size:15px;font-weight:900;text-shadow:0 1px 4px rgba(20,16,80,.8)}

/* ── The match's pieces ─────────────────────────────────────────────────────────────────────────────────────────────
   The game view belongs to the game. Where each piece stands, and how big it may be, comes from clearview.ts as --v-*. */
.fc-top{position:absolute;left:var(--v-score-x);top:var(--v-score-y);width:var(--v-score-w);height:var(--v-score-h);display:flex;pointer-events:auto;font-size:calc(var(--v-score-h)*.56)}
.fc-team{flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;gap:5px;border:2.5px solid ${PALETTE.ink};font-weight:800;font-size:1em;line-height:1;color:#fff;-webkit-text-stroke:.2em ${PALETTE.ink};paint-order:stroke fill;font-variant-numeric:tabular-nums;white-space:nowrap;box-shadow:inset 0 2px 0 rgba(255,255,255,.35),inset 0 -3px 0 rgba(43,35,64,.2)}
.fc-team.sun{border-radius:calc(var(--v-score-h)*.42) 0 0 calc(var(--v-score-h)*.42);margin-right:-4px}
.fc-team.moon{border-radius:0 calc(var(--v-score-h)*.42) calc(var(--v-score-h)*.42) 0;margin-left:-4px}
.fc-team .ic{flex:none;width:1.05em;height:1.05em;background:${hudArt("sun")} center/contain no-repeat}
.fc-timer{position:relative;z-index:1;flex:none;display:flex;align-items:center;justify-content:center;gap:4px;min-width:3.5em;padding:0 7px;border:2.5px solid ${PALETTE.ink};border-radius:calc(var(--v-score-h)*.32);background:#fffaf0;font-weight:800;font-size:1em;line-height:1;font-variant-numeric:tabular-nums;white-space:nowrap}
.fc-timer.goal{font-size:.86em}
.fc-timer small{font-size:.72em;letter-spacing:.3px;opacity:.62}
.fc-timer.dom{color:#fff}
/* Horde: which wave, and how many are left of it. */
.fc-top.horde .sun{display:none}
.fc-top.horde .fc-team{font-size:.86em}
.fc-ds .fc-team .ic,.fc-tiny .fc-team .ic{display:none}
.fc-hearts{position:absolute;left:var(--v-hearts-x);top:var(--v-hearts-y);width:var(--v-hearts-w);height:var(--v-hearts-h);display:flex;flex-wrap:wrap;align-content:flex-start;gap:1px;font-size:var(--v-heart);line-height:1;-webkit-text-stroke:.2em ${PALETTE.ink};paint-order:stroke fill}
.fc-hearts i{width:var(--v-heart);height:calc(var(--v-heart) + 1px)}
/* One chip beside the hearts: your ship while you fly off it, else your combo, else your streak. */
.fc-hud :is(.fc-myship,.fc-combo,.fc-streak,.fc-snowy){position:absolute;left:var(--v-chip-x);top:var(--v-chip-y);width:var(--v-chip-w);height:var(--v-chip-h);display:none;align-items:center;justify-content:center;gap:4px;padding:0 6px;border-radius:999px;background:rgba(43,35,64,.62);color:#fff;font-weight:900;font-size:11px;line-height:1;letter-spacing:.2px;white-space:nowrap;overflow:hidden;pointer-events:none;border:0;box-shadow:none;animation:none}
.fc-hud[data-chip="ship"] .fc-myship,.fc-hud[data-chip="combo"] .fc-combo,.fc-hud[data-chip="streak"] .fc-streak,.fc-hud[data-chip="snow"] .fc-snowy{display:flex}
.fc-hud .fc-snowy{background:rgba(36,128,184,.9)}
.fc-hud .fc-snowy.cold{background:rgba(94,120,150,.92)}
.fc-snowy b{color:#c9f4ff}
.fc-hud .fc-snowy.beat{background:rgba(40,62,140,.92)}
.fc-snowy.beat b{color:#ffe066}
.fc-btn.tugs{outline:3px solid #ffe066;outline-offset:2px;animation:fcgetout .22s ease-in-out infinite alternate}
.fc-still .fc-btn.tugs{animation:none}
.fc-myship u{width:24px}
.fc-combo b{color:#ffd166}
.fc-combo.hot b{color:#ff9f1c}
.fc-combo i{flex:1;height:4px;border-radius:2px;background:rgba(255,255,255,.25);overflow:hidden}
.fc-combo u{display:block;height:100%;background:#ffb347}
.fc-hud .fc-streak.hot{background:rgba(214,84,24,.86)}
/* Conquest's zones: a square each, filling up in the color of whoever is taking it. The one you stand in says how it goes. */
.fc-cflags{position:absolute;left:var(--v-zones-x);top:var(--v-zones-y);width:var(--v-zones-w);height:var(--v-zones-h);display:none;align-items:center;justify-content:center;gap:4px;color:#fff;pointer-events:none}
.fc-cflags.on{display:flex}
.fc-cflag{flex:none;display:flex;align-items:center;height:100%}
.fc-cflag i{width:calc(var(--v-zones-h) - 1px);height:calc(var(--v-zones-h) - 1px);border-radius:5px;display:flex;align-items:center;justify-content:center;font-style:normal;font-size:11px;font-weight:900;line-height:1;background:rgba(43,35,64,.62);border:1.5px solid rgba(255,255,255,.75);color:#fff}
.fc-cflag span{display:none;padding:0 6px 0 8px;margin-left:-4px;height:calc(100% - 3px);align-items:center;border-radius:0 6px 6px 0;background:rgba(43,35,64,.7);font-size:10px;font-weight:900;letter-spacing:.2px;white-space:nowrap}
.fc-cflag.here i{position:relative;z-index:1;border-color:#fff}
.fc-cflag.here span{display:flex}
/* The one message: a short see-through line. Which one shows is data-line (pickLine in clearview.ts). */
.fc-hud .fc-line{position:absolute;left:calc(var(--v-line-x) + var(--v-line-w)/2);top:var(--v-line-y);right:auto;bottom:auto;width:max-content;max-width:var(--v-line-w);height:var(--v-line-h);margin:0;transform:translateX(-50%);display:none!important;flex-direction:row;align-items:center;justify-content:center;gap:6px;padding:0 10px;border:0;border-radius:999px;background:rgba(43,35,64,.6);color:#fff;font-weight:800;font-size:12px;line-height:1;letter-spacing:.2px;text-align:center;white-space:nowrap;overflow:hidden;box-shadow:none;opacity:1;pointer-events:none;z-index:3}
.fc-hud[data-line="alert"] .fc-alert.on,.fc-hud[data-line="out"] .fc-out,.fc-hud[data-line="tide"] .fc-tide,.fc-hud[data-line="work"] .fc-revbar,.fc-hud[data-line="tip"] .fc-coach,.fc-hud[data-line="steer"] .fc-hint,.fc-hud[data-line="chat"] .fc-comms,.fc-hud[data-line="goal"] .fc-goal,.fc-hud[data-line="power"] .fc-power,.fc-hud[data-line="boss"] .fc-stryker,.fc-hud[data-line="cover"] .fc-cover,.fc-hud[data-line="feed"] .fc-feed{display:flex!important}
.fc-hud:is([data-line="news"],[data-line="land"]) .fc-tick{display:block!important}
.fc-hud .fc-alert{background:rgba(218,38,56,.9);animation:fcalert .35s ease-in-out infinite}
.fc-hud .fc-alert.tail{background:rgba(196,96,12,.9);animation:none}
.fc-hud .fc-tide{background:rgba(22,98,146,.92);font-weight:900}
.fc-hud .fc-tide::before{content:"\\25B2";font-size:9px}
.fc-hud .fc-tide.out::before{content:"\\25BC"}
.fc-hud .fc-tide.go{background:rgba(196,96,12,.92)}
.fc-hud .fc-goal{background:rgba(255,209,102,.9);color:${PALETTE.ink}}
.fc-hud .fc-goal.done{background:#7ee36b}
.fc-line small{font-size:11px;font-weight:700;opacity:.85}
.fc-line .fc-face,.fc-alert .face i{width:18px;height:18px;margin:0;border-width:1.5px}
.fc-phone .fc-alert .who,.fc-slim .fc-alert .far,.fc-ds .fc-alert .who,.fc-phone .fc-alert.side .far{display:none}
.fc-stryker .hdr{display:flex;align-items:center;gap:7px}
.fc-stryker .bar,.fc-revbar i{flex:none;display:block;width:56px;height:6px;border-radius:3px;background:rgba(255,255,255,.25);overflow:hidden}
.fc-stryker .bar u{border-radius:3px}
.fc-feed div,.fc-comms .line{display:none;align-items:center;white-space:nowrap}
.fc-feed div:last-child,.fc-comms .line:last-child{display:flex}
.fc-feed div.mine{color:#ffe08a}
.fc-hud .fc-hint::before{width:16px;height:16px;border-width:2px;background:radial-gradient(circle at 62% 40%,#ffd166 0 3px,${PALETTE.ink} 3.4px 4.6px,rgba(255,255,255,.2) 5px)}
.fc-hud .fc-tick{padding:0;background:none;overflow:visible;width:120px;perspective:260px;transition:width .25s ease}
.fc-tick .cube{position:absolute;inset:0;transform-style:preserve-3d;transform:translateZ(calc(var(--v-line-h)/-2))}
.fc-tick .cube.roll{transition:transform .42s cubic-bezier(.34,1.35,.55,1);transform:translateZ(calc(var(--v-line-h)/-2)) rotateX(-90deg)}
.fc-tick .face{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:5px;padding:0 9px;border-radius:999px;font-weight:900;font-size:var(--tick-font,12px);letter-spacing:.3px;white-space:nowrap;overflow:hidden;color:#fff;-webkit-backface-visibility:hidden;backface-visibility:hidden}
.fc-tick .front{transform:translateZ(calc(var(--v-line-h)/2))}
.fc-tick .top{transform:rotateX(90deg) translateZ(calc(var(--v-line-h)/2))}
.fc-tick-m{position:absolute;left:-999px;top:0;visibility:hidden;padding:0 9px;font-weight:900;font-size:12px;letter-spacing:.3px;white-space:nowrap}
.fc-tiny .fc-line{font-size:11.5px;padding:0 8px}
/* Upright the strip between the screens carries it, off the view; a tip takes the scoreboard's place below, a little bigger. */
.fc-ds .fc-hud .fc-line{font-size:11.5px;background:${PALETTE.ink}}
.fc-ds .fc-hud .fc-alert{background:#da2638}
.fc-ds .fc-hud .fc-alert.tail{background:#c4600c}
.fc-ds .fc-hud .fc-goal{background:#ffd166}
.fc-ds .fc-hud .fc-tide{background:#166292}
.fc-ds .fc-hud .fc-tide.go{background:#c4600c}
.fc-ds .fc-hud .fc-tick{background:none}
.fc-ds .fc-hud .fc-coach{left:var(--v-tip-x);top:var(--v-tip-y);width:var(--v-tip-w);max-width:none;height:auto;min-height:34px;max-height:var(--v-tip-h);transform:none;padding:8px 12px;border-radius:12px;background:rgba(43,35,64,.88);font-size:14px;line-height:1.2;white-space:normal}
.fc-ds .fc-hud:is(.fc-tipping,.fc-spawning) .fc-sb:not(.open){opacity:0;pointer-events:none}
.fc-ds .fc-hud .fc-hint{display:flex!important;left:calc(var(--dsx) + 8px);top:auto;bottom:calc(var(--dsbb) + 44px);transform:none;height:auto;width:max(98px,calc(var(--dsw)*.28));max-width:none;padding:5px 10px 5px 6px;white-space:normal;background:rgba(43,35,64,.8);font-size:11px;line-height:1.15}
.fc-ds .fc-hud.fc-left .fc-hint{left:auto;right:calc(var(--dsx) + 8px)}
.fc-ds .fc-hud .fc-hint.gone{display:none!important}
/* Pause and PING, small in the corner. */
.fc-pause{width:42px;height:38px;display:flex;align-items:center;justify-content:center;gap:5px;padding:0!important;border:0}
.fc-top-left{gap:10px;z-index:2}
.fc-top-left .fc-pause{position:relative;z-index:1}
.fc-hud .fc-top-left .fc-qbtn{height:38px}
.fc-phone .fc-qbtn.ping,.fc-ds .fc-qbtn.ping{min-width:0;width:40px;padding:0;font-size:0;gap:0}
.fc-phone .fc-qbtn.ping .fc-kh,.fc-ds .fc-qbtn.ping .fc-kh{font-size:11px}
.fc-phone .fc-qbtn.ping::before,.fc-ds .fc-qbtn.ping::before{margin:0}
.fc-tiny .fc-top-left{top:max(7px,var(--fc-sa-top))}
.fc-tiny .fc-pause,.fc-hud.fc-tiny .fc-top-left .fc-qbtn.ping{width:36px;height:32px}
.fc-ds .fc-top-left{top:calc(var(--dst) + 6px);left:calc(var(--dsx) + 6px);gap:8px}
.fc-ds .fc-pause,.fc-ds .fc-hud .fc-top-left .fc-qbtn.ping{width:29px;height:25px;border-radius:9px;gap:4px}
.fc-ds .fc-pause i{width:4px;height:11px}
.fc-ds .fc-qbtn.ping::before{width:16px;height:16px}
/* The corner map. On a phone a tap on it zooms, and its zoom shows small in its corner. */
.fc-map{position:absolute;left:var(--v-map-x);top:var(--v-map-y);width:var(--v-map-w);height:var(--v-map-h);border-radius:12px;background:rgba(255,255,255,.55)}
.fc-map-mag{position:absolute;left:calc(var(--v-map-x) - 11px);top:calc(var(--v-map-y) + 2px);transform:translateX(-100%);pointer-events:auto;display:inline-flex;align-items:center;gap:4px;height:34px;padding:0 10px 0 8px;border-radius:12px;color:#fff;font-family:inherit;font-weight:800;font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap;cursor:pointer;border:0;z-index:3;transition:background .15s ease}
.fc-hud.fc-phone .fc-map{pointer-events:auto!important}
.fc-hud.fc-phone .fc-map-mag{left:calc(var(--v-map-x) + var(--v-map-w) - 3px);top:calc(var(--v-map-y) + var(--v-map-h) - 3px);transform:translate(-100%,-100%);height:auto;padding:1px 4px;border-radius:6px;background:rgba(43,35,64,.6);box-shadow:none;font-size:9px;pointer-events:none}
.fc-hud.fc-phone .fc-map-mag svg{display:none}
.fc-hud.fc-tiny .fc-sb:not(.open){display:none}
/* Knocked out in Conquest: where to come back, along the bottom edge, or on the lower screen. */
.fc-spawnbar{position:absolute;left:max(10px,var(--fc-sa-left));bottom:max(8px,var(--fc-sa-bottom));display:none;align-items:center;gap:6px;padding:5px 8px;border-radius:12px;background:rgba(43,35,64,.72);color:#fff;pointer-events:auto;z-index:3}
.fc-left .fc-spawnbar{left:auto;right:max(10px,var(--fc-sa-right))}
.fc-hud:not(.fc-desk) .fc-spawnbar small{display:none}
.fc-hud:not(.fc-desk) .fc-spawnbar .row{gap:4px}
.fc-hud:not(.fc-desk) .fc-spawnbar button{min-width:27px;height:27px;padding:0 6px;font-size:11px;border-width:1.5px}
.fc-desk .fc-spawnbar .short,.fc-hud:not(.fc-desk) .fc-spawnbar .long{display:none}
.fc-phone .fc-spawnbar{padding:0;background:none;bottom:max(10px,var(--fc-sa-bottom))}
.fc-hud.fc-phone .fc-spawnbar button:not(.on){background:rgba(43,35,64,.62)}
.fc-hud.fc-tiny .fc-spawnbar button{position:relative;min-width:25px;height:25px;padding:0 5px;background:rgba(43,35,64,.62)}
.fc-hud.fc-tiny .fc-spawnbar button.on{background:${TEAMS[0].color}}
.fc-hud.fc-tiny.fc-spawning :is(.fc-cflags,.fc-hearts,.fc-out span){display:none}
.fc-ds .fc-hud .fc-spawnbar{left:calc(var(--dsx) + 10px);right:auto;top:var(--v-tip-y);bottom:auto;width:calc(var(--dsw) - 20px);padding:10px 0;background:none}
.fc-ds .fc-hud .fc-spawnbar button:not(.on){background:rgba(43,35,64,.72)}
/* On a phone each has a finger's width to itself, and a zone that isn't yours leaves its place empty. */
.fc-hud:not(.fc-desk) .fc-spawnbar .row{gap:17px;flex-wrap:nowrap}
.fc-ds .fc-hud .fc-spawnbar .row{flex-wrap:wrap}
.fc-hud:not(.fc-desk) .fc-spawnbar button{position:relative}
.fc-hud:not(.fc-desk) .fc-spawnbar button::after{content:"";position:absolute;inset:-10px -9.5px}
.fc-hud:not(.fc-desk) .fc-spawnbar button:disabled{visibility:hidden}
/* So do pause, PING and the score, which look smaller than a finger. */
.fc-hud:not(.fc-desk) :is(.fc-pause,.fc-qbtn.ping){position:relative}
.fc-hud:not(.fc-desk) :is(.fc-pause,.ping,.fc-top)::after{content:"";position:absolute;inset:-7px -5px}
.fc-ds .fc-hud .fc-top-left .fc-pause::after{inset:-15px -5px -10px -17px}
.fc-ds .fc-hud .fc-qbtn.ping::after{inset:-11px -13px -9px -4px}
.fc-ds .fc-hud.fc-hud .fc-top::after{inset:-15px 0 -6px}
/* A daily challenge cleared mid match: one line, its name. The full card is for the menus. */
.fc-hud:not(.fc-menu) .fc-chal-host{left:calc(var(--v-line-x) + var(--v-line-w)/2);top:var(--v-line-y);width:max-content;max-width:var(--v-line-w);display:none}
.fc-hud[data-line="done"] .fc-chal-host{display:flex!important}
.fc-hud:not(.fc-menu) .fc-chal-drop{border-width:0;border-radius:999px;box-shadow:none;background:#ffd166}
.fc-hud:not(.fc-menu) .fc-chal-drop>:not(.fc-chal-body),.fc-hud:not(.fc-menu) :is(.fc-chal-medal,.fc-chal-kicker,.fc-chal-desc){display:none}
.fc-hud:not(.fc-menu) .fc-chal-body{padding:0 12px;height:var(--v-line-h)}
.fc-hud:not(.fc-menu) .fc-chal-title{margin:0;font-size:12px}
.fc-hud:not(.fc-menu) .fc-chal-title::before{content:"\\2713 "}
/* On a phone sideways every thumb button gets its place and size from thumbs.ts, so these are only for the words on it. */
.fc-hud.fc-phone.fc-phone .fc-pad .fc-btn:not(.fc-throw,.fc-jump,.cd){font-size:11px}
.fc-hud.fc-tiny.fc-tiny .fc-pad .fc-btn:not(.fc-throw,.fc-jump,.cd){font-size:10.5px}
.fc-hud.fc-tiny.fc-tiny .fc-pad .fc-btn:not(.fc-throw,.fc-jump,.cd) small{font-size:7px;letter-spacing:0;-webkit-text-stroke-width:2.6px}
/* A button that can do nothing now is out of the way: ITEM with none held, GRAB with nobody in reach, all of them while
   you're knocked out. It keeps its place, and pops back there the moment it works. */
.fc-pad .fc-btn{transition:opacity .14s,scale .2s cubic-bezier(.3,1.7,.5,1)}
.fc-ds .fc-pad .fc-btn{transition:transform .18s cubic-bezier(.3,1.6,.5,1),opacity .14s,scale .2s cubic-bezier(.3,1.7,.5,1)}
.fc-hud .fc-pad .fc-btn.aside,.fc-hud .fc-pad.off .fc-btn{opacity:0!important;scale:.5;pointer-events:none;animation:none}
.fc-still .fc-pad .fc-btn{transition:none}
/* Upright, a short lower screen: the right hand column fits FIRE, JUMP, one more and ITEM, none over another. */
.fc-ds .fc-hud.fc-short.fc-short .fc-pad .fc-btn.fc-throw{width:84px;height:84px;right:6px;bottom:6px}
.fc-ds .fc-hud.fc-short.fc-short .fc-pad .fc-btn.fc-jump{width:56px;height:56px;right:18px;bottom:94px}
.fc-ds .fc-hud.fc-short.fc-short .fc-pad .fc-btn:is(.fc-boost,.fc-dive,.fc-medic){width:48px;height:48px;left:auto;right:20px;top:auto;bottom:154px}
.fc-ds .fc-hud.fc-short.fc-short .fc-pad.medic .fc-btn.fc-dive{left:10px;right:auto;top:var(--under);bottom:auto}
/* The patrol truck's mode button: its words are longer than the others'. */
.fc-pad.cop .fc-btn.fc-dive{font-size:11px;letter-spacing:-.2px}
.fc-big .fc-pad.cop .fc-btn.fc-dive{font-size:13px}
.fc-ds .fc-pad.cop .fc-btn.fc-dive.fc-dive{font-size:9.5px;letter-spacing:-.3px}
.fc-ds .fc-hud.fc-short.fc-short .fc-pad .fc-btn.fc-item{width:46px;height:46px;right:20px;top:8px}
.fc-ds .fc-hud.fc-short.fc-short .fc-pad .fc-btn.fc-coverbtn{width:48px;height:48px;right:83px;bottom:152px}
.fc-ds .fc-hud.fc-short.fc-short .fc-pad:not(.air) .fc-btn.fc-toss{left:10px;right:auto;top:var(--under);bottom:auto}
.fc-ds .fc-hud.fc-short.fc-short .fc-pad.rig .fc-btn.fc-loop{width:48px;height:48px;left:auto;right:83px;top:auto;bottom:152px}
.fc-ds .fc-hud.fc-short.fc-short .fc-pad.rig .fc-btn.fc-coverbtn{left:66px;right:auto;top:var(--under);bottom:auto}
/* Upright, the Stealth Eagle's GRAB goes where TOSS does: it has no use for it with a flag. */
.fc-ds .fc-hud.fc-hud.fc-hud .fc-pad.air .fc-btn.fc-grab{width:50px;height:50px;left:66px;right:auto;top:var(--under);bottom:auto;font-size:10px}
/* One loud button, the attack. The rest are a dark see-through disc with their color in the ring and the picture, until they want
   you: an item to use, a teammate in reach, a way out from a rival on your tail, something locked on, or your own thumb on them.
   Then they're in color all over. While one reloads it's white, on a thinner disc. */
.fc-hud .fc-pad .fc-btn:not(${LOUD}){background:conic-gradient(rgba(30,23,54,.75) var(--p,360deg),rgba(30,23,54,.3) 0)!important;border:3px solid var(--own,#fffaf0)!important;box-shadow:0 0 0 1.5px rgba(30,23,54,.6)!important;-webkit-text-stroke-width:3px}
.fc-hud .fc-pad .fc-btn:not(${LOUD})::before{background-image:var(--tint,var(--plain))}
.fc-hud .fc-pad .fc-boost:not(${LOUD}){background:linear-gradient(to top,rgba(30,23,54,.75) var(--fill),rgba(30,23,54,.3) var(--fill))!important}
.fc-hud .fc-pad .fc-btn.cd:not(${LOUD}){background:conic-gradient(rgba(30,23,54,.55) var(--p,360deg),rgba(30,23,54,.2) 0)!important;border:2px solid rgba(255,255,255,.38)!important}
.fc-hud .fc-pad .fc-btn.cd:not(${LOUD})::before{background-image:var(--plain)}
/* How to work one is there at the start of a match, and while it's held. After that it's just its name. */
.fc-hud:not(.fc-fresh) .fc-pad .fc-btn:not(.down) .how{display:none}
.fc-pad .fc-btn.ready{animation:fcready .6s ease-out}
.fc-still .fc-pad .fc-btn.ready{animation:none}
@keyframes fcready{0%{box-shadow:0 0 0 0 rgba(255,255,255,.95)}100%{box-shadow:0 0 0 14px rgba(255,255,255,0)}}
/* None of the match shows behind the title, the pick screen or the results. */
.fc-hud.fc-menu.fc-menu :is(.fc-line,.fc-top,.fc-hearts,.fc-cflags,.fc-streak,.fc-combo,.fc-snowy,.fc-myship,.fc-map,.fc-map-mag,.fc-sb,.fc-btn,.fc-way,.fc-spawnbar,.fc-qwrap,.fc-koban,.fc-hitmark,.fc-dmglayer,.fc-hint){display:none!important}
/* Words over a rival's head, and a grenade's countdown, stay small. */
.fc-hud:not(.fc-desk) .fc-fuse{font-size:12px;-webkit-text-stroke-width:1.2px}
.fc-hud:not(.fc-desk) .fc-pop{font-size:13px;-webkit-text-stroke-width:1.3px}
.fc-hud:not(.fc-desk) .fc-pop.hit{font-size:11px}
.fc-hud:not(.fc-desk) .fc-pop:is(.ko,.streak,.shutdown){font-size:14px;letter-spacing:.3px;text-shadow:none}
`;

export interface DeathMark {
  x: number;
  z: number;
  expiresAt: number;
}

export interface CommsLine {
  who: string;
  team: 0 | 1;
  text: string;
  mine?: boolean;
}

export interface MapPing {
  x: number;
  z: number;
  color: string;
  at: number;
}

export interface Hud {
  update(m: Match, controls: Controls, camYaw: number, deathMarks?: readonly DeathMark[], dt?: number): void;
  call(text: string, color?: string): void;
  /** The big knockout banner: a title that punches in, a line under it, bigger for a higher `level` (1 to 3). */
  ko(title: string, sub: string, color: string, level: number): void;
  /** A line in the knockout feed: `a` knocked out `b`. */
  feed(line: FeedLine): void;
  /** A subtle quick-chat callout line in the battlefield comms strip. */
  comms(line: CommsLine): void;
  /** Drop a temporary expanding tactical ping ring on the minimap. */
  pingMap(x: number, z: number, color: string): void;
  /** Custom display-name resolver (maps online player seats & offline bot handles for the scoreboard). */
  setNameResolver(fn: (id: number) => string): void;
  /** Handler invoked when the human triggers a quick-chat ping (`1`–`4` or comms button). */
  setQuickChat(fn: (kind: QuickChatKind) => void): void;
  /**
   * After Play:
   * - Stage 1: Game Mode Selection (Capture, Conquest Control, Horde, Deathmatch, Hoard, Playful)
   * - Stage 2: Map Picker filtered to the maps playable for the selected game type
   * - Stage 3: Mario Kart-style Character Select with mode options & Settings dock, then PLAY
   */
  showSelect(
    current: string,
    setup: MatchSetup,
    progress: SelectInfo,
    onPick: (id: string) => void,
    onPlay: (setup: MatchSetup) => void,
    onWorld: (id: string, mode?: Mode) => void,
    onBack: () => void,
    daily?: TitleDaily,
    /** Have the rider picked do its celebration. */
    onCelebrate?: () => void,
    /** Open at the riders, and have each celebrate as it's picked. */
    ridersFirst?: boolean,
  ): void;
  /** The main menu over the live autonomous 3D game. */
  showTitle(points: number, actions: TitleActions): void;
  /** Today's Flag goal under the score while a daily match plays, or null to hide it. */
  setGoal(text: string | null, done?: boolean): void;
  /** The tide's about to turn: one line says so, before the coach or any news. `urgent`: you have to move. */
  tide(text: string, comingIn: boolean, urgent: boolean): void;
  /** New points total for a title screen already showing (an account save arrived). */
  titlePoints(points: number): void;
  /** Your site username, shown by your marker on the minimap ("You" until it comes). */
  setPlayerName(name: string): void;
  /** Open the pause menu (a tap on the pause button, or the app going to the background). */
  pause(): void;
  /** What Restart and Quit to menu do. */
  setPauseActions(actions: PauseActions): void;
  /** A soft colored glow round the screen edges. */
  flash(color: string, strength?: number): void;
  /** Text that floats up from a point on the screen (attacker-only hit/ko/streak/shutdown popups, or +points). */
  floatText(x: number, y: number, text: string, color?: string, variant?: "hit" | "ko" | "streak" | "shutdown" | "points" | "boom", scale?: number): void;
  /** This frame's fuse countdowns over rolling grenades: screen spot, seconds left, how near (0 to 1, for size). */
  fuses(list: readonly { x: number; y: number; left: number; near: number }[]): void;
  /** 3, 2, 1, GO! then onDone. */
  countdown(onDone: () => void): void;
  showResults(
    m: Match,
    stats: MatchStats,
    award: Award | null,
    onAgain: () => void,
    onChange: () => void,
    progress?: Progress,
    online?: OnlineResults,
    daily?: DailyResult,
  ): void;
  /** Takes the results card away (an online match starting while it shows). */
  clearResults(): void;
  /** Online matches can't pause: the menu says so and offers Leave instead of Restart and Quit. */
  setOnline(on: boolean): void;
  /** Where the online screens go. */
  readonly root: HTMLElement;
  /** Fit the HUD to DS mode's two screens, or back to the whole view (null). */
  layout(split: DsLayout | null): void;
  /** True while the rider tiles are up: the camera stands your rider to the left of them. */
  readonly pickingRider: boolean;
  /** True while the pause menu or a card over it is open; the match waits. */
  readonly paused: boolean;
  /** Camera distance multiplier from the Zoom setting (smaller is closer). */
  readonly camScale: number;
  /**
   * Hold the match (as paused) with the whole HUD hidden but for `keep`, for
   * photo mode and the end-of-match lineup; hold(false) gives everything
   * back. The music dips while held, unless `duck` is false.
   */
  hold(on: boolean, keep?: HTMLElement, duck?: boolean): void;
  /** The coach's tip (see coach.ts), or null for none. `praise` shows it as a quick "Nice!". */
  coach(text: string | null, praise?: boolean): void;
  /** Arrows at the screen's edge toward shots coming at you from off screen: each a point in page pixels and the arrow's angle. */
  threats(list: ReadonlyArray<{ x: number; y: number; angle: number }>): void;
  /** The Jet Raven's missile sights on screen at (x, y), `progress` of the way to a lock, or null to hide them. */
  lockOn(sight: { x: number; y: number; progress: number; locked: boolean; label?: string } | null): void;
  /** The Stealth Eagle's mini gun sights (see GunSight), or null to put them away. */
  gunSight(view: GunSight | null): void;
  /** The Tank Turtle's sniper view (see ScopeView), or null to put it away. */
  scope(view: ScopeView | null): void;
  /** The goal marker for this frame (see wayfind.ts), or null for none. */
  waypoint(w: WaypointView | null): void;
  /** The rival flyer you're after this frame, if they're in the picture: the marker and any words that can wait keep off them. */
  after(q: Quarry | null): void;
  /** Whether FIRE aboard the Shark Carrier is its bite just now (see bitebutton.ts). */
  jaws(on: boolean): void;
  /** How far down the game view its words reach, as a share of its height (see brimOf). */
  readonly brim: number;
  /** And how far to either side of its middle, in halves of its height (see brimWide). */
  readonly brimWide: number;
  /** The thumb buttons up over it now (see thumbsOf). */
  readonly thumbs: readonly ThumbSpot[];
  /** Open the scoreboard to everyone while held (Tab, or a pad's View button); false lets it close. */
  scoreboard(open: boolean): void;
  /** Drop down a celebratory notification banner when a Daily Challenge is achieved. */
  notifyChallenge(item: ChallengeCompletion): void;
  /** Center-screen crisp X hit-marker confirmation flash (white hit, crimson KO). */
  hitMarker(kind: "hit" | "ko"): void;
  /** Directional incoming damage arc around center viewport pointing toward attacker (0 = straight ahead). */
  damageDir(relAngleRad: number): void;
}

/** Where the goal is this frame, as main.ts sees it through the camera. */
/** The Tank Turtle's sniper view for the HUD: how far in, where the barrel points, and what to show round it. */
export interface ScopeView {
  /** How far into the view, 0 to 1. */
  k: number;
  /** Where the barrel points, in page pixels. */
  x: number;
  y: number;
  /** The 3D view's box on the page: the scope blacks out only that. */
  rect: { left: number; top: number; width: number; height: number };
  /** Radius in pixels of the ring a shot finds its mark within (it grows as the aim steadies). */
  ring: number;
  /** Aimed long enough for the ring to have grown full. */
  steady: boolean;
  /** A rival is in the ring and the cannon's loaded. */
  onTarget: boolean;
  /** How far off the barrel's line meets something ("64 m"), and how far it's tilted ("UP 12°"). */
  range: string;
  tilt: string;
  /** A note that the turret is LOCKED and a SALVO would go, or "". */
  turret: string;
  /** What to do now. */
  text: string;
  /** Rivals to pick out, in page pixels at the tops of their heads: one outside the glass is marked at its rim. */
  spots?: ReadonlyArray<{ x: number; y: number }>;
  /** Who is hitting you, from which way, and what to do about it (see underfire.ts). */
  hits?: readonly HitArrow[];
  warning?: Warning | null;
}

/**
 * The Stealth Eagle's gun sights, in page pixels: where its rounds are going (`pip`), and with a rival marked, a box
 * round them ([x, y, half its size]) and the spot to put the pip on (`lead`). `on` says that a round fired now would hit.
 */
export interface GunSight {
  pip: [number, number];
  lead?: [number, number];
  box?: [number, number, number];
  on: boolean;
  firing: boolean;
}

export interface WaypointView {
  goal: Goal;
  /** The point over the goal, projected: -1..1 across and up, `behind` the camera or not. */
  ndcX: number;
  ndcY: number;
  behind: boolean;
  /** Which way the goal lies from where the camera looks, radians clockwise from straight ahead. */
  turn: number;
  /** Your animal on the screen, in page pixels. */
  meX: number;
  meY: number;
  /** The game view in page pixels. */
  view: Box;
}

/** What the main menu's items do. Multiplayer and Leave game only show when given (and never on a portal). */
export interface TitleActions {
  onPlay(): void;
  onOnline?(): void;
  onLeave?(): void;
  /** The collection book: stars, mastery, acorns and the wardrobe. */
  onBook?(): void;
  /** Opens the Capture-the-Flag & Conquest Control Daily Challenges panel. */
  onChallenges?(): void;
  /** Optional live summary text for the title screen button (e.g. "2/4"). */
  challengesCount?: string;
}

/** Today's Flag, a line on the first pick screen. */
export interface TitleDaily {
  /** The goal in words. */
  goal: string;
  /** Days in a row so far (0 when there's no run going). */
  streak: number;
  /** Already cleared today. */
  done: boolean;
  /** Pulses, for a player sent here to play it (?daily=1). */
  hot: boolean;
  onPlay(): void;
  /** Daily Challenges quick badge ("2/4") and click handler. */
  challengesCount?: string;
  challengesDone?: boolean;
  onChallenges?(): void;
}

/** How a daily match went, for the results card. */
export interface DailyResult {
  goal: string;
  have: number;
  n: number;
  done: boolean;
  /** Bonus points paid by this match (0 if today was already cleared or the goal was missed). */
  bonus: number;
  streak: number;
}

/** The results card of an online match: its own buttons, and every real player's points. */
export interface OnlineResults {
  again: string;
  change: string;
  players: Array<{ name: string; score: number; mine: boolean; you: boolean }>;
}

export interface PauseActions {
  restart(): void;
  quit(): void;
  /** Photo mode: the match holds still while you frame a shot. */
  photo?(): void;
  /** Opens the Daily Challenges progress drawer during a match. */
  challenges?(): void;
  /**
   * "Change character": the rides you may take here, the one you're on, and the one waiting for your next
   * respawn (""); pick queues one (your current ride cancels). Null where you can't change (online, daily runs).
   */
  character?(): { current: string; queued: string; options: string[]; pick(id: string): void } | null;
}

/**
 * The Text size setting: the words in the match's messages and on the cards
 * grow by --fc-ts (1 to 1.3). Only font sizes change (and the few fixed
 * heights that hold a line of text), so nothing moves from where it sits.
 */
const SCALED = /\.fc-(coach|feed|comms|goal|tick|sb|way|power|out|capbar|revbar|streak|spawnbar|dom|alert|cflags?|hint|grid|opt|note|how|tile|detail|modecard|mcard|world|sum|stats|tabs|keys)\b/;
const SCALED_HEIGHT = /\.fc-(tick|sb|cflag)\b/;
export function scaleText(css: string): string {
  return css.replace(/([^{}]+)\{([^{}]*)\}/g, (rule, sel: string, body: string) => {
    if (!SCALED.test(sel) || sel.trimStart().startsWith("@")) return rule;
    let b = body.replace(/(^|;)font-size:([0-9.]+)px/g, "$1font-size:calc($2px*var(--fc-ts,1))");
    if (SCALED_HEIGHT.test(sel)) b = b.replace(/(^|;)(height|width):([0-9.]+)px/g, (m, pre: string, prop: string, n: string) => (Number(n) <= 26 ? `${pre}${prop}:calc(${n}px*var(--fc-ts,1))` : m));
    return `${sel}{${b}}`;
  });
}

type SettingsTab = "sound" | "display" | "controls" | "access";
/** The settings tab last open, so the card opens where you left it. */
let settingsTab: SettingsTab = "sound";

const CLASS_COLORS = { land: "#5cb85c", water: "#46b4e8", air: "#9b7be8" } as const;

/** The scoreboard's rows a team while it's small, its row height in the wide layout, and how long a tap opens it. */
const BOARD_SMALL_ROWS = 3;
const BOARD_ROW = 16;
const BOARD_OPEN_FOR = 7;
/** Seconds the steering hint shows, unless you steer first. */
const STEER_SHOW = 5;
/** Seconds after which news still waiting for the message line is old. */
const NEWS_STALE = 3;
/** Words that would have stood on the rival you're after stay away this long (s). */
const LINE_ASIDE = 0.6;

/** One knockout for the feed. `mine` when you're in it; `tag` a short extra like a streak. */
export interface FeedLine {
  a: string;
  aTeam: 0 | 1;
  b: string;
  bTeam: 0 | 1;
  mine: boolean;
  tag?: string;
}

/** What you did in a match, counted from its events for the results card. */
export interface MatchStats {
  steals: number;
  banks: number;
  hits: number;
  knockouts: number;
  /** Your longest run of knockouts without being knocked out. */
  bestStreak: number;
  saves: number;
  items: number;
}

/** What the start screen sets up besides the animal. */
export interface MatchSetup {
  mode: Mode;
  size: number;
  medic: boolean;
  difficulty: Difficulty;
  world: string;
  hordeWaves?: number;
  hordeTeamSize?: number;
  hordeMaxEnemies?: number;
}

/** Your points and what they have opened, for the start screen. */
export interface SelectInfo {
  progress: Progress;
  open: Set<string>;
}

/** The title menu's pictures (64 x 64), inked like the animals: a trophy, a sticker book, two riders and a gear. */
const TITLE_ART = {
  play: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6.5 4.7v14.6c0 1.2 1.3 1.9 2.3 1.3l11.7-7.3c1-.6 1-2 0-2.6L8.8 3.4C7.8 2.8 6.5 3.5 6.5 4.7z"/></svg>`,
  chal: `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="fcArtCup" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3a8"/><stop offset=".45" stop-color="#ffd23f"/><stop offset="1" stop-color="#f59a0c"/></linearGradient></defs><g stroke="#2b2340" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path fill="none" stroke-width="9" d="M18 15H9c0 10 4 15 12 16M46 15h9c0 10-4 15-12 16"/><path fill="none" stroke="#ffc52e" stroke-width="4" d="M18 15H9c0 10 4 15 12 16M46 15h9c0 10-4 15-12 16"/><path fill="#e8860a" d="M28 38h8l2 10H26z"/><path fill="#7a4fd0" d="M18 48h28c2 0 3 1 3 3v7H15v-7c0-2 1-3 3-3z"/><path fill="url(#fcArtCup)" d="M16 7h32v14c0 11-7 19-16 19S16 32 16 21z"/></g><path fill="#fff" d="M32 12.500l3.2 6.4 7.1 1-5.1 5 1.2 7L32 28.600l-6.4 3.3 1.2-7-5.1-5 7.1-1z"/><path fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".85" d="M21 12v9"/><path fill="none" stroke="#b795ff" stroke-width="2.5" stroke-linecap="round" d="M20 52h16"/></svg>`,
  book: `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="fcArtBook" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8fe0ff"/><stop offset="1" stop-color="#2f8fe8"/></linearGradient></defs><g stroke="#2b2340" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path fill="#fffaf0" d="M12 12h40c3 0 5 2 5 5v37c0 3-2 5-5 5H14c-4 0-7-3-7-7V17z"/><path fill="none" stroke="#d8cdb8" stroke-width="2" d="M14 55h40"/><path fill="url(#fcArtBook)" d="M12 5h38c3 0 5 2 5 5v36c0 3-2 5-5 5H13c-3 0-6 2-6 5V10c0-3 2-5 5-5z"/><path fill="none" stroke="#1f6fc4" d="M16 7v41"/></g><path fill="#ffd23f" stroke="#2b2340" stroke-width="2.5" stroke-linejoin="round" d="M35.5 12l4.2 8.4 9.3 1.3-6.7 6.6 1.6 9.2-8.4-4.4-8.3 4.4 1.6-9.2-6.7-6.6 9.2-1.300z"/><path fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8" d="M22 10h9"/></svg>`,
  online: `<svg viewBox="0 0 64 64" aria-hidden="true"><g stroke="#2b2340" stroke-width="3" stroke-linejoin="round"><path fill="#343a5c" d="M44 6c10 0 17 8 17 19s-7 19-17 19-17-8-17-19S34 6 44 6z"/><path fill="#fff" stroke-width="0" d="M44 20c3-5 13-4 13 5 0 8-6 14-13 14s-13-6-13-14c0-9 10-10 13-5z"/><path fill="#3d8bff" d="M29 14C32 5 56 5 59 14c-9-3-21-3-30 0z"/><path fill="#ffb01f" stroke-width="2.5" d="M39 27h10l-5 6z"/></g><g fill="#2b2340"><circle cx="38" cy="23" r="2.7"/><circle cx="50" cy="23" r="2.7"/></g><g stroke="#2b2340" stroke-width="3" stroke-linejoin="round"><path fill="#b8521f" d="M22 19c4-3 8 0 9 3 4 0 7 3 7 7 3 3 3 8 0 11 0 5-3 8-7 8-2 4-6 5-9 3-3 2-7 1-9-3-4 0-7-3-7-8-3-3-3-8 0-11 0-4 3-7 7-7 1-3 5-6 9-3z"/><circle cx="12" cy="29" r="4" fill="#ffc34d"/><circle cx="32" cy="29" r="4" fill="#ffc34d"/><path fill="#ffc34d" d="M22 26c7 0 11 4 11 10s-4 11-11 11-11-5-11-11 4-10 11-10z"/></g><path fill="#fff1d0" d="M22 37c4 0 6 2 6 4s-3 4-6 4-6-2-6-4 2-4 6-4z"/><g fill="#2b2340"><circle cx="17" cy="34" r="2.6"/><circle cx="27" cy="34" r="2.6"/><path d="M19.5 37.500h5L22 40.500z"/></g></svg>`,
  gear: `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="fcArtGear" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#b9c8e6"/></linearGradient></defs><g fill="#2b2340">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<rect x="23.5" y="2" width="17" height="18" rx="5" transform="rotate(${a} 32 32)"/>`).join("")}<circle cx="32" cy="32" r="23"/></g><g fill="url(#fcArtGear)">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<rect x="26.5" y="5" width="11" height="15" rx="3" fill="#d5dff2" transform="rotate(${a} 32 32)"/>`).join("")}<circle cx="32" cy="32" r="20"/></g><circle cx="32" cy="32" r="10" fill="#ffb01f" stroke="#2b2340" stroke-width="3"/><path fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" d="M18 28c1-5 4-8 8-10M27 30c1-2 2-3 4-3"/></svg>`,
  leave: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M10.5 4.500H6.200c-.9 0-1.7.8-1.7 1.700v11.600c0 .9.8 1.7 1.7 1.700h4.300M14.5 8l4 4-4 4M18.3 12H9.6"/></svg>`,
};
/** Each game mode's picture (64 x 64), inked like the title's: a rival flag, a crown, a monster, a glove, a full chest and a pinwheel. */
const MODE_ART: Record<Mode, string> = {
  capture: `<svg viewBox="0 0 64 64" aria-hidden="true"><g stroke="#2b2340" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path fill="#fffbea" d="M13 6c2 0 3 1 3 3v49H10V9c0-2 1-3 3-3z"/><path fill="#ff5f6d" d="M16 10c9-5 16 4 25 1 5-1 9-3 14-3-3 5-3 9-3 13s2 8 4 12c-6 0-10 3-15 4-9 2-16-6-25-2z"/><circle cx="13" cy="6" r="4" fill="#ffd23f"/></g><path fill="#fffbea" d="M38 16a8 8 0 1 0 5 13 9 9 0 0 1-5-13z"/><path fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".7" d="M20 14c4-1 6 0 9 1"/></svg>`,
  conquest: `<svg viewBox="0 0 64 64" aria-hidden="true"><g stroke="#2b2340" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path fill="#3a4fb8" d="M7 46h50l-5 12H12z"/><path fill="#ffb01f" d="M10 40l-3-24 13 9L32 8l12 17 13-9-3 24z"/><path fill="#ffd96b" d="M10 40h44v6H10z"/><circle cx="7" cy="15" r="4" fill="#5cb8ff"/><circle cx="32" cy="8" r="4.5" fill="#ff5f6d"/><circle cx="57" cy="15" r="4" fill="#5cb8ff"/></g><path fill="#ff5f6d" stroke="#2b2340" stroke-width="2.5" d="M32 25l6 7-6 6-6-6z"/><path fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".75" d="M14 28l2 8"/></svg>`,
  horde: `<svg viewBox="0 0 64 64" aria-hidden="true"><g stroke="#2b2340" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path fill="#7ee36b" d="M32 8c13 0 22 9 22 22v27l-7-5-6 6-9-6-9 6-6-6-7 5V30C10 17 19 8 32 8z"/><path fill="#ffd96b" d="M15 15L9 4c8 0 11 4 12 7M49 15l6-11c-8 0-11 4-12 7"/><path fill="#2b2340" d="M19 36h26c0 8-5 11-13 11s-13-3-13-11z"/><path fill="#fff" stroke-width="1.5" d="M22 36h6l-3 6zM36 36h6l-3 6z"/><circle cx="23" cy="25" r="6.5" fill="#fff"/><circle cx="41" cy="25" r="6.5" fill="#fff"/></g><g fill="#2b2340"><circle cx="25" cy="26" r="2.9"/><circle cx="39" cy="26" r="2.9"/></g><path fill="none" stroke="#2b2340" stroke-width="3" stroke-linecap="round" d="M16 16l11 4M48 16l-11 4"/></svg>`,
  deathmatch: `<svg viewBox="0 0 64 64" aria-hidden="true"><g stroke="#2b2340" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path fill="#ffd23f" d="M32 3l6 11 12-5-2 13 12 4-9 9 7 11-13-1-2 13-11-7-10 8-3-13-13 2 6-11-9-9 12-4-3-13 13 4z"/><path fill="#ff5f6d" d="M20 26c0-7 5-10 12-10 9 0 14 5 14 13 0 6-3 9-6 11v6H24v-6c-3-2-4-5-4-8-4 0-6-3-6-5s2-4 6-4z"/><path fill="#fffbea" d="M22 43h20v8H22z"/><path fill="none" d="M20 26c5 0 8 1 9 5"/></g><path fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8" d="M29 21c4-1 7 0 9 3"/></svg>`,
  hoard: `<svg viewBox="0 0 64 64" aria-hidden="true"><g stroke="#2b2340" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path fill="#5cb8ff" d="M20 30V8l16 5-16 7"/><path fill="#7ee36b" d="M46 30V12l-14 4 14 6"/><path fill="#b5682a" d="M8 30h48v24c0 3-2 5-5 5H13c-3 0-5-2-5-5z"/><path fill="#8f4b1b" d="M8 30h48v9H8z"/><path fill="none" stroke="#ffd23f" stroke-width="4" d="M18 32v25M46 32v25"/><path fill="#ffd23f" d="M26 34h12v11c0 3-3 5-6 5s-6-2-6-5z"/></g><circle cx="32" cy="41" r="2.6" fill="#2b2340"/><path fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".6" d="M12 45v8"/></svg>`,
  playful: `<svg viewBox="0 0 64 64" aria-hidden="true"><g stroke="#2b2340" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><path fill="#fffbea" d="M30 34h5v25h-5z"/><path fill="#ff5f6d" d="M32 30C22 26 18 14 26 4c10 2 14 14 6 26z"/><path fill="#ffd23f" d="M32 30c4-10 16-14 26-6-2 10-14 14-26 6z"/><path fill="#5cb8ff" d="M32 30c10 4 14 16 6 26-10-2-14-14-6-26z"/><path fill="#7ee36b" d="M32 30C28 40 16 44 6 36c2-10 14-14 26-6z"/><circle cx="32" cy="30" r="5.5" fill="#fff"/></g></svg>`,
};
const titleTag = (points: number): string => (points > 0 ? `★ ${fmt(points)} POINTS` : "Pop rivals, grab flags, rule the arena!");

/** A display name for anything on the unlock track. */
export function unlockName(id: string): string {
  if (ANIMALS[id]) return ANIMALS[id].name;
  if (WORLDS.some((w) => w.id === id)) return worldById(id).name;
  if (id === "playful") return "Playful mode";
  if (id === "horde") return "Horde mode";
  if (id === "conquest") return "Conquest Control";
  return id;
}

const fmt = (n: number) => n.toLocaleString("en-US");

export function createHud(controls: Controls): Hud {
  // Inside a frame (the game page on TrueAIGaming.com), the page handles the notch.
  if (window.top !== window.self) document.documentElement.classList.add("fc-framed");
  const style = document.createElement("style");
  style.textContent = scaleText(CSS);
  document.head.appendChild(style);

  const root = el("div", "fc-hud");
  document.body.appendChild(root);
  const challengeNotifier = createChallengeNotifier(root);
  // The arrow keys and a pad's d-pad move a ring round whatever menu is up (nav.ts).
  controls.nav = createMenuNav(() => controls.menu(), { move: () => sfx.hover() });
  // DS mode's bottom screen and the hinge above it; hidden in the normal layout.
  el("div", "fc-dsb", root);
  const hinge = el("div", "fc-hinge", root);
  el("i", "on", hinge);
  el("i", "chg", hinge);

  const top = el("div", "fc-top", root);
  const teamA = el("div", "fc-team sun", top);
  teamA.style.background = TEAMS[0].color;
  el("span", "ic", teamA);
  const scoreA = el("span", "", teamA);
  const timer = el("div", "fc-timer", top);
  const teamB = el("div", "fc-team moon", top);
  teamB.style.background = TEAMS[1].color;
  const scoreB = el("span", "", teamB);
  el("span", "ic", teamB);

  // Conquest Control 5-point strip (v1.1: West flank, Flag 1, Center, Flag 3, East flank, left to right) & Dominance timer banner.
  const cflagsBar = el("div", "fc-cflags", root);
  const cflagEls: Array<{ item: HTMLElement; badge: HTMLElement; lbl: HTMLElement }> = [];
  for (const idx of CFLAG_STRIP_ORDER) {
    const item = el("div", "fc-cflag", cflagsBar);
    const badge = el("i", "", item);
    badge.textContent = CFLAG_BADGES[idx] ?? String(idx + 1);
    const lbl = el("span", "", item);
    cflagEls[idx] = { item, badge, lbl };
  }
  // Cow-Piloted Stryker Juggernaut Boss status bar (Conquest / Horde).
  const strykerBar = el("div", "fc-stryker", root);
  const strykerHdr = el("div", "hdr", strykerBar);
  const strykerTag = el("span", "tag", strykerHdr);
  const strykerBadge = el("span", "badge", strykerTag);
  const strykerHp = el("span", "hp", strykerHdr);
  const strykerTrack = el("div", "bar", strykerBar);
  const strykerFill = el("u", "", strykerTrack);
  // Homing missile lock alert with directional chevron.
  const missileAlert = el("div", "fc-alert", root);
  const missileDir = el("span", "dir", missileAlert);
  const missileWord = el("span", "word", missileAlert);
  missileWord.textContent = "MISSILE LOCK";
  // A plane with its ROLL or LOOP ready can shake the missile off: say so.
  const missileTip = el("span", "tip", missileAlert);
  // A rival flyer on your tail (or, in the bomber, to one side of you), which way it is, and the quickest way to lose it.
  const tailAlert = el("div", "fc-alert tail", root);
  const tailDir = el("span", "dir", tailAlert);
  // Their face, so you know who it is before they're near enough to see.
  const tailFace = el("span", "face", tailAlert);
  const tailWho = el("span", "who", tailAlert);
  const tailSide = el("span", "", tailAlert);
  const tailFar = el("span", "far", tailAlert);
  const tailTip = el("span", "tip", tailAlert);
  let tailId = "";
  let tailLeft = 0;
  let tailed: ReturnType<typeof threat>;

  const map = el("canvas", "fc-map", root) as HTMLCanvasElement;
  let liveMatch: Match | null = null;
  const mapZoomBtn = document.createElement("button");
  mapZoomBtn.type = "button";
  mapZoomBtn.className = "fc-map-mag";
  mapZoomBtn.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.8-3.8"></path><path d="M11 8v6M8 11h6"></path></svg><span class="lbl"></span>';
  root.appendChild(mapZoomBtn);
  const mapZoomLbl = mapZoomBtn.querySelector(".lbl") as HTMLSpanElement;
  const syncMapZoomBtn = () => {
    const z = settings.mapZoom;
    mapZoomLbl.textContent = `${z}×`;
    mapZoomBtn.setAttribute("aria-label", `Zoom map (${z}×)`);
    mapZoomBtn.title = `Zoom map (${z}×)`;
  };
  syncMapZoomBtn();
  mapZoomBtn.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
  });
  const zoomMap = () => {
    const idx = MAP_ZOOMS.indexOf(settings.mapZoom);
    const next = MAP_ZOOMS[(idx + 1) % MAP_ZOOMS.length];
    setSetting("mapZoom", next);
    syncMapZoomBtn();
    sfx.pick();
  };
  mapZoomBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    zoomMap();
  });
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  map.width = MAP_W * dpr;
  map.height = MAP_H * dpr;
  const mctx = map.getContext("2d")!;
  // Tap an owned flag on the minimap while downed in Conquest to pick your spawn point.
  map.addEventListener("pointerdown", (e) => {
    const m = liveMatch;
    const me = m?.players[m.localPlayerId];
    if (!m || m.mode !== "conquest" || !me || me.out <= 0) {
      // Sideways on a phone the corner map zooms at a tap, so no button for it takes up the view.
      if (!split && m && root.classList.contains("fc-phone")) {
        e.stopPropagation();
        zoomMap();
      }
      return;
    }
    const myId = m.localPlayerId;
    const flip = me.team === 1;
    const rect = map.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const cx = ((e.clientX - rect.left) / rect.width) * map.width;
    const cy = ((e.clientY - rect.top) / rect.height) * map.height;
    const zScale = Math.max(1, settings.mapZoom);
    let ox = 0;
    let oy = 0;
    if (zScale > 1) {
      const [mx, my] = mapAt(me.x, me.z, map.width, map.height, !!split, flip);
      ox = Math.max(map.width - map.width * zScale, Math.min(0, map.width * 0.5 - mx * zScale));
      oy = Math.max(map.height - map.height * zScale, Math.min(0, map.height * 0.5 - my * zScale));
    }
    let hit = -99;
    let bestD = 26 * dpr;
    for (const cf of m.controlFlags) {
      if (cf.owner !== me.team) continue;
      const [px, py] = mapAt(cf.x, cf.z, map.width, map.height, !!split, flip);
      const d = Math.hypot(px * zScale + ox - cx, py * zScale + oy - cy);
      if (d < bestD) {
        bestD = d;
        hit = cf.id;
      }
    }
    if (hit >= 0) {
      e.stopPropagation();
      setSpawnTarget(m, myId, hit);
      sfx.pick();
    }
  });
  // Redrawn whenever a match on another map or perspective starts.
  let mapFlip = false;
  let mapBg = drawMapGround(MAP_W * dpr, MAP_H * dpr, false, false);
  let mapFor: MapDef | null = null;
  let mapWorld: WorldDef | null = null;
  /** DS mode's two screens, or null for the normal layout. */
  let split: DsLayout | null = null;
  /** Redraws the pick screen's map snapshot, while one is showing. */
  let refreshView: (() => void) | null = null;
  /** The label by your marker on the minimap. */
  let pickingRider = false;
  let myName = "You";
  /** Animals a team in the current match, for how many scoreboard rows to make room for. */
  let teamSize = 4;
  /**
   * DS mode's liquid glass: wherever a button sits or a thumb touches on the bottom screen, the map shows through a
   * lens instead of being covered.
   */
  const lens = new GlassLens(map);
  /**
   * Color a thumb button. Over DS mode's full screen map its solid colors turn to tinted glass, so the map shows
   * through; the cooldown sweeps keep their shape.
   */
  /** A button that can do nothing steps aside: back at once when it can, away only once it hasn't for a moment. */
  const lastUse = new Map<HTMLElement, number>();
  const useful = (b: HTMLElement, can: boolean) => {
    const now = performance.now();
    if (can) lastUse.set(b, now);
    b.classList.toggle("aside", !can && !b.classList.contains("down") && now - (lastUse.get(b) ?? -1e9) > 450);
  };
  const painted = new Map<HTMLElement, string>();
  const paintBtn = (b: HTMLElement, bg: string) => {
    // Most frames it's as it was.
    const look = split ? `glass ${bg}` : bg;
    if (painted.get(b) === look) return;
    painted.set(b, look);
    b.dataset.bg = bg;
    // How far round it has filled, for its quiet look.
    b.style.setProperty("--p", `${/ ([\d.]+)deg/.exec(bg)?.[1] ?? 360}deg`);
    b.style.background = split ? glassBg(bg) : bg;
    tintBtn(b, { paint: bg });
  };
  const tints = new Map<HTMLElement, { paint?: string; art?: HudArt; look?: string }>();
  /** Its ring and picture in its own color, for while it's ready and quiet. */
  const tintBtn = (b: HTMLElement, has: { paint?: string; art?: HudArt }) => {
    const t = { ...tints.get(b), ...has };
    const color = ownColor(t.paint || (OWN[/fc-btn fc-(\w+)/.exec(b.className)?.[1] ?? ""] ?? ""));
    const look = `${color} ${t.art}`;
    tints.set(b, { ...t, look });
    if (look === t.look) return;
    b.style.setProperty("--own", color);
    if (t.art) b.style.setProperty("--tint", tintArt(t.art, color));
  };
  /**
   * Size the map for the layout: a small one on its side in the corner, or
   * in DS mode an upright one filling the whole bottom screen, the controls floating over it.
   */
  const placeMap = () => {
    if (split) {
      const r = split.bottom;
      const sp = mapSpan(r.w, r.h, WORLD_HALF_X / WORLD_HALF_Z);
      spanX = sp.x;
      spanZ = sp.z;
      map.width = Math.round(r.w * dpr);
      map.height = Math.round(r.h * dpr);
      Object.assign(map.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
      Object.assign(mapZoomBtn.style, {
        // On the steering side, away from FIRE.
        left: `${settings.leftHanded ? r.x + r.w - 6 : r.x + 6}px`,
        top: `${r.y + r.h - 6}px`,
        right: "auto",
        transform: `translate(${settings.leftHanded ? "-100%" : "0"}, -100%)`,
      });
      lens.place(r, dpr);
    } else {
      spanX = spanZ = 1;
      lens.place(null, dpr);
      map.width = MAP_W * dpr;
      map.height = MAP_H * dpr;
      map.removeAttribute("style");
      mapZoomBtn.removeAttribute("style");
    }
    // The full screen map's ground is painted at 1.25 pixels a point and stretched smooth: sharp enough under the
    // markers (which draw at full detail), and about as quick to build at a match's start as the old small map.
    const bgScale = split ? Math.min(1, 1.25 / dpr) : 1;
    mapBg = drawMapGround(Math.round(map.width * bgScale), Math.round(map.height * bgScale), !!split, mapFlip);
  };

  // The ticker under the score: it rests on which land you're in, and news rolls in over it like a block turning.
  const tick = el("div", "fc-tick", root);
  const cube = el("div", "cube", tick);
  const front = el("div", "face front", cube);
  const topFace = el("div", "face top", cube);
  const tickMeasure = el("span", "fc-tick-m", root);
  const news = new TickerQueue();
  const chalHost = root.querySelector<HTMLElement>(".fc-chal-host")!;
  /** Where everything stands now (see clearview.ts). */
  let boxes: ViewBoxes | null = null;
  /** Each thumb button over the view, and where it stands. */
  let stands: (readonly [HTMLElement, Rect])[] = [];
  interface TickFace {
    text: string;
    bg: string;
    news: boolean;
  }
  let restFace: TickFace = { text: "", bg: QUIET, news: false };
  let tickW = 120;
  let rolling = false;
  let rollNext: TickFace | null = null;
  const paintFace = (node: HTMLElement, side: string, f: TickFace) => {
    node.textContent = f.text;
    node.style.background = f.bg;
    node.className = `face ${side}${f.news ? " news" : ""}${f.bg.startsWith("#") && inkOn(f.bg) === "ink" ? " ink" : ""}`;
  };
  const faceWidth = (f: TickFace) => {
    tickMeasure.textContent = f.text;
    const full = Math.ceil(tickMeasure.offsetWidth) + (f.news ? 12 : 0);
    // Long news is written smaller rather than run past its line.
    const room = boxes?.line.w ?? 300;
    tick.style.setProperty("--tick-font", `${(12 * Math.max(0.78, Math.min(1, room / full))).toFixed(1)}px`);
    return Math.min(room, Math.max(84, full));
  };
  /** Turn the block over to show `f`: the face on top rolls down to the front. */
  const roll = (f: TickFace) => {
    if (rolling) {
      rollNext = f;
      return;
    }
    tick.classList.toggle("rest", !f.news);
    const w = faceWidth(f);
    if (!tick.isConnected || front.textContent === "") {
      paintFace(front, "front", f);
      tick.style.width = `${(tickW = w)}px`;
      return;
    }
    rolling = true;
    paintFace(topFace, "top", f);
    // Wide enough for both while it turns, then fit to the new one.
    tick.style.width = `${Math.max(w, tickW)}px`;
    cube.classList.add("roll");
    window.setTimeout(
      () => {
        paintFace(front, "front", f);
        cube.style.transition = "none";
        cube.classList.remove("roll");
        void cube.offsetWidth;
        cube.style.transition = "";
        tick.style.width = `${(tickW = w)}px`;
        rolling = false;
        const queued = rollNext;
        rollNext = null;
        if (queued) roll(queued);
      },
      settings.reduceMotion ? 60 : 430,
    );
  };
  const newsFace = (n: TickerNews): TickFace => ({ text: n.text, bg: n.color, news: true });
  let lastLand = -2;

  // The scoreboard: each animal's knockouts, times knocked out and streak. On DS mode's bottom screen it sits above
  // the map; in the wide layout, small under the minimap.
  const board = el("div", "fc-sb", root);
  const boardCols = [0, 1].map((t) => {
    const col = el("div", "col", board);
    col.style.setProperty("--tc", TEAMS[t].color);
    col.style.setProperty("--tl", TEAMS[t].light);
    return col;
  });
  let boardShown = "";
  let boardRows = 4;
  let boardTick = 0;
  // Small, it shows each team's leaders and you, by knockouts; a tap (or
  // holding Tab) opens it to everyone and every column for a few seconds.
  let boardOpen = false;
  let boardOpenT = 0;
  let boardHeld = false;
  const setBoardOpen = (open: boolean) => {
    boardOpenT = open ? BOARD_OPEN_FOR : 0;
    if (open === boardOpen) return;
    boardOpen = open;
    placeBoard();
    if (liveMatch) drawBoard(liveMatch);
  };
  board.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    setBoardOpen(!boardOpen);
    sfx.pick();
  });
  // The score opens it too: on the smallest phones that's the only way in by touch.
  top.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    setBoardOpen(!boardOpen);
    sfx.pick();
  });
  /** Fit the scoreboard to the layout: where it goes and how many rows it has room for. */
  /** Where each thumb button stands on a phone held sideways (the scoreboard keeps over them), or empty. */
  let seats: ReturnType<typeof thumbBoxes> = {};
  /** You fly: LOOP and ROLL are on the pad. */
  let flyerPad = false;
  /** Conquest: TOWER is on the pad. */
  let towerPad = false;
  /** A flying medic: its BOMB is on the pad too, over ITEM. */
  let crowdedPad = false;
  const placeBoard = () => {
    const ROW = (split ? BOARD_ROW_DS : BOARD_ROW) * TEXT_SCALE[settings.textSize];
    const CHROME = ROW + 12;
    let h: number;
    board.classList.toggle("open", boardOpen);
    if (split) {
      // Floating over the top of the map, clear of the button column (on the left for left handed play). Open, it
      // drops down over the map for the few seconds it stays open.
      const b = split.bottom;
      const left = settings.leftHanded ? 88 : 10;
      const right = settings.leftHanded ? 10 : 88;
      const top = b.y + 8;
      h = boardOpen ? b.h - 16 : boardReserve(b, Math.min(BOARD_SMALL_ROWS, teamSize)) - 16;
      Object.assign(board.style, { left: `${b.x + left}px`, top: `${top}px`, width: `${Math.max(0, b.w - left - right)}px`, height: "", right: "" });
      board.classList.remove("wide", "slim");
      pad.style.setProperty("--under", `${settings.scoreboard ? boardReserve(b, Math.min(BOARD_SMALL_ROWS, teamSize)) + 4 : 10}px`);
    } else {
      // Under the minimap: down to just above the item button, or, open, to the
      // bottom of the screen for the few seconds it stays open.
      const sa = readInsets();
      const phone = isPhone(window.innerWidth, window.innerHeight);
      const top = (boxes?.map ? boxes.map.y + boxes.map.h : Math.max(10, sa.top) + MAP_H) + 8;
      const buttons = (crowdedPad ? (settings.bigButtons ? 228 + 66 : 204 + 60) : settings.bigButtons ? 142 + 76 : 130 + 64) + 10;
      const high = Math.min(...Object.values(seats).filter((q) => (settings.leftHanded ? q.x < 144 : q.x + q.w > window.innerWidth - Math.max(10, sa.right) - 124)).map((q) => q.y));
      h = Number.isFinite(high) && !boardOpen ? high - 6 - top : window.innerHeight - top - (boardOpen ? Math.max(10, sa.bottom) : Math.max(buttons, sa.bottom + buttons - 10));
      // On a phone it shows your team only (a tap on the score opens it all), as it does where LOOP or TOWER reach up into it.
      const loopTop = window.innerHeight - (settings.bigButtons ? 284 : 254) - sa.bottom;
      const slim = !boardOpen && (phone || ((flyerPad || towerPad) && loopTop - 4 < top + Math.min(h, CHROME + ROW * Math.min(BOARD_SMALL_ROWS, teamSize))));
      board.classList.toggle("slim", slim);
      Object.assign(board.style, { left: "", top: `${top}px`, right: `${Math.max(10, sa.right)}px`, width: boardOpen ? "360px" : slim ? "124px" : "264px", height: "" });
      board.classList.add("wide");
    }
    const fits = Math.floor((h - CHROME) / ROW);
    boardRows = boardOpen ? fits : Math.min(BOARD_SMALL_ROWS, fits);
    boardShown = "";
  };
  const drawBoard = (m: Match) => {
    const on = settings.scoreboard && boardRows >= 1;
    board.classList.toggle("on", on);
    if (!on) return;
    const myId = m.localPlayerId;
    const myTeam: 0 | 1 = m.players[myId]?.team ?? 0;
    const visTeam = (t: 0 | 1): 0 | 1 => (t === myTeam ? 0 : 1);
    const entries: BoardEntry[] = m.players.map((p) => ({
      id: p.id,
      team: visTeam(p.team),
      name: p.id === myId ? "YOU" : resolvePlayerName ? resolvePlayerName(p.id) : p.mind.handle || shortName(p.def.name),
      kos: p.kos,
      assists: p.assists,
      outs: p.outs,
      streak: p.streak,
      me: p.id === myId,
      crown: p.id === m.crownHolder,
    }));
    const cols = boardColumns(entries, boardRows);
    const down = m.players.filter((p) => p.out > 0).map((p) => p.id);
    const key = `${boardRows}/${boardOpen}/${boardKey(cols)}/${down.join(",")}/${m.crownHolder}/${myTeam}`;
    if (key === boardShown) return;
    boardShown = key;
    cols.forEach((c, i) => {
      const col = boardCols[i];
      col.replaceChildren();
      const hd = el("div", "hd", col);
      const team = el("b", "", hd);
      team.textContent = m.mode === "horde" && c.team === 1 ? "HORDE" : TEAMS[c.team].name.split(" ")[0].toUpperCase();
      if (c.more > 0) el("small", "", team).textContent = `+${c.more}`;
      el("span", "", hd).textContent = "KO";
      el("span", "", hd).textContent = "A";
      el("span", "", hd).textContent = "OUT";
      el("span", "", hd).textContent = "\u{1F525}";
      for (const r of c.rows) {
        const row = el("div", `r${r.me ? " me" : ""}${down.includes(r.id) ? " down" : ""}`, col);
        const nameEl = el("span", "n", row);
        if (r.crown) {
          const cr = el("b", "cr", nameEl);
          cr.textContent = "\u265B";
        }
        nameEl.append(r.name);
        el("span", r.kos ? "" : "z", row).textContent = formatKos(r.kos);
        el("span", r.assists ? "" : "z", row).textContent = String(r.assists ?? 0);
        el("span", r.outs ? "" : "z", row).textContent = String(r.outs);
        el("span", r.streak >= 2 ? "f" : r.streak ? "" : "z", row).textContent = r.streak ? String(r.streak) : "\u00b7";
      }
    });
  };

  // The goal marker (see wayfind.ts): over the goal, or beside you pointing the way.
  const way = el("div", "fc-way", root);
  const wayChip = el("div", "chip", way);
  const wayArrow = el("i", "", wayChip);
  const wayLabel = el("b", "", wayChip);
  const wayDist = el("span", "", wayChip);
  let wayGoal: Goal | null = null;
  /** Where the goal is this frame, for placeWay. */
  let wayView: WaypointView | null = null;
  let wayAt: { x: number; y: number } | null = null;
  /** Which side of the message it stands on (see standClear). */
  let waySide = 0;
  let wayColor = "";
  let wayHalf = { w: 30, h: 12 };
  let wayPadKey = "";
  let wayPadAge = 0;
  /** The layout it was last measured for: turned or resized, everything has moved. */
  let wayBoxes: ViewBoxes | null = null;
  /** What it keeps off: the buttons, the map, the board, the hearts and your animal, measured when any of them changes. */
  let wayOff: Rect[] = [];
  let wayLast = 0;

  const stick = el("div", "fc-stick", root);
  const knob = el("div", "fc-knob", root);
  const hint = el("div", "fc-hint", root);
  hint.textContent = "Drag on the left to steer";

  // The thumb buttons sit on a pad that flips over for left handed play.
  const pad = el("div", "fc-pad", root);
  const jump = el("div", "fc-btn fc-jump", pad);
  jump.textContent = "JUMP";
  const thr = el("div", "fc-btn fc-throw", pad);
  thr.textContent = "THROW";
  const specialBtn = el("div", "fc-btn fc-special", pad);
  specialBtn.textContent = "SPECIAL";
  const towerBtn = el("div", "fc-btn fc-tower", pad);
  towerBtn.textContent = "TOWER";
  const item = el("div", "fc-btn fc-item", pad);
  item.textContent = "ITEM";
  let shownItem: ItemKind | null | undefined;
  /** The knocked out seconds on show, -1 when up and about. */
  let shownOut = -1;
  /** The ride waiting for your respawn as the knocked out card last said it. */
  let shownNext = "";
  let mapTick = 0;
  let shownJump = "JUMP";
  let shownThrow = "THROW";
  let shownJumpBg = "";
  let shownThrowBg = "";
  const power = el("div", "fc-power", root);
  // Shows only for swimmers in water; the ring drains with their breath.
  const dive = el("div", "fc-btn fc-dive", pad);
  dive.textContent = "DIVE";
  // Flyers only: a barrel roll (shots slip past) and a loop (a backflip up and over, to shake a chaser).
  const rollBtn = el("div", "fc-btn fc-roll fly", pad);
  const loopBtn = el("div", "fc-btn fc-loop fly", pad);
  // Near a teammate's raised Mammoth blade (on the ground): COVER, in ROLL's slot by JUMP, takes you round behind it.
  const coverBtn = el("div", "fc-btn fc-coverbtn", pad);
  coverBtn.innerHTML = "<b>&#x1F6E1;&#xFE0E;</b>COVER";
  let shownRoll = "";
  let shownLoop = "";
  // A helicopter's two buttons are held UP (where LOOP is) and DOWN (where ROLL is) instead: it rises and sinks.
  let heliPad = false;
  // Planes only: hold to boost; the button fills and drains as its meter.
  const boostBtn = el("div", "fc-btn fc-boost fly", pad);
  boostBtn.innerHTML = "<b>&#187;</b>BOOST";
  let shownBoost = "";
  // Medics only: plant a respawn flag; 45s cooldown in Conquest Control, 30s elsewhere.
  const medicBtn = el("div", "fc-btn fc-medic", pad);
  el("b", "", medicBtn).textContent = "+";
  const medicLabel = el("span", "", medicBtn);
  const hearts = el("div", "fc-hearts", root);
  let heartIcons: HTMLElement[] = [];
  const syncHeartCount = (maxHp: number) => {
    const countNeeded = Math.max(1, Math.ceil(maxHp));
    if (heartIcons.length === countNeeded) return;
    hearts.replaceChildren();
    hearts.classList.toggle("many", countNeeded > 5);
    heartIcons = Array.from({ length: countNeeded }, () => {
      const h = el("i", "", hearts);
      h.textContent = "\u2665";
      return h;
    });
  };
  syncHeartCount(tune.maxHits);
  // Out flying from a Shark Carrier: how the ship you left at anchor is doing.
  const myShip = el("div", "fc-myship", root);
  el("span", "", myShip).textContent = "SHIP";
  const myShipFill = el("b", "", el("u", "", myShip));
  let shownShip = -1;
  const revBar = el("div", "fc-revbar", root);
  const revLabel = el("span", "", revBar);
  const revFill = el("u", "", el("i", "", revBar));
  const outCard = el("div", "fc-out", root);
  // Conquest tactical spawn selector (visible while downed)
  const spawnBar = el("div", "fc-spawnbar", root);
  el("small", "", spawnBar).textContent = "RESPAWN AT (OR TAP MAP)";
  const spawnRow = el("div", "row", spawnBar);
  const spawnChoices: Array<{ target: number; label: string; btn: HTMLButtonElement }> = [
    { target: -1, label: "AUTO", short: "AUTO" },
    { target: -2, label: "BASE", short: "BASE" },
    ...CFLAG_STRIP_ORDER.map((idx) => ({ target: idx, label: CFLAG_LABELS[idx], short: CFLAG_BADGES[idx] })),
  ].map((opt) => {
    const btn = document.createElement("button");
    btn.type = "button";
    // On a phone the letters the zones go by in the row up top.
    el("span", "long", btn).textContent = opt.label;
    el("span", "short", btn).textContent = opt.short;
    btn.setAttribute("aria-label", opt.label);
    navigable(btn, { press: "down" });
    btn.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      if (btn.disabled || !liveMatch) return;
      setSpawnTarget(liveMatch, liveMatch.localPlayerId, opt.target);
      sfx.pick();
    });
    spawnRow.appendChild(btn);
    return { ...opt, btn };
  });
  // Kill streaks: your run of knockouts and a feed of who knocked out whom (no full-screen KO banner).
  const streakBadge = el("div", "fc-streak", root);
  let shownStreak = -1;
  // Center-screen Hit-Marker X & Directional Incoming Damage Arcs
  const hitMark = el("div", "fc-hitmark", root);
  hitMark.innerHTML = `<svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true"><g stroke="currentColor" stroke-width="4.2" stroke-linecap="round"><line x1="9" y1="9" x2="18" y2="18"/><line x1="39" y1="9" x2="30" y2="18"/><line x1="9" y1="39" x2="18" y2="30"/><line x1="39" y1="39" x2="30" y2="30"/></g></svg>`;
  const dmgLayer = el("div", "fc-dmglayer", root);
  // Escalating Live Combo Chain badge
  // Off your team's ice, or frosted by a rival's snowflake: how much, and how long it has to run.
  const snowy = el("div", "fc-snowy", root);
  let shownSnowy = "";
  const comboBox = el("div", "fc-combo", root);
  const comboHd = el("div", "hd", comboBox);
  const comboNum = el("b", "", comboHd);
  const comboLbl = el("small", "", comboHd);
  const comboBar = el("u", "", el("i", "", comboBox));
  let shownCombo = 0;
  // Contextual Flag Carrier Buttons (only shown while carrying an enemy flag)
  const tossBtn = el("div", "fc-btn fc-toss", pad);
  tossBtn.innerHTML = `<b>&#10150;</b><span>TOSS</span>`;
  const sprintBtn = el("div", "fc-btn fc-sprint", pad);
  sprintBtn.innerHTML = `<b>&#9889;</b><span>BURST</span>`;
  let shownCarrierSprint = "";
  // The Stealth Eagle's talons: GRAB takes hold of teammates, and with somebody in them it says DROP (see lift.ts).
  const grabBtn = el("div", "fc-btn fc-dive fc-grab", pad);
  let shownGrab = "";
  const feedBox = el("div", "fc-feed", root);
  const commsBox = el("div", "fc-comms", root);
  const mapPings: MapPing[] = [];
  let resolvePlayerName: ((id: number) => string) | null = null;
  let onQuickChat: ((kind: QuickChatKind) => void) | null = null;

  /** Give a thumb button the picture its words call for, only when they change. */
  const padBtns = [...pad.querySelectorAll<HTMLElement>(".fc-btn")];
  const dressed = new Map<HTMLElement, string>();
  const dressBtn = (node: HTMLElement) => {
    const text = node.textContent ?? "";
    if (dressed.get(node) === text) return;
    dressed.set(node, text);
    const key = node.querySelector(":scope > kbd")?.textContent ?? "";
    const label = key && text.endsWith(key) ? text.slice(0, -key.length) : text;
    const art = artFor(label);
    if (art) node.style.setProperty("--art", hudArt(art));
    if (art) {
      node.style.setProperty("--plain", plainArt(art));
      tintBtn(node, { art });
    }
    // Ready again: it says so once.
    const counting = countsDown(label);
    if (node.classList.contains("cd") && !counting) {
      node.classList.add("ready");
      window.setTimeout(() => node.classList.remove("ready"), 700);
    }
    node.classList.toggle("cd", counting);
  };

  const press = (node: HTMLElement, down: (y: number) => void, up: () => void, move?: (y: number) => void) => {
    if (move) node.addEventListener("pointermove", (e) => node.classList.contains("down") && move(e.clientY));
    node.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      try {
        node.setPointerCapture?.(e.pointerId);
      } catch {
        // A pointer the browser has already let go of; the press still counts.
      }
      node.classList.add("down");
      down(e.clientY);
    });
    const release = () => {
      node.classList.remove("down");
      up();
    };
    node.addEventListener("pointerup", release);
    node.addEventListener("pointercancel", release);
  };
  press(jump, () => controls.setButtonJump(true), () => controls.setButtonJump(false));
  press(
    thr,
    () => {
      controls.throwQueued = true;
      controls.setButtonFire(true);
    },
    () => controls.setButtonFire(false),
  );
  // The Mech Frog's SHIELD: held it's up, and a slide up from there is the bash.
  const slide = new SlideUp();
  press(
    specialBtn,
    (y) => {
      slide.press(y);
      controls.specialQueued = true;
      controls.setButtonSpecial(true);
    },
    () => controls.setButtonSpecial(false),
    (y) => {
      if (slide.move(y)) controls.bashQueued = true;
    },
  );
  press(towerBtn, () => (controls.towerQueued = true), () => {});
  press(dive, () => controls.setButtonDive(true), () => controls.setButtonDive(false));
  press(item, () => (controls.itemQueued = true), () => {});
  press(coverBtn, () => (controls.rollQueued = 2), () => {});
  press(
    rollBtn,
    () => (heliPad ? controls.setButtonLift(-1) : (controls.rollQueued = 2)),
    () => controls.setButtonLift(0),
  );
  press(
    loopBtn,
    () => (heliPad ? controls.setButtonLift(1) : (controls.loopQueued = true)),
    () => controls.setButtonLift(0),
  );
  press(boostBtn, () => controls.setButtonBoost(true), () => controls.setButtonBoost(false));
  press(medicBtn, () => (controls.plantQueued = true), () => {});
  press(tossBtn, () => (controls.flagTossQueued = true), () => {});
  press(grabBtn, () => (controls.plantQueued = true), () => {});
  press(sprintBtn, () => (controls.carrierSprintQueued = true), () => {});

  const call = el("div", "fc-call", root);
  const goalPill = el("div", "fc-goal", root);
  const tidePill = el("div", "fc-tide", root);
  // Behind a teammate's raised Mammoth blade (or one close by to get behind).
  const coverPill = el("div", "fc-cover", root);
  goalPill.hidden = true;
  let callTimer = 0;

  // The pause button (and Settings inside it) waits in the top left corner, beside the compact quick-chat ping toggle.
  let paused = false;
  let online = false;
  let pauseActions: PauseActions = { restart() {}, quit() {} };
  const tl = el("div", "fc-top-left", root);
  const pauseChip = el("div", "fc-chip fc-pause", tl);
  el("i", "", pauseChip);
  el("i", "", pauseChip);
  pauseChip.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    openPause();
  });

  // While a keyboard or a pad is in use, each thumb button wears the key or button that presses it.
  const HINTED: Array<[HTMLElement, Action]> = [
    [jump, "jump"],
    [thr, "fire"],
    [specialBtn, "special"],
    [towerBtn, "tower"],
    [item, "item"],
    [dive, "dive"],
    [rollBtn, "roll"],
    [coverBtn, "roll"],
    [loopBtn, "loop"],
    [boostBtn, "dive"],
    [medicBtn, "plant"],
    [grabBtn, "plant"],
    [pauseChip, "pause"],
  ];
  const hintFor = new Map<HTMLElement, [string, string]>();
  let hintDev: Device | "" = "";
  let hintKeys: unknown = null;
  let hintPads: unknown = null;
  /** Put a button's hint back after its label changes (a new label replaces the button's insides). */
  const badge = (node: HTMLElement) => {
    const [text, cls] = hintFor.get(node) ?? ["", ""];
    let k = node.querySelector<HTMLElement>(":scope > kbd");
    if (!text) {
      k?.remove();
      return;
    }
    if (!k) k = el("kbd", "", node);
    k.className = `fc-kh${cls ? ` ${cls}` : ""}`;
    if (k.textContent !== text) k.textContent = text;
  };
  /** A button's words, with its key kept beside them. */
  const labels = new Map<HTMLElement, string>();
  const setLabel = (node: HTMLElement, text: string) => {
    if (labels.get(node) === text) return;
    labels.set(node, text);
    node.textContent = text;
    badge(node);
  };
  const steerText = () =>
    controls.device === "pad"
      ? "Left stick to steer"
      : controls.device === "keys"
        ? "WASD or the arrows to steer"
        : split
          ? "Drag here to steer"
          : `Drag on the ${settings.leftHanded ? "right" : "left"} to steer`;
  const refreshHints = () => {
    const dev = controls.device;
    if (dev === hintDev && settings.keys === hintKeys && settings.pad === hintPads) return;
    hintDev = dev;
    hintKeys = settings.keys;
    hintPads = settings.pad;
    root.classList.toggle("fc-dev-keys", dev === "keys");
    root.classList.toggle("fc-dev-pad", dev === "pad");
    const keysNow = keyBinds();
    const padNow = padBinds();
    for (const [node, a] of HINTED) {
      const k = keysNow[a][0];
      const b = padNow[a][0];
      hintFor.set(node, dev === "pad" && b !== undefined ? [padLabel(b), `pad b${b}`] : dev === "keys" && k !== undefined ? [keyLabel(k), ""] : ["", ""]);
      badge(node);
    }
    hint.textContent = steerText();
  };
  let shownBoardHeld = false;

  // Compact Quick-Chat trigger + 4-button strip (`1 Push`, `2 Medic`, `3 Defend`, `4 Nice`).
  const qWrap = el("div", "fc-qwrap", tl);
  const qBtn = document.createElement("button");
  qBtn.type = "button";
  qBtn.className = "fc-qbtn";
  qBtn.setAttribute("aria-label", "Quick chat ping");
  qBtn.textContent = "PING";
  qBtn.classList.add("ping");
  qWrap.appendChild(qBtn);
  const qBar = el("div", "fc-qbar", qWrap);
  let qCloseTimer = 0;
  const setQOpen = (open: boolean) => {
    qBar.classList.toggle("on", open);
    qBtn.classList.toggle("on", open);
    if (qCloseTimer) window.clearTimeout(qCloseTimer);
    qCloseTimer = open ? window.setTimeout(() => setQOpen(false), 5000) : 0;
  };
  const fireQuickChat = (kind: QuickChatKind) => {
    if (!onQuickChat || paused || root.classList.contains("fc-menu")) return;
    setQOpen(false);
    onQuickChat(kind);
  };
  qBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
  qBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setQOpen(!qBar.classList.contains("on"));
  });
  const qChoices: Array<{ kind: QuickChatKind; key: string; label: string }> = [
    { kind: "push", key: "1", label: "Push" },
    { kind: "medic", key: "2", label: "Medic" },
    { kind: "defend", key: "3", label: "Defend" },
    { kind: "nice", key: "4", label: "Nice" },
  ];
  for (const qc of qChoices) {
    const b = document.createElement("button");
    b.type = "button";
    const sm = document.createElement("small");
    sm.textContent = qc.key;
    b.append(sm, qc.label);
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      fireQuickChat(qc.kind);
    });
    qBar.appendChild(b);
  }
  document.addEventListener("keydown", (e) => {
    if (paused || root.classList.contains("fc-menu") || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (e.key === "1") fireQuickChat("push");
    else if (e.key === "2") fireQuickChat("medic");
    else if (e.key === "3") fireQuickChat("defend");
    else if (e.key === "4") fireQuickChat("nice");
  });

  /** A card over everything that swallows taps meant for the game. */
  const card = (cls = "") => {
    const c = el("div", `fc-card ${cls}`, root);
    c.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    return { card: c, box: el("div", "box", c) };
  };
  const button = (parent: HTMLElement, text: string, cls: string, onTap: () => void) => {
    const b = el("div", cls, parent);
    b.textContent = text;
    // B and Escape press whichever of these closes the card.
    navigable(b, { back: /^(‹ )?(BACK|DONE|CLOSE|RESUME|OK|STAY|GOT IT)$/.test(text) });
    b.addEventListener("click", () => {
      sfx.pick();
      onTap();
    });
    return b;
  };

  function openPause(): void {
    if (paused || root.classList.contains("fc-menu")) return;
    paused = true;
    music.duck(true);
    const { card: c, box } = card();
    el("h1", "", box).textContent = online ? "MENU" : "PAUSED";
    // Online, everyone else plays on, so the match keeps going behind the menu.
    if (online) el("p", "", box).textContent = "The match keeps going while this is open.";
    const list = el("div", "fc-menu-list", box);
    const close = () => {
      c.remove();
      paused = false;
      music.duck(false);
    };
    // B, Escape and the pad's Menu button resume too; the ring starts here.
    navigable(button(list, online ? "BACK TO THE MATCH" : "RESUME", "go", close), { back: true, primary: true });
    if (!online && pauseActions.character?.()) button(list, "CHANGE CHARACTER", "go alt", () => openCharacter());
    if (pauseActions.challenges) button(list, "DAILY CHALLENGES", "go alt", () => pauseActions.challenges!());
    button(list, "SETTINGS", "go alt", () => openSettings());
    button(list, "HOW TO PLAY", "go alt", () => openHow());
    if (online) {
      button(list, "LEAVE MATCH", "small", () => {
        close();
        pauseActions.quit();
      });
      return;
    }
    const photo = pauseActions.photo;
    if (photo) {
      button(list, "PHOTO MODE", "go alt", () => {
        close();
        photo();
      });
    }
    const row = el("div", "row2", list);
    button(row, "RESTART", "small", () => {
      close();
      pauseActions.restart();
    });
    button(row, "QUIT TO MENU", "small", () => {
      close();
      pauseActions.quit();
    });
  }

  /**
   * Change character: pick a ride and you get it the next time you respawn, after you're knocked out. Your
   * current ride cancels a change. Opens over the pause menu.
   */
  function openCharacter(): void {
    const ch = pauseActions.character?.();
    if (!ch) return;
    const wasPaused = paused;
    paused = true;
    const { card: c, box } = card();
    box.classList.add("wide");
    el("h1", "sm", box).textContent = "CHANGE CHARACTER";
    const note = el("p", "", box);
    const grid = el("div", "fc-swap", box);
    let queued = ch.queued;
    const tiles = new Map<string, HTMLElement>();
    const refresh = () => {
      note.textContent = queued
        ? `You'll switch to ${ANIMALS[queued].name} when you respawn, after your next knockout.`
        : "Pick a ride. You switch to it when you respawn, after your next knockout.";
      tiles.forEach((t, id) => {
        t.classList.toggle("on", id === queued);
        const tag = t.querySelector(".tag") as HTMLElement | null;
        const text = id === ch.current ? "NOW" : id === queued ? "NEXT" : "";
        if (tag) {
          tag.textContent = text;
          tag.hidden = !text;
        }
      });
    };
    for (const id of ch.options) {
      const tile = navigable(animalTile(ANIMALS[id], grid));
      el("span", "tag", tile);
      tile.addEventListener("click", () => {
        sfx.pick();
        queued = id === ch.current || id === queued ? "" : id;
        ch.pick(queued || ch.current);
        refresh();
      });
      tiles.set(id, tile);
    }
    refresh();
    button(box, "DONE", "go", () => {
      c.remove();
      paused = wasPaused;
    });
  }

  /**
   * Settings, in four short tabs so each fits a phone screen: Sound,
   * Display, Controls and Accessibility. The card opens on the tab last used.
   */
  function openSettings(): void {
    const wasPaused = paused;
    paused = true;
    const { card: c, box } = card();
    box.classList.add("wide");
    el("h1", "sm", box).textContent = "SETTINGS";
    const tabs = el("div", "fc-tabs", box);
    tabs.setAttribute("role", "tablist");
    const panes = el("div", "fc-panes", box);
    let grid = panes;
    const head = (t: string) => (el("h3", "", grid).textContent = t);
    const row = (label: string) => {
      const r = el("div", "fc-opt", grid);
      el("span", "", r).textContent = label;
      return r;
    };
    const note = (text: string) => (el("div", "fc-note", grid).textContent = text);
    const wideRow = () => ((grid.lastElementChild as HTMLElement).style.gridColumn = "1 / -1");
    const slider = <K extends "zoom" | "master" | "music" | "sound" | "pops" | "ambience" | "shake">(label: string, key: K) => {
      const input = document.createElement("input");
      input.type = "range";
      input.min = "0";
      input.max = "1";
      input.step = "0.05";
      input.value = String(settings[key]);
      input.setAttribute("aria-label", label);
      navigable(input);
      input.addEventListener("input", () => setSetting(key, Number(input.value)));
      input.addEventListener("change", () => sfx.pick());
      row(label).appendChild(input);
    };
    const choice = <K extends "camTurn" | "graphics" | "holiday" | "responsiveness" | "daytime" | "textSize">(
      label: string,
      key: K,
      options: Array<[Settings[K], string]>,
      onChange?: (v: Settings[K]) => void,
    ) => {
      const seg = el("div", "fc-seg", row(label));
      seg.setAttribute("role", "radiogroup");
      seg.setAttribute("aria-label", label);
      const btns = options.map(([v, text]) => {
        const b = navigable(el("div", "seg", seg));
        b.textContent = text;
        b.setAttribute("role", "radio");
        b.addEventListener("click", () => {
          setSetting(key, v);
          btns.forEach((n, i) => {
            n.classList.toggle("on", options[i][0] === v);
            n.setAttribute("aria-checked", String(options[i][0] === v));
          });
          onChange?.(v);
          sfx.pick();
        });
        b.classList.toggle("on", settings[key] === v);
        b.setAttribute("aria-checked", String(settings[key] === v));
        return b;
      });
    };
    type Flag = "muted" | "chimes" | "calm" | "leftHanded" | "bigButtons" | "vibrate" | "aimAssist" | "invertFly" | "batterySaver" | "dsMode" | "scoreboard" | "comms" | "overheadNames" | "reduceMotion";
    const toggle = <K extends Flag>(label: string, key: K) => {
      const t = navigable(el("div", "fc-tog", row(label)));
      t.setAttribute("role", "switch");
      t.setAttribute("aria-label", label);
      const sync = () => {
        t.classList.toggle("on", settings[key]);
        t.setAttribute("aria-checked", String(settings[key]));
      };
      sync();
      t.addEventListener("click", () => {
        setSetting(key, !settings[key]);
        sync();
        // Turning chimes on plays one so you hear what they are.
        if (key === "chimes" && settings[key]) cue("score");
        else sfx.pick();
      });
    };
    const link = (label: string, text: string, onTap: () => void) => {
      const b = navigable(el("div", "fc-link", row(label)));
      b.textContent = text;
      b.addEventListener("click", () => {
        sfx.pick();
        onTap();
      });
    };

    const TABS: Array<[SettingsTab, string, () => void]> = [
      [
        "sound",
        "SOUND",
        () => {
          toggle("Mute all audio", "muted");
          slider("Master volume", "master");
          slider("Music", "music");
          slider("Sound effects", "sound");
          slider("Pops & weapons", "pops");
          slider("Weather & ambience", "ambience");
          toggle("Chimes", "chimes");
        },
      ],
      [
        "display",
        "DISPLAY",
        () => {
          choice("Graphics", "graphics", [
            ["low", "LOW"],
            ["normal", "NORMAL"],
            ["high", "HIGH"],
          ]);
          wideRow();
          note("High adds sun shadows, swaying & falling leaves, grass that bends as you pass, and rich rain weather.");
          toggle("Battery saver (30 fps)", "batterySaver");
          toggle(PORTAL ? "Upright mode (two screens)" : "DS mode (phone upright)", "dsMode");
          choice("Holiday decor", "holiday", HOLIDAY_OPTIONS.map((h) => [h, h === "auto" ? "AUTO" : h === "off" ? "OFF" : h === "christmas" ? "XMAS" : "SPOOKY"]));
          wideRow();
          choice("Time of day", "daytime", DAYTIME_OPTIONS.map((d) => [d, d === "random" ? "MIXED" : d === "day" ? "MIDDAY" : "MY CLOCK"]));
          wideRow();
          slider("Zoom", "zoom");
          choice("Camera turn", "camTurn", [
            ["slow", "SLOW"],
            ["normal", "NORMAL"],
            ["fast", "FAST"],
          ]);
          toggle("Scoreboard", "scoreboard");
          toggle("Overhead names", "overheadNames");
          toggle("Battlefield comms", "comms");
        },
      ],
      [
        "controls",
        "CONTROLS",
        () => {
          const respNote = document.createElement("div");
          respNote.className = "fc-note";
          const syncRespNote = (preset: Settings["responsiveness"]) => {
            respNote.textContent = latencyProfile(preset).note;
          };
          choice(
            "Responsiveness",
            "responsiveness",
            RESPONSIVENESS_OPTIONS.map((id) => [id, id.toUpperCase()]),
            syncRespNote,
          );
          wideRow();
          syncRespNote(settings.responsiveness);
          grid.appendChild(respNote);
          toggle("Aim assist", "aimAssist");
          toggle("Invert flying controls", "invertFly");
          if (showVibrateSetting({ app: APP, vibrateApi: typeof navigator.vibrate === "function", padConnected: controls.padConnected })) toggle("Vibration", "vibrate");
          link("Keyboard & controller", "CHANGE KEYS", openKeys);
          wideRow();
          note("Plays with a keyboard or a game controller too: the arrows or the d-pad move round every menu.");
        },
      ],
      [
        "access",
        "ACCESSIBILITY",
        () => {
          choice("Text size", "textSize", [
            ["normal", "NORMAL"],
            ["large", "LARGE"],
            ["largest", "LARGEST"],
          ]);
          wideRow();
          toggle("Reduce motion", "reduceMotion");
          toggle("Calm effects", "calm");
          note("Reduce motion keeps the camera steady (no zooming out at speed, no sway) and the screen still. Calm effects means fewer sparks and no lightning flash.");
          slider("Screen shake", "shake");
          toggle("Big buttons", "bigButtons");
          toggle("Left handed", "leftHanded");
        },
      ],
    ];
    const tabEls: HTMLElement[] = [];
    const show = (id: SettingsTab) => {
      settingsTab = id;
      panes.replaceChildren();
      grid = el("div", "fc-grid", panes);
      TABS.forEach(([tid], i) => {
        tabEls[i].classList.toggle("on", tid === id);
        tabEls[i].setAttribute("aria-selected", String(tid === id));
      });
      TABS.find(([tid]) => tid === id)?.[2]();
      box.scrollTop = 0;
    };
    for (const [id, name] of TABS) {
      const t = navigable(el("div", "tab", tabs));
      t.textContent = name;
      t.setAttribute("role", "tab");
      t.addEventListener("click", () => {
        if (settingsTab !== id) sfx.pick();
        show(id);
      });
      tabEls.push(t);
    }
    show(settingsTab);
    if (new URLSearchParams(location.search).has("dev")) {
      const feelBtn = el("div", "small", box);
      feelBtn.textContent = "Feel tuning";
      const tunePanel = buildTunePanel(box);
      feelBtn.addEventListener("click", () => {
        tunePanel.style.display = tunePanel.style.display === "block" ? "none" : "block";
      });
      el("div", "", box);
    }
    // On a short landscape screen the extra buttons and DONE share one line (CSS .foot).
    const foot = el("div", "foot", box);
    const more = el("div", "row2", foot);
    button(more, "HOW TO PLAY", "small", openHow);
    if (!isFullscreen() && !PORTAL) {
      const fs = button(more, "FULL SCREEN", "small", () => {
        openFullscreen();
        if (isFullscreen()) fs.remove();
      });
    }
    button(foot, "DONE", "go", () => {
      c.remove();
      paused = wasPaused;
    }).dataset.back = "";
  }

  /**
   * Keys and pad buttons: each action with its key and its pad button. Tap
   * one (or choose it with the ring), then press the new key or button; an
   * action that loses its only one takes the old one in a swap.
   */
  function openKeys(): void {
    const { card: c, box } = card();
    box.classList.add("wide");
    el("h1", "sm", box).textContent = "KEYS & CONTROLLER";
    el("div", "fc-note", box).textContent = "Tap a key or a button to change it, then press the new one. Steering stays on WASD, the arrows, the left stick and the d-pad.";
    const grid = el("div", "fc-keys", box);
    const head = el("div", "krow hd", grid);
    el("span", "", head);
    el("i", "", head).textContent = "KEY";
    el("i", "", head).textContent = "PAD";
    if (window.innerWidth >= 560 && !split) grid.appendChild(head.cloneNode(true));
    let stop: (() => void) | null = null;
    let waitTimer = 0;
    const cancel = () => {
      stop?.();
      stop = null;
      window.clearTimeout(waitTimer);
    };
    const chips: Array<() => void> = [];
    const redraw = () => chips.forEach((f) => f());
    for (const a of ACTIONS) {
      const r = el("div", "krow", grid);
      el("span", "", r).textContent = ACTION_NAMES[a];
      for (const kind of ["key", "pad"] as const) {
        const chip = navigable(el("b", `kchip ${kind}`, r));
        const draw = () => {
          chip.classList.remove("wait");
          const now = kind === "key" ? keyBinds()[a] : padBinds()[a];
          const names = [...new Set(now.map((k) => (typeof k === "number" ? padLabel(k) : keyLabel(k))))];
          chip.textContent = names.length ? names.slice(0, 2).join(" · ") : "—";
          chip.classList.toggle("moved", (kind === "key" ? settings.keys : settings.pad)[a] !== undefined);
        };
        chips.push(draw);
        draw();
        chip.addEventListener("click", () => {
          cancel();
          redraw();
          sfx.pick();
          chip.classList.add("wait");
          chip.textContent = kind === "key" ? "PRESS A KEY" : "PRESS A BUTTON";
          stop = controls.listen(kind, (code) => {
            stop = null;
            window.clearTimeout(waitTimer);
            if (code !== null) {
              if (kind === "key") setSetting("keys", rebind(DEFAULT_KEYS, settings.keys, a, code as string));
              else setSetting("pad", rebind(DEFAULT_PAD, settings.pad, a, code as number));
              sfx.pick();
            }
            redraw();
          });
          // Nothing pressed: give up after a while.
          waitTimer = window.setTimeout(() => {
            cancel();
            redraw();
          }, 6000);
        });
      }
    }
    const padNote = el("div", "fc-note", box);
    padNote.textContent = controls.padConnected ? "Controller found." : "No controller yet: plug one in or pair it, then press any button on it.";
    const foot = el("div", "foot", box);
    const more = el("div", "row2", foot);
    button(more, "RESET KEYS", "small", () => {
      cancel();
      setSetting("keys", {});
      redraw();
    });
    button(more, "RESET PAD", "small", () => {
      cancel();
      setSetting("pad", {});
      redraw();
    });
    button(foot, "DONE", "go", () => {
      cancel();
      c.remove();
    });
  }

  /**
   * The rules in tiles, matching the colors of the buttons: the basics, then a
   * tab for each mode. Opened from a match, it opens on that match's mode.
   */
  function openHow(): void {
    const wasPaused = paused;
    paused = true;
    const { card: c, box } = card();
    box.classList.add("wide");
    el("h1", "sm", box).textContent = "HOW TO PLAY";
    const tabs = el("div", "fc-tabs tight", box);
    tabs.setAttribute("role", "tablist");
    const how = el("div", "fc-how", box);
    const foot = el("p", "", box);
    const k = (a: Action) => keyLabel(keyBinds()[a][0] ?? "");
    const b = (a: Action) => padLabel(padBinds()[a][0] ?? -1);
    const left = settings.leftHanded ? "right" : "left";
    type Tile = [string, string, string];
    const pages: Array<[string, string, Tile[]]> = [
      [
        "basics",
        "BASICS",
        [
          ["STEER", "#9b7be8", `Drag on the ${left}, or use WASD, the arrows or a controller's left stick. Land riders stop crisp when you let go.`],
          ["JUMP & HOP", "#46b4e8", "Water riders crawl on land: tap JUMP just as you land to hop along faster, twice for a big burst. Land riders are slow in deep water."],
          ["SPECIALS", "#f0820f", "Mammoth's TRUNK, Lion's ROAR, Glide Fish's ESCORT and Axolotl's HEAL FLAG fill up as they recharge: use them when rivals are close."],
          ["BLADE", "#e89a1a", "The Dozer Mammoth is the toughest tank: 4 hearts. Hold BLADE to raise the bulldozer blade into a wide wall that stops every hit from the front, for him and teammates behind it (not the sides or back). It takes 5 hearts before it breaks (the bar along its top shows how many are left) and mends 10s after the last hit. BASH rams with it and leaves rivals dazed."],
          ["MECH FROG", "#3f9e57", "SWORD cuts for half a heart, and the third hit in a row spins up and smashes down on everyone round it. Hold SHIELD for a barrier all round it that takes 2 hits (whole again 5 s after the last), and it walks in slowly behind it with the sword out; slide up while you hold it (or press FIRE) to BASH for a whole heart. HOP folds the robot down into a frog that bounds away almost as fast as the karts (JUMP is a huge leap); FIGHT, SWORD or SHIELD stands it back up. In the water the same button dives."],
          ["BIG RIG DUCK", "#e8632b", "A war semi: slow to turn, hard to push, 4 hearts. Hold FIRE for its two MACHINE GUNS. BASH slams its grill into whoever is ahead for 1½ hearts, knocks them over for 2 s and shoves them on ahead of you. ROCKET goes straight up and comes back down right where you fired it as a cluster of bombs that hits rivals within 7 m, then takes 30 s to load: fire it and drive off. HORN gives you and every teammate within 5 m a 1.5× attack for 5 s (every 15 s)."],
          ["PATROL PYTHON", "#3a6fd0", "A police tank with two modes: PURSUIT and CRUISER change it over. In PURSUIT the lights go on and guns come out of its sides: tap FIRE, a heart for each round that lands. Hold GRAPPLE close to a rival to lock on, and it hooks their wheel and holds them for your team (every 15 s; held yourself, tap JUMP to break free). In CRUISER, FIRE turns on CRUISE: teammates who follow in its slipstream go 28% faster. Stop for 3 s and it hides: rivals can't see it, and it scans them and marks them red for your team for 10 s. SPIKES spin out whoever drives over them."],
          ["SLED PENGUIN", "#3a9bd4", "A support on a snowmobile that skims over water. Hold FIRE: twin guns pop out of the hood, and go back in after 2 s. 5 s without a fight and it tucks down to go faster, snow flying, and drops SNOWFLAKES: a teammate who takes one heals ½ heart, a rival is frosted and slower for 2 s. SNOWBALL makes a patch of ice (every 15 s): your team goes 25% faster for 7 s off it, and rivals slip."],
          ["MEDIC", "#3cbf7a", "Axolotl is the medic: a heal beam, a Heal Flag and a heal cluster bomb. Glide Fish dives under water and brings mini fish."],
          ["SHARK CARRIER", "#3f6fb0", "An aircraft carrier that never leaves the sea. Hold FIRE to aim its MORTAR and let go: it hits everyone within 7 m, then takes 5 s to load. With a rival close to its bow, FIRE turns to BITE: tap it, and the ship lunges up to 10 m at them and snaps its jaws shut. JETS launches three little fighters that you lead (1½ hearts between them, machine guns); HELI a mini helicopter (2 hearts, 6 rockets off its left and right in turn, 4 s to load). Lose them, or hold SHIP to fly home, and you're back aboard. The ship can be hit while you're away: if it sinks, you're out."],
          ["HEARTS & CROWN", "#ff9f1c", "Hearts grow back over time and each knockout heals ½ heart. Knock out the crown leader for 4s of speed and faster fire."],
          ["REVERSE & FLY", "#8a74d6", "Pull the stick straight back to reverse, still facing ahead. Flyers never stop: stick up climbs, down dives (a swoop!), left and right turn. ROLL dodges shots, LOOP shakes a chaser. The Heli Axolotl flies like a helicopter: stick up flies forward, down backs up, left and right spin it round, let go to hover; hold UP and DOWN to rise and sink, and stop and hold DOWN to land (push the stick to lift off)."],
          [
            "KEYS & PAD",
            "#2b2340",
            `Keys: ${k("jump")} jump, ${k("fire")} fire, ${k("item")} item, ${k("special")} special, ${k("roll")} barrel roll, ${k("loop")} loop, ${k("board")} scores, ${k("pause")} pause. Controller: ${b("jump")} jump, ${b("fire")} fire, ${b("item")} item, ${b("special")} special, flick the right stick sideways to roll or back to loop. Change them in Settings, Controls.`,
          ],
        ],
      ],
      [
        "capture",
        "CAPTURE",
        [
          ["GOAL", "#46b4e8", "Grab a rival flag at their base and carry it home to yours. Most flags home when time runs out wins."],
          ["STOP THEM", "#e8455b", "A rival with your flag is marked STOP: knock them out and they drop it. Touch your dropped flag (SAVE) to send it home."],
          ["THE MARKER", "#ffd166", "The marker shows your next goal and how far it is. When it's off screen, it waits beside your rider pointing the way."],
        ],
      ],
      [
        "hoard",
        "HOARD",
        [
          ["GOAL", "#3cbf7a", `Steal enemy flags and stack them at your base. Each one home adds points: first team to ${fmt(HOARD_TARGET)} wins.`],
          ["STOP THEM", "#e8455b", "Knock out a rival carrying your flag and it drops. Touch it to send it home before they come back for it."],
          ["THE MARKER", "#ffd166", "The marker always shows your next job: a flag to grab, home when you're carrying, or a thief to stop."],
        ],
      ],
      [
        "playful",
        "PLAYFUL",
        [
          ["GOAL", "#ff6b9a", "One flag, and everyone's after it. Grab it and race it to your base, then go again."],
          ["STEALS", "#e8455b", "Knock out whoever has the flag and it drops for anyone to grab: it changes hands fast."],
          ["THE MARKER", "#ffd166", "The marker points at the flag, or at your base while you carry it."],
        ],
      ],
      [
        "deathmatch",
        "DEATHMATCH",
        [
          ["GOAL", "#9b7be8", "Knock out rivals across the islands. The team with the most knockouts after 10 minutes wins."],
          ["STREAKS", "#ff9f1c", "Knockouts in a row are worth bonus points, and assists count too."],
          ["THE MARKER", "#ffd166", "The marker points at the nearest rival."],
        ],
      ],
      [
        "conquest",
        "CONQUEST",
        [
          ["ZONES", "#e8455b", `Stand inside a zone's ring to capture it; more of your team inside captures faster. Held zones earn points: first to ${fmt(CONQUEST_TARGET)} wins.`],
          ["DOMINANCE", "#ff9f1c", "Lead by 400 or more and a 60 second countdown to a dominance win begins. Close the gap by 50 to stop it."],
          ["TOWERS & REVIVES", "#5b6ee1", `Deploy a Mini Rocket Tower with TOWER (${k("tower")}). Knocked out, pick where you come back, or wait: a medic can revive your ride.`],
        ],
      ],
      [
        "horde",
        "HORDE",
        [
          ["GOAL", "#ff9f1c", "Defend your flag through up to 50 waves of 1 to 500 foes. You get 10 hearts and 2× damage, but heal slower."],
          ["BREAKS", "#3cbf7a", "Between waves there's a short break: heal up and get back beside your flag."],
          ["THE MARKER", "#ffd166", "If a foe makes off with your flag, the marker shows who to STOP."],
        ],
      ],
    ];
    const tabEls: HTMLElement[] = [];
    const show = (id: string) => {
      const page = pages.find(([pid]) => pid === id) ?? pages[0];
      pages.forEach(([pid], i) => {
        tabEls[i].classList.toggle("on", pid === page[0]);
        tabEls[i].setAttribute("aria-selected", String(pid === page[0]));
      });
      how.replaceChildren();
      for (const [name, color, text] of page[2]) {
        const d = el("div", "", how);
        const tag = el("b", "", d);
        tag.textContent = name;
        tag.style.background = color;
        el("div", "", d).textContent = text;
      }
      foot.textContent =
        page[0] === "basics"
          ? "Watch for the MISSILE LOCK warning, zoom the minimap (1× to 5×), and check red X marks for recent knockouts."
          : "The coach pops up with tips the first few times something new happens.";
    };
    for (const [id, name] of pages) {
      const t = navigable(el("div", "tab", tabs));
      t.textContent = name;
      t.setAttribute("role", "tab");
      t.addEventListener("click", () => {
        sfx.pick();
        show(id);
      });
      tabEls.push(t);
    }
    // From a match, the rules of that match; from the menus, the basics.
    show(!root.classList.contains("fc-menu") && liveMatch ? liveMatch.mode : "basics");
    button(box, "GOT IT", "go", () => {
      c.remove();
      paused = wasPaused;
    });
  }

  /** Leave game asks first, so a stray tap doesn't close the game. */
  function confirmLeave(onLeave: () => void): void {
    const { card: c, box } = card();
    el("h1", "sm", box).textContent = "LEAVE GAME?";
    el("p", "", box).textContent = "Your points and unlocks are saved.";
    const row = el("div", "row2", box);
    button(row, "STAY", "go", () => c.remove());
    button(row, "LEAVE", "go alt", () => {
      c.remove();
      onLeave();
    });
  }

  /** Full screen where the browser allows it; on iPhone, how to add it to the Home Screen. */
  function openFullscreen(): void {
    if (requestFullscreen()) return;
    const { card: c, box } = card();
    el("h1", "sm", box).textContent = "PLAY FULL SCREEN";
    el("p", "", box).textContent = "Safari keeps its bars on web pages, but a Home Screen game has none:";
    const steps = el("ol", "fc-steps", box);
    for (const step of ["Tap the Share button in Safari", "Choose Add to Home Screen", `Open ${GAME_NAME}. from your Home Screen`]) el("li", "", steps).textContent = step;
    el("p", "", box).textContent = "Your points and unlocks come along.";
    button(box, "OK", "go", () => c.remove());
  }

  // Settings that change the layout take effect at once.
  const applyLayout = () => {
    root.style.setProperty("--fc-ts", String(TEXT_SCALE[settings.textSize]));
    root.classList.toggle("fc-still", settings.reduceMotion);
    root.classList.toggle("fc-left", settings.leftHanded);
    root.classList.toggle("fc-big", settings.bigButtons);
    hint.textContent = steerText();
    // The scoreboard switched on or off: the map takes back its room or gives it up.
    if (settings.scoreboard !== boardSetting || settings.leftHanded !== handSetting) {
      boardSetting = settings.scoreboard;
      handSetting = settings.leftHanded;
      if (split) placeMap();
    }
    if (!settings.comms) commsBox.replaceChildren();
    qWrap.style.display = settings.comms ? "flex" : "none";
    placeBoard();
  };
  let boardSetting = settings.scoreboard;
  let handSetting = settings.leftHanded;
  onSettings(applyLayout);
  applyLayout();

  // A soft glow round the edges for big moments, and floating text over the action.
  const vig = el("div", "fc-vig", root);
  let vigTimer = 0;
  const pops = el("div", "fc-pops", root);
  /** The countdowns over rolling grenades (see fuses). */
  const fuseTags: HTMLElement[] = [];

  const rotate = el("div", "fc-rotate", root);
  // The card covers the game, so a touch on it is never steering: without this the stick grabs any touch on the left
  // half and the DS button there never gets its click.
  rotate.addEventListener("pointerdown", (e) => e.stopPropagation());
  // The loading screen's sky and islands.
  const scenery = document.querySelector("#fc-loading .fc-load-scene")?.cloneNode(true);
  if (scenery) rotate.append(scenery);
  el("div", "phone", rotate);
  el("div", "say", rotate).textContent = "Turn your phone sideways to play";
  // Or keep it upright and play on two screens.
  el("div", "or", rotate).textContent = "or";
  const dsBtn = button(rotate, `PLAY UPRIGHT IN ${UPRIGHT_NAME}`, "ds", () => setSetting("dsMode", true));
  el("small", "", dsBtn).textContent = "Game on top, map and buttons below";

  const count = el("div", "fc-count", root);
  let shownScores: [number, number] = [0, 0];
  let shownSecond = Infinity;
  const bump = (node: HTMLElement) => {
    node.classList.remove("bump");
    void node.offsetWidth;
    node.classList.add("bump");
  };
  let hintTimer = STEER_SHOW;

  const coachTip = el("div", "fc-coach", root);
  /** What each button is doing, so what stands clear of them is only placed again when one comes or goes. */
  /** The buttons thumbs.ts gives a place to, on a phone held sideways. */
  const THUMBS: Record<Thumb, HTMLElement> = {
    fire: thr, jump, item, special: specialBtn, roll: rollBtn, loop: loopBtn, boost: boostBtn, medic: medicBtn, dive, tower: towerBtn, grab: grabBtn, cover: coverBtn, toss: tossBtn, sprint: sprintBtn,
  };
  const seatThumbs = (def: AnimalDef, conquest: boolean, flag: boolean, w: number, h: number) => {
    seats = split || !isPhone(w, h) ? {} : thumbBoxes(def, allThumbs(def, { conquest, flag }), { w, h, inset: readInsets(), leftHanded: settings.leftHanded, big: settings.bigButtons });
    for (const [name, node] of Object.entries(THUMBS) as [Thumb, HTMLElement][]) {
      const q = seats[name];
      // The pad is flipped over for left handed play, so its right is always the thumb's edge.
      const x = q && (settings.leftHanded ? q.x : w - q.x - q.w);
      Object.assign(node.style, q ? { width: `${q.w}px`, height: `${q.h}px`, right: `${x}px`, bottom: `${h - q.y - q.h}px` } : { width: "", height: "", right: "", bottom: "" });
    }
  };
  const padKey = () => padBtns.map((n) => n.style.display[0] ?? "").join() + pad.className + settings.leftHanded + settings.bigButtons + controls.device;
  let placedFor = "";
  /** Lay the match's pieces out (clearview.ts), when anything that decides where they go has changed. */
  const placeView = (conquest: boolean, heartsInAll: number, def: AnimalDef, flag: boolean) => {
    const about = `${conquest}/${heartsInAll}/${def.name}/${flag}`;
    const key = `${window.innerWidth}x${window.innerHeight}/${split?.top.h ?? 0}/${about}/${padKey()}`;
    if (key === placedFor) return;
    placedFor = key;
    const [w, h] = [window.innerWidth, window.innerHeight];
    root.classList.toggle("fc-desk", !split && !isPhone(w, h));
    root.classList.toggle("fc-phone", !split && isPhone(w, h));
    root.classList.toggle("fc-tiny", !split && isTiny(w, h));
    root.classList.toggle("fc-short", !!split && split.bottom.h < DS_SHORT);
    seatThumbs(def, conquest, flag, w, h);
    const seated = Object.entries(seats) as [Thumb, Rect][];
    stands = split || seated.length
      ? seated.map(([b, q]) => [THUMBS[b], q])
      : padBtns.map((n) => [n, n.getBoundingClientRect()] as const).filter(([, q]) => q.width > 0).map(([n, q]) => [n, { x: q.left, y: q.top, w: q.width, h: q.height }]);
    boxes = viewBoxes({ w, h, inset: readInsets(), split, conquest, hearts: heartsInAll, leftHanded: settings.leftHanded, buttons: stands.map(([, q]) => q) });
    root.classList.toggle("fc-slim", boxes.line.w < FAR_LINE);
    for (const name of ["score", "hearts", "chip", "zones", "line", "tip", "map"] as const) {
      const b = boxes[name];
      if (!b) continue;
      for (const side of ["x", "y", "w", "h"] as const) root.style.setProperty(`--v-${name}-${side}`, `${b[side]}px`);
    }
    root.style.setProperty("--v-heart", `${boxes.heart}px`);
    placeBoard();
    // The class names just set are part of the key.
    placedFor = `${w}x${h}/${split?.top.h ?? 0}/${about}/${padKey()}`;
  };
  /** The pieces that share the one message line, and whose turn it is (pickLine). */
  for (const n of [missileAlert, tailAlert, outCard, revBar, coachTip, hint, tick, commsBox, goalPill, tidePill, power, strykerBar, coverPill, feedBox]) n.classList.add("fc-line");
  let lineNow = "" as Line | "";
  /** Stands the goal marker where it covers nothing. This waits until the frame's message is known, so the two never meet. */
  const placeWay = (w: WaypointView) => {
    const now = performance.now();
    const dt = wayLast ? Math.min(0.1, (now - wayLast) / 1000) : 0;
    wayLast = now;
    // It keeps to a row under the score, never over your animal or the ground ahead: over the goal's side of it, pointing
    // down at it, or slid toward the side it lies on, pointing that way. It stands on no button, nor on the map or the
    // board under it, and while a message is on its row it stands beside it.
    const v = w.view;
    const b = boxes;
    const about = padKey() + board.className + streakBadge.className + comboBox.className + myShip.className;
    if (about !== wayPadKey || b !== wayBoxes || --wayPadAge <= 0) {
      wayPadKey = about;
      wayBoxes = b;
      wayPadAge = 90;
      wayOff = [...padBtns.filter((n) => !n.classList.contains("aside")), map, mapZoomBtn, ...(boardOpen ? [] : [board]), hearts, tl, streakBadge, comboBox, myShip]
        .map((n) => n.getBoundingClientRect())
        .filter((q) => q.width > 0)
        .map((q) => ({ x: q.left, y: q.top, w: q.width, h: q.height }));
      if (b) wayOff.push(middle(b.view));
    }
    const { w: half, h: tall } = wayHalf;
    // Upright, messages are between the screens, out of its way.
    const line = b && !split && lineNow !== "" ? b.line : null;
    const under = b && (b.zones ?? b.score);
    const top = !b || !under ? v.top + 60 : split ? under.y + under.h + 5 : b.line.y + b.line.h / 2 - tall;
    const spot = standClear(markerBand(w.ndcX, w.ndcY, w.behind, w.turn, v, { top, half, tall }), { half, tall }, v, wayOff, line, waySide);
    // On every screen it's been tried on it finds room. If it ever can't, it's out of sight till it does.
    way.classList.toggle("cramped", !spot);
    if (!spot) {
      wayAt = null;
      return;
    }
    waySide = spot.side;
    // It glides to where it goes, and jumps where that would take it across something.
    const k = wayAt && glides(wayAt, spot, { half, tall }, wayOff, line) ? 1 - Math.exp(-dt * 14) : 1;
    const x = wayAt ? wayAt.x + (spot.x - wayAt.x) * k : spot.x;
    const y = wayAt ? wayAt.y + (spot.y - wayAt.y) * k : spot.y;
    wayAt = { x, y };
    way.classList.toggle("near", stepsAside(w.goal, { x: x - half, y: y - tall, w: half * 2, h: tall * 2 }, quarry));
    way.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    wayArrow.style.transform = `rotate(${spot.angle.toFixed(3)}rad)`;
  };
  /** Seconds left of showing whose land you came into, and the daily goal after it moved on. */
  let landLeft = 0;
  /** The rival flyer you're after, and for how much longer the words that would have stood on them wait (s), so they don't blink. */
  let quarry: Quarry | null = null;
  /** FIRE is the ship's bite (see jaws). */
  let biting = false;
  let aside = 0;
  /** Seconds news has waited while something more pressing had the line. */
  let newsHeld = 0;
  let goalLeft = 0;
  /** Seconds left of showing the tide's warning, and when it came on the match's clock (NaN till the next frame). */
  let tideLeft = 0;
  let tideCame = NaN;
  const threatEls: HTMLElement[] = [];
  const scopeEl = el("div", "fc-scope", root);
  // Under the buttons and the rest of the HUD: only the view itself goes dark round the scope.
  root.prepend(scopeEl);
  const scopeMask = el("div", "m", scopeEl);
  const scopeSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  scopeSvg.setAttribute("viewBox", "-100 -100 200 200");
  // A duplex reticle: heavy posts in from the edge, fine hairs and mil dots in the middle, the ring a shot finds its
  // mark within, and a red dot dead center.
  const mils = [-22.5, -15, -7.5, 7.5, 15, 22.5].map((v) => `<circle cx="${v}" r="1.1"/><circle cy="${v}" r="1.1"/>`).join("");
  scopeSvg.innerHTML =
    `<path class="halo" stroke-width="5.4" d="M-100 0H-30M30 0H100M0 -100V-30M0 30V100"/>` +
    `<path class="halo" stroke-width="2" d="M-30 0H30M0 -30V30"/>` +
    `<path class="post" d="M-100 0H-30M30 0H100M0 -100V-30M0 30V100"/>` +
    `<path class="hair" d="M-30 0H30M0 -30V30"/>` +
    `<g class="mil">${mils}</g>` +
    `<circle class="c" r="10"/><circle class="d" r="1.3"/>` +
    // Who is hitting you: a wedge inside the rim with its point toward them, up to four at once.
    `<g class="hits">${'<g><path d="M-23 -78.5A82 82 0 0 1 23 -78.5L20.5 -70A73 73 0 0 0 -20.5 -70Z"/><path d="M0 -98L11 -84.5H-11Z"/></g>'.repeat(4)}</g>`;
  scopeEl.append(scopeSvg);
  const scopeRing = scopeSvg.querySelector(".c") as SVGCircleElement;
  const scopeRange = el("div", "rg", scopeEl);
  const scopeTilt = el("div", "tl", scopeEl);
  const scopeTurret = el("div", "tu", scopeEl);
  const scopeText = el("div", "t", scopeEl);
  const scopeHits = [...scopeSvg.querySelectorAll<SVGGElement>(".hits g")];
  const scopeSpots: HTMLElement[] = [];
  const scopeAlert = el("div", "al", scopeEl);
  const scopeTitle = el("span", "", scopeAlert);
  const scopeTip = el("small", "", scopeAlert);
  let alertShown = "";
  /** The parts of the scope that move every frame: marks over rivals, and who is hitting you. */
  const scopeWatch = (v: ScopeView, x: number, y: number, r: number) => {
    const spots = v.spots ?? [];
    while (scopeSpots.length < spots.length) {
      const mark = el("div", "sp", scopeEl);
      // Under the words.
      scopeEl.insertBefore(mark, scopeRange);
      scopeSpots.push(mark);
    }
    scopeSpots.forEach((mark, i) => {
      const s = spots[i];
      mark.style.display = s ? "block" : "none";
      if (!s) return;
      const dx = s.x - v.x;
      const dy = s.y - v.y;
      const d = Math.hypot(dx, dy);
      // Outside the glass, at its rim, turned to point the way they are.
      const off = d > r * 0.88;
      const k = off ? (r * 0.88) / d : 1;
      const turn = off ? ` rotate(${(Math.atan2(-dx, dy) * 180 / Math.PI).toFixed(1)}deg)` : "";
      mark.style.transform = `translate(${(v.x - v.rect.left + dx * k).toFixed(1)}px,${(v.y - v.rect.top + dy * k).toFixed(1)}px)${turn}`;
      mark.classList.toggle("off", off);
    });
    // The newest four.
    const hits = (v.hits ?? []).slice(-scopeHits.length);
    scopeHits.forEach((g, i) => {
      const h = hits[i];
      g.style.display = h ? "block" : "none";
      if (!h) return;
      g.setAttribute("transform", `rotate(${((h.angle * 180) / Math.PI).toFixed(1)})`);
      g.style.opacity = h.k.toFixed(2);
      g.classList.toggle("fighter", h.fighter);
    });
    const w = v.warning;
    const words = w ? `${w.title}|${w.tip}|${x}|${y}` : "";
    if (words === alertShown) return;
    alertShown = words;
    scopeAlert.style.display = w ? "block" : "none";
    if (!w) return;
    scopeTitle.textContent = w.title;
    scopeTip.textContent = w.tip;
    scopeAlert.style.left = `${x}px`;
    scopeAlert.style.top = `${Math.round(y - r * 0.47)}px`;
  };
  let scopeShown = "";
  const lockEl = el("div", "fc-lock", root);
  el("div", "box", lockEl);
  const lockTag = el("div", "tag", lockEl);
  const gsEl = el("div", "fc-gs", root);
  const gsBox = el("i", "box", gsEl);
  const gsLead = el("i", "lead", gsEl);
  const gsPip = el("i", "pip", gsEl);
  let gsShown = false;
  let lockShown = "";
  let holding = false;
  return {
    get pickingRider() {
      return pickingRider;
    },
    get paused() {
      return paused || holding;
    },
    hold(on, keep, duck = true) {
      holding = on;
      root.classList.toggle("fc-hold", on);
      if (on) root.dataset.line = "";
      for (const c of root.children) (c as HTMLElement).classList.toggle("fc-keep", on && c === keep);
      music.duck(on && duck);
    },
    scoreboard(open) {
      boardHeld = open;
      setBoardOpen(open);
    },
    after(q) {
      quarry = q;
    },
    jaws(on) {
      biting = on;
    },
    get brim() {
      return boxes ? brimOf(boxes) : 0;
    },
    get brimWide() {
      return boxes ? brimWide(boxes) : Infinity;
    },
    get thumbs() {
      // (ITEM with none held, or GRAB with nobody in reach, is out of the way.)
      const up = stands.filter(([n]) => n.style.display !== "none" && !n.classList.contains("aside"));
      return boxes ? thumbsOf(boxes.view, up.map(([, q]) => q)) : [];
    },
    waypoint(w) {
      if (!w) {
        way.classList.remove("on");
        wayView = null;
        wayGoal = null;
        wayAt = null;
        return;
      }
      wayGoal = w.goal;
      way.classList.add("on");
      if (w.goal.color !== wayColor) {
        wayColor = w.goal.color;
        wayChip.style.setProperty("--wc", wayColor);
        wayChip.classList.toggle("ink", inkOn(wayColor) === "ink");
      }
      const dist = distanceText(w.goal.dist);
      if (wayLabel.textContent !== w.goal.label || wayDist.textContent !== dist) {
        const resize = wayLabel.textContent !== w.goal.label || (wayDist.textContent ?? "").length !== dist.length;
        wayLabel.textContent = w.goal.label;
        wayChip.classList.toggle("word", w.goal.label.length > 2);
        wayDist.textContent = dist;
        if (resize) wayHalf = { w: wayChip.offsetWidth / 2, h: wayChip.offsetHeight / 2 };
      }
      wayView = w;
    },
    scope(v) {
      if (!v || v.k <= 0.02) {
        if (scopeShown !== "") {
          scopeShown = "";
          scopeEl.style.display = "none";
        }
        return;
      }
      const { rect } = v;
      // The scope's round field of view, as big as the view allows, centered on where the barrel points.
      const r = Math.round(Math.min(rect.width, rect.height) * 0.47);
      const x = Math.round(v.x - rect.left);
      const y = Math.round(v.y - rect.top);
      const ring = Math.max(2, Math.min(90, (v.ring / r) * 100));
      scopeWatch(v, x, y, r);
      const look = `${Math.round(v.k * 20)}|${rect.left},${rect.top},${rect.width},${rect.height}|${x},${y}|${ring.toFixed(1)}|${v.steady}|${v.onTarget}|${v.range}|${v.tilt}|${v.turret}|${v.text}`;
      if (look === scopeShown) return;
      scopeShown = look;
      const st = scopeEl.style;
      st.display = "block";
      st.left = `${rect.left}px`;
      st.top = `${rect.top}px`;
      st.width = `${rect.width}px`;
      st.height = `${rect.height}px`;
      st.opacity = Math.min(1, v.k * 1.25).toFixed(2);
      // Black all round the tube, a soft dark rim inside it, and a faint glint on the glass.
      scopeMask.style.background =
        `radial-gradient(circle ${Math.round(r * 0.9)}px at ${x - r * 0.35}px ${y - r * 0.4}px,rgba(200,228,255,.09),rgba(200,228,255,0) 70%),` +
        `radial-gradient(circle ${r}px at ${x}px ${y}px,rgba(0,0,0,0) 0,rgba(0,0,0,0) 74%,rgba(6,8,10,.3) 90%,rgba(6,8,10,.75) 98.6%,#06080a 100%)`;
      scopeSvg.setAttribute("width", `${r * 2}`);
      scopeSvg.setAttribute("height", `${r * 2}`);
      scopeSvg.style.left = `${x - r}px`;
      scopeSvg.style.top = `${y - r}px`;
      scopeRing.setAttribute("r", ring.toFixed(1));
      scopeEl.classList.toggle("steady", v.steady);
      scopeEl.classList.toggle("on", v.onTarget);
      // Readouts to the right, over and under the heavy post: how far it's tilted, and how far off the line meets
      // something.
      scopeTilt.style.left = `${x + r * 0.5}px`;
      scopeTilt.style.top = `${y - 7}px`;
      scopeTilt.textContent = v.tilt;
      scopeRange.style.left = `${x + r * 0.5}px`;
      scopeRange.style.top = `${y + 7}px`;
      scopeRange.textContent = v.range;
      scopeTurret.style.display = v.turret ? "block" : "none";
      scopeTurret.style.left = `${x}px`;
      scopeTurret.style.top = `${y - r * 0.5}px`;
      scopeTurret.textContent = v.turret;
      scopeText.style.left = `${x}px`;
      scopeText.style.top = `${y + r * 0.7}px`;
      scopeText.textContent = v.text;
    },
    gunSight(view) {
      if (!view) {
        if (gsShown) gsEl.style.display = "none";
        gsShown = false;
        return;
      }
      if (!gsShown) gsEl.style.display = "block";
      gsShown = true;
      const put = (n: HTMLElement, at: readonly number[] | undefined) => {
        n.style.display = at ? "block" : "none";
        if (at) n.style.transform = `translate(${at[0].toFixed(1)}px,${at[1].toFixed(1)}px)`;
      };
      put(gsPip, view.pip);
      put(gsLead, view.lead);
      put(gsBox, view.box);
      if (view.box) gsBox.style.setProperty("--s", `${Math.round(view.box[2])}px`);
      gsEl.classList.toggle("on", view.on);
      gsEl.classList.toggle("idle", !view.box && !view.firing);
    },
    lockOn(sight) {
      if (!sight) {
        if (lockShown !== "") {
          lockShown = "";
          lockEl.style.display = "none";
        }
        return;
      }
      lockEl.style.display = "block";
      lockEl.style.transform = `translate(${sight.x.toFixed(1)}px,${sight.y.toFixed(1)}px)`;
      // The brackets close in from wide to snug as the lock builds.
      lockEl.style.setProperty("--s", `${Math.round(54 - 26 * sight.progress)}px`);
      const label = sight.label ?? (sight.locked ? "LOCKED" : "LOCKING");
      if (label !== lockShown) {
        lockShown = label;
        lockTag.textContent = label;
        lockEl.classList.toggle("locked", sight.locked);
      }
    },
    threats(list) {
      while (threatEls.length < list.length) {
        const a = el("div", "fc-threat", root);
        el("i", "", a);
        threatEls.push(a);
      }
      threatEls.forEach((a, i) => {
        const t = list[i];
        a.style.display = t ? "block" : "none";
        if (t) a.style.transform = `translate(${t.x.toFixed(1)}px,${t.y.toFixed(1)}px) rotate(${t.angle.toFixed(3)}rad)`;
      });
    },
    coach(text, praise = false) {
      coachTip.classList.toggle("on", !!text);
      root.classList.toggle("fc-tip", !!text);
      // While a tip teaches, the small scoreboard steps back so the two never overlap.
      root.classList.toggle("fc-tipping", !!text);
      coachTip.classList.toggle("praise", praise);
      if (text && coachTip.textContent !== text) coachTip.textContent = text;
    },
    root,
    setOnline(on) {
      online = on;
    },
    clearResults() {
      root.querySelectorAll(".fc-results").forEach((n) => n.remove());
    },
    layout(next) {
      split = next;
      placeMap();
      // Buttons painted for the other layout: glass on the DS bottom screen, solid otherwise.
      for (const b of pad.querySelectorAll<HTMLElement>(".fc-btn")) if (b.dataset.bg) paintBtn(b, b.dataset.bg);
      applyLayout();
      // Turned upright on the pick screen: draw its map snapshot once the new layout is in place.
      if (refreshView) requestAnimationFrame(() => refreshView?.());
    },
    get camScale() {
      // Slider 0 is zoomed out, 1 is zoomed in; the middle is the default view.
      return 1.35 - settings.zoom * 0.7;
    },
    pause: openPause,
    setPauseActions(a) {
      pauseActions = a;
    },
    notifyChallenge(item) {
      challengeNotifier.notify(item);
    },
    hitMarker(kind) {
      hitMark.className = "fc-hitmark";
      hitMark.style.color = kind === "ko" ? "#ff5a5f" : "#ffffff";
      // Force reflow so rapid consecutive hits snap cleanly.
      void hitMark.offsetWidth;
      hitMark.classList.add("show", kind);
    },
    damageDir(relAngleRad) {
      if (dmgLayer.childElementCount > 4) dmgLayer.firstElementChild?.remove();
      const arc = el("div", "fc-dmgdir", dmgLayer);
      arc.style.setProperty("--ang", `${relAngleRad.toFixed(3)}rad`);
      arc.addEventListener("animationend", () => arc.remove(), { once: true });
    },
    flash(color, strength = 1) {
      const k = Math.min(1, strength) * (settings.calm ? 0.5 : 1);
      vig.style.transition = "none";
      vig.style.boxShadow = `inset 0 0 ${Math.round(60 + 60 * k)}px ${Math.round(18 + 30 * k)}px ${color}`;
      vig.style.opacity = String(0.55 + 0.4 * k);
      vigTimer = 0.12;
    },
    floatText(x, y, text, color = "#ffd166", variant = "points", scale = 1) {
      if (pops.childElementCount > 16) pops.firstElementChild?.remove();
      const word = variant === "ko" || variant === "streak" || variant === "shutdown";
      // One word at a time over a rival on a phone: REVENGE! takes over from KNOCKOUT rather than stacking on it.
      if (word && !root.classList.contains("fc-desk")) for (const old of pops.querySelectorAll(".fc-pop:is(.ko,.streak,.shutdown)")) old.remove();
      const n = el("div", `fc-pop${variant && variant !== "points" ? ` ${variant}` : ""}`, pops);
      n.textContent = text;
      n.style.left = `${x}px`;
      n.style.top = `${y}px`;
      n.style.color = color;
      // A BOOM! tips a little one way or the other, each its own way.
      if (variant === "boom") {
        n.style.setProperty("--tilt", `${(Math.random() * 24 - 12).toFixed(1)}deg`);
        // Smaller far off, so a volley's BOOM!s don't pile up into one blob.
        n.style.fontSize = `${(30 * scale).toFixed(1)}px`;
      }
      window.setTimeout(() => n.remove(), variant === "hit" ? 680 : variant === "boom" ? 1000 : 1200);
    },
    fuses(list) {
      while (fuseTags.length < list.length) fuseTags.push(el("div", "fc-fuse", pops));
      for (let i = 0; i < fuseTags.length; i++) {
        const tag = fuseTags[i];
        const f = list[i];
        if (!f) {
          if (tag.style.display !== "none") tag.style.display = "none";
          continue;
        }
        tag.style.display = "";
        // Counts down in tenths: 1.0, 0.9 ... 0.1, swelling and warming up as it runs out.
        const text = Math.max(0.1, Math.ceil(f.left * 10) / 10).toFixed(1);
        if (tag.textContent !== text) tag.textContent = text;
        const hot = 1 - Math.max(0, Math.min(1, f.left));
        const size = (0.7 + 0.5 * f.near) * (1 + 0.25 * hot);
        tag.style.transform = `translate(${f.x.toFixed(1)}px,${f.y.toFixed(1)}px) translate(-50%,-100%) scale(${size.toFixed(3)})`;
        tag.style.color = hot > 0.6 ? "#ff6b5b" : hot > 0.3 ? "#ffb21f" : "#fff";
      }
    },
    showTitle(points, actions) {
      root.classList.add("fc-menu");
      const t = el("div", "fc-title", root);
      const logo = el("h2", "fc-logo", t);
      const words = GAME_NAME.toUpperCase().split(/\s+/);
      el("span", "a", logo).textContent = words[0] ?? GAME_NAME;
      const flagWrap = el("span", "flag", logo);
      flagWrap.innerHTML = `<svg width="32" height="36" viewBox="0 0 32 36" fill="none" aria-hidden="true"><rect x="5" y="4" width="4.5" height="29" rx="2.2" fill="#fff" stroke="${PALETTE.ink}" stroke-width="2"/><path d="M10 6L28 12.5L10 19.5Z" fill="${FLAG_FREE}" stroke="${PALETTE.ink}" stroke-width="2" stroke-linejoin="round"/><path d="M25 3L27.5 6.5L31 5L28.5 8.5L31 11L27 10L25.5 13L24.5 9.2L21 9.5L24.2 7.2Z" fill="#ff6b5b"/></svg>`;
      el("span", "b", logo).textContent = `${words.slice(1).join(" ") || words[0] || GAME_NAME}.`;
      el("div", "tag", t).textContent = titleTag(points);
      const menu = el("div", "menu", t);
      menu.setAttribute("role", "menu");
      const row = el("div", "row", menu);
      const items: HTMLElement[] = [];
      const leave = (then: () => void) => {
        t.remove();
        then();
      };
      const item = (text: string, cls: keyof typeof TITLE_ART, onTap: () => void, badge = "") => {
        const tile = cls !== "play" && cls !== "leave";
        const b = navigable(el("div", `item ${cls}`, tile ? row : menu));
        if (tile) el("span", "ic", b).innerHTML = TITLE_ART[cls];
        else b.innerHTML = TITLE_ART[cls];
        el("span", "lb", b).textContent = text;
        if (badge) el("span", "badge", b).textContent = badge;
        b.setAttribute("role", "menuitem");
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          onTap();
        });
        b.addEventListener("pointerenter", () => choose(items.indexOf(b)));
        items.push(b);
        return b;
      };
      item("PLAY", "play", () => {
        sfx.go();
        t.classList.add("out");
        window.setTimeout(() => leave(actions.onPlay), 200);
      });
      menu.appendChild(row);
      const onOnline = actions.onOnline;
      if (onOnline && !PORTAL) {
        item("MULTIPLAYER", "online", () => {
          sfx.pick();
          leave(onOnline);
        });
      }
      const onChallenges = actions.onChallenges;
      if (onChallenges) {
        const go = () => {
          sfx.pick();
          onChallenges();
        };
        item("CHALLENGES", "chal", go, actions.challengesCount);
      }
      const onBook = actions.onBook;
      if (onBook) {
        item("COLLECTION", "book", () => {
          sfx.pick();
          onBook();
        });
      }
      item("SETTINGS", "gear", () => {
        sfx.pick();
        openSettings();
      });
      const onLeave = actions.onLeave;
      if (onLeave && !PORTAL) {
        item("LEAVE", "leave", () => {
          sfx.pick();
          confirmLeave(onLeave);
        });
      }
      let at = -1;
      function choose(i: number) {
        at = i;
        items.forEach((b, k) => b.classList.toggle("sel", k === at));
      }
      el("div", "foot", t).textContent = `${GAME_NAME.toUpperCase()} · v1.2`;
      t.addEventListener("pointerdown", (e) => e.stopPropagation());
    },
    setPlayerName(name) {
      myName = name;
    },
    tide(text, comingIn, urgent) {
      tidePill.textContent = text;
      tidePill.classList.toggle("out", !comingIn);
      tidePill.classList.toggle("go", urgent);
      tideLeft = TIDE_SHOW;
      tideCame = NaN;
    },
    setGoal(text, done = false) {
      goalPill.hidden = text === null;
      if (text !== null && goalPill.textContent !== text) {
        goalPill.textContent = text;
        goalLeft = GOAL_SHOW;
      }
      goalPill.classList.toggle("done", done);
    },
    titlePoints(points) {
      const tag = root.querySelector<HTMLElement>(".fc-title .tag");
      if (tag) tag.textContent = titleTag(points);
    },
    update(m, c, camYaw, deathMarks = [], dt = 1 / 60) {
      refreshHints();
      // Tab or the pad's View button, held: the whole scoreboard.
      if (c.boardHeld !== shownBoardHeld) {
        shownBoardHeld = c.boardHeld;
        boardHeld = c.boardHeld;
        setBoardOpen(c.boardHeld);
      }
      const myId = m.localPlayerId;
      const me = m.players[myId] ?? m.players[0];
      const myTeam: 0 | 1 = me?.team ?? 0;
      const visTeam = (t: 0 | 1): 0 | 1 => (t === myTeam ? 0 : 1);
      const flip = myTeam === 1;
      if (m.mode === "horde" && m.horde) {
        top.classList.add("horde");
        setText(scoreB, `${m.horde.active + m.horde.toSpawn} LEFT`);
        timer.classList.add("goal");
        timer.classList.toggle("low", m.flags.some((f) => f.team === myTeam && f.state !== "home"));
        const goalText = m.horde.breakT > 0 ? `<small>NEXT</small>${Math.ceil(m.horde.breakT)}s` : `<small>WAVE</small>${m.horde.wave}/${m.horde.maxWaves}`;
        if (timer.dataset.goal !== goalText) {
          timer.dataset.goal = goalText;
          timer.innerHTML = goalText;
        }
      } else {
        top.classList.remove("horde");
        const myScore = m.scores[myTeam];
        const foeScore = m.scores[1 - myTeam];
        setText(scoreA, String(myScore));
        setText(scoreB, String(foeScore));
        if (m.mode !== "hoard" && m.mode !== "conquest") {
          if (myScore > shownScores[0]) bump(teamA);
          if (foeScore > shownScores[1]) bump(teamB);
        }
        shownScores = [myScore, foeScore];
        if (m.mode === "hoard" || m.mode === "conquest") {
          const target = m.mode === "conquest" ? CONQUEST_TARGET : HOARD_TARGET;
          // A team holding everything wins when this runs out.
          const dom = m.mode === "conquest" && m.dominance.team >= 0;
          const mine = m.dominance.team === myTeam;
          const left = `0:${String(Math.max(0, Math.ceil(m.dominance.timer))).padStart(2, "0")}`;
          const words = dom ? `<small>${mine ? "WIN IN" : "LOST IN"}</small>${left}` : `<small>TO</small>${target}`;
          if (timer.dataset.goal !== words) {
            timer.dataset.goal = words;
            timer.innerHTML = words;
          }
          timer.classList.toggle("dom", dom);
          timer.style.background = dom ? TEAMS[mine ? 0 : 1].color : "";
          timer.classList.add("goal");
          timer.classList.toggle("low", Math.max(...m.scores) >= target * 0.9);
        } else {
          const t = Math.ceil(m.timeLeft);
          delete timer.dataset.goal;
          setText(timer, `${m.overtime ? "OT " : ""}${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`);
          timer.classList.remove("goal");
          timer.classList.toggle("low", t <= 15);
          if (t !== shownSecond && t <= 10 && t > 0 && t < shownSecond && !m.over) {
            sfx.tick(t <= 3);
            bump(timer);
          }
          shownSecond = t;
        }
      }

      liveMatch = m;
      // Conquest Control 5-point strip + Dominance countdown.
      const isConquest = m.mode === "conquest";
      cflagsBar.classList.toggle("on", isConquest);
      tick.classList.toggle("conq", isConquest);
      root.classList.toggle("fc-conq", isConquest);
      if (isConquest) {
        m.controlFlags.forEach((cf, idx) => {
          const ui = cflagEls[idx];
          if (!ui) return;
          const vOwner = cf.owner === -1 ? -1 : visTeam(cf.owner);
          const relProg = flip ? -cf.progress : cf.progress;
          const isHz = m.hotZone.active && m.hotZone.kind === "sector" && m.hotZone.flagIdx === cf.id;
          ui.item.className = `fc-cflag${vOwner === 0 ? " c0" : vOwner === 1 ? " c1" : ""}${cf.contested ? " hot" : ""}${isHz ? " hz" : ""}`;
          // It fills up from the bottom as it's taken; yours and theirs once held are solid.
          const pct = Math.round(Math.min(1, Math.abs(relProg)) * 20) * 5;
          const fill = isHz && vOwner === -1 ? "#d99a1b" : TEAMS[relProg >= 0 ? 0 : 1].color;
          const look = vOwner === -1 ? `linear-gradient(to top,${fill} ${pct}%,rgba(43,35,64,.62) ${pct}%)` : TEAMS[vOwner].color;
          if (ui.badge.dataset.look !== look) {
            ui.badge.dataset.look = look;
            ui.badge.style.background = look;
          }
        });
      }

      // Cow-Piloted Stryker Juggernaut Boss: one slim line.
      const st = m.stryker;
      const stOn = !!(st && st.active);
      strykerBar.classList.toggle("on", stOn);
      if (stOn && st) {
        const vt = visTeam(st.team);
        const col = TEAMS[vt].color;
        strykerBadge.style.background = col;
        setText(strykerBadge, vt === 0 ? "ALLY BOSS" : "ENEMY BOSS");
        const hpDisp = Math.ceil(st.hp);
        setText(strykerHp, `${hpDisp} ♥`);
        strykerFill.style.width = `${Math.max(0, Math.min(100, Math.round((st.hp / Math.max(1, st.maxHp)) * 100)))}%`;
        strykerFill.style.background = col;
      }

      // Homing missile lock alert.
      // (A motorcycle getting a sticky bomb onto you, or one that's on, says so on the same line: it's the more pressing.
      // Only a Stealth Eagle's laser is more so: it takes three hearts, and it's a second and a half away at most.)
      const lp = m.players[m.localPlayerId];
      const beam = m.missileLock ? m.players.find((o) => o.def.ability === "laser" && o.lockTarget === m.localPlayerId && o.lockT > 0 && o.out <= 0 && o.team !== lp?.team) : undefined;
      const laser = beam && lp && laserWords(lp, beam.lockT, laserBeaten(m, lp, beam));
      const bombed = m.bombLock > 0 && !beam;
      // (A patrol truck's grapple coming for you, or holding you, goes on the same line too.)
      const hooked = !!lp && held(lp) && !beam;
      missileAlert.classList.toggle("laser", !!beam);
      missileAlert.classList.toggle("now", !!laser?.now);
      const alerted = m.missileLock || bombed || hooked;
      missileAlert.classList.toggle("on", alerted);
      setText(missileWord, laser ? laser.what : hooked ? "GRAPPLED" : m.bombLock === 2 ? "BOMB ON YOU" : m.bombLock === 3 ? "GRAPPLE" : bombed ? "STICKY BOMB" : "MISSILE LOCK");
      missileDir.style.display = hooked || (bombed && m.bombLock === 2) ? "none" : "";
      if (hooked) setText(missileTip, `TAP ${(hintDev === "keys" || hintDev === "pad") && hintFor.get(jump)?.[0] ? hintFor.get(jump)?.[0] : "JUMP"}!`);
      else if (bombed) {
        missileDir.style.transform = `rotate(${-(m.bombLockAngle - camYaw)}rad)`;
        setText(missileTip, m.bombLock === 2 ? "" : "GET AWAY!");
      } else if (m.missileLock) {
        const ang = m.missileLockAngle - camYaw;
        missileDir.style.transform = `rotate(${-ang}rad)`;
        let tip = "";
        if (laser) tip = laser.todo;
        else if (lp && lp.def.ability === "flares") tip = lp.flareT > 0 ? "FLARES ON" : lp.specialCd <= 0 ? "FLARES!" : "";
        else if (lp && flies(lp.def) && !isHeli(lp.def)) tip = lp.rollCd <= 0 ? "ROLL!" : lp.loopCd <= 0 ? "LOOP!" : "";
        setText(missileTip, tip);
      }

      // A rival flyer on your tail, or coming at your bomber from the side. It stays up a beat after, so it doesn't
      // flicker as they weave, but not once they've crossed over from the side it says.
      const flyMe = m.players[m.localPlayerId];
      const danger = flyMe && !m.over ? threat(m, flyMe) : undefined;
      tailed = danger ?? tailed;
      tailLeft = danger ? 0.5 : Math.max(0, tailLeft - (dt ?? 0));
      if (!flyMe || flyMe.out > 0 || !flies(flyMe.def) || evading(flyMe) || (tailed && !stillThere(flyMe, tailed.who, tailed.side))) tailLeft = 0;
      if (tailLeft <= 0) tailed = undefined;
      if (tailed) {
        const chaser = tailed.who;
        setText(tailSide, SIDE_WORDS[tailed.side]);
        tailAlert.classList.toggle("side", tailed.side === "left" || tailed.side === "right");
        tailDir.style.transform = `rotate(${-(Math.atan2(chaser.x - flyMe.x, chaser.z - flyMe.z) - camYaw)}rad)`;
        setText(tailFar, distanceText(Math.hypot(chaser.x - flyMe.x, chaser.z - flyMe.z)));
        if (chaser.def.id !== tailId) {
          tailId = chaser.def.id;
          setText(tailWho, shortName(ANIMALS[chaser.def.id].name));
          tailFace.replaceChildren();
          showPortrait(tailId, el("i", "", tailFace));
        }
      }
      setText(tailTip, tailLeft > 0 ? outWord(flyMe) : "");
      // (Only one of the two is up at a time: they have the one line between them.)
      // Down the Night Bat's scope, a hit brings up the scope's own words for it, in the same place.
      tailAlert.classList.toggle("on", tailLeft > 0 && !alerted && !(scopeShown && alertShown));
      const free = flyMe && flyMe.out <= 0 && flies(flyMe.def) && !evading(flyMe) && !(beam && laserBeaten(m, flyMe, beam));
      const out = free ? lightUp(flyMe, tailLeft > 0, beam?.lockT ?? 0) : "";
      rollBtn.classList.toggle("shake", out === "roll" || out === "height");
      loopBtn.classList.toggle("shake", out === "loop" || out === "height");
      boostBtn.classList.toggle("shake", out === "boost");

      stick.style.display = knob.style.display = c.stick.active ? "block" : "none";
      const size = Math.max(1, Math.ceil(m.players.length / 2));
      if (m.map !== mapFor || currentWorld() !== mapWorld || size !== teamSize || flip !== mapFlip) {
        mapFor = m.map;
        mapWorld = currentWorld();
        teamSize = size;
        mapFlip = flip;
        placeMap();
        placeBoard();
      }
      if (c.stick.active) {
        stick.style.left = `${c.stick.ox}px`;
        stick.style.top = `${c.stick.oy}px`;
        knob.style.left = `${c.stick.x}px`;
        knob.style.top = `${c.stick.y}px`;
        hintTimer = 0;
      }
      // Sideways it waits its turn on the message line; upright it stands on the lower screen.
      if (split || lineNow === "steer") hintTimer -= dt;
      hint.classList.toggle("gone", hintTimer <= 0);

      if (me.item !== shownItem) {
        shownItem = me.item;
        item.textContent = me.item ? ITEMS[me.item].name : "ITEM";
        badge(item);
        item.classList.toggle("has", !!me.item);
      }
      item.classList.toggle("aside", !me.item);
      const running: Array<[string, number, string]> = [
        ["SPRINT BURST", me.carrierSprintT, "#27c785"],
        ["STAR", me.starT, "#ffb347"],
        ["SHIELD", me.shieldT, "#46b4e8"],
        ["TURBO", me.turboT, "#ff6b5b"],
        ["CROWN SURGE", me.crownBuffT, "#f5a623"],
        ["FLARES & CHAFF", me.flareT, "#ffb347"],
        ["WATER BOOST", me.glideDiveT, "#2fb5b0"],
        ["ATTACK 1.5×", me.buffT, "#f0820f"],
      ];
      const on = running.find(([, t]) => t > 0);
      if (on) {
        setText(power, `${on[0]} ${Math.ceil(on[1])}`);
        power.style.background = on[2];
      }
      // Live Combo Chain counter (visible when combo >= 2)
      const comboOn = me.combo >= 2 && me.comboT > 0 && me.out <= 0;
      if (comboOn) {
        comboBox.classList.toggle("hot", me.combo >= 5);
        if (me.combo !== shownCombo) {
          shownCombo = me.combo;
          comboNum.textContent = `${me.combo}×`;
          comboBox.classList.remove("pop");
          void comboBox.offsetWidth;
          comboBox.classList.add("pop");
        }
        comboBar.style.width = `${Math.round(Math.min(1, me.comboT / 5.5) * 100)}%`;
      } else {
        shownCombo = 0;
      }
      // Contextual Flag Carrier Buttons (TOSS + SPRINT BURST)
      const carrying = me.carrying >= 0 && me.out <= 0;
      tossBtn.style.display = carrying ? "flex" : "none";
      sprintBtn.style.display = carrying ? "flex" : "none";
      if (carrying) {
        const spCd = me.carrierSprintCd;
        const spOn = me.carrierSprintT > 0;
        const spKey = `${spOn ? "1" : "0"}:${Math.ceil(spCd)}:${c.device}`;
        if (spKey !== shownCarrierSprint) {
          shownCarrierSprint = spKey;
          sprintBtn.classList.toggle("on", spOn);
          if (spOn) {
            sprintBtn.innerHTML = `<b>&#9889;</b><span>GO!</span>`;
            paintBtn(sprintBtn, "linear-gradient(135deg,#ffd166,#ff6b5b)");
            sprintBtn.style.opacity = "1";
          } else if (spCd > 0) {
            const deg = Math.round((1 - Math.min(1, spCd / 7.0)) * 360);
            sprintBtn.innerHTML = `<b>${Math.ceil(spCd)}s</b><span>BURST</span>`;
            paintBtn(sprintBtn, `conic-gradient(#ff9f1c ${deg}deg, #8fa3b8 ${deg}deg)`);
            sprintBtn.style.opacity = "0.78";
          } else {
            const kh = c.device === "keys" ? "SHIFT" : "BURST";
            sprintBtn.innerHTML = `<b>&#9889;</b><span>${kh}</span>`;
            paintBtn(sprintBtn, "linear-gradient(135deg,#ff9f1c,#ff6b5b)");
            sprintBtn.style.opacity = "1";
          }
          const th = c.device === "keys" ? "TOSS [G]" : "TOSS";
          tossBtn.innerHTML = `<b>&#10150;</b><span>${th}</span>`;
        }
      }
      syncHeartCount(me.maxHp);
      heartIcons.forEach((h, i) => {
        const rem = me.hp - i;
        h.classList.toggle("gone", rem <= 0);
        h.classList.toggle("half", rem > 0 && rem < 1);
      });
      const away = me.craft > 0 && me.out <= 0;
      const beat = me.out <= 0 && !away ? beatWord(m, me) : "";
      const icy = me.out <= 0 && !away ? (beat ? "beat" : me.chillT > 0 ? "cold" : me.rushT > 0 ? "rush" : "") : "";
      if (icy) {
        const look = beat || (icy === "cold" ? "<b>FROSTED</b>−10%" : `<b>SPEED +25%</b>${Math.ceil(me.rushT)}s`);
        if (look !== shownSnowy) {
          snowy.innerHTML = shownSnowy = look;
          snowy.classList.toggle("cold", icy === "cold");
          snowy.classList.toggle("beat", !!beat);
        }
      }
      const chip = away ? "ship" : icy ? "snow" : comboOn ? "combo" : me.streak >= 2 ? "streak" : "";
      if (root.dataset.chip !== chip) root.dataset.chip = chip;
      if (away) {
        const { hp, max } = shipHearts(me);
        const pct = Math.round((hp / Math.max(1, max)) * 100);
        if (pct !== shownShip) {
          myShipFill.style.width = `${pct}%`;
          myShip.classList.toggle("low", pct <= 40);
          if (pct < shownShip) {
            // A hit on it: start the flash over.
            myShip.classList.remove("hit");
            void myShip.offsetWidth;
            myShip.classList.add("hit");
          }
          shownShip = pct;
        }
      } else if (shownShip !== -1) {
        shownShip = -1;
        myShip.classList.remove("hit");
      }
      if (me.streak !== shownStreak) {
        shownStreak = me.streak;
        streakBadge.textContent = `\u{1F525} ${me.streak}`;
        streakBadge.classList.toggle("hot", me.streak >= 4);
      }
      if (me.out <= 0) shownOut = -1;
      else if (me.downed) {
        const secs = Math.ceil(me.out);
        const pct = Math.round((me.reviveT / tune.conquestReviveTime) * 100);
        if (me.reviver >= 0) {
          outCard.innerHTML = `MEDIC FIXING YOUR RIDE · ${pct}%`;
        } else if (secs !== shownOut || me.nextAnimal !== shownNext) {
          shownOut = secs;
          shownNext = me.nextAnimal;
          const as = me.nextAnimal && ANIMALS[me.nextAnimal] ? ` as ${ANIMALS[me.nextAnimal].name}` : "";
          outCard.innerHTML = `<span>BROKEN DOWN</span><small>Back in ${secs} s${as}</small>`;
        }
      } else if (Math.ceil(me.out) !== shownOut || me.nextAnimal !== shownNext) {
        shownOut = Math.ceil(me.out);
        shownNext = me.nextAnimal;
        const as = me.nextAnimal && ANIMALS[me.nextAnimal] ? ` as ${ANIMALS[me.nextAnimal].name}` : "";
        outCard.innerHTML = `<span>KNOCKED OUT</span><small>Back in ${shownOut} s${as}</small>`;
      }

      // Show revive progress bar when local player is fixing a downed teammate in Conquest.
      let fixing: Match["players"][number] | undefined;
      if (isConquest && me.out <= 0 && me.medic) {
        fixing = m.players.find((p) => p.downed && p.out > 0 && p.reviver === me.id);
      }
      revBar.classList.toggle("on", !!fixing);
      if (fixing) {
        const pct = Math.min(100, Math.round((fixing.reviveT / tune.conquestReviveTime) * 100));
        setText(revLabel, `REVIVING ${fixing.def.name.toUpperCase()} · ${pct}%`);
        revFill.style.width = `${pct}%`;
      }

      // The zone you stand in says how it goes, in its own place in the row.
      if (isConquest)
        for (const cf of m.controlFlags) {
          const ui = cflagEls[cf.id];
          if (!ui) continue;
          const here = me.out <= 0 && Math.hypot(me.x - cf.x, me.z - cf.z) <= (cf.capRadius || 16) + 2;
          ui.item.classList.toggle("here", here);
          if (!here) continue;
          const mine = cf.capCount[myTeam] > cf.capCount[1 - myTeam];
          const pct = Math.round(Math.min(1, Math.abs(cf.progress)) * 100);
          setText(ui.lbl, cf.contested ? "FIGHT!" : cf.owner === myTeam ? "OURS" : mine ? `${pct}%` : cf.owner === 1 - myTeam ? "THEIRS" : "OPEN");
        }

      // Conquest tactical spawn selector while downed (and enable minimap tap-to-spawn).
      const showSpawn = isConquest && me.out > 0;
      spawnBar.classList.toggle("on", showSpawn);
      root.classList.toggle("fc-spawning", showSpawn);
      map.style.pointerEvents = showSpawn ? "auto" : "none";
      if (showSpawn) {
        for (const sc of spawnChoices) {
          const disabled = sc.target >= 0 && m.controlFlags[sc.target]?.owner !== me.team;
          sc.btn.disabled = disabled;
          const active =
            me.spawnTarget === sc.target ||
            (sc.target === -1 && me.spawnTarget >= 0 && m.controlFlags[me.spawnTarget]?.owner !== me.team);
          sc.btn.classList.toggle("on", active && !disabled);
        }
      }

      const medicCdTotal = isConquest ? tune.conquestMedicCooldown : tune.medicCooldown;
      medicBtn.style.display = me.medic ? "flex" : "none";
      if (me.medic) {
        const ready = me.medicCd <= 0;
        const fill = Math.round((1 - Math.min(1, me.medicCd / medicCdTotal)) * 360);
        paintBtn(medicBtn, ready ? "#3cbf7a" : `conic-gradient(#3cbf7a ${fill}deg, #8fa3b8 ${fill}deg)`);
        setText(medicLabel, ready ? "FLAG" : String(Math.ceil(me.medicCd)));
        medicBtn.style.opacity = ready ? "1" : "0.75";
      }

      // The Stealth Eagle's GRAB: lit up with a teammate in reach, DROP while it's carrying them, and then the wait. Its
      // talons are no use with a flag, and TOSS and BURST need the room.
      const talons = me.def.weapon === "gatling" && me.carrying < 0;
      grabBtn.style.display = talons ? "flex" : "none";
      if (talons) {
        const aboard = lifted(m, me).length;
        const inReach = aboard === 0 && me.liftCd <= 0 && me.out <= 0 && liftable(m, me).length > 0;
        const fill = Math.round((1 - Math.min(1, me.liftCd / LIFT.reload)) * 36) * 10;
        const look = aboard > 0 ? (aboard > 1 ? "<small>DROP</small>BOTH" : "DROP") : me.liftCd > 0 ? `<small>GRAB</small><b>${Math.ceil(me.liftCd)}</b>` : "GRAB";
        const bg = aboard > 0 ? "#3cbf7a" : me.liftCd > 0 ? `conic-gradient(#e0a100 ${fill}deg, #8fa3b8 ${fill}deg)` : "#e0a100";
        if (look + bg !== shownGrab) {
          shownGrab = look + bg;
          grabBtn.innerHTML = look;
          paintBtn(grabBtn, bg);
          badge(grabBtn);
        }
        grabBtn.classList.toggle("near", inReach);
        useful(grabBtn, aboard > 0 || inReach);
      }
      // Up in somebody's talons there's one thing to do: let go.
      const riding = me.liftBy >= 0 && me.out <= 0;
      pad.classList.toggle("riding", riding);
      // Knocked out, no button does anything: they come back a beat before you do, so a thumb can be waiting.
      pad.classList.toggle("off", me.out > 0.6);
      root.classList.toggle("fc-fresh", m.time < 12);

      // Special ability button (Mammoth Grenade / Lion Roar / Glide Fish Escort / Axolotl Healing Flag).
      const ability = me.def.ability;
      // The Stealth Eagle showing itself, its cloak just off: each weapon that's loaded counts down to when it can fire.
      const showing =
        me.def.weapon === "gatling" && me.showT > 0 && me.out <= 0
          ? {
              look: `<small>READY IN</small><b>${(Math.ceil(me.showT * 10 - 1e-6) / 10).toFixed(1)}</b>`,
              fill: (color: string) => {
                const deg = Math.round((1 - me.showT / STEALTH.cloakShow) * 36) * 10;
                return `conic-gradient(${color} ${deg}deg, #8fa3b8 ${deg}deg)`;
              },
            }
          : undefined;
      const hasSpecial = Boolean(ability);
      const salvoReady = me.out <= 0 && turretLocked(me);
      specialBtn.style.display = hasSpecial ? "flex" : "none";
      if (hasSpecial) {
        const cdMax =
          ability === "grenade"
            ? tune.grenadeCooldown
            : ability === "roar"
              ? tune.roarCooldown
              : ability === "escort"
                ? tune.escortCooldown
                : ability === "aaturret"
                  ? tune.aaReload
                  : ability === "flares"
                    ? tune.flareCooldown
                    : ability === "shieldbash"
                      ? tune.shieldBashCooldown
                    : ability === "ram"
                      ? RIG.bashCooldown
                    : ability === "gunswap"
                      ? tune.gunSwapTime
                      : ability === "launch"
                        ? FLEET.launchGap
                        : ability === "laser"
                          ? STEALTH.laserReload
                        : ability === "stickybomb"
                          ? MOTO.stickCooldown
                          : ability === "snowball"
                          ? SLED.ballCooldown
                          : ability === "patrol"
                          ? me.pursuit
                            ? COP.grabCooldown
                            : COP.spikeCooldown
                          : tune.healFlagCooldown;
        // The patrol truck has two: the grapple off its bumper in pursuit, and its spike strips in cruiser mode.
        const cop = ability === "patrol";
        const left = Math.max(0, cop && !me.pursuit ? me.spikeCd : me.specialCd);
        // The grenade launcher loads one at a time: usable with any loaded, its ring fills toward the next one.
        const loaded = ability === "grenade" ? grenadesLeft(me) : 0;
        const flaresOn = ability === "flares" && me.flareT > 0;
        // The Mech Frog's shield: its ring is the hits it has left (or, broken, how nearly it's back).
        const guard = ability === "shieldbash";
        const ready = ability === "grenade" ? loaded >= tune.grenadeVolley : guard ? !me.bladeBroken : left <= 0;
        const col =
          ability === "grenade"
            ? "#5f6b3a"
            : ability === "roar"
              ? "#f0820f"
              : ability === "escort"
                ? "#2fa4e7"
                : ability === "aaturret"
                  ? "#5d7f3e"
                  : ability === "flares"
                    ? "#ff9f1c"
                    : ability === "shieldbash"
                      ? "#3f7fe0"
                    : ability === "ram"
                      ? "#c96838"
                    : ability === "gunswap"
                      ? "#8e2f4a"
                      : ability === "launch"
                        ? "#2f86c9"
                        : ability === "laser"
                          ? "#e8203a"
                        : ability === "stickybomb"
                          ? "#d93a80"
                          : ability === "snowball"
                          ? "#3a9bd4"
                          : cop
                          ? me.pursuit
                            ? "#e0a100"
                            : "#7b6ae0"
                          : "#2fd48c";
        // The Dash Panther's sticky bomb, while its button's held: getting it onto somebody, or nobody close enough.
        const sticking = ability === "stickybomb" && me.out <= 0 && me.lockHoldT > 0 && left <= 0;
        const stuckOn = sticking && me.lockTarget >= 0;
        // The grapple, while its button's held: somebody in reach and locking, or nobody yet. Thrown, how long it holds.
        const roping = cop && me.pursuit && me.out <= 0 && me.lockHoldT > 0 && left <= 0;
        const ropeOn = roping && me.lockTarget >= 0;
        const caught = cop && me.hookOn >= 0 ? m.players[me.hookOn] : undefined;
        const label =
          cop
            ? caught
              ? `<small>GOT THEM</small><b>${Math.ceil(caught.hookT)}</b>`
              : ropeOn
                ? "<small>STAY</small>CLOSE"
                : roping
                  ? "<small>GET</small>CLOSER"
                  : me.pursuit
                    ? "<small class=how>HOLD</small>GRAPPLE"
                    : "<small class=how>DROP</small>SPIKES"
            : ability === "stickybomb"
            ? stuckOn
              ? "<small>STAY</small>CLOSE"
              : sticking
                ? "<small>GET</small>CLOSER"
                : "<small class=how>HOLD: STICK</small>BOMB"
            : ability === "grenade"
            ? `GRENADE<small class="fc-gpips">${"●".repeat(loaded)}${"○".repeat(Math.max(0, tune.grenadeVolley - loaded))}</small>`
            : ability === "roar"
              ? "ROAR"
              : ability === "escort"
                ? "ESCORT"
                : ability === "aaturret"
                  ? salvoReady
                    ? `<small>LOCKED</small>SALVO!`
                    : me.aaShots > 0
                      ? `<small>TURRET</small>${me.aaShots} LEFT`
                      : "TURRET"
                  : ability === "flares"
                    ? flaresOn
                      ? `<small>FLARES</small>${Math.ceil(me.flareT)}s`
                      : "<small class=how>CHAFF</small>FLARES"
                    : ability === "shieldbash"
                      ? `<small class=how>HOLD</small>SHIELD<small class="fc-gpips">${"●".repeat(me.bladeHp)}${"○".repeat(Math.max(0, tune.guardHits - me.bladeHp))}</small>`
                    : ability === "ram"
                      ? "BASH"
                    : ability === "gunswap"
                      ? `<small class=how>SWITCH TO</small>${me.gunMode === 1 ? "TURRET" : "SNIPER"}`
                      : ability === "launch"
                        ? "<small class=how>LAUNCH</small>HELI"
                        : ability === "laser"
                          ? showing
                            ? showing.look
                            : me.lockHoldT > STEALTH.laserTap
                            ? me.lockTarget >= 0
                              ? "<small>LASER</small>LOCKING"
                              : "<small>LASER</small>SEEKING"
                            : "<small class=how>HOLD: LOCK</small>LASER"
                          : ability === "snowball"
                          ? "<small>SNOW</small>BALL"
                          : "<small>HEAL</small>FLAG";
        const each = tune.grenadeCooldown / tune.grenadeVolley;
        const fill =
          ability === "grenade"
            ? Math.round((1 - Math.min(1, (left - (tune.grenadeVolley - 1 - loaded) * each) / each)) * 360)
            : Math.round((1 - Math.min(1, guard ? me.bladeMendT / tune.guardRegen : left / cdMax)) * 360);
        const stickFill = Math.round(Math.min(1, me.lockT / MOTO.stickTime) * 36) * 10;
        const opening = ability === "laser" && ready ? showing?.fill(col) : undefined;
        const ropeFill = Math.round(Math.min(1, me.lockT / COP.grabLock) * 36) * 10;
        paintBtn(specialBtn, opening ? opening : caught ? "#3cbf7a" : ropeOn ? `conic-gradient(#a6d62e ${ropeFill}deg, ${col} ${ropeFill}deg)` : stuckOn ? `conic-gradient(#a6d62e ${stickFill}deg, ${col} ${stickFill}deg)` : me.aaShots > 0 ? "#e8455b" : flaresOn ? "#ffb347" : ready ? col : `conic-gradient(${col} ${fill}deg, #8fa3b8 ${fill}deg)`);
        // Turret up and LOCKED on (or active flares): pulse the button.
        const lasing = ability === "laser" && me.out <= 0 && me.lockHoldT > STEALTH.laserTap;
        specialBtn.classList.toggle("salvo", salvoReady || flaresOn || stuckOn || ropeOn || !!caught || (lasing && me.lockTarget >= 0));
        specialBtn.classList.toggle("gren", ability === "grenade");
        specialBtn.classList.toggle("guard", guard);
        const bash = left <= 0;
        const tip = guard && me.out <= 0 && !me.leaping && (me.guardOn || specialBtn.classList.contains("down")) ? (!bash ? `BASH ${Math.ceil(left)}s` : hintDev === "touch" || !hintDev ? "▲ SLIDE UP: BASH" : "FIRE: BASH") : lasing ? (me.lockTarget >= 0 ? "KEEP HOLDING" : "LET GO: BURN THE GROUND") : "";
        if ((specialBtn.dataset.tip ?? "") !== tip) {
          if (tip) specialBtn.dataset.tip = tip;
          else delete specialBtn.dataset.tip;
        }
        specialBtn.classList.toggle("bashready", guard && bash);
        const html = ready || caught || loaded > 0 || flaresOn || ability === "gunswap" || ability === "launch" ? label : ability === "grenade" ? `<small>RELOAD</small>${Math.ceil(left)}s` : `${Math.ceil(guard ? me.bladeMendT : left)}s`;
        if (specialBtn.dataset.lbl !== html) {
          specialBtn.dataset.lbl = html;
          specialBtn.innerHTML = html;
          badge(specialBtn);
        }
      }

      // Mini Rocket Tower deploy button in Conquest Control.
      towerBtn.style.display = isConquest ? "flex" : "none";
      if (isConquest) {
        const left = Math.max(0, me.towerCd);
        const ready = left <= 0;
        const fill = Math.round((1 - Math.min(1, left / tune.towerCooldown)) * 360);
        paintBtn(towerBtn, ready ? "#5b6ee1" : `conic-gradient(#5b6ee1 ${fill}deg, #8fa3b8 ${fill}deg)`);
        setLabel(towerBtn, ready ? "TOWER" : `${Math.ceil(left)}s`);
      }

      // Primary action button labels & reload rings.
      const flyer = me.def.cls === "air";
      // The Glide Fish's DIVE wants water under it.
      useful(jump, riding || me.def.special !== "glidedive" || me.glideDiveT > 0 || (isWater(me.x, me.z) && !m.field.lava));
      const rig = !!me.def.bigRig;
      let jumpLook = "JUMP";
      let thrLook = "THROW";
      let jumpBg = "";
      let thrBg = "";
      if (flyer) {
        if (me.def.special === "healbeam") {
          const locked = me.healTarget >= 0;
          jumpLook = locked ? "<small>HEALING</small>HOLD" : "<small class=how>HOLD TO</small>HEAL";
          jumpBg = locked ? "#2fd48c" : "#3cbf7a";
        } else if (me.def.special === "glidedive") {
          const overWater = isWater(me.x, me.z);
          if (me.glideDiveT > 0) {
            const pct = Math.round((me.glideDiveT / tune.glideDiveDuration) * 36) * 10;
            jumpLook = `<small>BOOST</small><b>${Math.ceil(me.glideDiveT)}</b>`;
            jumpBg = `conic-gradient(#2fb5b0 ${pct}deg, #2fa4e7 ${pct}deg)`;
          } else {
            jumpLook = "<small class=how>WATER</small>DIVE";
            jumpBg = overWater ? "#2fb5b0" : "#8fa3b8";
          }
        } else if (me.def.special === "jetmissile") {
          const left = Math.max(0, me.bombCd);
          const loaded = Math.round((1 - left / tune.jetMissileReload) * 36) * 10;
          const locked = me.lockHoldT > 0 && me.lockTarget >= 0 && me.lockT >= tune.jetLockTime;
          if (left > 0) {
            jumpLook = `<small>MISSILE</small><b>${Math.ceil(left)}</b>`;
            jumpBg = `conic-gradient(#e8455b ${loaded}deg, #8fa3b8 ${loaded}deg)`;
          } else if (locked) {
            jumpLook = "<small>LET GO</small>LOCKED";
            jumpBg = "#ff4f5e";
          } else if (me.lockHoldT > 0) {
            jumpLook = me.lockTarget >= 0 ? "<small>HOLD</small>LOCKING" : "<small>FIND A</small>TARGET";
            jumpBg = "#ff9f1c";
          } else {
            jumpLook = "<small class=how>HOLD: LOCK</small>MISSILE";
            jumpBg = "#e8455b";
          }
        } else if (me.def.special === "groundmissile") {
          const left = Math.max(0, me.bombCd);
          const recharging = me.rocketShots <= 0 && left > 0;
          const loaded = Math.round((1 - Math.min(1, left / tune.groundMissileCooldown)) * 36) * 10;
          jumpLook = recharging
            ? `<small>ROCKETS</small><b>${Math.ceil(left)}</b>`
            : `<small>ROCKETS</small>${me.rocketShots}/${tune.groundMissileShots}`;
          jumpBg = recharging ? `conic-gradient(#d9532f ${loaded}deg, #8fa3b8 ${loaded}deg)` : "#d9532f";
        } else if (me.def.special === "recall") {
          // The Shark Carrier's aircraft: held, home to the ship. Not with a flag in tow.
          const towing = me.carrying >= 0;
          const held = Math.round(Math.min(1, me.recallT / FLEET.recallTime) * 36) * 10;
          jumpLook = towing ? "<small>BANK THE</small>FLAG" : "<small class=how>HOLD FOR</small>SHIP";
          jumpBg = towing ? "#8fa3b8" : held > 0 ? `conic-gradient(#7ee36b ${held}deg, #3f6fb0 ${held}deg)` : "#3f6fb0";
        } else if (me.def.special === "rain") {
          // The Stealth Eagle's line of bombs: ready, how many are still aboard, or how long till the bay is full.
          const left = Math.max(0, me.bombCd);
          const loaded = Math.round((1 - left / STEALTH.rainReload) * 36) * 10;
          if (me.nukeT > 0) {
            const gone = Math.max(0, Math.min(STEALTH.rainBombs, Math.floor((RAIN_TIME - me.nukeT - STEALTH.rainDoors) / STEALTH.rainGap) + 1));
            jumpLook = `<small>BOMBS</small>${STEALTH.rainBombs - gone} LEFT`;
            jumpBg = "#ff7a1a";
          } else {
            jumpLook = left > 0 ? `<small>RAIN</small><b>${Math.ceil(left)}</b>` : (showing?.look ?? "<small class=how>BRING THE</small>RAIN");
            jumpBg = left > 0 ? `conic-gradient(#e0601a ${loaded}deg, #8fa3b8 ${loaded}deg)` : (showing?.fill("#e0601a") ?? "#e0601a");
          }
        } else if (me.def.special === "nuke") {
          // The Night Bat's bomb, with its knockouts toward the nuke; earned, the button is the nuke.
          const left = Math.max(0, me.bombCd);
          const loaded = Math.round((1 - left / tune.bombReload) * 36) * 10;
          if (me.nukeT > 0) {
            jumpLook = me.nukeT > tune.nukeRun - tune.nukeDropAt ? "<small>CLIMBING</small>NUKE" : "<small>NUKE</small>AWAY!";
            jumpBg = "#ff2d55";
          } else if (me.nukeKills >= tune.nukeKills) {
            jumpLook = "<small>DROP THE</small>NUKE";
            jumpBg = "#ff2d55";
          } else {
            jumpLook = `${left > 0 ? `<b>${Math.ceil(left)}</b>` : "BOMB"}<small>NUKE ${me.nukeKills}/${tune.nukeKills}</small>`;
            jumpBg = left > 0 ? `conic-gradient(#7a5cc4 ${loaded}deg, #8fa3b8 ${loaded}deg)` : "#7a5cc4";
          }
        } else {
          const fish = me.def.special === "missiles";
          const name = fish ? "MISSILE" : "BOMB";
          const color = fish ? "#e8455b" : "#7a5cc4";
          const left = Math.max(0, me.bombCd);
          const loaded = Math.round((1 - left / (fish ? tune.fishReload : tune.bombReload)) * 36) * 10;
          jumpLook = left > 0 ? `<small>${name}</small><b>${Math.ceil(left)}</b>` : fish ? "<small>MISSILES</small>FIRE" : name;
          jumpBg = left > 0 ? `conic-gradient(${color} ${loaded}deg, #8fa3b8 ${loaded}deg)` : color;
        }
        if (me.def.weapon === "net") {
          const left = Math.max(0, me.throwCd);
          const loaded = Math.round((1 - Math.min(1, left / tune.netCooldown)) * 36) * 10;
          const locked = me.lockHoldT > 0 && me.lockTarget >= 0 && me.lockT >= tune.netLockTime;
          if (left > 0) {
            thrLook = `<small>NET</small><b>${Math.ceil(left)}</b>`;
            thrBg = `conic-gradient(#1ea896 ${loaded}deg, #8fa3b8 ${loaded}deg)`;
          } else if (locked) {
            thrLook = "<small>LET GO</small>LOCKED!";
            thrBg = "#2dd4bf";
          } else if (me.lockHoldT > 0) {
            thrLook = me.lockTarget >= 0 ? "<small>HOLD</small>LOCKING" : "<small>FIND A</small>TARGET";
            thrBg = "#f59e0b";
          } else {
            thrLook = "<small class=how>HOLD: LOCK</small>NET";
            thrBg = "#1ea896";
          }
        } else if (me.def.weapon === "belly" && me.gunMode === 1) {
          // The sniping position: 1, 2, 3, then the big one, filling as it charges.
          const wait = Math.max(0, me.throwCd);
          const big = me.snipeN >= 3;
          const total = big ? tune.snipeCharge : me.snipeN > 0 ? tune.snipeGap : tune.snipeRest;
          const done = Math.round((1 - Math.min(1, wait / total)) * 36) * 10;
          thrLook = big ? "<small>BIG SHOT</small>●●●" : `<small>${me.scopeT > 0 ? "SNIPING" : "HOLD: SNIPE"}</small>${"●".repeat(me.snipeN)}${"○".repeat(3 - me.snipeN)}`;
          const color = big ? "#ff2d55" : "#8e2f4a";
          thrBg = wait > 0 ? `conic-gradient(${color} ${done}deg, #8fa3b8 ${done}deg)` : color;
        } else if (me.def.weapon === "belly") {
          const heat = Math.round(me.heat * 36) * 10;
          thrLook = me.overheat > 0 ? `<small>COOL</small><b>${Math.ceil(me.overheat)}</b>` : "<small>BELLY</small>GUN";
          thrBg = me.overheat > 0 ? `conic-gradient(#e8455b ${heat}deg, #8fa3b8 ${heat}deg)` : heat > 0 ? `conic-gradient(#ffb347 ${heat}deg, #a8323f ${heat}deg)` : "#a8323f";
        } else if (me.def.weapon === "rockets") {
          // The mini helicopter's: six, off its left and right in turn, then a reload.
          const left = Math.max(0, me.bombCd);
          const empty = me.rocketShots <= 0;
          const loaded = Math.round((1 - Math.min(1, left / FLEET.rocketReload)) * 36) * 10;
          thrLook = empty ? `<small>RELOAD</small><b>${Math.ceil(left)}</b>` : `<small>ROCKETS</small>${me.rocketShots}/${FLEET.rockets}`;
          thrBg = empty ? `conic-gradient(#d9532f ${loaded}deg, #8fa3b8 ${loaded}deg)` : "#d9532f";
        } else if (me.def.weapon === "gatling") {
          const heat = Math.round(me.heat * 36) * 10;
          thrLook = me.overheat > 0 ? `<small>COOL</small><b>${Math.ceil(me.overheat)}</b>` : "<small>MINI</small>GUN";
          thrBg = me.overheat > 0 ? `conic-gradient(#e8455b ${heat}deg, #8fa3b8 ${heat}deg)` : heat > 0 ? `conic-gradient(#ffb347 ${heat}deg, #4a5468 ${heat}deg)` : "#4a5468";
          // Its cloak, on the button that would end it: the last few seconds to it, on, and how long till the guns open.
          const veil = me.out > 0 ? 0 : STEALTH.cloakAfter - me.quietT;
          if (showing) {
            thrLook = showing.look;
            thrBg = showing.fill("#4a5468");
          } else if (cloaked(me)) {
            thrLook = "<small>CLOAKED</small>GUN";
            thrBg = "#4f9fc4";
          } else if (veil > 0 && veil <= 5 && heat <= 0) thrLook = `<small>CLOAK IN ${Math.ceil(veil)}</small>GUN`;
        } else if (me.def.weapon === "dualmg") {
          const heat = Math.round(me.heat * 36) * 10;
          thrLook = me.overheat > 0 ? `<small>COOL</small><b>${Math.ceil(me.overheat)}</b>` : "<small>DUAL</small>MG";
          thrBg = me.overheat > 0 ? `conic-gradient(#e8455b ${heat}deg, #8fa3b8 ${heat}deg)` : heat > 0 ? `conic-gradient(#ffb347 ${heat}deg, #d9532f ${heat}deg)` : "#e8632b";
        } else {
          const heat = Math.round(me.heat * 36) * 10;
          thrLook = me.overheat > 0 ? `<small>COOL</small><b>${Math.ceil(me.overheat)}</b>` : me.craft > 0 ? "<small>MACHINE</small>GUNS" : me.def.weapon === "minigun" ? "<small>CONFETTI</small>MINIGUN" : "<small>CONFETTI</small>FIRE";
          thrBg = me.overheat > 0 ? `conic-gradient(#e8455b ${heat}deg, #8fa3b8 ${heat}deg)` : heat > 0 ? `conic-gradient(#ffb347 ${heat}deg, #ff6b9a ${heat}deg)` : "#ff6b9a";
        }
      } else if (me.def.ship) {
        // The Shark Carrier: its jaws while there's a rival in their reach, or the deck gun; and JETS off its deck.
        const left = Math.max(0, me.throwCd);
        const loaded = Math.round((1 - Math.min(1, left / FLEET.gunReload)) * 36) * 10;
        const aiming = me.scopeT > 0;
        thrLook = left > 0 ? `<small>RELOAD</small><b>${Math.ceil(left)}</b>` : aiming ? "<small>LET GO TO</small>FIRE" : "<small class=how>HOLD: AIM</small>MORTAR";
        thrBg = left > 0 ? `conic-gradient(#c2452f ${loaded}deg, #8fa3b8 ${loaded}deg)` : aiming ? "#ff4f5e" : "#c2452f";
        if (biting) [thrLook, thrBg] = ["<small class=how>TAP</small>BITE", "#ffb01f"];
        const wait = Math.round((1 - Math.min(1, Math.max(0, me.specialCd) / FLEET.launchGap)) * 36) * 10;
        jumpLook = "<small class=how>LAUNCH</small>JETS";
        jumpBg = wait < 360 ? `conic-gradient(#3f6fb0 ${wait}deg, #8fa3b8 ${wait}deg)` : "#3f6fb0";
      } else if (me.def.id === "mammoth") {
        const left = Math.max(0, me.throwCd);
        const loaded = Math.round((1 - Math.min(1, left / tune.bashCooldown)) * 36) * 10;
        thrLook = left > 0 ? `<small>BASH</small><b>${Math.ceil(left)}</b>` : "BASH";
        thrBg = left > 0 ? `conic-gradient(#c96838 ${loaded}deg, #8fa3b8 ${loaded}deg)` : "#c96838";
      } else if (me.def.weapon === "rigguns") {
        const heat = Math.round(me.heat * 36) * 10;
        thrLook = me.overheat > 0 ? `<small>COOL</small><b>${Math.ceil(me.overheat)}</b>` : "<small>MACHINE</small>GUNS";
        thrBg = me.overheat > 0 ? `conic-gradient(#e8455b ${heat}deg, #8fa3b8 ${heat}deg)` : heat > 0 ? `conic-gradient(#ffb347 ${heat}deg, #e8632b ${heat}deg)` : "#e8632b";
      } else if (isPatrol(me)) {
        // The patrol truck's: the guns in its sides, or the cruise, on and off.
        const gap = Math.round((1 - Math.min(1, Math.max(0, me.throwCd) / COP.gunGap)) * 12) * 30;
        thrLook = me.pursuit ? "<small class=how>TAP: SIDE</small>GUNS" : me.cruiseOn ? "<small>CRUISE</small>ON" : "<small class=how>TAP TO</small>CRUISE";
        thrBg = me.pursuit ? (gap < 360 ? `conic-gradient(#d83a4a ${gap}deg, #8fa3b8 ${gap}deg)` : "#d83a4a") : me.cruiseOn ? "#2fb7d6" : "#3a6fd0";
      } else if (isSled(me)) {
        // The snowmobile's guns, running hot; and with them away, how long till the penguin tucks down.
        const heat = Math.round(me.heat * 36) * 10;
        const till = me.out > 0 || hunched(me) ? 0 : SLED.calm - me.quietT;
        thrLook = me.overheat > 0 ? `<small>COOL</small><b>${Math.ceil(me.overheat)}</b>` : till > 0 && till <= 3 && heat <= 0 ? `<small>TUCK IN ${Math.ceil(till)}</small>GUNS` : "<small>TWIN</small>GUNS";
        thrBg = me.overheat > 0 ? `conic-gradient(#e8455b ${heat}deg, #8fa3b8 ${heat}deg)` : heat > 0 ? `conic-gradient(#ffb347 ${heat}deg, #2f7fb5 ${heat}deg)` : "#2f7fb5";
      } else if (isMoto(me)) {
        // The motorcycle's: the rounds in the pistol it rides with, or in both when it stands still.
        const dual = dualWielding(me);
        if (me.reloadT > 0) {
          const loaded = Math.round((1 - me.reloadT / MOTO.reload) * 36) * 10;
          thrLook = "<small>PISTOLS</small>RELOAD";
          thrBg = `conic-gradient(#6a48e0 ${loaded}deg, #8fa3b8 ${loaded}deg)`;
        } else {
          thrLook = dual ? `<small>PISTOLS</small>${me.clipB} | ${me.clipA}` : `<small>PISTOL</small>${me.clipA}/${MOTO.clip}`;
          thrBg = "#6a48e0";
        }
      } else if (me.def.weapon === "sword") {
        thrLook = "SWORD";
        thrBg = "#3f9e57";
      } else if (me.def.weapon === "sniper") {
        const left = Math.max(0, me.throwCd);
        const loaded = Math.round((1 - Math.min(1, left / tune.sniperReload)) * 36) * 10;
        const aiming = me.scopeT > 0 || me.snipeQueued;
        thrLook = left > 0 ? `<small>RELOAD</small><b>${Math.ceil(left)}</b>` : aiming ? "<small>LET GO</small>FIRE" : "<small class=how>HOLD: AIM</small>SNIPE";
        thrBg = left > 0 ? `conic-gradient(#5d7f3e ${loaded}deg, #8fa3b8 ${loaded}deg)` : aiming ? "#e8455b" : "#5d7f3e";
      } else if (me.def.id === "lion") {
        thrLook = "SHOTGUN";
        thrBg = "#ff7847";
      } else if (me.def.id === "wolf") {
        thrLook = "SMG";
        thrBg = "#ff5b7b";
      }
      if (riding) {
        jumpLook = "<small>LET</small>GO";
        jumpBg = "#3cbf7a";
      }
      // On the end of a patrol truck's line it tugs: every tap gets you loose sooner.
      const roped = held(me);
      if (roped) {
        jumpLook = "<small>TAP: BREAK</small>FREE";
        jumpBg = "#e0a100";
      }
      jump.classList.toggle("tugs", roped);
      if (jumpLook !== shownJump) {
        shownJump = jumpLook;
        jump.innerHTML = jumpLook;
        badge(jump);
        jump.classList.toggle("fly", flyer || roped || !!me.def.ship);
      }
      jump.classList.toggle("nuke", me.def.special === "nuke" && me.out <= 0 && (me.nukeKills >= tune.nukeKills || me.nukeT > 0));
      if (thrLook !== shownThrow) {
        shownThrow = thrLook;
        thr.innerHTML = thrLook;
        badge(thr);
        thr.classList.toggle("fly", flyer || !!me.def.ship || me.def.id === "mammoth" || me.def.weapon === "sniper" || rig || isMoto(me) || isSled(me) || isPatrol(me));
      }
      if (jumpBg !== shownJumpBg) paintBtn(jump, (shownJumpBg = jumpBg));
      if (thrBg !== shownThrowBg) paintBtn(thr, (shownThrowBg = thrBg));
      thr.classList.toggle("near", biting && !!me.def.ship);

      // A teammate's blade up: say so while you're in its cover, and point it out while one stands close by.
      const inCover = me.out <= 0 && !!coverOf(m, me);
      // (Or a computer one that would raise its blade for you: press COVER and it does.)
      const cover = !inCover && me.out <= 0 && !me.def.blade ? coverCallFor(m, me) : null;
      const nearCover = !!cover;
      // And with your own up, how many you've got behind it.
      const behind = coveredBy(m, me);
      // (The button alone for that one: a line across the top every time a dozer is about would be a nag.)
      const told = inCover || behind > 0 || !!cover?.bladeOn;
      coverPill.classList.toggle("show", told);
      coverPill.classList.toggle("in", inCover || behind > 0);
      coverBtn.style.display = nearCover && !me.diving ? "flex" : "none";
      coverBtn.classList.toggle("go", me.coverGoT > 0);
      // A medic's flag button (or the Big Rig Duck's horn) has that slot: COVER sits up over SPECIAL instead.
      coverBtn.classList.toggle("up", me.medic || rig);
      const coverText = behind > 0 ? `COVERING ${behind}` : inCover ? "IN COVER" : "SHIELD UP · TAP COVER";
      if (told && coverPill.textContent !== coverText) coverPill.textContent = coverText;
      const isAxo = me.def.id === "axolotl";
      const blade = !!me.def.blade;
      const smoker = !!me.def.smoke;
      // On land the Mech Frog's Dive button changes its form; in the water it dives like any other diver.
      const changer = !!me.def.leapForm && me.medium !== "water" && !me.diving;
      const cop = isPatrol(me);
      const canDive = cop || isAxo || blade || smoker || changer || rig || (me.def.dive && (me.medium === "water" || me.diving));
      dive.style.display = canDive ? "flex" : "none";
      if (blade) {
        // The Mammoth's BLADE: held, it raises the bulldozer blade as a wall; the ring is the wall's health, and a
        // broken one counts down till it's mended.
        const left = Math.round((me.bladeHp / tune.bladeHp) * 36) * 10;
        paintBtn(dive, me.bladeOn ? `conic-gradient(#ffb21f ${left}deg, #c0563a ${left}deg)` : `conic-gradient(#e89a1a ${left}deg, #8fa3b8 ${left}deg)`);
        dive.style.opacity = me.bladeBroken ? "0.6" : "";
        setLabel(dive, me.bladeBroken ? `${Math.ceil(me.bladeMendT)}s` : "BLADE");
      } else if (smoker) {
        const left = Math.max(0, me.bombCd);
        const ready = left <= 0;
        const fill = Math.round((1 - Math.min(1, left / tune.smokeReload)) * 360);
        paintBtn(dive, ready ? "#7d8794" : `conic-gradient(#7d8794 ${fill}deg, #b9c3cf ${fill}deg)`);
        dive.style.opacity = ready ? "1" : "0.78";
        setLabel(dive, ready ? "SMOKE" : `${Math.ceil(left)}s`);
      } else if (rig) {
        const left = Math.max(0, me.bombCd);
        const ready = left <= 0;
        const fill = Math.round((1 - Math.min(1, left / RIG.rocketReload)) * 360);
        paintBtn(dive, ready ? "#e8455b" : `conic-gradient(#e8455b ${fill}deg, #8fa3b8 ${fill}deg)`);
        dive.style.opacity = ready ? "1" : "0.78";
        setLabel(dive, ready ? "ROCKET" : `${Math.ceil(left)}s`);
      } else if (cop) {
        // What a press turns it into, the way the Mech Frog's does.
        paintBtn(dive, me.pursuit ? "#3a6fd0" : "#d83a4a");
        dive.style.opacity = me.morphT > 0 ? "0.6" : "";
        setLabel(dive, me.pursuit ? "CRUISER" : "PURSUIT");
      } else if (changer) {
        paintBtn(dive, me.leaping ? "#3f7fe0" : "#5fcf5a");
        dive.style.opacity = "";
        setLabel(dive, me.leaping ? "FIGHT" : "HOP");
      } else if (isAxo) {
        const left = Math.max(0, me.bombCd);
        const ready = left <= 0;
        const fill = Math.round((1 - Math.min(1, left / tune.healBombCooldown)) * 360);
        paintBtn(dive, ready ? "#2fd48c" : `conic-gradient(#2fd48c ${fill}deg, #8fa3b8 ${fill}deg)`);
        dive.style.opacity = ready ? "1" : "0.78";
        setLabel(dive, ready ? "BOMB" : `${Math.ceil(left)}s`);
      } else if (canDive) {
        const left = Math.round((me.breath / tune.diveBreath) * 360);
        paintBtn(dive, `conic-gradient(#2fb5b0 ${left}deg, #8fa3b8 ${left}deg)`);
        dive.style.opacity = me.diveCd > 0 ? "0.5" : "";
        setLabel(dive, "DIVE");
      } else if (controls.dive) {
        controls.setButtonDive(false);
        dive.classList.remove("down");
      }
      const land = landOf(me.z);
      if (land !== lastLand) {
        restFace = {
          text: land === -1 ? "MIDDLE LAND" : land === me.team ? "YOUR LAND" : "ENEMY LAND",
          bg: QUIET,
          news: false,
        };
        // It says so for a moment, then the view is clear again.
        landLeft = LAND_SHOW;
        if (!news.showing) roll(restFace);
        lastLand = land;
      }
      // One message at a time. News waits while something more pressing has the line.
      if (Number.isNaN(tideCame)) tideCame = m.time;
      const wants: Partial<Record<Line, boolean>> = {
        alert: missileAlert.classList.contains("on") || tailAlert.classList.contains("on"),
        out: me.out > 0,
        // (By the match's clock: not in the next match, nor on a phone that was away while the sea came in.)
        tide: tideLeft > 0 && !!m.field.tide && m.time >= tideCame && m.time < tideCame + TIDE_WAIT,
        work: !!fixing,
        tip: coachTip.classList.contains("on"),
        steer: !split && hintTimer > 0,
        news: true,
        done: chalHost.childElementCount > 0,
        chat: commsBox.childElementCount > 0,
        goal: !goalPill.hidden && goalLeft > 0,
        power: !!on,
        boss: stOn,
        cover: coverPill.classList.contains("show"),
        feed: feedBox.childElementCount > 0,
        land: landLeft > 0,
      };
      aside = quarry && boxes && lineOn(boxes, quarry.box) ? LINE_ASIDE : Math.max(0, aside - dt);
      if (pickLine(wants, aside > 0) === "news") {
        const told = news.step(dt);
        if (told === "rest") roll(restFace);
        else if (told) roll(newsFace(told));
        newsHeld = 0;
      } else if ((newsHeld += dt) > NEWS_STALE) {
        // It waited too long to be news.
        newsHeld = 0;
        if (news.showing) roll(restFace);
        news.clear();
      }
      wants.news = !!news.showing;
      lineNow = root.classList.contains("fc-menu") || holding ? "" : pickLine(wants, aside > 0);
      if (lineNow === "land") landLeft -= dt;
      if (lineNow === "goal") goalLeft -= dt;
      if (lineNow === "tide") tideLeft -= dt;
      if (root.dataset.line !== lineNow) root.dataset.line = lineNow;
      placeView(isConquest, me.maxHp, me.def, me.carrying >= 0);
      if (wayView) placeWay(wayView);
      pad.classList.toggle("medic", me.medic);
      pad.classList.toggle("air", flyer);
      pad.classList.toggle("rig", rig);
      pad.classList.toggle("cop", cop);
      pad.classList.toggle("flag", carrying);
      const crowded = flyer && (me.medic || me.def.weapon === "gatling");
      const tower = m.mode === "conquest";
      if (flyer !== flyerPad || crowded !== crowdedPad || tower !== towerPad) {
        towerPad = tower;
        flyerPad = flyer;
        crowdedPad = crowded;
        root.classList.toggle("fc-crowded", crowded);
        placeBoard();
      }
      if (flyer) {
        // Each fills back up round the edge while it reloads.
        const ring = (node: HTMLElement, left: number, full: number, col: string, label: string, shown: string): string => {
          const fill = Math.round((1 - Math.min(1, left / full)) * 36) * 10;
          const html = left > 0 ? `<small>${label}</small><b>${Math.ceil(left)}</b>` : label === "ROLL" ? "<b>&#10227;</b>ROLL" : "<b>&#10226;</b>LOOP";
          const bg = left > 0 ? `conic-gradient(${col} ${fill}deg, #8fa3b8 ${fill}deg)` : col;
          if (html + bg !== shown) {
            node.innerHTML = html;
            paintBtn(node, bg);
            badge(node);
          }
          return html + bg;
        };
        if (isHeli(me.def)) {
          // Held, not reloading: no rings.
          const lit = (node: HTMLElement, html: string, col: string, shown: string): string => {
            if (html + col !== shown) {
              node.innerHTML = html;
              paintBtn(node, col);
              badge(node);
            }
            return html + col;
          };
          shownRoll = lit(rollBtn, "<b>&#9660;</b>DOWN", "#4a9be0", shownRoll);
          shownLoop = lit(loopBtn, "<b>&#9650;</b>UP", "#8a74d6", shownLoop);
        } else {
          shownRoll = ring(rollBtn, me.rollCd, tune.rollCooldown, "#4a9be0", "ROLL", shownRoll);
          shownLoop = ring(loopBtn, me.loopCd, tune.loopCooldown, "#8a74d6", "LOOP", shownLoop);
        }
      }
      if (rig) {
        const left = Math.max(0, me.hornCd);
        const fill = Math.round((1 - Math.min(1, left / RIG.hornCooldown)) * 36) * 10;
        const html = left > 0 ? `<small>HORN</small><b>${Math.ceil(left)}</b>` : "HORN";
        const bg = left > 0 ? `conic-gradient(#e0a100 ${fill}deg, #8fa3b8 ${fill}deg)` : "#e0a100";
        if (html + bg !== shownLoop) {
          shownLoop = html + bg;
          loopBtn.innerHTML = html;
          paintBtn(loopBtn, bg);
          badge(loopBtn);
        }
      }
      if (heliPad !== (flyer && isHeli(me.def))) {
        heliPad = !heliPad;
        controls.setButtonLift(0);
      }
      const plane = canBoost(me.def) && me.out <= 0;
      pad.classList.toggle("plane", plane);
      if (plane) {
        const fill = Math.round((me.boostFuel / tune.boostTime) * 50) * 2;
        const look = `${fill}${me.boostOn ? "on" : ""}${me.boostDry ? "dry" : ""}`;
        if (look !== shownBoost) {
          shownBoost = look;
          boostBtn.style.setProperty("--fill", `${fill}%`);
          boostBtn.classList.toggle("on", me.boostOn);
          boostBtn.classList.toggle("dry", me.boostDry || fill < 2);
        }
      } else if (controls.boost) {
        controls.setButtonBoost(false);
        boostBtn.classList.remove("down");
      }
      pad.classList.toggle("swim", !flyer && canDive);
      for (const b of padBtns) dressBtn(b);
      boardTick = (boardTick + 1) % 10;
      if (boardOpen && !boardHeld && (boardOpenT -= dt) <= 0) setBoardOpen(false);
      if (boardTick === 0) drawBoard(m);

      mapTick = (mapTick + 1) % 2;
      if (mapTick === 0) {
        const now = performance.now();
        for (let i = mapPings.length - 1; i >= 0; i--) {
          if (now - mapPings[i].at > 2600) mapPings.splice(i, 1);
        }
        drawMap(mctx, mapBg, m, map.width, map.height, !!split, myName, settings.mapZoom, deathMarks, mapPings, wayGoal);
      }
      if (split) lens.frame(dt, c.stick, pad, mapTick === 0);

      if (vigTimer > 0) {
        vigTimer -= dt;
        if (vigTimer <= 0) {
          vig.style.transition = "";
          vig.style.opacity = "0";
        }
      }
      pauseChip.classList.toggle("hide", m.over);
      qWrap.style.visibility = m.over ? "hidden" : "";
      if (callTimer > 0) {
        callTimer -= dt;
        if (callTimer <= 0) call.classList.remove("show");
      }
    },
    ko(_title, _sub, _color, _level) {
      // v1.0: full-screen knockout/streak/shutdown banner removed; keep character popups, feed, scoreboard, ticker, and KO punch.
    },
    feed(line) {
      while (feedBox.childElementCount >= 1) feedBox.firstElementChild?.remove();
      const row = el("div", line.mine ? "mine" : "", feedBox);
      const who = (name: string, team: 0 | 1) => {
        const b = el("b", "", row);
        b.textContent = name;
        if (!line.mine) b.style.color = TEAMS[team].light;
      };
      who(line.a, line.aTeam);
      if (line.b) {
        el("i", "", row).textContent = "\u2738";
        who(line.b, line.bTeam);
      }
      if (line.tag) el("em", "", row).textContent = line.tag;
      window.setTimeout(() => row.remove(), 2600);
    },
    comms(line) {
      if (!settings.comms || root.classList.contains("fc-menu")) return;
      while (commsBox.childElementCount >= 1) commsBox.firstElementChild?.remove();
      const row = el("div", `line${line.mine ? " mine" : ""}`, commsBox);
      const who = el("b", "", row);
      who.textContent = line.who;
      if (!line.mine) who.style.color = TEAMS[line.team].light;
      const sep = el("span", "sep", row);
      sep.textContent = "\u00b7";
      row.append(line.text);
      window.setTimeout(() => row.remove(), 3200);
    },
    pingMap(x, z, color) {
      if (!settings.comms) return;
      mapPings.push({ x, z, color, at: performance.now() });
      while (mapPings.length > 8) mapPings.shift();
    },
    setNameResolver(fn) {
      resolvePlayerName = fn;
      boardShown = "";
    },
    setQuickChat(fn) {
      onQuickChat = fn;
    },
    call(text, color = "#ffffff") {
      if (!root.classList.contains("fc-menu")) {
        news.push({ text, color });
        return;
      }
      call.textContent = text;
      call.style.color = color;
      call.classList.remove("show");
      void call.offsetWidth;
      call.classList.add("show");
      callTimer = 0.9;
    },
    showSelect(current, chosen, info, onPick, onPlay, onWorld, onBack, daily, onCelebrate, ridersFirst) {
      let { mode, size, difficulty, world } = chosen;
      let hordeWaves = chosen.hordeWaves ?? 15;
      let hordeTeamSize = chosen.hordeTeamSize ?? 8;
      let hordeMaxEnemies = chosen.hordeMaxEnemies ?? 80;
      const { progress, open } = info;
      root.classList.add("fc-menu");
      const sel = el("div", "fc-sel", root);

      interface ModeCardDef {
        id: Mode;
        name: string;
        short: string;
        accent: string;
        blurb: string;
        scale: string;
        matchTag: string;
      }
      const MODE_CARDS: readonly ModeCardDef[] = [
        {
          id: "capture",
          name: "CAPTURE",
          short: "Capture",
          accent: "#2f8ff0",
          blurb: "Grab their flags, race them home.",
          scale: "8v8 – 128v128",
          matchTag: "Capture",
        },
        {
          id: "conquest",
          name: "CONQUEST CONTROL",
          short: "Conquest",
          accent: "#e8455b",
          blurb: "Hold the points in one huge war.",
          scale: "128v128 · 3 Flags",
          matchTag: "Conquest",
        },
        {
          id: "horde",
          name: "HORDE",
          short: "Horde",
          accent: "#ff9f1c",
          blurb: "Team up against wave after wave.",
          scale: "4–32 Co-op",
          matchTag: "Horde",
        },
        {
          id: "deathmatch",
          name: "DEATHMATCH",
          short: "Deathmatch",
          accent: "#9b7be8",
          blurb: "Score the most knockouts.",
          scale: "8v8 – 128v128",
          matchTag: "Deathmatch",
        },
        {
          id: "hoard",
          name: "HOARD",
          short: "Hoard",
          accent: "#3cbf7a",
          blurb: `Stack up flags. First to ${HOARD_TARGET} wins.`,
          scale: "8v8 – 128v128",
          matchTag: "Hoard",
        },
        {
          id: "playful",
          name: "PLAYFUL",
          short: "Playful",
          accent: "#ff6b9a",
          blurb: "One flag, nonstop steals.",
          scale: "8v8 – 128v128",
          matchTag: "Playful",
        },
      ];
      const modeMeta = (id: Mode): ModeCardDef => MODE_CARDS.find((m) => m.id === id) ?? MODE_CARDS[0];

      // Ensure the initial mode is unlocked.
      if (!open.has(mode)) mode = "capture";

      const ensureValidWorld = (notify: boolean): void => {
        const list = worldsForMode(mode);
        if (!list.some((w) => w.id === world)) {
          const fallback = list.find((w) => open.has(w.id)) ?? list[0];
          if (fallback) {
            world = fallback.id;
          }
        }
        if (notify) onWorld(world, mode);
      };

      const title = el("h2", "fc-logo", sel);
      const titleText = el("span", "", title);
      const titleSub = el("small", "", title);

      const step1 = el("div", "fc-step", sel); // Game Mode Select
      const step2 = el("div", "fc-step", sel); // Filtered Map Select
      const step3 = el("div", "fc-step", sel); // Mario Kart Character Select & Match Dock
      let step: 1 | 2 | 3 = 1;

      // Top-left navigation: Back steps 3 -> 2 -> 1 -> Main Menu, plus Settings.
      const corner = el("div", "fc-top-left", sel);
      corner.style.pointerEvents = "auto";
      corner.addEventListener("pointerdown", (e) => e.stopPropagation());
      button(corner, "‹ BACK", "fc-chip fc-back", () => {
        if (step === 3) return showStep(2);
        if (step === 2) return showStep(1);
        sel.remove();
        onBack();
      });
      button(corner, "SETTINGS", "fc-chip fc-back", openSettings);

      // DS mode top-screen map snapshot (visible on Steps 2 & 3).
      const view = el("div", "fc-mapview", sel);
      const drawView = () => {
        const effSize = mode === "conquest" ? 128 : mode === "horde" ? Math.max(4, Math.min(32, hordeTeamSize)) : size;
        const def = presetFor(mode, effSize);
        view.style.setProperty("--fc-ar", String(((def.scale * 114) / (def.scale * def.wide * 50)).toFixed(3)));
        view.style.display = step === 1 ? "none" : "";
        if (!split || !view.isConnected || step === 1) return;
        const r = view.getBoundingClientRect();
        if (r.width < 10 || r.height < 10) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        view.replaceChildren(drawMapPreview(world, effSize, Math.round(r.width * dpr), Math.round(r.height * dpr), mode));
        view.classList.toggle("locked", !open.has(world));
        el("i", "", view).textContent = `${worldById(world).name.toUpperCase()}${r.width < 220 ? "" : ` · ${modeMeta(mode).short.toUpperCase()}`}${open.has(world) ? "" : " · LOCKED"}`;
        const you = el("b", "", view);
        you.textContent = "YOUR BASE";
        you.style.left = "6px";
        you.style.background = TEAMS[0].color;
        const them = el("b", "", view);
        them.textContent = mode === "horde" ? "WAVES" : "RIVALS";
        them.style.right = "6px";
        them.style.background = TEAMS[1].color;
      };
      refreshView = drawView;

      // ── STEP 1: GAME MODE SELECTION ───────────────────────────────────────
      const pts = el("div", "fc-pts", step1);
      const next = nextUnlock(progress);
      const nextIds = next ? [...(next.animals ?? []), ...(next.worlds ?? []), ...(next.modes ?? [])].filter((id) => !open.has(id)) : [];
      pts.innerHTML =
        `<b>★ ${fmt(progress.points)}</b> POINTS` +
        (next && nextIds.length ? ` · NEXT: ${nextIds.map(unlockName).join(", ").toUpperCase()} AT ${fmt(next.at)}` : "");

      if (daily) {
        const row = el("div", "fc-today-row", step1);
        const line = navigable(el("div", `fc-today${daily.done ? " done" : ""}${daily.hot && !daily.done ? " hot" : ""}`, row));
        el("b", "", line).textContent = `DAILY: ${daily.goal}`;
        el("em", "", line).textContent = daily.done
          ? `DONE${daily.streak > 1 ? ` · ${daily.streak} DAYS IN A ROW` : ""}`
          : `+${DAILY_BONUS}${daily.streak > 0 ? ` · ${daily.streak} DAY STREAK` : ""}`;
        line.addEventListener("pointerdown", (e) => e.stopPropagation());
        line.addEventListener("click", (e) => {
          e.stopPropagation();
          sfx.go();
          sel.remove();
          daily.onPlay();
        });
        if (daily.onChallenges) {
          const chBtn = navigable(el("div", `fc-today chal${daily.challengesDone ? " done" : ""}`, row));
          el("b", "", chBtn).textContent = "DAILY CHALLENGES";
          el("em", "", chBtn).textContent = daily.challengesCount ?? "0/4";
          chBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
          chBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            sfx.pick();
            daily.onChallenges!();
          });
        }
      }

      const modeGrid = el("div", "fc-modegrid", step1);
      modeGrid.addEventListener("pointerdown", (e) => e.stopPropagation());
      const modeCards = new Map<Mode, HTMLElement>();
      for (const def of MODE_CARDS) {
        const locked = !open.has(def.id);
        const mapList = worldsForMode(def.id);
        const unlockedCount = mapList.filter((w) => open.has(w.id)).length;
        const card = navigable(el("div", `fc-modecard${locked ? " locked" : ""}`, modeGrid));
        card.style.setProperty("--c", def.accent);
        el("span", "ic", card).innerHTML = MODE_ART[def.id];
        el("span", "tag", card).textContent = locked ? `LOCKED · ${fmt(costOf(def.id))} PTS` : def.scale;
        el("b", "", card).textContent = def.short.toUpperCase();
        el("div", "blurb", card).textContent = def.blurb;
        el("div", "meta", card).textContent = `${mapList.length} ${mapList.length === 1 ? "map" : "maps"} · ${unlockedCount} open`;
        card.addEventListener("click", () => {
          if (locked) {
            nope(card);
            return;
          }
          mode = def.id;
          ensureValidWorld(true);
          sfx.pick();
          showStep(2);
        });
        modeCards.set(def.id, card);
      }

      // ── STEP 2: FILTERED MAP SELECTION ────────────────────────────────────
      const modeChip = navigable(el("div", "fc-modechip", step2));
      modeChip.addEventListener("pointerdown", (e) => e.stopPropagation());
      modeChip.addEventListener("click", () => {
        sfx.pick();
        showStep(1);
      });

      // On a tall screen the map you're looking at stands large on the left, with what there is to know about it.
      const mapPick = el("div", "fc-mappick", step2);
      const mapHero = el("div", "fc-maphero", mapPick);
      const mapGrid = el("div", "fc-mapgrid", mapPick);
      const seaColors = (w: WorldDef, n: HTMLElement) => {
        // The sea round the island, or the ground where there's no sea.
        const dry = w.ground === "land";
        n.style.setProperty("--shallow", dry ? w.palette.grassLow : w.palette.waterShallow);
        n.style.setProperty("--deep", dry ? w.palette.rock : w.palette.waterDeep);
      };
      const showMap = (id: string) => {
        if (!mapHero.offsetWidth || mapHero.dataset.id === `${id}:${mode}`) return;
        mapHero.dataset.id = `${id}:${mode}`;
        const w = worldById(id);
        mapHero.replaceChildren();
        seaColors(w, mapHero);
        // Its own copy: the card keeps the first.
        const model = paintMapModel(w.id, mapSizeNow(), mode)!;
        const c = el("canvas", "", el("div", "map", mapHero)) as HTMLCanvasElement;
        c.width = model.width;
        c.height = model.height;
        c.getContext("2d")!.drawImage(model, 0, 0);
        el("b", "", mapHero).textContent = w.name;
        el("div", "blurb", mapHero).textContent = w.blurb;
        const facts = el("div", "facts", mapHero);
        const fact = (label: string, text: string) => {
          const f = el("div", "", facts);
          el("em", "", f).textContent = label;
          f.append(text);
        };
        fact("BEST RIDERS", w.bestAnimals.join(", "));
        fact("WHO PLAYS", whoPlays(w.id));
        if (!open.has(w.id)) fact("LOCKED", `${fmt(pointsToGo(costOf(w.id), progress.points))} points to go`);
        else if (progress.best[w.id]) fact("YOUR BEST", `${fmt(progress.best[w.id])} points`);
      };
      const mapSizeNow = () => (mode === "conquest" ? 128 : mode === "horde" ? Math.max(4, Math.min(32, hordeTeamSize)) : size);
      mapGrid.addEventListener("pointerdown", (e) => e.stopPropagation());

      /** Counts the times the cards were laid out, so an old run of pictures stops. */
      let picRun = 0;
      function renderMapGrid(): void {
        const mInfo = modeMeta(mode);
        const maps = worldsForMode(mode);
        modeChip.replaceChildren();
        const dot = el("i", "", modeChip);
        dot.style.background = mInfo.accent;
        el("span", "", modeChip).textContent = `${mInfo.name} · ${maps.length} MAPS`;
        el("small", "", modeChip).textContent = "CHANGE MODE ›";

        mapGrid.replaceChildren();
        mapGrid.classList.toggle("few", maps.length <= 3);
        const pics: Array<() => boolean> = [];
        const mapSize = mapSizeNow();
        const n = maps.length;
        mapGrid.style.setProperty("--cols", String(n <= 3 ? n : n <= 8 ? Math.ceil(n / 2) : Math.ceil(n / 3)));
        for (const w of maps) {
          const locked = !open.has(w.id);
          const rec = !locked && w.bestModes.includes(mInfo.matchTag);
          const best = progress.best[w.id];
          const card = navigable(el("div", `fc-mcard${locked ? " locked" : ""}${w.id === world ? " on" : ""}`, mapGrid));
          seaColors(w, card);
          const pic = el("div", "map", card);
          // Painted one after another once the cards are up, so the step opens at once.
          pics.push(() => {
            const model = paintMapModel(w.id, mapSize, mode, 5);
            if (model) pic.replaceChildren(model);
            return !!model;
          });
          if (locked) el("span", "tag lock", card).textContent = fmt(costOf(w.id));
          else if (w.conquest && mode === "conquest") el("span", "tag", card).textContent = "CONQUEST";
          else if (rec) el("span", "tag rec", card).textContent = "BEST FIT";
          else if (best) el("span", "tag rec", card).textContent = `BEST ${fmt(best)}`;
          el("b", "", card).textContent = w.name;
          el("div", "blurb", card).textContent = w.blurb;
          // Who can play here, when it isn't everyone.
          const plays = whoPlays(w.id);
          if (plays !== "EVERYONE") el("span", "tag who", card).textContent = plays;

          card.addEventListener("pointerenter", (e) => {
            if (e.pointerType === "mouse") showMap(w.id);
          });
          card.addEventListener("pointerleave", (e) => {
            if (e.pointerType === "mouse") showMap(world);
          });
          card.addEventListener("fc-focus", () => showMap(w.id));
          card.addEventListener("click", () => {
            if (locked) {
              nope(card);
              return;
            }
            const changed = world !== w.id;
            world = w.id;
            if (changed) onWorld(world, mode);
            refreshTiles();
            sfx.pick();
            showStep(3);
          });
        }
        const run = ++picRun;
        const draw = () => {
          if (run !== picRun || !mapGrid.isConnected) return;
          // A few milliseconds a frame, so the menu never stutters.
          if (pics[0]?.()) pics.shift();
          if (pics.length) requestAnimationFrame(draw);
        };
        window.setTimeout(draw, 30);
        delete mapHero.dataset.id;
        showMap(world);
      }

      // ── STEP 3: MARIO KART CHARACTER SELECT & MATCH DOCK ──────────────────
      const mkWrap = el("div", "fc-mk-wrap", step3);
      const mkGrid = el("div", "fc-mk-grid", mkWrap);
      mkGrid.addEventListener("pointerdown", (e) => e.stopPropagation());

      // The rider you're looking at, in full: its role, attack and special, and whether it suits this map.
      const detail = el("div", "fc-mk-detail", mkWrap);
      let shown = current;
      const showRider = (id: string) => {
        shown = id;
        const a = ANIMALS[id];
        if (!a) return;
        const facts = riderFacts(a);
        detail.replaceChildren();
        const hd = el("div", "hd", detail);
        el("b", "", hd).textContent = a.name;
        const clsChip = el("span", "chip", hd);
        clsChip.textContent = facts.cls.toUpperCase();
        clsChip.style.background = CLASS_COLORS[a.cls];
        const roleChip = el("span", "chip", hd);
        roleChip.textContent = facts.role.toUpperCase();
        roleChip.style.background = a.medic ? "#2fd48c" : PALETTE.ink;
        if (bestOn(worldById(world), a)) el("span", "chip best", hd).textContent = "★ BEST HERE";
        if (!open.has(id)) el("span", "chip lock", hd).textContent = `LOCKED · ${fmt(pointsToGo(costOf(id), progress.points))} PTS TO GO`;
        else if (!allowedOn(id, world)) el("span", "chip lock", hd).textContent = "NOT ON THIS MAP";
        statBars(a, el("div", "stats", detail));
        el("div", "perk", detail).textContent = `${facts.role}: ${facts.roleLine}. ${a.perk}.`;
        const kit = el("div", "kit", detail);
        const line = (tag: string, text: string) => {
          const row = el("span", "", kit);
          el("em", "", row).textContent = tag;
          row.append(text);
        };
        line("ATTACK", facts.attack);
        line("SPECIAL", facts.special);
        // What it does for a big moment, and a button to see it (the rider on screen is the one you've picked).
        const move = CELEBRATIONS[id];
        if (!move || !onCelebrate) return;
        if (id !== current) return line("CELEBRATES", move.name);
        const show = navigable(el("div", "fc-move", detail));
        show.textContent = move.name;
        show.addEventListener("click", () => {
          sfx.pick();
          onCelebrate();
        });
      };

      const tiles = new Map<string, HTMLElement>();
      const pick = (id: string) => {
        showRider(id);
        if (!open.has(id) || !allowedOn(id, world)) {
          const tile = tiles.get(id);
          if (tile) nope(tile);
          return;
        }
        current = id;
        tiles.forEach((t, key) => t.classList.toggle("on", key === id));
        onPick(id);
        // (Now it's yours, with the button to see its celebration.)
        showRider(id);
        if (ridersFirst && step === 3) onCelebrate?.();
        refreshPlayBtn();
      };

      for (const id of ANIMAL_IDS) {
        const tile = navigable(riderTile(ANIMALS[id], mkGrid));
        if (!open.has(id)) {
          tile.classList.add("locked");
          const lock = el("div", "lock", tile);
          lock.textContent = `${fmt(pointsToGo(costOf(id), progress.points))}`;
        }
        tile.addEventListener("click", () => pick(id));
        // A mouse over a tile, or the ring on it, shows that rider without picking it.
        tile.addEventListener("pointerenter", (e) => {
          if (e.pointerType === "mouse") showRider(id);
        });
        tile.addEventListener("pointerleave", (e) => {
          if (e.pointerType === "mouse") showRider(current);
        });
        tile.addEventListener("fc-focus", () => showRider(id));
        tiles.set(id, tile);
      }

      function refreshTiles(): void {
        if (!tiles.size) return;
        const here = worldById(world);
        tiles.forEach((tile, id) => {
          const banned = open.has(id) && !allowedOn(id, world);
          tile.classList.toggle("banned", banned);
          tile.querySelector(".ban")?.remove();
          if (banned) el("div", "lock ban", tile).textContent = "NOT HERE";
          tile.classList.toggle("best", bestOn(here, ANIMALS[id]));
        });
        showRider(shown);
        if (!open.has(current) || !allowedOn(current, world)) {
          const swap = allowedPick(current, world);
          const choice =
            open.has(swap) && allowedOn(swap, world) ? swap : allowedAnimals(world).find((id) => open.has(id));
          if (choice) {
            pick(choice);
          } else {
            tiles.forEach((t, key) => t.classList.toggle("on", key === current));
          }
        } else {
          tiles.forEach((t, key) => t.classList.toggle("on", key === current));
        }
        if (shown !== current && open.has(shown) && allowedOn(shown, world)) showRider(current);
        refreshPlayBtn();
      }

      const dock = el("div", "fc-mk-dock", mkWrap);
      dock.addEventListener("pointerdown", (e) => e.stopPropagation());
      const dockOpts = el("div", "fc-mk-opts", dock);

      // Classic Team Size selector (shown for Capture, Hoard, Playful, Deathmatch).
      const sizeGroup = el("div", "fc-group", dockOpts);
      el("label", "", sizeGroup).textContent = "TEAM SIZE";
      const sizes = el("div", "fc-seg", sizeGroup);
      const sizeBtns = new Map<number, HTMLElement>();
      for (const def of MAPS) {
        const b = navigable(el("div", def.gigantic ? "fc-size big" : "fc-size", sizes));
        b.textContent = `${def.size}v${def.size}`;
        el("small", "", b).textContent = def.gigantic ? "GIGANTIC" : def.size === 8 ? "CLASSIC" : "BIG";
        b.addEventListener("click", () => {
          size = def.size;
          sizeBtns.forEach((n, k) => n.classList.toggle("on", k === size));
          sfx.pick();
          drawView();
        });
        sizeBtns.set(def.size, b);
      }
      sizeBtns.forEach((n, k) => n.classList.toggle("on", k === size));

      // Conquest fixed scale readout (shown for Conquest Control).
      const conquestGroup = el("div", "fc-group", dockOpts);
      el("label", "", conquestGroup).textContent = "BATTLE SCALE";
      const conquestReadout = el("div", "fc-horde-ctrl", conquestGroup);
      conquestReadout.textContent = `128v128 · 3 FLAGS · ${CONQUEST_TARGET} PTS`;

      // Horde sliders (shown for Horde).
      const hordeGroup = el("div", "fc-group", dockOpts);
      el("label", "", hordeGroup).textContent = "HORDE SETUP";
      const hordeRow = el("div", "fc-seg", hordeGroup);
      const makeSlider = (label: string, min: number, max: number, value: number, onChange: (v: number) => void) => {
        const box = el("label", "fc-horde-ctrl", hordeRow);
        const txt = el("span", "", box);
        const inp = document.createElement("input");
        inp.type = "range";
        inp.min = String(min);
        inp.max = String(max);
        inp.value = String(value);
        navigable(inp);
        const sync = () => (txt.textContent = `${label} ${inp.value}`);
        inp.addEventListener("input", () => {
          onChange(Number(inp.value));
          sync();
        });
        sync();
        box.appendChild(inp);
      };
      makeSlider("WAVES", 1, 50, hordeWaves, (v) => {
        hordeWaves = v;
      });
      makeSlider("TEAM", 4, 32, hordeTeamSize, (v) => {
        hordeTeamSize = v;
        drawView();
      });
      makeSlider("FOES", 1, 500, hordeMaxEnemies, (v) => {
        hordeMaxEnemies = v;
      });

      // v1.0: Only Axolotl is Medic — picking Axolotl makes you medic (no separate role toggle).

      // Rival AI skill selector.
      const diffGroup = el("div", "fc-group", dockOpts);
      el("label", "", diffGroup).textContent = "RIVALS";
      const diffs = el("div", "fc-seg", diffGroup);
      const diffBtns = new Map<Difficulty, HTMLElement>();
      for (const [id, name, desc] of [
        ["easy", "EASY", "RELAXED"],
        ["medium", "MEDIUM", "FAIR"],
        ["hard", "HARD", "SHARP"],
      ] as const) {
        const b = navigable(el("div", "fc-size", diffs));
        b.textContent = name;
        el("small", "", b).textContent = desc;
        b.addEventListener("click", () => {
          difficulty = id;
          diffBtns.forEach((n, k) => n.classList.toggle("on", k === difficulty));
          sfx.pick();
        });
        diffBtns.set(id, b);
      }
      diffBtns.forEach((n, k) => n.classList.toggle("on", k === difficulty));

      const dockActions = el("div", "fc-mk-actions", dock);
      const summary = navigable(el("div", "fc-sum", dockActions));
      summary.addEventListener("click", () => {
        sfx.pick();
        showStep(2);
      });

      const play = navigable(el("div", "fc-play", dockActions), { press: "down" });
      play.textContent = "PLAY";

      function refreshPlayBtn(): void {
        play.classList.toggle("locked", !open.has(world) || !open.has(mode) || !allowedOn(current, world));
      }

      function refreshDock(): void {
        sizeGroup.style.display = mode === "conquest" || mode === "horde" ? "none" : "";
        conquestGroup.style.display = mode === "conquest" ? "" : "none";
        hordeGroup.style.display = mode === "horde" ? "" : "none";
        summary.replaceChildren();
        el("small", "", summary).textContent = `${modeMeta(mode).name} · CHANGE MAP`;
        el("span", "", summary).textContent = worldById(world).name;
        refreshPlayBtn();
      }

      play.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        if (!open.has(mode)) {
          showStep(1);
          return;
        }
        if (!open.has(world)) {
          showStep(2);
          return;
        }
        if (!allowedOn(current, world)) {
          nope(play);
          return;
        }
        sel.remove();
        root.classList.remove("fc-menu");
        onPlay({
          mode,
          size: mode === "conquest" ? 128 : size,
          medic: isMedicAnimal(current),
          difficulty,
          world,
          hordeWaves,
          hordeTeamSize,
          hordeMaxEnemies,
        });
      });

      const showStep = (n: 1 | 2 | 3) => {
        step = n;
        step1.hidden = n !== 1;
        step2.hidden = n !== 2;
        step3.hidden = n !== 3;
        sel.classList.toggle("modes", n === 1);
        sel.classList.toggle("maps", n === 2);
        sel.classList.toggle("riders", n === 3);
        pickingRider = n === 3;
        if (n === 1) {
          titleText.textContent = "GAME MODE";
          titleSub.textContent = "Step 1 of 3 · Choose your game type";
          modeCards.forEach((card, id) => card.classList.toggle("on", id === mode));
        } else if (n === 2) {
          ensureValidWorld(true);
          const mInfo = modeMeta(mode);
          titleText.textContent = `${mInfo.name} MAPS`;
          titleSub.textContent = `Step 2 of 3 · Pick a map for ${mInfo.short}`;
          renderMapGrid();
        } else {
          ensureValidWorld(false);
          titleText.textContent = "CHOOSE RIDER";
          titleSub.textContent = `Step 3 of 3 · ${modeMeta(mode).short} on ${worldById(world).name}`;
          refreshTiles();
          refreshDock();
          tiles.get(current)?.scrollIntoView({ inline: "center", block: "nearest" });
          // The loading screen's picture of the island, painted a little each frame while you choose.
          for (const k of models.keys()) if (k.endsWith(`:${LOAD_PIC_W}`) && !k.startsWith(`${world}:${mode}:`)) models.delete(k);
          let last = performance.now();
          const paint = () => {
            // About 6 ms of each frame, or a quarter of a long one, so a slow device gets it in time too.
            const now = performance.now();
            const ms = Math.max(6, Math.min(40, (now - last) / 4));
            last = now;
            if (step === 3 && sel.isConnected && !warmLoadPic(world, mapSizeNow(), mode, ms)) requestAnimationFrame(paint);
          };
          window.setTimeout(() => {
            last = performance.now();
            paint();
          }, 400);
        }
        drawView();
      };

      pick(open.has(current) && allowedOn(current, world) ? current : allowedAnimals(world).find((id) => open.has(id)) ?? "lion");
      showStep(ridersFirst ? 3 : 1);
      if (ridersFirst) onCelebrate?.();
    },
    countdown(onDone) {
      hintTimer = STEER_SHOW;
      // A fresh match: no news left over from the last one.
      news.clear();
      rollNext = null;
      lastLand = -2;
      const beats = ["3", "2", "1", "GO!"];
      let i = 0;
      const next = () => {
        const last = i === beats.length - 1;
        count.textContent = beats[i];
        count.style.color = last ? "#7ee36b" : "#ffffff";
        count.classList.remove("show");
        void count.offsetWidth;
        count.classList.add("show");
        i++;
        if (last) {
          // GO! hands over control at once; its pop finishes on its own.
          sfx.go();
          onDone();
        } else {
          sfx.count();
          setTimeout(next, 800);
        }
      };
      next();
    },
    showResults(m, stats, award, onAgain, onChange, progress, onl, daily) {
      const card = el("div", "fc-card fc-results", root);
      const box = el("div", "box", card);
      const myId = m.localPlayerId;
      const me = m.players[myId] ?? m.players[0];
      const myTeam: 0 | 1 = me.team;
      const visTeam = (t: 0 | 1): 0 | 1 => (t === myTeam ? 0 : 1);
      const a = m.scores[myTeam];
      const b = m.scores[1 - myTeam];
      const head = el("h1", "", box);
      if (m.mode === "horde") {
        const won = a > b;
        head.textContent = won ? "WAVES CLEARED!" : "FLAG LOST!";
        head.style.color = won ? TEAMS[0].color : TEAMS[1].color;
      } else {
        head.textContent = a === b ? "DRAW!" : a > b ? "YOU WIN!" : "SO CLOSE!";
        head.style.color = a === b ? "#ffd166" : a > b ? TEAMS[0].color : TEAMS[1].color;
      }
      const board = el("div", "fc-board", box);
      const pill = (team: 0 | 1, score: number, label?: string) => {
        const p = el("div", "fc-pill", board);
        p.style.background = TEAMS[team].color;
        el("small", "", p).textContent = label ?? TEAMS[team].name.toUpperCase();
        countUp(el("b", "", p), score);
      };
      if (m.mode === "horde" && m.horde) {
        pill(0, m.horde.wave, "WAVE");
        el("div", "fc-vs", board).textContent = `OF ${m.horde.maxWaves}`;
        pill(1, me.kos, "YOUR KOS");
      } else {
        pill(0, a);
        el("div", "fc-vs", board).textContent =
          m.mode === "hoard" || m.mode === "conquest" ? "POINTS" : m.mode === "deathmatch" ? "KOS" : "FLAGS";
        pill(1, b);
      }
      if (m.mode === "conquest" && m.dominance.team >= 0 && m.dominance.timer <= 0) {
        el("p", "", box).textContent = m.dominance.team === myTeam ? "Won by 60-second Dominance!" : "Rivals won by Dominance!";
      }
      // Your rider's picture, and beside it who led the match and what you did.
      const mine = el("div", "fc-mine", box);
      const pic = el("div", "pic", mine);
      pic.style.setProperty("--c", me.def.medic ? "#2fbf86" : CLASS_COLORS[me.def.cls]);
      showPortrait(me.def.id, el("i", "", pic));
      const side = el("div", "side", mine);
      const mvp = m.players.reduce((best, p) => (p.score > best.score ? p : best), me);
      el("p", "", side).textContent =
        mvp.id === myId ? "You were the MVP!" : `MVP: ${mvp.def.name} on ${TEAMS[visTeam(mvp.team)].name}, ${mvp.score} points`;
      const row = el("div", "fc-stats", side);
      const stat = (n: number, label: string) => {
        const c = el("div", "", row);
        countUp(el("b", "", c), n);
        el("small", "", c).textContent = label;
      };
      if (m.mode !== "horde" && m.mode !== "conquest") stat(stats.banks, m.mode === "hoard" ? "BANKED" : "SCORED");
      stat(stats.steals, "GRABS");
      stat(Math.round(me.kos), "KOS");
      stat(me.assists, "ASSISTS");
      if (stats.bestStreak >= 2) stat(stats.bestStreak, "STREAK");
      stat(me.score, "POINTS");
      // Online: every real player's points, best first, in their team's color.
      if (onl && onl.players.length > 1) {
        const list = el("div", "fc-players", box);
        for (const pl of [...onl.players].sort((x, y) => y.score - x.score)) {
          const r = el("span", "", list);
          r.textContent = `${pl.name} ${pl.score}`;
          r.style.background = pl.mine ? TEAMS[0].color : TEAMS[1].color;
          if (pl.you) r.classList.add("you");
        }
      }
      // The rewards: on a short screen they pack side by side, and scroll under the buttons if they still don't fit.
      const rewards = el("div", "fc-rewards", box);
      // What this match paid, a new best and anything it opened.
      if (award) {
        const earn = el("div", "fc-earn", rewards);
        earn.innerHTML = `<b>+${fmt(award.gained)}</b> POINTS` + (award.record ? ` · NEW BEST ON ${worldById(m.world.id).name.toUpperCase()}!` : "");
        if (award.opened.length) {
          const opened = el("div", "", rewards);
          for (const id of award.opened) el("span", "fc-new", opened).textContent = `NEW: ${unlockName(id).toUpperCase()}`;
          sfx.bank(0, 1);
        }
        // How close the next unlock is, filling from where this match started.
        const next = progress && nextUnlock(progress);
        if (progress && next) {
          const prevAt = [...UNLOCKS].reverse().find((u) => u.at <= progress.points)?.at ?? 0;
          const span = next.at - prevAt;
          const bar = el("div", "fc-next", rewards);
          const ids = [...(next.animals ?? []), ...(next.worlds ?? []), ...(next.modes ?? [])];
          el("small", "", bar).textContent = `NEXT: ${ids.map(unlockName).join(", ").toUpperCase()} · ${fmt(next.at - progress.points)} TO GO`;
          const fill = el("u", "", el("i", "", bar));
          fill.style.width = `${Math.round((Math.max(0, progress.points - award.gained - prevAt) / span) * 100)}%`;
          window.setTimeout(() => (fill.style.width = `${Math.round(((progress.points - prevAt) / span) * 100)}%`), 500);
        }
      }
      // The long game: the animal's mastery, stars won here, and anything new to wear.
      if (award?.mastery) {
        const mx = award.mastery;
        const up = mx.to > mx.from;
        const line = el("div", `fc-mastery${up ? " up" : ""}`, rewards);
        line.textContent = up
          ? `${me.def.name.toUpperCase()} MASTERY LEVEL ${mx.to}${mx.to >= MAX_LEVEL ? " · MAX!" : "!"}`
          : `+${fmt(mx.gained)} ${me.def.name.toUpperCase()} MASTERY · LEVEL ${mx.to}`;
      }
      if (award?.stars) {
        const st = award.stars;
        const what = [st & 1 ? "WIN" : "", st & 2 ? "WIN ON HARD" : ""].filter(Boolean).join(" + ");
        el("div", "fc-mastery up", rewards).textContent = `★ NEW STAR${st & 1 && st & 2 ? "S" : ""} ON ${worldById(m.world.id).name.toUpperCase()}: ${what}`;
      }
      if (award?.gifts?.length) {
        const opened = el("div", "", rewards);
        for (const id of award.gifts) el("span", "fc-new", opened).textContent = `NEW LOOK: ${(cosmetic(id)?.name ?? id).toUpperCase()}`;
      }
      // Today's Flag: the goal, and the bonus and streak when it's cleared.
      if (daily) {
        const line = el("div", `fc-daily${daily.done ? " done" : ""}`, rewards);
        const streak = daily.streak > 1 ? ` · ${daily.streak} DAYS IN A ROW` : "";
        line.textContent = daily.done
          ? daily.bonus
            ? `DAILY DONE! +${fmt(daily.bonus)} BONUS${streak}`
            : `DAILY: DONE TODAY${streak}`
          : `DAILY: ${daily.goal} ${daily.have}/${daily.n}`;
      }
      const btns = el("div", "row2", box);
      const again = navigable(el("div", "go", btns), { press: "down", primary: true });
      again.textContent = onl?.again ?? (daily && !daily.done ? "TRY AGAIN" : "PLAY AGAIN");
      const change = navigable(el("div", "go alt", btns), { press: "down" });
      change.textContent = onl?.change ?? (daily ? "MENU" : "CHANGE SETUP");
      card.addEventListener("pointerdown", (e) => e.stopPropagation());
      again.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        card.remove();
        onAgain();
      });
      change.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        card.remove();
        onChange();
      });
    },
  };
}

/** Numbers on the results card tick up from zero. */
function countUp(node: HTMLElement, to: number): void {
  node.textContent = "0";
  if (to <= 0) return;
  const start = performance.now() + 350;
  const dur = Math.min(900, 300 + to * 40);
  const tick = (now: number) => {
    const k = Math.max(0, Math.min(1, (now - start) / dur));
    node.textContent = String(Math.round(to * (1 - (1 - k) * (1 - k))));
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function isFullscreen(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return !!document.fullscreenElement || nav.standalone === true || matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches;
}

/** Ask the browser for full screen and a landscape lock; false where it can't (iPhone Safari). */
export function requestFullscreen(): boolean {
  const doc = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  const req = doc.requestFullscreen?.bind(doc) ?? doc.webkitRequestFullscreen?.bind(doc);
  if (!req || !(document.fullscreenEnabled ?? true)) return false;
  try {
    const p = req() as unknown as Promise<void> | undefined;
    // DS mode turns freely: upright for two screens, sideways for the wide view.
    if (!settings.dsMode) p?.then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.("landscape")).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

/** A little shake and buzz for a tap on something still locked. */
function nope(n: HTMLElement): void {
  n.classList.remove("shake");
  void n.offsetWidth;
  n.classList.add("shake");
  sfx.fizzle(0, 0.6);
}

/** Writes only a change: a write, even of the same text, has the page lay itself out again. */
/** What the little chip says about patrol trucks: spun out, in a slipstream, and, driving one, who's in yours and how hidden you are. */
function beatWord(m: Match, me: Player): string {
  if (spinning(me)) return `<b>SPUN OUT</b>${Math.ceil(me.spunT)}s`;
  if (me.draftT > 0) return `<b>SLIPSTREAM</b>+${Math.round((COP.draft - 1) * 100)}%`;
  if (!isPatrol(me) || me.pursuit || me.out > 0) return "";
  if (camouflaged(me)) return me.lockTarget >= 0 ? "<b>HIDDEN</b>SCANNING" : "<b>HIDDEN</b>";
  if (me.cruiseOn) {
    const n = streaming(me) ? m.players.filter((o) => o.id !== me.id && o.team === me.team && o.draftT > 0 && inSlipstream(me, o)).length : 0;
    return n ? `<b>FOLLOWING YOU</b>${n}` : "";
  }
  return me.stillT > 0.4 ? `<b>HIDING IN</b>${Math.ceil(COP.still - me.stillT)}` : "";
}

function setText(e: HTMLElement, text: string): void {
  if (e.textContent !== text) e.textContent = text;
}

function el(tag: string, cls: string, parent?: HTMLElement): HTMLElement {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  parent?.appendChild(n);
  return n;
}

/** How well a rider does on land, in water and in the air, as three bars. */
function statBars(a: AnimalDef, tile: HTMLElement): void {
  const bars: Array<[string, number, string]> = [
    ["Land", a.landSpeed / 17, CLASS_COLORS.land],
    ["Swim", a.waterSpeed / 16, CLASS_COLORS.water],
    ["Fly", a.floatTime / 3.2, CLASS_COLORS.air],
  ];
  for (const [label, v, color] of bars) {
    const bar = el("div", "bar", tile);
    el("span", "", bar).textContent = label;
    const fill = el("u", "", el("i", "", bar));
    fill.style.width = `${Math.round(Math.max(0.08, Math.min(1, v)) * 100)}%`;
    fill.style.background = color;
  }
}

/** A rider on the pick screen: its picture on its class's color, its name, and what's left to open it. */
function riderTile(a: AnimalDef, parent: HTMLElement): HTMLElement {
  const tile = el("div", "fc-rider", parent);
  tile.style.setProperty("--c", a.medic ? "#2fbf86" : CLASS_COLORS[a.cls]);
  showPortrait(a.id, el("div", "pic", tile));
  el("b", "", tile).textContent = (a.name.split(" ").pop() ?? a.name).toUpperCase();
  // Lit when the map's own list of best riders names this one (the .best class).
  el("i", "star", tile).textContent = "★";
  tile.setAttribute("aria-label", a.name);
  return tile;
}

function animalTile(a: AnimalDef, parent: HTMLElement): HTMLElement {
  const tile = el("div", "fc-tile", parent);
  const topRow = el("div", "toprow", tile);
  el("b", "", topRow).textContent = a.medic ? `${a.name} · MEDIC` : a.name;
  // Lit when the map's own list of best riders names this one (the .best class).
  el("i", "star", topRow).textContent = "★";
  const cls = el("span", "cls", topRow);
  cls.style.background = a.medic ? "#2fd48c" : CLASS_COLORS[a.cls];
  cls.title = a.medic ? "MEDIC · AIR" : a.cls.toUpperCase();
  statBars(a, tile);
  el("div", "role", tile).textContent = a.medic ? "Medic" : STYLE_NAMES[a.style];
  const perk = el("div", "perk", tile);
  el("strong", "", perk).textContent = `${STYLE_NAMES[a.style]}. `;
  perk.append(a.perk);
  return tile;
}

/**
 * The minimap lies on its side: your homeland on the left, the enemy's on
 * the right, so "forward" on the map matches heading out to raid. On DS
 * mode's bottom screen it stands upright instead, the enemy's land at the top.
 * When `flip` is true (local player is canonical Team 1), the map rotates 180°
 * purely in presentation so your homeland still sits on the left/bottom.
 */
/** A button's background as tinted glass: every solid #rrggbb in it made see-through. */
export function glassBg(bg: string, alpha = 0.48): string {
  return bg.replace(/#([0-9a-f]{6})\b/gi, (_, h: string) => `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${alpha})`);
}

/**
 * On DS mode's bottom screen the map fills the whole screen, so it shows more than the island: this many times the
 * island's width across and its length along (see ds.ts mapSpan). Both 1 for the corner map.
 */
let spanX = 1;
let spanZ = 1;
function mapAt(x: number, z: number, w: number, h: number, upright: boolean, flip = false): [number, number] {
  const sx = flip ? -x : x;
  const sz = flip ? -z : z;
  const u = sx / (2 * WORLD_HALF_X * (upright ? spanX : 1));
  const v = sz / (2 * WORLD_HALF_Z * (upright ? spanZ : 1));
  return upright ? [(0.5 + u) * w, (0.5 + v) * h] : [(0.5 - v) * w, (0.5 + u) * h];
}

/**
 * The corner map's ground: one drawing, or on a map with a tide one for each level of the sea, which the map fades
 * between as the sea moves.
 */
interface MapGround {
  ground: HTMLCanvasElement;
  /** The same with the sea in, on a map with a tide. */
  high: HTMLCanvasElement | null;
}

function drawMapGround(w: number, h: number, upright: boolean, flip = false): MapGround {
  const tide = currentWorld().tide;
  return { ground: drawMapBackground(w, h, upright, flip, tide?.low), high: tide ? drawMapBackground(w, h, upright, flip, tide.high) : null };
}

function drawMapBackground(w: number, h: number, upright: boolean, flip = false, level = 0): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  const P = currentWorld().palette;
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const grass = rgb(P.grassLow);
  const sand = rgb(P.sand);
  const sea = rgb(P.waterShallow);
  const deep = rgb(P.waterDeep);
  const sign = flip ? -1 : 1;
  const kx = upright ? spanX : 1;
  const kz = upright ? spanZ : 1;
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const z = (upright ? py / h - 0.5 : 0.5 - px / w) * 2 * WORLD_HALF_Z * kz * sign;
      const x = (upright ? px / w - 0.5 : py / h - 0.5) * 2 * WORLD_HALF_X * kx * sign;
      const i = (py * w + px) * 4;
      const tide = currentWorld().tide;
      // Over the sea as it stands on this drawing. Grass starts a little over high water, wherever the sea is now.
      const g = groundHeight(x, z) - level;
      let [r, gr, b] = onBridge(x, z) ? [201, 154, 104] : g > (tide ? tide.high + 0.5 - level : 0.9) ? grass : g > 0 ? sand : sea;
      // The open sea round the island on the full screen map darkens with depth, so the coast reads at a glance.
      if (g <= 0 && (kx > 1 || kz > 1)) {
        const k = Math.min(0.7, -g / 6);
        r = Math.round(r + (deep[0] - r) * k);
        gr = Math.round(gr + (deep[1] - gr) * k);
        b = Math.round(b + (deep[2] - b) * k);
      }
      const rd = roadStrength(x, z);
      if (rd > 0.15 && g > 0.2) {
        const k = Math.min(0.65, rd * 0.65);
        r = Math.round(r * (1 - k) + 188 * k);
        gr = Math.round(gr * (1 - k) + 156 * k);
        b = Math.round(b * (1 - k) + 114 * k);
      }
      const land = landOf(z);
      if (land >= 0 && g > 0) {
        // Tint each homeland toward its perspective team color (your homeland always Blue).
        const vis = flip ? ((1 - land) as 0 | 1) : (land as 0 | 1);
        const tint = TEAMS[vis].light;
        r = Math.round(r * 0.75 + parseInt(tint.slice(1, 3), 16) * 0.25);
        gr = Math.round(gr * 0.75 + parseInt(tint.slice(3, 5), 16) * 0.25);
        b = Math.round(b * 0.75 + parseInt(tint.slice(5, 7), 16) * 0.25);
      }
      img.data[i] = r;
      img.data[i + 1] = gr;
      img.data[i + 2] = b;
      img.data[i + 3] = 200;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * DS mode's map snapshot on the pick screen: a top-down picture of any world on any team size, drawn sideways (your
 * homeland on the left, the rivals' on the right) with its real ground, water or lava, hills and bases. The terrain
 * is switched to that world just long enough to draw it, then put back, so the match behind the menu is untouched.
 */
const previews = new Map<string, HTMLCanvasElement>();
function drawMapPreview(worldId: string, size: number, w: number, h: number, mode = "capture"): HTMLCanvasElement {
  const key = `${worldId}:${mode}:${size}:${w}x${h}`;
  const kept = previews.get(key);
  if (kept) return kept;
  const was = { world: currentWorld(), map: currentMap() };
  const def = worldById(worldId);
  setWorld(def);
  setMap(presetFor(mode, size));
  try {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(w, h);
    const P = def.palette;
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k);
    const [low, high, sand, shallow, deep, rock] = [P.grassLow, P.grassHigh, P.sand, P.waterShallow, P.waterDeep, P.rock].map(rgb);
    const plank = [201, 154, 104];
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const z = (0.5 - px / w) * 2 * WORLD_HALF_Z;
        const x = (py / h - 0.5) * 2 * WORLD_HALF_X;
        const g = groundHeight(x, z);
        let c3: number[];
        if (onBridge(x, z)) c3 = plank;
        else if (g <= 0) c3 = mix(shallow, deep, Math.min(1, -g / 5));
        else if (g <= 0.9) c3 = sand;
        else c3 = g > 9 ? mix(high, rock, Math.min(1, (g - 9) / 6)) : mix(low, high, Math.min(1, (g - 0.9) / 8));
        // Light from the top left, so hills and dunes stand out.
        if (g > 0) {
          const slope = groundHeight(x - 1.5, z + 1.5) - g;
          const k = 1 + Math.max(-0.22, Math.min(0.22, slope * 0.12));
          c3 = c3.map((v) => v * k);
        }
        const i = (py * w + px) * 4;
        img.data[i] = c3[0];
        img.data[i + 1] = c3[1];
        img.data[i + 2] = c3[2];
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // Each team's bases, in its color: yours on the left.
    const s = Math.max(1, h / 70);
    const at = (bx: number, bz: number): [number, number] => [(0.5 - bz / (2 * WORLD_HALF_Z)) * w, (0.5 + bx / (2 * WORLD_HALF_X)) * h];
    // Horde (v1.1) defends a base in the middle of the island and has no outposts.
    const pins = (mode === "horde" ? [[0, 0, 0], [0, -BASE_Z, 1]] : [[0, BASE_Z, 0], [0, -BASE_Z, 1], ...outposts()]) as Array<[number, number, 0 | 1]>;
    for (const [bx, bz, team] of pins) {
      const [qx, qy] = at(bx, bz);
      ctx.beginPath();
      ctx.arc(qx, qy, 3.2 * s, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,.75)";
      ctx.fill();
      mapPin(ctx, qx, qy, TEAMS[team].color, s);
    }
    previews.set(key, c);
    return c;
  } finally {
    setWorld(was.world);
    setMap(was.map);
  }
}

/** The islands on the map cards, painted so far or being painted. */
const models = new Map<string, { canvas: HTMLCanvasElement | null; run: Generator<void, Diorama>; def: WorldDef }>();
/**
 * Go on painting an island for the map cards, a tilted model of it (see diorama.ts) with each base pinned in its color,
 * for about `ms`. Returns it once it's done. The terrain is on that world only while this runs.
 */
function paintMapModel(worldId: string, size: number, mode: string, ms = Infinity, w = MAP_PIC_W): HTMLCanvasElement | null {
  const key = `${worldId}:${mode}:${size}:${w}`;
  let job = models.get(key);
  if (!job) {
    const def = worldById(worldId);
    models.set(key, (job = { canvas: null, run: paintDiorama(def, w, Math.round(w * 0.535)), def }));
  }
  if (job.canvas) return job.canvas;
  const was = { world: currentWorld(), map: currentMap() };
  const until = performance.now() + ms;
  setWorld(job.def);
  setMap(presetFor(mode, size));
  try {
    do {
      const step = job.run.next();
      if (!step.done) continue;
      const { canvas, at } = step.value;
      const ctx = canvas.getContext("2d")!;
      const pins = (mode === "horde" ? [[0, 0, 0], [0, -BASE_Z, 1]] : [[0, BASE_Z, 0], [0, -BASE_Z, 1], ...outposts()]) as Array<[number, number, 0 | 1]>;
      for (const [bx, bz, team] of pins) mapPin(ctx, ...at(bx, bz), TEAMS[team].color, w / (pins.length > 2 ? 150 : 115));
      return (job.canvas = canvas);
    } while (performance.now() < until);
    return null;
  } finally {
    setWorld(was.world);
    setMap(was.map);
  }
}

/** Paint the loading screen's picture of an island for about `ms`; true once it's ready. */
export function warmLoadPic(worldId: string, size: number, mode: string, ms = Infinity): boolean {
  return !!paintMapModel(worldId, size, mode, ms, LOAD_PIC_W);
}

/** An island's model for the loading screen: the big one if it's ready, else a map card's. Never painted on the spot. */
export function mapModel(worldId: string, mode: string): HTMLCanvasElement | null {
  const ready = [...models].filter(([k, j]) => j.canvas && k.startsWith(`${worldId}:${mode}:`)).map(([, j]) => j.canvas!);
  return ready.sort((a, b) => b.width - a.width)[0] ?? null;
}

/** A little flag pin whose point sits on (x, y). */
function mapPin(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, s: number): void {
  const r = 3.6 * s;
  const cy = y - 6.5 * s;
  ctx.beginPath();
  ctx.arc(x, cy, r, Math.PI * 0.8, Math.PI * 2.2);
  ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.2 * s;
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(x - 1.4 * s, cy - 2.2 * s, 0.8 * s, 4.4 * s);
  ctx.beginPath();
  ctx.moveTo(x - 0.6 * s, cy - 2.2 * s);
  ctx.lineTo(x + 2.2 * s, cy - 1.2 * s);
  ctx.lineTo(x - 0.6 * s, cy);
  ctx.fill();
}

function drawMap(
  ctx: CanvasRenderingContext2D,
  bg: MapGround,
  m: Match,
  w: number,
  h: number,
  upright: boolean,
  name: string,
  zoom = 1,
  deathMarks: readonly DeathMark[] = [],
  pings: readonly MapPing[] = [],
  goal: Goal | null = null,
): void {
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  const s = (Math.max(w, h) / MAP_W) * (upright ? 0.75 : 1);
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, (upright ? 12 : 14) * s);
  ctx.clip();

  // Tactical map zoom (1x full map, 1.5x to 5x magnified around local player, clamped inside map bounds).
  const myId = m.localPlayerId;
  const me = m.players[myId] ?? m.players[0];
  const myTeam: 0 | 1 = me?.team ?? 0;
  const visTeam = (t: 0 | 1): 0 | 1 => (t === myTeam ? 0 : 1);
  const flip = myTeam === 1;
  const zScale = Math.max(1, zoom);
  let ox = 0;
  let oy = 0;
  if (zScale > 1 && me) {
    const [mx, my] = mapAt(me.x, me.z, w, h, upright, flip);
    ox = Math.max(w - w * zScale, Math.min(0, w * 0.5 - mx * zScale));
    oy = Math.max(h - h * zScale, Math.min(0, h * 0.5 - my * zScale));
  }
  const tide = m.field.tide;
  const inShare = bg.high && tide ? (m.field.level - tide.low) / (tide.high - tide.low) : 0;
  if (inShare <= 0 || !bg.high) ctx.drawImage(bg.ground, ox, oy, w * zScale, h * zScale);
  else if (inShare >= 1) ctx.drawImage(bg.high, ox, oy, w * zScale, h * zScale);
  else {
    // The two add up to one drawing, as see-through as either.
    ctx.globalAlpha = 1 - inShare;
    ctx.drawImage(bg.ground, ox, oy, w * zScale, h * zScale);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = inShare;
    ctx.drawImage(bg.high, ox, oy, w * zScale, h * zScale);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }
  const at = (x: number, z: number): [number, number] => {
    const [px, py] = mapAt(x, z, w, h, upright, flip);
    return [px * zScale + ox, py * zScale + oy];
  };

  for (const st of m.stations) {
    if (st.cd > 0) continue;
    const [x, y] = at(st.x, st.z);
    ctx.fillStyle = "#ff6b9a";
    ctx.fillRect(x - 2 * s, y - 2 * s, 4 * s, 4 * s);
  }
  // Respawn flags as small crosses in their perspective team color.
  for (const f of m.respawns) {
    const [x, y] = at(f.x, f.z);
    ctx.fillStyle = TEAMS[visTeam(f.team)].color;
    ctx.fillRect(x - 3 * s, y - 1 * s, 6 * s, 2 * s);
    ctx.fillRect(x - 1 * s, y - 3 * s, 2 * s, 6 * s);
  }
  // Axolotl Healing Flags as mint green circles + white cross.
  for (const hf of m.healFlags) {
    const [x, y] = at(hf.x, hf.z);
    const rad = Math.max(4 * s, hf.radius * (upright ? h / (2 * WORLD_HALF_Z * spanZ) : Math.max(w, h) / (2 * WORLD_HALF_Z)) * zScale);
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(62, 224, 156, 0.22)";
    ctx.fill();
    ctx.strokeStyle = "#3ee09c";
    ctx.lineWidth = 1.2 * s;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - 2.6 * s, y - 0.9 * s, 5.2 * s, 1.8 * s);
    ctx.fillRect(x - 0.9 * s, y - 2.6 * s, 1.8 * s, 5.2 * s);
  }
  // Mini rocket towers as small triangles.
  for (const tw of m.towers) {
    const [tx, ty] = at(tw.x, tw.z);
    ctx.beginPath();
    ctx.moveTo(tx, ty - 3.6 * s);
    ctx.lineTo(tx - 3.2 * s, ty + 2.6 * s);
    ctx.lineTo(tx + 3.2 * s, ty + 2.6 * s);
    ctx.closePath();
    ctx.fillStyle = TEAMS[visTeam(tw.team)].color;
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1 * s;
    ctx.stroke();
  }
  for (const b of m.bases) {
    const r = b.main ? 5 : 3.5;
    const [bx, by] = at(b.x, b.z);
    const vt = visTeam(b.team);
    ctx.fillStyle = TEAMS[vt].color;
    ctx.fillRect(bx - r * s, by - r * s, 2 * r * s, 2 * r * s);
    const held = m.flagsPerTeam === 1 ? 0 : m.flags.filter((f) => f.base === b.id && f.state === "home").length;
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < held; i++) ctx.fillRect(bx - 6 * s + (i % 5) * 2.6 * s, by + (vt === 0 ? 7 : -9) * s - Math.floor(i / 5) * 2.6 * s, 2 * s, 2 * s);
  }
  // Conquest Control capture points (capture zone ring, live progress arc, and spawn selection halo).
  const pxPerMeter = ((upright ? w : h) / (2 * WORLD_HALF_X * (upright ? spanX : 1))) * zScale;
  for (let i = 0; i < m.controlFlags.length; i++) {
    const cf = m.controlFlags[i];
    const [cx, cy] = at(cf.x, cf.z);
    const zoneR = Math.max(8 * s, (cf.capRadius || 16) * pxPerMeter);
    const vOwner = cf.owner === -1 ? -1 : visTeam(cf.owner);
    const relProg = flip ? -cf.progress : cf.progress;
    // Subtle capture zone footprint ring
    ctx.beginPath();
    ctx.arc(cx, cy, zoneR, 0, Math.PI * 2);
    ctx.fillStyle = vOwner === 0 ? "rgba(70,180,232,.14)" : vOwner === 1 ? "rgba(232,69,91,.14)" : "rgba(255,209,102,.14)";
    ctx.fill();
    ctx.strokeStyle = cf.contested ? "#ffd166" : "rgba(255,255,255,.55)";
    ctx.lineWidth = (cf.contested ? 1.8 : 1.0) * s;
    ctx.stroke();

    // Live capture progress arc
    const mag = Math.min(1, Math.abs(relProg));
    if (mag > 0.02) {
      ctx.beginPath();
      ctx.arc(cx, cy, 7.2 * s, -Math.PI / 2, -Math.PI / 2 + mag * Math.PI * 2);
      ctx.strokeStyle = relProg >= 0 ? TEAMS[0].color : TEAMS[1].color;
      ctx.lineWidth = 2.0 * s;
      ctx.stroke();
    }

    // Highlight owned flags & selected spawn flag when local player is downed
    if (me && me.out > 0 && cf.owner === me.team) {
      const selected = me.spawnTarget === cf.id;
      ctx.beginPath();
      ctx.arc(cx, cy, (selected ? 10.5 : 9.0) * s, 0, Math.PI * 2);
      ctx.strokeStyle = selected ? "#ffd166" : "rgba(255,255,255,.85)";
      ctx.lineWidth = (selected ? 2.4 : 1.4) * s;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, 5.4 * s, 0, Math.PI * 2);
    ctx.fillStyle = vOwner === -1 ? "#ffd166" : TEAMS[vOwner].color;
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6 * s;
    ctx.stroke();
    ctx.fillStyle = vOwner === -1 ? "#2b2340" : "#ffffff";
    ctx.font = `900 ${7.5 * s}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(i + 1), cx, cy + 0.5 * s);
  }

  // Mid-Match Hot-Zone Drop / 2x Conquest Hot-Zone pulsing golden beacon on minimap.
  if (m.hotZone && (m.hotZone.active || m.hotZone.warnT > 0)) {
    const [hx, hy] = at(m.hotZone.x, m.hotZone.z);
    const pulse = (performance.now() % 1100) / 1100;
    ctx.beginPath();
    ctx.arc(hx, hy, (7 + pulse * 10) * s, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 209, 102, ${(1 - pulse) * 0.92})`;
    ctx.lineWidth = 2.1 * s;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(hx, hy - 5.2 * s);
    ctx.lineTo(hx + 5.2 * s, hy);
    ctx.lineTo(hx, hy + 5.2 * s);
    ctx.lineTo(hx - 5.2 * s, hy);
    ctx.closePath();
    ctx.fillStyle = m.hotZone.active ? "#ffd166" : "rgba(255,209,102,.6)";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.4 * s;
    ctx.stroke();
  }

  // Cow-Piloted Stryker Juggernaut Boss icon & deployed scan range on minimap.
  if (m.stryker && m.stryker.active) {
    const st = m.stryker;
    const [sx, sy] = at(st.x, st.z);
    const col = TEAMS[visTeam(st.team)].color;
    if (st.phase === "scanning" || st.phase === "firing" || st.phase === "deploying") {
      const scanR = Math.max(10 * s, tune.strykerSightRange * pxPerMeter);
      ctx.beginPath();
      ctx.arc(sx, sy, scanR, 0, Math.PI * 2);
      ctx.strokeStyle = st.phase === "firing" ? "rgba(239,68,68,.55)" : "rgba(245,158,11,.42)";
      ctx.lineWidth = 1.3 * s;
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(sx, sy);
    ctx.fillStyle = col;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.8 * s;
    // Armored hexagonal boss hull badge
    ctx.beginPath();
    ctx.moveTo(0, -6.5 * s);
    ctx.lineTo(5.6 * s, -3.2 * s);
    ctx.lineTo(5.6 * s, 3.2 * s);
    ctx.lineTo(0, 6.5 * s);
    ctx.lineTo(-5.6 * s, 3.2 * s);
    ctx.lineTo(-5.6 * s, -3.2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${6.5 * s}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("★", 0, 0.5 * s);
    ctx.restore();
  }

  // Teammates are round blue dots with a white rim; enemies are bigger red
  // diamonds with a dark rim, drawn over them so a crowd never hides one. The
  // shape tells them apart as much as the color does.
  const dot = m.players.length > 80 ? 1.35 : m.players.length > 40 ? 1.6 : m.players.length > 20 ? 2.2 : 3;
  const foeDot = dot * 1.45;
  const now = performance.now();
  const threatPulse = (now % 900) / 900;
  ctx.beginPath();
  for (const p of m.players) {
    if (p.id === myId || p.team !== myTeam || p.out > 0) continue;
    const [px, py] = at(p.x, p.z);
    const r = dot * s;
    ctx.moveTo(px + r, py);
    ctx.arc(px, py, r, 0, Math.PI * 2);
  }
  ctx.fillStyle = TEAMS[0].color;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.9)";
  ctx.lineWidth = Math.max(0.6, dot * 0.35) * s;
  ctx.stroke();
  // Shark Carriers' ships, under way or lying at anchor: a hull in its team's color, the way it points. Yours, while
  // you're off flying, has your gold round it.
  for (const p of m.players) {
    if (p.out > 0 || !isCarrier(p) || (p.id === myId && p.craft === 0)) continue;
    const ship = shipAt(p);
    const [x0, y0] = at(ship.x, ship.z);
    const [x1, y1] = at(ship.x + Math.sin(ship.h) * 5, ship.z + Math.cos(ship.h) * 5);
    const far = Math.hypot(x1 - x0, y1 - y0) || 1;
    const half = Math.max(4.4 * s, Math.min(far * 1.1, 11 * s));
    const [ux, uy] = [(x1 - x0) / far, (y1 - y0) / far];
    const wide = half * 0.42;
    const spot = (along: number, side: number): [number, number] => [x0 + ux * along - uy * side, y0 + uy * along + ux * side];
    ctx.beginPath();
    ctx.moveTo(...spot(half * 1.15, 0));
    ctx.lineTo(...spot(half * 0.35, wide));
    ctx.lineTo(...spot(-half, wide));
    ctx.lineTo(...spot(-half, -wide));
    ctx.lineTo(...spot(half * 0.35, -wide));
    ctx.closePath();
    ctx.fillStyle = TEAMS[p.team === myTeam ? 0 : 1].color;
    ctx.fill();
    ctx.strokeStyle = p.id === myId ? ME_GLOW : p.team === myTeam ? "#ffffff" : "#2b2340";
    ctx.lineWidth = (p.id === myId ? 1.8 : 1) * s;
    ctx.stroke();
  }
  // Downed teammates in Conquest show as green revive crosses.
  ctx.fillStyle = "#3cbf7a";
  for (const p of m.players) {
    if (p.out <= 0 || !p.downed || p.team !== myTeam || p.id === myId) continue;
    const [dx, dy] = at(p.x, p.z);
    ctx.fillRect(dx - 3.2 * s, dy - 1.1 * s, 6.4 * s, 2.2 * s);
    ctx.fillRect(dx - 1.1 * s, dy - 3.2 * s, 2.2 * s, 6.4 * s);
  }
  // Enemies, and which of them are close enough to you to be a threat.
  const threatR = 34;
  const near: Array<{ x: number; y: number; d: number; r: number }> = [];
  const off: Array<{ x: number; y: number; d: number; lit: boolean }> = [];
  // (Whoever a patrol truck on your team has scanned is lit up, and points the way from the map's edge however far off.)
  const marked: Array<{ x: number; y: number; left: number }> = [];
  ctx.beginPath();
  for (const p of m.players) {
    // (A cloaked rival isn't on it, nor anyone in its talons.)
    if (p.team === myTeam || p.out > 0 || cloaked(p) || underCloak(m, p)) continue;
    const [px, py] = at(p.x, p.z);
    const d = me ? Math.hypot(p.x - me.x, p.z - me.z) : Infinity;
    if (px < -2 || py < -2 || px > w + 2 || py > h + 2) {
      // Off the zoomed map: a pip at the edge for the nearest few.
      if (d < threatR * 2.2 || p.markT > 0) off.push({ x: px, y: py, d, lit: p.markT > 0 });
      continue;
    }
    const thief = p.carrying >= 0;
    const lit = p.markT > 0;
    const r = (thief || lit ? Math.max(foeDot, 4.2) : foeDot) * s;
    if (lit) marked.push({ x: px, y: py, left: p.markT });
    ctx.moveTo(px, py - r);
    ctx.lineTo(px + r, py);
    ctx.lineTo(px, py + r);
    ctx.lineTo(px - r, py);
    ctx.closePath();
    if (me && me.out <= 0 && d < threatR) near.push({ x: px, y: py, d, r });
  }
  ctx.fillStyle = TEAMS[1].color;
  ctx.fill();
  ctx.strokeStyle = "#2b2340";
  ctx.lineWidth = Math.max(0.7, dot * 0.4) * s;
  ctx.stroke();
  // Enemy flag carriers wear a white ring.
  for (const p of m.players) {
    if (p.team === myTeam || p.out > 0 || p.carrying < 0) continue;
    const [px, py] = at(p.x, p.z);
    ctx.beginPath();
    ctx.arc(px, py, (Math.max(foeDot, 4.2) + 1.6) * s, 0, Math.PI * 2);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6 * s;
    ctx.stroke();
  }
  // Scanned rivals: a red glow round them, and a ring that runs out with the mark.
  for (const n of marked) {
    const r = (Math.max(foeDot, 4.2) + 3.2) * s;
    ctx.beginPath();
    ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,30,56,.34)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(n.x, n.y, r, -Math.PI / 2, -Math.PI / 2 + Math.min(1, n.left / COP.mark) * Math.PI * 2);
    ctx.strokeStyle = "#ff1e38";
    ctx.lineWidth = 2 * s;
    ctx.stroke();
  }
  // Enemies near you pulse a red ring, nearest first, so you see what's on you.
  near.sort((a, b) => a.d - b.d);
  ctx.strokeStyle = "#ff2a3d";
  ctx.lineWidth = 1.4 * s;
  ctx.globalAlpha = 0.95 * (1 - threatPulse);
  ctx.beginPath();
  for (let i = 0; i < Math.min(near.length, 8); i++) {
    const n = near[i];
    const r = (foeDot + 2 + threatPulse * 5) * s;
    ctx.moveTo(n.x + r, n.y);
    ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (off.length && me && me.out <= 0) {
    off.sort((a, b) => Number(b.lit) - Number(a.lit) || a.d - b.d);
    const [mx, my] = at(me.x, me.z);
    const pad = 5 * s;
    for (let i = 0; i < Math.min(off.length, 6); i++) {
      const o = off[i];
      const ang = Math.atan2(o.y - my, o.x - mx);
      const ex = Math.min(w - pad, Math.max(pad, o.x));
      const ey = Math.min(h - pad, Math.max(pad, o.y));
      const len = (o.lit ? 6 : 4.2) * s;
      ctx.beginPath();
      ctx.moveTo(ex + Math.cos(ang) * len, ey + Math.sin(ang) * len);
      ctx.lineTo(ex + Math.cos(ang + 2.4) * len, ey + Math.sin(ang + 2.4) * len);
      ctx.lineTo(ex + Math.cos(ang - 2.4) * len, ey + Math.sin(ang - 2.4) * len);
      ctx.closePath();
      ctx.fillStyle = o.lit ? "#ff1e38" : TEAMS[1].color;
      ctx.fill();
      ctx.strokeStyle = o.lit ? "#ffffff" : "#2b2340";
      ctx.lineWidth = 1 * s;
      ctx.stroke();
    }
  }
  // Red X markers for local player's recent death spots (visible for 5 seconds after respawn).
  for (const dm of deathMarks) {
    if (m.time > dm.expiresAt) continue;
    const [dx, dy] = at(dm.x, dm.z);
    const arm = 4.4 * s;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3.4 * s;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(dx - arm, dy - arm);
    ctx.lineTo(dx + arm, dy + arm);
    ctx.moveTo(dx + arm, dy - arm);
    ctx.lineTo(dx - arm, dy + arm);
    ctx.stroke();
    ctx.strokeStyle = "#e82c42";
    ctx.lineWidth = 1.9 * s;
    ctx.stroke();
  }
  for (const f of m.flags) {
    if (f.state === "home" && m.flagsPerTeam !== 1) continue;
    const c = f.state === "carried" ? m.players[f.carrier] : f;
    const [fx, fy] = at(c.x, c.z);
    mapPin(ctx, fx, fy, TEAMS[visTeam(f.owner)].color, s * (f.state === "home" ? 0.9 : 1.1));
  }
  // Your goal (the same one the marker on screen points to): a ring that
  // breathes, held at the map's edge when the zoomed map doesn't reach it.
  if (goal && me && me.out <= 0) {
    let [gx, gy] = at(goal.x, goal.z);
    const edge = 7 * s;
    gx = Math.min(w - edge, Math.max(edge, gx));
    gy = Math.min(h - edge, Math.max(edge, gy));
    const breathe = 0.5 + 0.5 * Math.sin(performance.now() / 260);
    const rad = (5.5 + breathe * 2) * s;
    ctx.beginPath();
    ctx.arc(gx, gy, rad, 0, Math.PI * 2);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4 * s;
    ctx.stroke();
    ctx.strokeStyle = goal.color;
    ctx.lineWidth = 2.2 * s;
    ctx.stroke();
  }
  // Expanding tactical ping rings from battlefield comms callouts.
  if (pings.length) {
    for (const pg of pings) {
      const age = (now - pg.at) / 2500;
      if (age < 0 || age > 1) continue;
      const [px, py] = at(pg.x, pg.z);
      const pulse = (age * 2) % 1;
      const rad = (4 + pulse * 14) * s;
      ctx.save();
      ctx.globalAlpha = (1 - pulse) * (1 - age * 0.45) * 0.9;
      ctx.strokeStyle = pg.color;
      ctx.lineWidth = 2.1 * s;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
  if (me && me.out <= 0) {
    // Upright, the bottom of the map is under the thumb buttons: near it, your name goes over your mark.
    drawMe(ctx, at, me, w, upright ? h - 92 * Math.min(2, window.devicePixelRatio || 1) : h, s, name);
    // The enemies closest to you again, over your marker and name, so none hides under them.
    if (near.length) {
      ctx.beginPath();
      for (let i = 0; i < Math.min(near.length, 8); i++) {
        const { x, y, r } = near[i];
        ctx.moveTo(x, y - r);
        ctx.lineTo(x + r, y);
        ctx.lineTo(x, y + r);
        ctx.lineTo(x - r, y);
        ctx.closePath();
      }
      ctx.fillStyle = TEAMS[1].color;
      ctx.fill();
      ctx.strokeStyle = "#2b2340";
      ctx.lineWidth = Math.max(0.7, dot * 0.4) * s;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Your marker, so you find yourself in a crowd of team dots: a gold view cone the way you face, a dark halo, a gold
 * ring that pulses out, a bigger gold dot (blue at its heart) with a white edge, a gold arrow the way you face, and your
 * name in a pill under it (over it when it would go below `floor`, and kept inside the map).
 */
function drawMe(
  ctx: CanvasRenderingContext2D,
  at: (x: number, z: number) => [number, number],
  me: Match["players"][number],
  w: number,
  floor: number,
  s: number,
  name: string,
): void {
  const [x, y] = at(me.x, me.z);
  const r = 5 * s;
  // A soft gold cone the way you face, like a flashlight, under everything else.
  const [cx, cy] = at(me.x + Math.sin(me.heading), me.z + Math.cos(me.heading));
  const facing = Math.atan2(cy - y, cx - x);
  const reach = 26 * s;
  const cone = ctx.createRadialGradient(x, y, r, x, y, reach);
  cone.addColorStop(0, "rgba(255,209,102,.55)");
  cone.addColorStop(1, "rgba(255,209,102,0)");
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, reach, facing - 0.55, facing + 0.55);
  ctx.closePath();
  ctx.fillStyle = cone;
  ctx.fill();
  // A dark halo behind the marker so it stands out on any ground.
  ctx.beginPath();
  ctx.arc(x, y, r + 3.2 * s, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(43,35,64,.55)";
  ctx.fill();
  // Pulse: a ring grows and fades every 1.2 s.
  const t = (performance.now() % 1200) / 1200;
  ctx.beginPath();
  ctx.arc(x, y, r + (2 + 9 * t) * s, 0, Math.PI * 2);
  ctx.strokeStyle = ME_GLOW;
  ctx.globalAlpha = 0.9 * (1 - t);
  ctx.lineWidth = 2.2 * s;
  ctx.stroke();
  ctx.globalAlpha = 1;
  // Facing arrow, worked out on the map so it is right on its side and upright.
  const [ax, ay] = at(me.x + Math.sin(me.heading), me.z + Math.cos(me.heading));
  const len = Math.hypot(ax - x, ay - y) || 1;
  const dx = (ax - x) / len;
  const dy = (ay - y) / len;
  const tip = r + 5.5 * s;
  const back = r + 0.5 * s;
  const wide = 3.6 * s;
  ctx.beginPath();
  ctx.moveTo(x + dx * tip, y + dy * tip);
  ctx.lineTo(x + dx * back - dy * wide, y + dy * back + dx * wide);
  ctx.lineTo(x + dx * back + dy * wide, y + dy * back - dx * wide);
  ctx.closePath();
  ctx.fillStyle = ME_GLOW;
  ctx.fill();
  ctx.strokeStyle = "#2b2340";
  ctx.lineWidth = 1 * s;
  ctx.stroke();
  // The dot: gold, unlike any teammate's or enemy's, with your team's blue at its heart.
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = ME_GLOW;
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.8 * s;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.48, 0, Math.PI * 2);
  ctx.fillStyle = TEAMS[0].color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r + 1.6 * s, 0, Math.PI * 2);
  ctx.strokeStyle = ME_GLOW;
  ctx.lineWidth = 1.4 * s;
  ctx.stroke();
  // Name pill, its text shrunk to fit a long name inside the map.
  const face = (px: number) => `800 ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  let font = 8.5 * s;
  ctx.font = face(font);
  let tw = ctx.measureText(name).width;
  const room = w * 0.85 - 7 * s;
  if (tw > room) {
    font *= room / tw;
    ctx.font = face(font);
    tw = ctx.measureText(name).width;
  }
  const pw = tw + 7 * s;
  const ph = font + 5 * s;
  const gap = r + 4 * s;
  const below = y + gap + ph <= floor - 2 * s;
  const px = Math.max(2 * s, Math.min(w - 2 * s - pw, x - pw / 2));
  const py = below ? y + gap : y - gap - ph;
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, ph / 2);
  ctx.fillStyle = "rgba(43,35,64,.88)";
  ctx.fill();
  ctx.strokeStyle = ME_GLOW;
  ctx.lineWidth = 1.2 * s;
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(name, px + 3.5 * s, py + ph / 2 + 0.5 * s);
}

function buildTunePanel(parent: HTMLElement): HTMLElement {
  const panel = el("div", "fc-tune", parent);
  const knobs: Array<[keyof typeof tune, number, number, number]> = [
    ["accel", 8, 60, 1],
    ["gravity", 12, 40, 1],
    ["throwSpeed", 8, 36, 1],
    ["throwLift", 0, 14, 0.5],
    ["throwCooldown", 0.2, 1.5, 0.05],
    ["skidFriction", 0, 2, 0.05],
    ["stunTime", 0.3, 2.5, 0.1],
    ["popLift", 2, 18, 0.5],
    ["popPush", 0, 20, 0.5],
  ];
  for (const [key, min, max, stepv] of knobs) {
    const row = el("label", "", panel);
    const name = el("span", "", row);
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(stepv);
    input.value = String(tune[key]);
    const sync = () => (name.textContent = `${key} ${tune[key]}`);
    input.addEventListener("input", () => {
      tune[key] = Number(input.value);
      sync();
    });
    input.addEventListener("pointerdown", (e) => e.stopPropagation());
    sync();
    row.appendChild(input);
  }
  return panel;
}
