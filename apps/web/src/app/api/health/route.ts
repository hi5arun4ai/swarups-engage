import { connection } from "next/server";
import { services } from "@/lib/server";

export async function GET() {
  await connection(); // always run per request, never prerender
  const checks: Record<string, "ok" | string> = {};
  const { sql, redis } = services();
  try {
    await sql`select 1`;
    checks.database = "ok";
  } catch (err) {
    checks.database = String(err);
  }
  try {
    await redis.ping();
    checks.redis = "ok";
  } catch (err) {
    checks.redis = String(err);
  }
  const ok = Object.values(checks).every((v) => v === "ok");
  return Response.json({ ok, checks }, { status: ok ? 200 : 503 });
}
