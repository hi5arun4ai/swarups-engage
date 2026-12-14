import { describe, expect, it } from "vitest";
import { signBody, verifyBody } from "./signing.ts";

describe("edge to core signing", () => {
  const secret = "test-secret";
  const now = 1_800_000_000;

  it("accepts a fresh, correctly signed body", async () => {
    const sig = await signBody(secret, now, '{"a":1}');
    expect(await verifyBody(secret, String(now), sig, '{"a":1}', now + 10)).toBe(true);
  });

  it("rejects a tampered body", async () => {
    const sig = await signBody(secret, now, '{"a":1}');
    expect(await verifyBody(secret, String(now), sig, '{"a":2}', now)).toBe(false);
  });

  it("rejects the wrong secret", async () => {
    const sig = await signBody("other", now, "x");
    expect(await verifyBody(secret, String(now), sig, "x", now)).toBe(false);
  });

  it("rejects an old timestamp (replay)", async () => {
    const sig = await signBody(secret, now, "x");
    expect(await verifyBody(secret, String(now), sig, "x", now + 301)).toBe(false);
  });

  it("rejects missing headers and empty secret", async () => {
    expect(await verifyBody(secret, null, "abc", "x", now)).toBe(false);
    expect(await verifyBody("", String(now), "abc", "x", now)).toBe(false);
    await expect(signBody("", now, "x")).rejects.toThrow();
  });
});
