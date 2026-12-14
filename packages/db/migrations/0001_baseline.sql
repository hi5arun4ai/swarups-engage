-- Baseline schema for Swarups NXT Engage.
-- Tenancy: every tenant-owned table has tenant_id and a row-level security policy
-- that only shows rows where tenant_id = app.tenant_id (set per transaction by withTenant()).
-- The app connects as engage_app, which does not bypass RLS. Migrations run as the owner.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'engage_app') then
    raise exception 'role engage_app must exist before migrating (see infra/postgres/init)';
  end if;
end $$;

create or replace function current_tenant_id() returns uuid
language sql stable as $$
  select nullif(current_setting('app.tenant_id', true), '')::uuid
$$;

create or replace function touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

-- Platform-level tables (no tenant) ---------------------------------------

create table tenants (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  name        text not null,
  status      text not null default 'active' check (status in ('active', 'suspended', 'closed')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table app_users (
  id                 uuid primary key default gen_random_uuid(),
  email              text not null unique,
  name               text,
  is_platform_admin  boolean not null default false,
  created_at         timestamptz not null default now()
);

-- Raw webhooks forwarded by the Cloudflare inbox, before they are matched to a tenant.
create table inbound_events (
  id            uuid primary key,             -- event id assigned at the edge (idempotency key)
  received_at   timestamptz not null,
  path          text not null,
  method        text not null,
  headers       jsonb not null,
  body          text not null,
  status        text not null default 'received' check (status in ('received', 'processed', 'ignored', 'failed')),
  attempts      int not null default 0,
  error         text,
  created_at    timestamptz not null default now(),
  processed_at  timestamptz
);
create index inbound_events_status_idx on inbound_events (status, received_at);

-- Tenant-owned tables -----------------------------------------------------

create table memberships (
  tenant_id   uuid not null references tenants(id) on delete cascade,
  user_id     uuid not null references app_users(id) on delete cascade,
  role        text not null check (role in ('owner', 'agent')),
  created_at  timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

create table channel_connections (
  id                     uuid primary key default gen_random_uuid(),
  tenant_id              uuid not null references tenants(id) on delete cascade,
  channel                text not null check (channel in ('whatsapp', 'webchat', 'sms', 'rcs', 'voice', 'email')),
  vendor                 text not null,
  display_name           text not null,
  status                 text not null default 'active' check (status in ('active', 'paused', 'disconnected')),
  settings               jsonb not null default '{}',
  credentials_encrypted  text,                 -- AES-GCM ciphertext; key lives outside the database
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create index channel_connections_tenant_idx on channel_connections (tenant_id);

create table contacts (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references tenants(id) on delete cascade,
  name            text,
  phone           text,                       -- E.164, e.g. +919800000000
  email           text,
  tags            text[] not null default '{}',
  opt_in_status   text not null default 'unknown' check (opt_in_status in ('unknown', 'opted_in', 'opted_out')),
  opt_in_at       timestamptz,
  source_channel  text,
  attributes      jsonb not null default '{}',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (tenant_id, phone),
  unique (tenant_id, email)
);

create table conversations (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         uuid not null references tenants(id) on delete cascade,
  contact_id        uuid not null references contacts(id) on delete cascade,
  connection_id     uuid not null references channel_connections(id),
  channel           text not null,
  status            text not null default 'open' check (status in ('open', 'pending', 'closed')),
  assigned_user_id  uuid references app_users(id),
  last_inbound_at   timestamptz,               -- drives the WhatsApp 24-hour window guard
  last_message_at   timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index conversations_inbox_idx on conversations (tenant_id, status, last_message_at desc);

create table messages (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null references tenants(id) on delete cascade,
  conversation_id    uuid not null references conversations(id) on delete cascade,
  direction          text not null check (direction in ('inbound', 'outbound')),
  content            jsonb not null,
  status             text not null default 'queued' check (status in ('queued', 'sent', 'delivered', 'read', 'failed', 'received')),
  vendor_message_id  text,
  client_message_id  text,                     -- idempotency key for outbound sends
  error              text,
  created_at         timestamptz not null default now(),
  unique (tenant_id, client_message_id)
);
create index messages_conversation_idx on messages (conversation_id, created_at);
create index messages_vendor_idx on messages (vendor_message_id);

create table audit_log (
  id             bigserial primary key,
  tenant_id      uuid references tenants(id) on delete set null,
  actor_user_id  uuid references app_users(id),
  action         text not null,
  details        jsonb not null default '{}',
  at             timestamptz not null default now()
);

create trigger tenants_touch before update on tenants for each row execute function touch_updated_at();
create trigger channel_connections_touch before update on channel_connections for each row execute function touch_updated_at();
create trigger contacts_touch before update on contacts for each row execute function touch_updated_at();
create trigger conversations_touch before update on conversations for each row execute function touch_updated_at();

-- Row-level security ------------------------------------------------------

alter table tenants enable row level security;
alter table tenants force row level security;
create policy tenant_self on tenants
  using (id = current_tenant_id()) with check (id = current_tenant_id());

do $$
declare t text;
begin
  foreach t in array array['memberships', 'channel_connections', 'contacts', 'conversations', 'messages'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id())', t);
  end loop;
end $$;

-- The app may append audit rows for its own tenant, but never read or change them.
alter table audit_log enable row level security;
alter table audit_log force row level security;
create policy audit_insert on audit_log for insert with check (tenant_id is null or tenant_id = current_tenant_id());

-- Cross-tenant lookups the worker needs, run as the owner (security definer) ---

-- Which tenant owns a connection? Used to route an inbound webhook before any tenant is known.
create or replace function resolve_connection(p_connection_id uuid)
returns table (tenant_id uuid, channel text, vendor text, status text)
language sql stable security definer set search_path = public as $$
  select c.tenant_id, c.channel, c.vendor, c.status from channel_connections c where c.id = p_connection_id
$$;
revoke all on function resolve_connection(uuid) from public;

-- Grants ------------------------------------------------------------------

grant usage on schema public to engage_app;
grant select, insert, update, delete on tenants, app_users, inbound_events, memberships,
  channel_connections, contacts, conversations, messages to engage_app;
grant insert on audit_log to engage_app;
grant usage on sequence audit_log_id_seq to engage_app;
grant execute on function current_tenant_id(), resolve_connection(uuid) to engage_app;
