/**
 * HMAC-SHA256 signing between the Cloudflare webhook inbox and the core.
 * Uses Web Crypto so the same code runs in Cloudflare Workers and Node 22.
 */
const enc = new TextEncoder();

export const SIGNATURE_HEADER = "x-engage-signature";
export const TIMESTAMP_HEADER = "x-engage-timestamp";
/** Reject anything signed more than 5 minutes ago or ahead, to block replays. */
export const MAX_SKEW_SECONDS = 300;

async function hmacHex(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function signBody(secret: string, timestamp: number, body: string): Promise<string> {
  if (!secret) throw new Error("signing secret is empty");
  return hmacHex(secret, `${timestamp}.${body}`);
}

export async function verifyBody(
  secret: string,
  timestampHeader: string | null | undefined,
  signatureHeader: string | null | undefined,
  body: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!secret || !timestampHeader || !signatureHeader) return false;
  const ts = Number(timestampHeader);
  if (!Number.isInteger(ts) || Math.abs(nowSeconds - ts) > MAX_SKEW_SECONDS) return false;
  const expected = await hmacHex(secret, `${ts}.${body}`);
  return timingSafeEqual(expected, signatureHeader.toLowerCase());
}
