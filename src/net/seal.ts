/**
 * Keys for the link between two phones in a room, so nobody else listening on the site's Realtime can speak for
 * either of them.
 *
 * - Each phone makes a fresh key pair for each room (ECDH P-256, `half()`); the two public halves are swapped as the
 *   phone knocks and the host answers, and each phone works out the same pair of secrets from them (one for each way).
 *   Every later message between the two (the link set up, and the fallback's batches) carries a tag made with the
 *   sender's secret, which only the two of them can make or check.
 * - The page also makes one signing key for the visit (ECDSA P-256, `idKey()`), whose public half goes to the site to
 *   be put in the ticket (see ticket.ts). The phone signs its room key with it, so a ticket copied off the topic is no
 *   use to anyone else: they can't sign with the key it names.
 *
 * Tags are worked out here in plain code (SHA-256 and HMAC), so checking each message is quick and stays in order;
 * the key pairs come from the browser's own WebCrypto.
 */

const enc = new TextEncoder();

/** URL-safe Base64, without padding. */
export function b64u(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Reads URL-safe Base64; null for anything else. */
export function unb64u(s: unknown): Uint8Array<ArrayBuffer> | null {
  if (typeof s !== "string" || !/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    const out = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
  0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
  0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const W = new Uint32Array(64);

/** SHA-256 of `data`. */
export function sha256(data: Uint8Array): Uint8Array {
  const bits = data.length * 8;
  const padded = new Uint8Array((((data.length + 9 + 63) >> 6) << 6));
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bits / 0x100000000));
  view.setUint32(padded.length - 4, bits >>> 0);
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = W[i - 15];
      const b = W[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + W[i]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
    h5 = (h5 + f) | 0;
    h6 = (h6 + g) | 0;
    h7 = (h7 + h) | 0;
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  [h0, h1, h2, h3, h4, h5, h6, h7].forEach((v, i) => ov.setUint32(i * 4, v >>> 0));
  return out;
}

/** HMAC-SHA-256 of `data` with `key`. */
export function hmac(key: Uint8Array, data: Uint8Array): Uint8Array {
  const k = new Uint8Array(64);
  k.set(key.length > 64 ? sha256(key) : key);
  const inner = new Uint8Array(64 + data.length);
  const outer = new Uint8Array(64 + 32);
  for (let i = 0; i < 64; i++) {
    inner[i] = k[i] ^ 0x36;
    outer[i] = k[i] ^ 0x5c;
  }
  inner.set(data, 64);
  outer.set(sha256(inner), 64);
  return sha256(outer);
}

/** HKDF-SHA-256 (RFC 5869): `length` bytes of key from the secret `ikm`. */
export function hkdf(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Uint8Array {
  const prk = hmac(salt.length ? salt : new Uint8Array(32), ikm);
  const out = new Uint8Array(length);
  let prev: Uint8Array = new Uint8Array(0);
  for (let i = 0, at = 0; at < length; i++) {
    const block = new Uint8Array(prev.length + info.length + 1);
    block.set(prev);
    block.set(info, prev.length);
    block[block.length - 1] = i + 1;
    prev = hmac(prk, block);
    out.set(prev.subarray(0, Math.min(32, length - at)), at);
    at += 32;
  }
  return out;
}

/** A message's tag: the first 16 bytes of its HMAC with `key`, as URL-safe Base64. */
export function mac(key: Uint8Array, text: string): string {
  return b64u(hmac(key, enc.encode(text)).subarray(0, 16));
}

/** True when `tag` is `text`'s tag with `key`; compared in full every time. */
export function macOk(key: Uint8Array, text: string, tag: unknown): boolean {
  if (typeof tag !== "string") return false;
  const want = mac(key, text);
  if (tag.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ tag.charCodeAt(i);
  return diff === 0;
}

/** The secrets two phones share for one link: one for what this phone sends, one for what it hears. */
export interface Pair {
  send: Uint8Array;
  recv: Uint8Array;
}

/** This phone's half of a room's link keys. */
export interface Half {
  /** The public half to hand the other phone (an uncompressed P-256 point, URL-safe Base64). */
  readonly pub: string;
  /**
   * The pair of secrets for a link with the phone whose public half is `theirs`, or null if that isn't a key.
   * `salt` names the link the same way on both phones (room, host, guest); `me` and `them` are the two phones' ids.
   */
  pair(theirs: unknown, salt: string, me: string, them: string): Promise<Pair | null>;
}

const subtle = (): SubtleCrypto => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error("Online play needs a secure page (https)");
  return s;
};

/** A fresh half for one room. Rejects where the browser has no WebCrypto (pages that aren't https). */
export async function half(): Promise<Half> {
  const keys = (await subtle().generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"])) as CryptoKeyPair;
  const pub = b64u(new Uint8Array(await subtle().exportKey("raw", keys.publicKey)));
  return {
    pub,
    async pair(theirs, salt, me, them) {
      const raw = unb64u(theirs);
      if (!raw || raw.length !== 65 || raw[0] !== 4 || theirs === pub) return null;
      try {
        const other = await subtle().importKey("raw", raw, { name: "ECDH", namedCurve: "P-256" }, false, []);
        const shared = new Uint8Array(await subtle().deriveBits({ name: "ECDH", public: other }, keys.privateKey, 256));
        const s = enc.encode(salt);
        return { send: hkdf(shared, s, enc.encode(`fc-link|${me}`), 32), recv: hkdf(shared, s, enc.encode(`fc-link|${them}`), 32) };
      } catch {
        return null;
      }
    },
  };
}

/** The public half of a signing key, as a ticket names it: a P-256 point's x and y, URL-safe Base64. */
export interface PublicKey {
  x: string;
  y: string;
}

const COORD = /^[A-Za-z0-9_-]{43}$/;

/** `k` if it has the shape of a P-256 public key's x and y, else null. */
export function publicKey(k: unknown): PublicKey | null {
  const o = k as Partial<PublicKey> | null;
  return o && typeof o === "object" && typeof o.x === "string" && typeof o.y === "string" && COORD.test(o.x) && COORD.test(o.y) ? { x: o.x, y: o.y } : null;
}

/** This visit's signing key. */
export interface IdKey {
  readonly pub: PublicKey;
  /** `text` signed, as URL-safe Base64. */
  sign(text: string): Promise<string>;
}

/** A signing key for this visit, kept only in memory; null where the browser has no WebCrypto. */
export async function idKey(): Promise<IdKey | null> {
  try {
    const keys = (await subtle().generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"])) as CryptoKeyPair;
    const jwk = await subtle().exportKey("jwk", keys.publicKey);
    const pub = publicKey(jwk);
    if (!pub) return null;
    return {
      pub,
      async sign(text) {
        return b64u(new Uint8Array(await subtle().sign({ name: "ECDSA", hash: "SHA-256" }, keys.privateKey, enc.encode(text))));
      },
    };
  } catch {
    return null;
  }
}

const verifiers = new Map<string, Promise<CryptoKey | null>>();

/** True when `sig` is `text` signed by the key `pub`. */
export async function signedBy(pub: PublicKey, text: string, sig: unknown): Promise<boolean> {
  const raw = unb64u(sig);
  if (!raw || raw.length !== 64) return false;
  const id = `${pub.x}.${pub.y}`;
  let key = verifiers.get(id);
  if (!key) {
    if (verifiers.size > 256) verifiers.clear();
    key = (async () => {
      try {
        return await subtle().importKey("jwk", { kty: "EC", crv: "P-256", x: pub.x, y: pub.y }, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
      } catch {
        return null;
      }
    })();
    verifiers.set(id, key);
  }
  const k = await key;
  if (!k) return false;
  try {
    return await subtle().verify({ name: "ECDSA", hash: "SHA-256" }, k, raw, enc.encode(text));
  } catch {
    return false;
  }
}
