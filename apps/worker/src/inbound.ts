import type { Sql } from "@engage/db";

/** Path the edge received the webhook on: /hooks/<channel>/<connectionId> */
const HOOK_PATH = /^\/hooks\/([a-z]+)\/([0-9a-f-]{36})\/?$/i;

export function parseHookPath(path: string): { channel: string; connectionId: string } | null {
  const m = HOOK_PATH.exec(path.split("?")[0] ?? "");
  return m ? { channel: m[1]!.toLowerCase(), connectionId: m[2]!.toLowerCase() } : null;
}

/**
 * Phase 0: match the event to a connection and tenant, then stop.
 * Phase 1 adds: adapter.verify -> adapter.parseInbound -> contacts, conversations, messages.
 */
export async function processInboundEvent(sql: Sql, eventId: string, log = console): Promise<"processed" | "ignored"> {
  const [event] = await sql<{ id: string; path: string; status: string }[]>`
    select id, path, status from inbound_events where id = ${eventId}`;
  if (!event) throw new Error(`inbound event ${eventId} not found`);
  if (event.status !== "received") return event.status === "processed" ? "processed" : "ignored";

  await sql`update inbound_events set attempts = attempts + 1 where id = ${eventId}`;
  const hook = parseHookPath(event.path);
  const [conn] = hook ? await sql`select * from resolve_connection(${hook.connectionId})` : [];

  if (!hook || !conn) {
    await sql`update inbound_events set status = 'ignored', error = 'unknown connection', processed_at = now() where id = ${eventId}`;
    log.warn(`event ${eventId}: no connection for path ${event.path}`);
    return "ignored";
  }

  log.info(`event ${eventId}: tenant ${conn.tenant_id}, ${conn.channel} via ${conn.vendor} (no adapter until Phase 1)`);
  await sql`update inbound_events set status = 'processed', processed_at = now() where id = ${eventId}`;
  return "processed";
}
