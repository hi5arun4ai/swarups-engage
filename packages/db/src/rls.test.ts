/**
 * Proves tenants cannot see or write each other's data.
 * Needs a throwaway Postgres: set TEST_OWNER_URL (superuser) and TEST_APP_URL (engage_app).
 * CI starts one; locally run `docker compose -f infra/compose.dev.yml up -d postgres` first.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { createDb, withTenant } from "./index.ts";
import { migrate } from "./migrate.ts";

const OWNER = process.env.TEST_OWNER_URL;
const APP = process.env.TEST_APP_URL;

describe.skipIf(!OWNER || !APP)("row-level security", () => {
  let owner: postgres.Sql;
  let app: postgres.Sql;
  let tenantA = "";
  let tenantB = "";

  beforeAll(async () => {
    owner = postgres(OWNER!, { max: 1, onnotice: () => {} });
    await owner.unsafe("drop schema public cascade; create schema public; grant all on schema public to public;");
    await migrate(OWNER!, undefined, () => {});
    tenantA = (await owner`insert into tenants (slug, name) values ('alpha', 'Alpha') returning id`)[0]!.id;
    tenantB = (await owner`insert into tenants (slug, name) values ('beta', 'Beta') returning id`)[0]!.id;
    app = createDb(APP!, { max: 2 });
    await withTenant(app, tenantA, (tx) => tx`insert into contacts (tenant_id, phone) values (${tenantA}, '+911111111111')`);
    await withTenant(app, tenantB, (tx) => tx`insert into contacts (tenant_id, phone) values (${tenantB}, '+922222222222')`);
  });

  afterAll(async () => {
    await app?.end();
    await owner?.end();
  });

  it("shows a tenant only its own contacts", async () => {
    const rows = await withTenant(app, tenantA, (tx) => tx`select phone from contacts`);
    expect(rows.map((r) => r.phone)).toEqual(["+911111111111"]);
  });

  it("shows nothing when no tenant is set", async () => {
    expect(await app`select * from contacts`).toHaveLength(0);
    expect(await app`select * from tenants`).toHaveLength(0);
  });

  it("refuses to write a row into another tenant", async () => {
    await expect(
      withTenant(app, tenantA, (tx) => tx`insert into contacts (tenant_id, phone) values (${tenantB}, '+933333333333')`),
    ).rejects.toThrow(/row-level security/);
  });

  it("cannot update or delete another tenant's rows", async () => {
    const upd = await withTenant(app, tenantA, (tx) => tx`update contacts set name = 'x' where tenant_id = ${tenantB}`);
    const del = await withTenant(app, tenantA, (tx) => tx`delete from contacts where tenant_id = ${tenantB}`);
    expect(upd.count).toBe(0);
    expect(del.count).toBe(0);
  });

  it("does not let the app read the audit log", async () => {
    await withTenant(app, tenantA, (tx) => tx`insert into audit_log (tenant_id, action) values (${tenantA}, 'test')`);
    await expect(withTenant(app, tenantA, (tx) => tx`select * from audit_log`)).rejects.toThrow(/permission denied/);
  });

  it("resolves a connection's tenant without a tenant context", async () => {
    const [conn] = await owner`insert into channel_connections (tenant_id, channel, vendor, display_name)
      values (${tenantB}, 'whatsapp', 'meta', 'Beta WA') returning id`;
    const rows = await app`select * from resolve_connection(${conn!.id})`;
    expect(rows[0]?.tenant_id).toBe(tenantB);
  });

  it("rejects a non-UUID tenant id before touching the database", async () => {
    await expect(withTenant(app, "' or 1=1 --", async () => 1)).rejects.toThrow(/UUID/);
  });
});
