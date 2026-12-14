import postgres from "postgres";

export type Sql = postgres.Sql;
export type TenantTx = postgres.TransactionSql;

/** Connect as the app role (engage_app). That role is subject to row-level security. */
export function createDb(url: string, opts: postgres.Options<Record<string, never>> = {}): Sql {
  return postgres(url, { max: 10, idle_timeout: 30, ...opts });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Run fn inside a transaction scoped to one tenant. Row-level security policies
 * read app.tenant_id, so every query in fn can only see and write that tenant's rows.
 * Always use this for tenant data; never query tenant tables on the bare pool.
 */
export async function withTenant<T>(sql: Sql, tenantId: string, fn: (tx: TenantTx) => Promise<T>): Promise<T> {
  if (!UUID_RE.test(tenantId)) throw new Error("withTenant: tenantId must be a UUID");
  return sql.begin(async (tx) => {
    await tx`select set_config('app.tenant_id', ${tenantId}, true)`;
    return fn(tx);
  }) as Promise<T>;
}
