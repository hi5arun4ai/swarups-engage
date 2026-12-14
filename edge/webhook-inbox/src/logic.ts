export const HOOK_PATH = /^\/hooks\/([a-z]+)\/([0-9a-f-]{36})\/?$/i;
export const MAX_BODY_BYTES = 1_000_000;
export const MAX_ATTEMPTS = 50;

/** 30s, 60s, 120s ... capped at 1 hour. */
export function retryDelaySeconds(attempts: number): number {
  return Math.min(30 * 2 ** Math.max(0, attempts - 1), 3600);
}

/** Keep the headers a vendor signature check may need; drop cookies and Cloudflare's own. */
export function pickHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, key) => {
    const k = key.toLowerCase();
    if (k === "cookie" || k.startsWith("cf-") || k === "x-forwarded-for" || k === "x-real-ip") return;
    out[k] = value;
  });
  return out;
}

/** Meta's webhook verification handshake (GET with hub.* query params). */
export function metaChallenge(url: URL, verifyToken: string | undefined): string | null {
  if (!verifyToken) return null;
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  return mode === "subscribe" && token === verifyToken && challenge ? challenge : null;
}
