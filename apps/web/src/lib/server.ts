import "server-only";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { createDb, type Sql } from "@engage/db";
import { QUEUE_INBOUND, type InboundJob } from "@engage/core";

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

// Reuse connections across hot reloads in development.
const g = globalThis as unknown as { __engage?: { sql: Sql; redis: Redis; inbound: Queue<InboundJob> } };

export function services() {
  if (!g.__engage) {
    const redis = new Redis(required("REDIS_URL"), { maxRetriesPerRequest: null });
    g.__engage = {
      sql: createDb(required("DATABASE_URL")),
      redis,
      inbound: new Queue<InboundJob>(QUEUE_INBOUND, { connection: redis }),
    };
  }
  return g.__engage;
}

export const edgeSigningSecret = () => required("EDGE_SIGNING_SECRET");
