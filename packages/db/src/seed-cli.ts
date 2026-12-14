/**
 * Creates tenant #1 (Swarups NXT) and a test web chat connection. Safe to run twice.
 * Prints the connection id to use in webhook URLs: /hooks/webchat/<id>
 */
import postgres from "postgres";

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) {
  console.error("MIGRATION_DATABASE_URL is not set");
  process.exit(1);
}
const sql = postgres(url, { max: 1 });
try {
  const [tenant] = await sql`
    insert into tenants (slug, name) values ('swarups', 'Swarups NXT')
    on conflict (slug) do update set name = excluded.name returning id`;
  let [conn] = await sql`select id from channel_connections where tenant_id = ${tenant!.id} and channel = 'webchat' limit 1`;
  if (!conn) {
    [conn] = await sql`insert into channel_connections (tenant_id, channel, vendor, display_name)
      values (${tenant!.id}, 'webchat', 'engage', 'Website chat') returning id`;
  }
  console.log(`tenant swarups: ${tenant!.id}`);
  console.log(`webchat connection: ${conn!.id}`);
} finally {
  await sql.end();
}
