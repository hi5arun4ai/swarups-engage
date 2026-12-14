# Swarups NXT Engage

Multi-tenant omnichannel messaging dashboard. Plan: https://claude.ai/artifact/857ncpr1dDx26dA5vhLFcZ

## Layout
- `apps/web` Next.js 16 (App Router, Cache Components on). Dashboard + API. Read `apps/web/AGENTS.md` before writing Next code: this Next version differs from older docs.
- `apps/worker` BullMQ worker: inbound processing, sends, campaigns. Bundled with tsup.
- `packages/core` vendor-neutral types, the `ChannelAdapter` interface, edge-to-core HMAC signing.
- `packages/db` SQL migrations (source of truth), `withTenant()` helper, migration runner.
- `edge/webhook-inbox` Cloudflare Worker + D1 that stores vendor webhooks and forwards them signed.
- `infra` Docker Compose (dev and prod), Postgres init, backup and restore scripts.

## Rules
- Tenant data is only read or written inside `withTenant(sql, tenantId, fn)`. Every tenant table has `tenant_id` and an RLS policy; add both for any new tenant table, and extend `packages/db/src/rls.test.ts`.
- App and worker connect as `engage_app` (no BYPASSRLS). Migrations run as `engage_owner`. Never give the app the owner URL.
- New migrations are new files `NNNN_name.sql`; never edit an applied one.
- Vendors are reached only through a `ChannelAdapter`. No vendor-specific code in inbox, contacts or campaign code.
- n8n is internal only. Clients must never build or configure n8n workflows (n8n Sustainable Use License).
- Secrets live in `.env` / `infra/.env` (git-ignored) or Wrangler secrets. Never commit them.

## Commands
- `docker compose -f infra/compose.dev.yml up -d` then `pnpm db:migrate && pnpm db:seed && pnpm dev`
- `pnpm typecheck`, `pnpm test` (RLS tests need TEST_OWNER_URL and TEST_APP_URL, see the test file)
