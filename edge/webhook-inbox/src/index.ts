/**
 * Webhook inbox: accepts every vendor webhook at the edge, stores it in D1,
 * and forwards it to the core with an HMAC signature. If the home server is
 * down, events stay in D1 and the cron trigger retries them with backoff.
 */
import { signBody, SIGNATURE_HEADER, TIMESTAMP_HEADER, type InboundEnvelope } from "@engage/core";
import { HOOK_PATH, MAX_ATTEMPTS, MAX_BODY_BYTES, metaChallenge, pickHeaders, retryDelaySeconds } from "./logic.ts";

export interface Env {
  DB: D1Database;
  ORIGIN_URL: string;
  EDGE_SIGNING_SECRET: string;
  META_VERIFY_TOKEN?: string;
  /** Cloudflare Access service token for the ingest hostname (recommended). */
  ACCESS_CLIENT_ID?: string;
  ACCESS_CLIENT_SECRET?: string;
}

interface EventRow {
  id: string;
  received_at: string;
  path: string;
  method: string;
  headers: string;
  body: string;
  attempts: number;
}

const nowIso = () => new Date().toISOString();

async function forward(env: Env, row: EventRow): Promise<void> {
  const envelope: InboundEnvelope = {
    eventId: row.id,
    receivedAt: row.received_at,
    path: row.path,
    method: row.method,
    headers: JSON.parse(row.headers),
    body: row.body,
  };
  const payload = JSON.stringify(envelope);
  const ts = Math.floor(Date.now() / 1000);
  let error: string | null = null;
  try {
    const res = await fetch(new URL("/api/internal/inbound", env.ORIGIN_URL), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [TIMESTAMP_HEADER]: String(ts),
        [SIGNATURE_HEADER]: await signBody(env.EDGE_SIGNING_SECRET, ts, payload),
        ...(env.ACCESS_CLIENT_ID && env.ACCESS_CLIENT_SECRET
          ? { "CF-Access-Client-Id": env.ACCESS_CLIENT_ID, "CF-Access-Client-Secret": env.ACCESS_CLIENT_SECRET }
          : {}),
      },
      body: payload,
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) {
      await env.DB.prepare("update events set status = 'delivered', delivered_at = ?, attempts = attempts + 1 where id = ?")
        .bind(nowIso(), row.id).run();
      return;
    }
    error = `origin responded ${res.status}`;
  } catch (err) {
    error = String(err);
  }
  const attempts = row.attempts + 1;
  const next = new Date(Date.now() + retryDelaySeconds(attempts) * 1000).toISOString();
  await env.DB.prepare("update events set attempts = ?, last_error = ?, next_try_at = ?, status = ? where id = ?")
    .bind(attempts, error, next, attempts >= MAX_ATTEMPTS ? "dead" : "pending", row.id).run();
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health") return Response.json({ ok: true });
    if (!HOOK_PATH.test(url.pathname)) return new Response("not found", { status: 404 });

    if (request.method === "GET") {
      const challenge = metaChallenge(url, env.META_VERIFY_TOKEN);
      return challenge ? new Response(challenge) : new Response("forbidden", { status: 403 });
    }
    if (request.method !== "POST") return new Response("method not allowed", { status: 405 });

    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > MAX_BODY_BYTES) return new Response("too large", { status: 413 });
    const body = await request.text();
    if (body.length > MAX_BODY_BYTES) return new Response("too large", { status: 413 });

    const row: EventRow = {
      id: crypto.randomUUID(),
      received_at: nowIso(),
      path: url.pathname + url.search,
      method: request.method,
      headers: JSON.stringify(pickHeaders(request.headers)),
      body,
      attempts: 0,
    };
    await env.DB.prepare(
      "insert into events (id, received_at, path, method, headers, body, next_try_at) values (?, ?, ?, ?, ?, ?, ?)",
    ).bind(row.id, row.received_at, row.path, row.method, row.headers, row.body, row.received_at).run();

    // Answer the vendor at once; forwarding happens after the response.
    ctx.waitUntil(forward(env, row));
    return new Response("ok");
  },

  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const { results } = await env.DB.prepare(
      "select * from events where status = 'pending' and next_try_at <= ? order by received_at limit 50",
    ).bind(nowIso()).all<EventRow>();
    for (const row of results) await forward(env, row);

    const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
    ctx.waitUntil(env.DB.prepare("delete from events where status = 'delivered' and delivered_at < ?").bind(weekAgo).run());
  },
} satisfies ExportedHandler<Env>;
