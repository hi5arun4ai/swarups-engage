import { describe, expect, it } from "vitest";
import { HOOK_PATH, metaChallenge, pickHeaders, retryDelaySeconds } from "./logic.ts";

describe("webhook inbox logic", () => {
  it("backs off exponentially and caps at an hour", () => {
    expect([1, 2, 3, 4].map(retryDelaySeconds)).toEqual([30, 60, 120, 240]);
    expect(retryDelaySeconds(40)).toBe(3600);
  });

  it("matches only hook paths with a UUID", () => {
    expect(HOOK_PATH.test("/hooks/whatsapp/0b9e4c1a-1f6e-4d8b-9a37-2c3d4e5f6a7b")).toBe(true);
    expect(HOOK_PATH.test("/hooks/whatsapp/abc")).toBe(false);
    expect(HOOK_PATH.test("/admin")).toBe(false);
  });

  it("drops cookies and Cloudflare headers but keeps vendor signatures", () => {
    const h = new Headers({ cookie: "a=1", "cf-ray": "x", "x-hub-signature-256": "sha256=abc", "content-type": "application/json" });
    expect(pickHeaders(h)).toEqual({ "x-hub-signature-256": "sha256=abc", "content-type": "application/json" });
  });

  it("answers Meta's challenge only with the right token", () => {
    const u = (t: string) => new URL(`https://h/hooks/whatsapp/x?hub.mode=subscribe&hub.verify_token=${t}&hub.challenge=42`);
    expect(metaChallenge(u("secret"), "secret")).toBe("42");
    expect(metaChallenge(u("wrong"), "secret")).toBeNull();
    expect(metaChallenge(u("secret"), undefined)).toBeNull();
  });
});
