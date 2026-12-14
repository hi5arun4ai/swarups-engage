import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyBody, type InboundEnvelope } from "@engage/core";
import { edgeSigningSecret, services } from "@/lib/server";

/**
 * Receives webhooks forwarded by the Cloudflare webhook inbox.
 * Stores them once (idempotent on eventId), queues processing, and answers fast.
 */
export async function POST(request: Request) {
  const body = await request.text();
  const valid = await verifyBody(
    edgeSigningSecret(),
    request.headers.get(TIMESTAMP_HEADER),
    request.headers.get(SIGNATURE_HEADER),
    body,
  );
  if (!valid) return new Response("invalid signature", { status: 401 });

  let env: InboundEnvelope;
  try {
    env = JSON.parse(body);
  } catch {
    return new Response("bad json", { status: 400 });
  }
  if (!env.eventId || !env.path || typeof env.body !== "string") return new Response("bad envelope", { status: 400 });

  const { sql, inbound } = services();
  await sql`
    insert into inbound_events (id, received_at, path, method, headers, body)
    values (${env.eventId}, ${env.receivedAt}, ${env.path}, ${env.method}, ${sql.json(env.headers)}, ${env.body})
    on conflict (id) do nothing`;
  // jobId = eventId, so a duplicate forward never creates a second job.
  await inbound.add("event", { eventId: env.eventId }, { jobId: env.eventId, attempts: 5, backoff: { type: "exponential", delay: 5000 } });
  return Response.json({ ok: true });
}
