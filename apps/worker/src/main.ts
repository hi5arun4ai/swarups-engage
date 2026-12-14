import { createServer } from "node:http";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { QUEUE_INBOUND, type InboundJob } from "@engage/core";
import { createDb } from "@engage/db";
import { env } from "./env.ts";
import { processInboundEvent } from "./inbound.ts";

const sql = createDb(env.databaseUrl);
const connection = new Redis(env.redisUrl, { maxRetriesPerRequest: null });
const inboundQueue = new Queue<InboundJob>(QUEUE_INBOUND, { connection });

const worker = new Worker<InboundJob>(
  QUEUE_INBOUND,
  async (job) => processInboundEvent(sql, job.data.eventId),
  { connection, concurrency: 5 },
);
worker.on("failed", (job, err) => console.error(`inbound job ${job?.id} failed: ${err.message}`));

// Safety net: if the web app stored an event but failed to enqueue it, pick it up here.
const sweep = setInterval(async () => {
  try {
    const stuck = await sql<{ id: string }[]>`
      select id from inbound_events where status = 'received' and created_at < now() - interval '2 minutes'
      order by created_at limit 100`;
    for (const { id } of stuck) await inboundQueue.add("event", { eventId: id }, { jobId: id, attempts: 5, backoff: { type: "exponential", delay: 5000 } });
    if (stuck.length) console.warn(`sweeper re-queued ${stuck.length} inbound events`);
  } catch (err) {
    console.error("sweeper failed", err);
  }
}, 60_000);

const health = createServer(async (_req, res) => {
  try {
    await sql`select 1`;
    await connection.ping();
    res.writeHead(200, { "content-type": "application/json" }).end('{"ok":true}');
  } catch (err) {
    res.writeHead(503, { "content-type": "application/json" }).end(JSON.stringify({ ok: false, error: String(err) }));
  }
});
health.listen(env.healthPort, () => console.log(`worker up; health on :${env.healthPort}`));

async function shutdown() {
  clearInterval(sweep);
  health.close();
  await worker.close();
  await inboundQueue.close();
  await connection.quit();
  await sql.end();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
