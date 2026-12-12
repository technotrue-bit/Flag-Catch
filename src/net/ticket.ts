/**
 * Who's who in a room. The only name another player ever sees is a TrueAIGaming.com username, and only one the site
 * itself vouched for: signed in, the play page asks the site for a ticket (the username, signed by the site's key,
 * good for a few hours) and hands it to the game with the site's public key. Every phone checks every ticket it is
 * shown, so nobody can make up a name, and a ticket that doesn't check out is never shown.
 *
 * Tickets are shown to everyone in a room, so a ticket alone could be copied and shown again by someone else. The
 * game therefore hands the play page the public half of a key it made for this visit (seal.ts), and the site puts it
 * in the ticket (version 2, "k"). A phone with such a ticket signs what it says about itself with that key, and the
 * others check the signature against the key in the ticket (`vouched`): a copied ticket is no use without the key,
 * which never leaves the page that made it. Version 1 tickets (no key) still work, as before, where the site or the
 * page doesn't do keys yet.
 */
import { type PublicKey, publicKey, signedBy } from "./seal";

export interface Who {
  name: string;
  /** The account, as a short tag (not the account id), to spot the same player twice. */
  uid: string;
  /** Milliseconds since 1970 after which the ticket stops working. */
  exp: number;
  /** The key the ticket's holder signs with (version 2 tickets); without one, anyone holding the ticket is them. */
  key?: PublicKey;
}

/** The site's public signing key, as the site sends it (an ECDSA P-256 key in JWK form). */
export type SiteKey = JsonWebKey;

const NAME_MAX = 24;
const cache = new Map<string, Promise<Who | null>>();
let keyFor: { jwk: string; key: Promise<CryptoKey | null> } | null = null;

function b64url(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(new ArrayBuffer(b.length));
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

function importKey(jwk: SiteKey): Promise<CryptoKey | null> {
  const text = JSON.stringify(jwk);
  if (keyFor?.jwk !== text) {
    const clean: JsonWebKey = { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y };
    keyFor = {
      jwk: text,
      key: crypto.subtle.importKey("jwk", clean, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]).catch(() => null),
    };
  }
  return keyFor.key;
}

/** The player a ticket names, or null if it isn't the site's, has run out or is broken. */
export function checkTicket(ticket: unknown, siteKey: SiteKey | null, now = Date.now()): Promise<Who | null> {
  if (typeof ticket !== "string" || ticket.length > 600 || !siteKey) return Promise.resolve(null);
  const at = `${siteKey.x}.${siteKey.y}|${ticket}`;
  let hit = cache.get(at);
  if (!hit) {
    if (cache.size > 200) cache.clear();
    hit = verify(ticket, siteKey);
    cache.set(at, hit);
  }
  return hit.then((who) => (who && who.exp > now ? who : null));
}

async function verify(ticket: string, siteKey: SiteKey): Promise<Who | null> {
  const dot = ticket.indexOf(".");
  if (dot < 1) return null;
  const body = ticket.slice(0, dot);
  const key = await importKey(siteKey);
  if (!key) return null;
  try {
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, b64url(ticket.slice(dot + 1)), new TextEncoder().encode(body));
    if (!ok) return null;
    const data = JSON.parse(new TextDecoder().decode(b64url(body))) as { v?: unknown; h?: unknown; u?: unknown; e?: unknown; k?: unknown };
    if ((data.v !== 1 && data.v !== 2) || typeof data.h !== "string" || typeof data.u !== "string" || typeof data.e !== "number") return null;
    const holder = data.v === 2 ? publicKey(data.k) : null;
    if (data.v === 2 && !holder) return null;
    const name = Array.from(data.h.replace(/[\p{C}]/gu, "").trim()).slice(0, NAME_MAX).join("");
    if (!name) return null;
    return holder ? { name, uid: data.u.slice(0, 32), exp: data.e, key: holder } : { name, uid: data.u.slice(0, 32), exp: data.e };
  } catch {
    return null;
  }
}

/** When it was made, how long before it runs out a ticket should be asked for again. */
export function ticketExpiry(ticket: string): number {
  try {
    const data = JSON.parse(new TextDecoder().decode(b64url(ticket.slice(0, ticket.indexOf("."))))) as { e?: unknown };
    return typeof data.e === "number" ? data.e : 0;
  } catch {
    return 0;
  }
}

/**
 * True when `sig` is `text` signed with the key `who`'s ticket names: what they said is theirs. Always false for a
 * ticket that names no key.
 */
export function vouched(who: Who, text: string, sig: unknown): Promise<boolean> {
  return who.key ? signedBy(who.key, text, sig) : Promise.resolve(false);
}
