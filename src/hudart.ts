/**
 * The in-match buttons' pictures: small inked drawings, so a thumb finds a button by its shape and color and the words
 * only confirm it. Each is drawn on a 64 by 64 square and used as a CSS image.
 */
const INK = "#2b2340";

/** Wrap a drawing's shapes with the shared ink outline. */
const art = (body: string): string =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`,
  )}")`;

const ROCKET = `<path d="M20 44 8 56" stroke="#ffb347" stroke-width="9"/><path d="M20 44 11 53" stroke="#fff3c4" stroke-width="4"/><path d="M18 30 8 34l8 6M34 46l-4 10-6-8" fill="#ffd166"/><path d="M16 40C16 22 34 8 56 8c0 22-14 40-32 40z" fill="#fffaf0"/><circle cx="40" cy="24" r="6" fill="#46b4e8"/>`;
const SHIELD = `<path d="M32 6 54 14v16c0 14-9 23-22 28C19 53 10 44 10 30V14z" fill="#fffaf0"/><path d="M32 14v36c-9-4-14-11-14-20V19z" fill="#8fd3ff" stroke="none"/>`;
const BOLT = `<path d="M38 4 12 36h16l-6 24 30-34H35z" fill="#ffe066"/>`;

const ART = {
  jump: art(`<path d="M32 5 56 30H43v14H21V30H8z" fill="#fffaf0"/><path d="M19 51h26M24 59h16" stroke="#fffaf0" stroke-width="5"/>`),
  up: art(`<path d="M32 8 56 36H42v20H22V36H8z" fill="#fffaf0"/>`),
  down: art(`<path d="M32 56 8 28h14V8h20v20h14z" fill="#fffaf0"/>`),
  cracker: art(`<path d="M42 18c2-9 9-11 14-7" /><path d="m24 14 24 14-18 30L6 44z" fill="#ff5b7b"/><path d="m18 24 24 14M12 34l24 14" stroke="#ffe066" stroke-width="5"/><path d="m56 3 2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ffe066" stroke-width="2.5"/>`),
  triple: art(`<path d="M32 16V6M14 20 9 11M50 20l5-9"/><path d="m8 22 12-4 10 32-12 4z" fill="#46b4e8"/><path d="m56 22-12-4-10 32 12 4z" fill="#3cbf7a"/><path d="M25 16h14v42H25z" fill="#ff5b7b"/><path d="M25 28h14M25 42h14" stroke="#ffe066"/>`),
  shotgun: art(`<path d="M10 22 26 15l14 32-16 7z" fill="#ff4b55"/><path d="m24 54 16-7 4 9-16 6z" fill="#ffd166"/><path d="M10 22 26 15" /><g fill="#fffaf0" stroke-width="3"><circle cx="12" cy="9" r="4.5"/><circle cx="26" cy="6" r="4.5"/></g><path d="M38 12h16v33H38z" fill="#ff4b55"/><path d="M36 45h20v11H36z" fill="#ffd166"/><path d="M43 18v20" stroke="#ffb0b5" stroke-width="4"/>`),
  bullets: art(`<g fill="#ffd166"><path d="M6 32c0-10 4-17 7-20 3 3 7 10 7 20v20H6zM25 26c0-10 4-17 7-20 3 3 7 10 7 20v26H25zM44 32c0-10 4-17 7-20 3 3 7 10 7 20v20H44z"/></g><path d="M6 42h14M25 42h14M44 42h14"/>`),
  pistols: art(`<path d="M34 20 58 8l4 9-20 11 5 16-10 4-8-20z" fill="#ff86bd"/><path d="M30 24 6 12l-4 9 20 11-5 16 10 4 8-20z" fill="#d8ff5a"/><path d="m44 20 12-6M20 24 8 18" stroke="#fffaf0" stroke-width="3"/><path d="m8 10 2-6 4 5M56 6l-2-5-4 6" fill="${INK}" stroke-width="2"/>`),
  roar: art(`<path d="m32 3 7 6 9-2 3 9 9 4-3 9 4 8-8 5-1 9-10 1-6 7-9-5-9 3-5-8-9-3 1-9-5-7 6-6 1-10 9 1z" fill="#a8481a"/><path d="M15 26c0-9 8-13 17-13s17 4 17 13-4 24-17 24-17-15-17-24z" fill="#ffd166"/><path d="M22 34h20c0 9-4 14-10 14s-10-5-10-14z" fill="#e8344a"/><path d="m24 35 4 5 2-5M40 35l-4 5-2-5" fill="#fff" stroke-width="2"/><path d="m21 21 7 4M43 21l-7 4"/><path d="M28 28h8l-4 4z" fill="${INK}" stroke-width="2"/>`),
  gift: art(`<path d="M32 18C24 2 10 8 18 18M32 18C40 2 54 8 46 18"/><path d="M11 30h42v28H11z" fill="#fffaf0"/><path d="M6 18h52v13H6z" fill="#fffaf0"/><path d="M26 18h12v40H26z" fill="#ff6b9a"/>`),
  star: art(`<path d="m32 4 8 18 20 2-15 13 4 20-17-10-17 10 4-20L4 24l20-2z" fill="#ffe066"/><path d="M26 28v5M38 28v5"/>`),
  shield: art(SHIELD),
  rocket: art(ROCKET),
  bolt: art(BOLT),
  blast: art(`<path d="m32 3 6 14 14-7-5 15 14 6-14 7 6 15-15-6-6 14-6-14-15 6 6-15L3 31l14-6-6-15 15 7z" fill="#ffb347"/><circle cx="32" cy="32" r="9" fill="#fff3c4"/>`),
  turbo: art(`<path d="M8 10 30 32 8 54V38l6-6-6-6zM32 10l24 22-24 22V38l6-6-6-6z" fill="#ffe066"/>`),
  tower: art(`<path d="M18 30h28l5 28H13z" fill="#cdd6f4"/><path d="M12 14h9v6h6v-6h10v6h6v-6h9v18H12z" fill="#fffaf0"/><path d="M27 58V46a5 5 0 0 1 10 0v12z" fill="${INK}"/>`),
  dive: art(`<path d="M32 40 14 22h11V5h14v17h11z" fill="#fffaf0"/><path d="M5 48c7-7 11-7 18 0s11 7 18 0 11-7 18 0" stroke-width="11"/><path d="M5 48c7-7 11-7 18 0s11 7 18 0 11-7 18 0" stroke="#bff3ff" stroke-width="5"/>`),
  bomb: art(`<path d="M42 20c2-8 8-10 13-7"/><circle cx="28" cy="38" r="21" fill="#5a4f86"/><path d="m36 14 11 9-4 6-13-9z" fill="#cdd6f4"/><path d="M16 36c1-6 4-9 9-10" stroke="#fff" stroke-width="5"/><path d="m56 4 2 6 5 2-5 2-2 6-2-6-5-2 5-2z" fill="#ffe066" stroke-width="2.5"/>`),
  net: art(`<circle cx="32" cy="32" r="25" fill="#fffaf0"/><path d="M20 10c-5 14-5 30 0 44M32 7v50M44 10c5 14 5 30 0 44M10 20c14 5 30 5 44 0M7 32h50M10 44c14-5 30-5 44 0" stroke-width="3"/>`),
  scope: art(`<circle cx="32" cy="32" r="20" stroke-width="13"/><circle cx="32" cy="32" r="20" stroke="#fffaf0" stroke-width="6"/><path d="M32 4v18M32 42v18M4 32h18M42 32h18" stroke-width="9"/><path d="M32 5v16M32 43v16M5 32h16M43 32h16" stroke="#fffaf0" stroke-width="4"/><circle cx="32" cy="32" r="4" fill="#ff4b55" stroke-width="2"/>`),
  bash: art(`<path d="M4 20 14 24M8 6l8 9M4 38l9-3" stroke="#ffe066" stroke-width="6"/><path d="M22 14h26c7 0 11 4 11 11v14c0 8-5 13-13 13H32c-9 0-12-5-12-12z" fill="#fffaf0"/><path d="M20 24h16M20 33h16M22 42h14M36 16v18c0 5 3 8 9 8"/>`),
  sword: art(`<path d="M56 6 24 38l-6-6L50 4z" fill="#fffaf0"/><path d="M53 7 21 35" stroke="#8fd3ff" stroke-width="3"/><path d="m10 28 26 26" stroke-width="11"/><path d="m10 28 26 26" stroke="#ffc94d" stroke-width="5"/><path d="M20 44 8 56" stroke-width="11"/><path d="M20 44 9 55" stroke="#ff5b7b" stroke-width="5"/>`),
  frog: art(`<path d="M8 38c0-14 10-20 24-20s24 6 24 20-10 18-24 18S8 52 8 38z" fill="#a4e08a"/><circle cx="18" cy="17" r="10" fill="#fffaf0"/><circle cx="46" cy="17" r="10" fill="#fffaf0"/><circle cx="19" cy="17" r="2.5" fill="${INK}"/><circle cx="45" cy="17" r="2.5" fill="${INK}"/><path d="M17 38c8 9 22 9 30 0"/>`),
  heal: art(`<path d="M23 6h18v17h17v18H41v17H23V41H6V23h17z" fill="#fffaf0"/><path d="M30 14h4M14 30v4" stroke="#8ff0bf" stroke-width="5"/>`),
  flag: art(`<path d="M14 6v54" stroke-width="11"/><path d="M14 7v52" stroke="#fffaf0" stroke-width="4"/><path d="M20 10h38l-7 14 7 14H20z" fill="#ff4f5e"/>`),
  medflag: art(`<path d="M14 6v54" stroke-width="11"/><path d="M14 7v52" stroke="#ffd166" stroke-width="4"/><path d="M20 10h38l-7 14 7 14H20z" fill="#fffaf0"/><path d="M35 15v18M26 24h18" stroke="#2fae6c" stroke-width="7"/>`),
  // A plane from behind, tipping over; and a loop-the-loop, in along the ground and out again.
  roll: art(`<path d="M7 50 57 34" stroke-width="17"/><path d="M7 50 57 34" stroke="#fffaf0" stroke-width="9"/><path d="m30 33-3-8" stroke-width="14"/><path d="m30 33-3-8" stroke="#fffaf0" stroke-width="6"/><circle cx="32" cy="42" r="10.5" fill="#fffaf0"/><path d="M8 27C12 12 30 4 45 11" stroke-width="12"/><path d="M8 27C12 12 30 4 45 11" stroke="#fffaf0" stroke-width="5"/><path d="m45 2 15 15-20 4z" fill="#fffaf0" stroke-width="3"/>`),
  loop: art(`<path d="M4 53h26a20 20 0 1 0-4 0h20" stroke-width="14"/><path d="M4 53h26a20 20 0 1 0-4 0h20" stroke="#fffaf0" stroke-width="7"/><path d="m44 41 17 12-17 10z" fill="#fffaf0"/>`),
  smoke: art(`<path d="M17 52a12 12 0 0 1-2-24 15 15 0 0 1 28-7 13 13 0 0 1 8 25c-3 5-9 7-14 6z" fill="#fffaf0"/><path d="M24 34a7 7 0 0 1 12-3" />`),
  toss: art(`<path d="M8 14v44" stroke-width="10"/><path d="M8 14v44" stroke="#ffd166" stroke-width="4"/><path d="M13 16h22l-5 9 5 9H13z" fill="#ff5b7b"/><path d="M28 50c2-10 8-14 16-14v-9l17 15-17 15v-9c-7 0-12 0-16 2z" fill="#fffaf0"/>`),
  grenade: art(`<path d="M20 28h24c6 6 6 20 0 26-6 7-18 7-24 0-6-6-6-20 0-26z" fill="#a9c25a"/><path d="M22 16h20v12H22z" fill="#cdd6f4"/><path d="M42 18c10 2 13 8 12 18"/><circle cx="16" cy="13" r="7" stroke="#ffe066"/><path d="M15 40h34M32 28v30" stroke-width="3"/>`),
  plane: art(`<path d="M58 6 5 30l15 8 5 19 10-12 13 7z" fill="#fffaf0"/><path d="M58 6 20 38M58 6 35 45"/>`),
  flare: art(`<path d="M32 60C30 44 24 34 12 24M32 60c0-18 0-28 0-38M32 60c2-16 8-26 20-36" stroke="#fff3c4" stroke-width="5"/><g fill="#ffe066" stroke-width="3"><path d="m12 8 3 9 9 3-9 3-3 9-3-9-6-3 6-3zM32 3l4 9 9 4-9 3-4 9-4-9-9-3 9-4zM52 8l3 9 6 3-6 3-3 9-3-9-9-3 9-3z"/></g>`),
  ping: art(`<path d="M8 25h12l24-15v44L20 39H8z" fill="#ffd166"/><path d="m14 40 4 16h10l-4-14" fill="#fffaf0"/><path d="M52 22c5 6 5 14 0 20"/>`),
  lock: art(`<path d="M20 30V20a12 12 0 0 1 24 0v10" stroke="#ffd166" stroke-width="7"/><path d="M12 28h40v30H12z" fill="#ffd166" stroke="none"/><path d="M32 38v10" stroke-width="6"/>`),
  sun: art(`<path d="m32 2 6 9 10-4 1 11 11 1-4 10 7 7-10 5 2 11-11-1-4 10-8-7-8 7-4-10-11 1 2-11-10-5 7-7-4-10 11-1 1-11 10 4z" fill="#ffd166"/><circle cx="32" cy="32" r="12" fill="#fff3c4"/>`),
  moon: art(`<path d="M42 6a27 27 0 1 0 16 36A22 22 0 0 1 42 6z" fill="#fff3c4"/>`),
  jet: art(`<path d="M32 3c5 6 7 13 7 21l20 17v7l-20-5-2 9 7 6v4l-12-3-12 3v-4l7-6-2-9-20 5v-7l20-17c0-8 2-15 7-21z" fill="#fffaf0"/><path d="M32 12c2 4 3 7 3 11h-6c0-4 1-7 3-11z" fill="#8fd3ff" stroke-width="3"/><path d="M11 43 5 45v3l8-2M53 43l6 2v3l-8-2" stroke="#ff5b7b" stroke-width="4"/>`),
  heli: art(`<path d="M6 12h52M32 12v8" stroke-width="9"/><path d="M6 12h52" stroke="#ffe066" stroke-width="4"/><path d="M40 28h20v6l-18 4M58 22v16" fill="#fffaf0"/><path d="M8 36c0-10 8-16 20-16h8c6 0 10 5 10 12 0 10-7 16-18 16H20C12 48 8 43 8 36z" fill="#fffaf0"/><path d="M10 34c1-6 6-9 14-9v11H10z" fill="#8fd3ff" stroke-width="3"/><path d="M10 57h34M20 48v8M34 47v9"/>`),
  mortar: art(`<path d="M17 45 34 14l15 8-15 32z" fill="#7d8794"/><path d="m31 11 21 11-4 8-21-11z" fill="#cdd6f4"/><path d="M6 58c0-10 7-16 17-16s18 6 18 16z" fill="#fffaf0"/><circle cx="54" cy="8" r="5" fill="${INK}"/><path d="M46 12c-2-4-1-8 1-10M58 17c3 1 5 0 6-2" stroke="#ffb347"/>`),
  bite: art(`<path d="M32 3c9 6 25 14 27 30 1 9-5 13-9 11L32 36 14 44c-4 2-10-2-9-11C7 17 23 9 32 3z" fill="#7db4ea"/><path d="M10 37c0-9 10-13 22-13s22 4 22 13c0 15-9 24-22 24S10 52 10 37z" fill="#c8203c"/><path d="M11 34c2-7 11-10 21-10s19 3 21 10l-4 9-5-9-6 11-6-11-6 11-6-11-5 9z" fill="#fff" stroke-width="3"/><path d="m16 52 4-8 6 9 6-9 6 9 6-9 4 8c-4 6-9 9-16 9s-12-3-16-9z" fill="#fff" stroke-width="3"/><circle cx="20" cy="18" r="3" fill="${INK}" stroke="none"/><circle cx="44" cy="18" r="3" fill="${INK}" stroke="none"/>`),
  ship: art(`<path d="M4 36h56l-8 18H14z" fill="#fffaf0"/><path d="M34 36V16h12v20M38 16V6" fill="#8fd3ff"/><path d="M10 36c2-9 9-15 17-17-2 6-1 12 1 17z" fill="#cdd6f4"/><path d="M4 60c6-5 10-5 14 0 6-5 10-5 14 0 6-5 10-5 14 0 6-5 10-5 14 0" stroke="#bff3ff" stroke-width="5"/>`),
  laser: art(`<path d="M4 50 38 27" stroke-width="15"/><path d="M4 50 38 27" stroke="#ff4b55" stroke-width="8"/><path d="M4 50 38 27" stroke="#fff3c4" stroke-width="3"/><path d="M22 26c8-14 26-16 38-8-4 16-22 24-34 16z" fill="#fffaf0"/><circle cx="43" cy="22" r="7.5" fill="#ffb627"/><circle cx="43" cy="22" r="3" fill="${INK}" stroke="none"/><path d="M18 20 46 7l13 5" stroke-width="6"/>`),
  rain: art(`<g fill="#5a4f86"><path d="M13 14c5 0 8 6 8 13s-3 13-8 13-8-6-8-13 3-13 8-13zM32 28c5 0 8 6 8 13s-3 13-8 13-8-6-8-13 3-13 8-13zM51 14c5 0 8 6 8 13s-3 13-8 13-8-6-8-13 3-13 8-13z"/></g><path d="M7 5h12l-3 10h-6zM26 19h12l-3 10h-6zM45 5h12l-3 10h-6z" fill="#ffd23d"/><path d="M5 27h16M24 41h16M43 27h16" stroke="#ffd23d" stroke-width="4.5"/><path d="M13 48v8M51 48v8" stroke="#fffaf0"/>`),
  grab: art(`<path d="M32 4v12" stroke-width="17"/><path d="M32 4v12" stroke="#fffaf0" stroke-width="10"/><path d="M32 18v24M30 20C14 22 8 32 12 46M34 20c16 2 22 12 18 26" stroke-width="14"/><path d="M32 18v22M30 20C14 22 8 32 12 44M34 20c16 2 22 12 18 24" stroke="#ffc22e" stroke-width="7"/><path d="m27 40 5 18 5-18zM7 43l9 14 3-15zM57 43l-9 14-3-15z" fill="#fffaf0" stroke-width="3"/>`),
  sledguns: art(`<path d="M14 58V34h12v24zM38 58V34h12v24z" fill="#5a6b7d"/><path d="M16 34V14h8v20zM40 34V14h8v20z" fill="#c9d6e2"/><path d="m20 2 2 6-2 4-2-4zM44 2l2 6-2 4-2-4z" fill="#7fe3ff"/><path d="M8 50h48" stroke-width="5"/>`),
  snowball: art(`<circle cx="37" cy="26" r="18" fill="#fff"/><path d="M28 20c3-5 8-7 13-6" stroke="#9fdcf5" stroke-width="4"/><path d="M20 40 6 54M27 47l-8 10M13 33 4 40" stroke-width="5"/><path d="M34 32h.1M44 30h.1" stroke="#9fdcf5" stroke-width="6"/>`),
  sideguns: art(`<path d="M15 24h34v16H15z" fill="#2b2f3a"/><path d="M22 14h20v36H22z" fill="#fffaf0"/><path d="M25 20h14v8H25z" fill="#8fd3ff" stroke-width="3"/><path d="M4 40V14h9v26zM51 40V14h9v26z" fill="#aab4c4"/><path d="M8.5 11V4M55.5 11V4" stroke="#ffe066" stroke-width="5"/><path d="M26 38h4v6h-4z" fill="#ff4b55" stroke="none"/><path d="M34 38h4v6h-4z" fill="#3b82f6" stroke="none"/>`),
  grapple: art(`<path d="M6 10c16-4 26 2 28 14" stroke-width="12"/><path d="M6 10c16-4 26 2 28 14" stroke="#ffd166" stroke-width="5"/><path d="M34 22v12c0 4 8 4 8 10a9 9 0 0 1-18 0" stroke-width="14"/><path d="M34 22v12c0 4 8 4 8 10a9 9 0 0 1-18 0" stroke="#dfe6f2" stroke-width="7"/><circle cx="34" cy="21" r="5" fill="#ffd166"/><path d="M50 30c5 7 5 17 0 24M14 36c-3 6-3 12 0 18" stroke="#fffaf0"/>`),
  spikes: art(`<path d="M5 44h54v10H5z" fill="#3a3f4c"/><path d="m7 44 6-20 6 20zM20 44l6-28 6 28zM33 44l6-28 6 28zM46 44l6-20 6 20z" fill="#fffaf0"/><path d="M10 49h6M24 49h6M38 49h6M50 49h4" stroke="#ffe066" stroke-width="4"/>`),
  siren: art(`<path d="M6 44h52v12H6z" fill="#dfe6f2"/><path d="M10 44V30c0-6 4-9 9-9h11v23z" fill="#ff4b55"/><path d="M34 44V21h11c5 0 9 3 9 9v14z" fill="#3b82f6"/><path d="M19 12 15 5M32 11V4M45 12l4-7" stroke="#ffe066" stroke-width="5"/>`),
  cruise: art(`<path d="M4 20c12-6 20 6 32 0M4 34c9-5 15 4 24 0M4 48c12-6 20 6 32 0" stroke-width="11"/><path d="M4 20c12-6 20 6 32 0M4 34c9-5 15 4 24 0M4 48c12-6 20 6 32 0" stroke="#bff3ff" stroke-width="5"/><path d="m36 12 24 20-24 20 6-20z" fill="#fffaf0"/>`),
  hidecar: art(`<path d="M8 42c0-8 3-10 9-11l6-11h20l7 11c6 1 8 4 8 11v6H8z" fill="#9fb0c8" stroke-dasharray="7 6"/><circle cx="20" cy="49" r="6" fill="#dfe6f2"/><circle cx="46" cy="49" r="6" fill="#dfe6f2"/><path d="M26 25h14l4 7H23z" fill="#dff3ff" stroke-width="3"/>`),
  breakfree: art(`<path d="M10 40a10 10 0 0 1 0-14l8-8a10 10 0 0 1 14 0M54 24a10 10 0 0 1 0 14l-8 8a10 10 0 0 1-14 0" stroke-width="13"/><path d="M10 40a10 10 0 0 1 0-14l8-8a10 10 0 0 1 14 0M54 24a10 10 0 0 1 0 14l-8 8a10 10 0 0 1-14 0" stroke="#ffe066" stroke-width="6"/><path d="M40 6v8M50 10l-5 6M24 58v-8M14 54l5-6" stroke="#fffaf0"/>`),
  horn: art(`<path d="M6 26h8c10 0 18-5 25-14h5v38h-5c-7-9-15-14-25-14H6z" fill="#ffd166"/><path d="M44 12v38" stroke-width="5"/><path d="M14 36v14M10 50h10" /><path d="M51 22c3 5 3 13 0 18M57 16c5 8 5 22 0 30" stroke="#fffaf0"/>`),
  nuke: art(`<circle cx="32" cy="32" r="27" fill="#ffd23d"/><g fill="${INK}" stroke-width="2"><path d="M27 23 18 8a28 28 0 0 1 28 0l-9 15a10 10 0 0 0-10 0z"/><path d="M42 32h17a28 28 0 0 1-14 24l-8-15a10 10 0 0 0 5-9z"/><path d="M22 32H5a28 28 0 0 0 14 24l8-15a10 10 0 0 1-5-9z"/></g><circle cx="32" cy="32" r="5" fill="${INK}"/>`),
};
export type HudArt = keyof typeof ART;

/** A drawing as a CSS image value. */
export const hudArt = (id: HudArt): string => ART[id];

/** The same drawing in one color and ink, for a button that isn't asking for anything. */
export const tintArt = (id: HudArt, color: string): string => ART[id].replace(/(%23|#)([0-9a-f]{6}|[0-9a-f]{3})\b/gi, (c, hash: string, hex: string) => (hex.toLowerCase() === INK.slice(1).toLowerCase() ? c : hash + color.slice(1)));
const WHITE = "#fffaf0";
/** ...and in white, for one that's reloading. */
export const plainArt = (id: HudArt): string => tintArt(id, WHITE);

/** SMOKE's own color is a grey, which on a dark disc would say it's reloading. */
const DULL: Readonly<Record<string, string>> = { "7d8794": "8fc4ff" };
const light = (c: readonly number[]): number => c.reduce((sum, v, i) => sum + [0.2126, 0.7152, 0.0722][i] * (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4), 0);

/** The color of a ready button's ring and picture: the first in its `paint`, as light as it has to be to stand out from its dark disc. */
export function ownColor(paint: string): string {
  const hex = /#([0-9a-f]{6})/i.exec(paint)?.[1].toLowerCase();
  if (!hex) return WHITE;
  let c = [0, 2, 4].map((i) => parseInt((DULL[hex] ?? hex).slice(i, i + 2), 16));
  // Brighter while it can be, so it keeps its strength, then whiter. (That much is 3 to 1 on the disc with a white sky behind it.)
  while (light(c) < 0.37) c = c.map((v) => Math.min(255, Math.max(...c) < 255 ? v * 1.05 : v + (255 - v) * 0.05));
  return `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

/** What each button's words mean in pictures; the first match wins. */
const BY_WORD: Array<[RegExp, HudArt | null]> = [
  // The Stealth Eagle: its laser (whatever it's saying), its line of bombs and its mini gun.
  [/LASER/, "laser"],
  [/RAIN|BOMBS\d/, "rain"],
  [/^GRAB/, "grab"],
  [/^DROP(BOTH)?$|^LETGO$/, "down"],
  [/^MINIGUN/, "bullets"],
  // The Night Bat's bomber: its nuke, and its two guns.
  [/NUKE$|NUKEAWAY/, "nuke"],
  [/BELLY|TOTURRET/, "bullets"],
  [/SNIP(E|ING)|BIG SHOT/, "scope"],
  // The Shark Carrier's ship, and the way back to it.
  [/JETS$/, "jet"],
  [/HELI$/, "heli"],
  [/SHIP$|^BANK/, "ship"],
  [/MORTAR|LET GO TO/, "mortar"],
  [/BITE/, "bite"],
  [/MACHINE/, "bullets"],
  [/^ITEM/, "gift"],
  [/SALVO/, "rocket"],
  [/LOCKED|LOCKING|TARGET|^COOL/, null],
  // The Patrol Python's truck: its two modes and what each does, and getting loose from its grapple.
  [/SIDEGUNS/, "sideguns"],
  [/GRAPPLE|^GOT THEM/, "grapple"],
  [/SPIKES/, "spikes"],
  [/^PURSUIT/, "siren"],
  [/^CRUISER/, "hidecar"],
  [/CRUISE/, "cruise"],
  [/BREAKFREE/, "breakfree"],
  // The Sled Penguin's snowmobile: the guns in its hood, and its snowball.
  [/^TWIN|^TUCK/, "sledguns"],
  [/^SNOW/, "snowball"],
  // The Dash Panther's motorcycle: its pistols (loading, they keep their picture), and the bomb it's getting onto somebody.
  [/PISTOL/, "pistols"],
  [/CLOSE/, null],
  [/CONFETTI/, "bullets"],
  [/NET\d*$/, "net"],
  [/^STAR/, "star"],
  [/TRIPLE/, "triple"],
  [/LIGHTNING|BURST|SHIFT|GO!/, "bolt"],
  [/BLAST/, "blast"],
  [/TURBO|BOOST$/, "turbo"],
  [/SHOTGUN/, "shotgun"],
  [/GRENADE/, "grenade"],
  [/ROAR/, "roar"],
  [/ESCORT/, "plane"],
  [/FLARES/, "flare"],
  [/MISSILE|ROCKET/, "rocket"],
  [/SMOKE/, "smoke"],
  [/BOMB/, "bomb"],
  [/TURRET|TOWER| LEFT/, "tower"],
  [/SNIPE|FIRE$/, "scope"],
  [/SMG|MG$|MINIGUN/, "bullets"],
  [/SWORD|FIGHT/, "sword"],
  [/^HOP/, "frog"],
  [/SHIELDBASH/, "shield"],
  [/BASH/, "bash"],
  [/HORN/, "horn"],
  [/BLADE|COVER|SHIELD/, "shield"],
  [/DIVE|BOOST/, "dive"],
  [/FLAG/, "medflag"],
  [/HEAL|HOLD/, "heal"],
  [/JUMP/, "jump"],
  [/THROW/, "cracker"],
  [/TOSS/, "toss"],
  [/ROLL/, "roll"],
  [/LOOP/, "loop"],
  [/DOWN/, "down"],
  [/UP$/, "up"],
];

/** The picture for a button's words, or null when they name nothing new (it keeps the one it has). */
export function artFor(label: string): HudArt | null {
  for (const [re, id] of BY_WORD) if (re.test(label)) return id;
  return null;
}

/** Is this button's label a countdown ("7s", "MISSILE4"), rather than ammo ("2/4") or a name? */
export const countsDown = (label: string): boolean => /^\d+(s|[A-Z])|(^|[A-Z+])\d+s?$/.test(label);
