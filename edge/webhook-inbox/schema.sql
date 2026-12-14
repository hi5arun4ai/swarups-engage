-- D1 table that holds every vendor webhook until the core confirms it.
create table if not exists events (
  id           text primary key,
  received_at  text not null,
  path         text not null,
  method       text not null,
  headers      text not null,
  body         text not null,
  status       text not null default 'pending',  -- pending | delivered | dead
  attempts     integer not null default 0,
  last_error   text,
  next_try_at  text not null,
  delivered_at text
);
create index if not exists events_pending_idx on events (status, next_try_at);
