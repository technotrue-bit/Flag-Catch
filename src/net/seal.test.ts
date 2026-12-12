import { describe, expect, it } from "vitest";
import { b64u, half, hkdf, hmac, idKey, mac, macOk, publicKey, sha256, signedBy, unb64u } from "./seal";

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const bytes = (h: string) => new Uint8Array(h.match(/../g)!.map((x) => parseInt(x, 16)));
const text = (s: string) => new TextEncoder().encode(s);

describe("link keys", () => {
  it("SHA-256, HMAC and HKDF give the published answers", () => {
    expect(hex(sha256(text("")))).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(hex(sha256(text("abc")))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(hex(sha256(text("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")))).toBe("248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
    // RFC 4231, cases 2 and 6 (a key longer than a block).
    expect(hex(hmac(text("Jefe"), text("what do ya want for nothing?")))).toBe("5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
    expect(hex(hmac(new Uint8Array(131).fill(0xaa), text("Test Using Larger Than Block-Size Key - Hash Key First")))).toBe("60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54");
    // RFC 5869, case 1.
    const okm = hkdf(new Uint8Array(22).fill(0x0b), bytes("000102030405060708090a0b0c"), bytes("f0f1f2f3f4f5f6f7f8f9"), 42);
    expect(hex(okm)).toBe("3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865");
  });

  it("HMAC matches the browser's own for messages of every length", async () => {
    for (const len of [0, 1, 55, 56, 63, 64, 65, 119, 120, 200, 1000, 70000]) {
      const key = crypto.getRandomValues(new Uint8Array(32));
      const data = new Uint8Array(len);
      for (let i = 0; i < len; i += 65536) crypto.getRandomValues(data.subarray(i, i + 65536));
      const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      expect(hex(hmac(key, data)), `length ${len}`).toBe(hex(new Uint8Array(await crypto.subtle.sign("HMAC", k, data))));
    }
  });

  it("URL-safe Base64 goes there and back, and refuses anything else", () => {
    const b = crypto.getRandomValues(new Uint8Array(65));
    expect(hex(unb64u(b64u(b))!)).toBe(hex(b));
    expect(unb64u("a+b/")).toBeNull();
    expect(unb64u("abcde")).toBeNull();
    expect(unb64u(42)).toBeNull();
  });

  it("two phones work out the same pair of secrets, mirrored, and nobody else's half fits", async () => {
    const a = await half();
    const b = await half();
    const ab = (await a.pair(b.pub, "ROOM|a|b", "a", "b"))!;
    const ba = (await b.pair(a.pub, "ROOM|a|b", "b", "a"))!;
    expect(hex(ab.send)).toBe(hex(ba.recv));
    expect(hex(ab.recv)).toBe(hex(ba.send));
    expect(hex(ab.send)).not.toBe(hex(ab.recv));
    const tag = mac(ab.send, "sdp|b|{}");
    expect(macOk(ba.recv, "sdp|b|{}", tag)).toBe(true);
    expect(macOk(ba.recv, "sdp|b|{ }", tag)).toBe(false);
    expect(macOk(ba.send, "sdp|b|{}", tag)).toBe(false);
    expect(macOk(ba.recv, "sdp|b|{}", null)).toBe(false);
    // Another link of the same two keys (another room) has other secrets.
    const other = (await a.pair(b.pub, "ELSE|a|b", "a", "b"))!;
    expect(hex(other.send)).not.toBe(hex(ab.send));
    // A third phone in the middle, with its own half, can't make either phone's tags.
    const c = await half();
    const ca = (await c.pair(a.pub, "ROOM|a|b", "b", "a"))!;
    expect(macOk(ab.recv, "x", mac(ca.send, "x"))).toBe(false);
    // Things that aren't a key.
    expect(await a.pair("nope", "ROOM|a|b", "a", "b")).toBeNull();
    expect(await a.pair(b64u(new Uint8Array(65)), "ROOM|a|b", "a", "b")).toBeNull();
    expect(await a.pair(a.pub, "ROOM|a|b", "a", "b")).toBeNull();
    expect(await a.pair({}, "ROOM|a|b", "a", "b")).toBeNull();
  });

  it("a visit's signing key signs, and the signature checks out only for that key and that text", async () => {
    const k = (await idKey())!;
    const other = (await idKey())!;
    expect(publicKey(k.pub)).toEqual(k.pub);
    const sig = await k.sign("fc-join|ABCD|me|key");
    expect(await signedBy(k.pub, "fc-join|ABCD|me|key", sig)).toBe(true);
    expect(await signedBy(k.pub, "fc-join|ABCD|me|kez", sig)).toBe(false);
    expect(await signedBy(other.pub, "fc-join|ABCD|me|key", sig)).toBe(false);
    expect(await signedBy(k.pub, "fc-join|ABCD|me|key", "junk")).toBe(false);
    expect(await signedBy(k.pub, "fc-join|ABCD|me|key", undefined)).toBe(false);
    expect(await signedBy({ x: "A".repeat(43), y: "A".repeat(43) }, "fc-join|ABCD|me|key", sig)).toBe(false);
    expect(publicKey({ x: "short", y: "A".repeat(43) })).toBeNull();
  });
});
