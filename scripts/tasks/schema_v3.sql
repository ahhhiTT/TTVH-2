-- Công việc & SLA, schema v3 (Lark Calendar -> Meeting tasks). Run once in the Supabase
-- SQL editor after schema.sql and schema_v2.sql. Safe to run again.

-- Lark user tokens for reading each person's calendar. Tokens are encrypted by the app
-- (AES-256-GCM, key derived from LARK_APP_SECRET) before they are stored.
create table if not exists lark_tokens (
  person_id text primary key references people (id),
  refresh_token text not null,          -- encrypted
  refresh_expires_at timestamptz,
  access_token text,                    -- encrypted
  access_expires_at timestamptz,
  scope text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revoked_at timestamptz,               -- disconnected by the person, or the token stopped working
  last_sync_at timestamptz,
  last_error text
);
alter table lark_tokens enable row level security;

-- Cache of calendar events, one row per event per day (Vietnam time). Replaced on each
-- sync for the synced window; ticks on these tasks live in tk_marks (key "lk|<id>").
create table if not exists tk_calendar_events (
  person_id text not null references people (id),
  event_id text not null,               -- Lark instance id + '@' + day
  day date not null,
  start_minute int,
  end_minute int,
  all_day boolean not null default false,
  title text not null,
  rsvp text,                            -- accept | tentative | needs_action | decline | null
  organizer boolean not null default false,
  synced_at timestamptz not null default now(),
  primary key (person_id, event_id)
);
create index if not exists tk_calendar_events_day on tk_calendar_events (person_id, day);
alter table tk_calendar_events enable row level security;
