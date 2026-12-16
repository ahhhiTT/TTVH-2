-- Công việc & SLA (/tasks): tables for the Point-based daily task system.
-- Run once in the Supabase SQL editor (project marketing-ecom). Then the Director opens
-- /settings/tasks and loads the default catalogue (src/lib/tasks/catalog.ts) with one click.
-- Re-runnable: every statement is "if not exists".
--
-- Design notes
--   * Standard tasks are NOT stored per day. They are generated on read from
--     tk_templates x the person's primary store assignments x the date
--     (src/lib/tasks/engine.ts). Only what people do with them is stored (tk_marks).
--   * Ad-hoc tasks (self-created, assigned by a leader, pasted, meetings) are rows in tk_adhoc.
--   * Same convention as the rest of the schema: RLS on, no policies, only the
--     server (secret key) reads and writes. Nothing is hard-deleted: archived_at.
--   * Every important change also writes audit_log (entity = tk_*).

-- Levels (Cấp 1..6 + Theo lịch Lark) and global settings (target, warning threshold).
create table if not exists tk_settings (
  key text primary key,
  value jsonb not null,
  updated_by text references people (id),
  updated_at timestamptz not null default now()
);

-- Standard task catalogue (the "Task theo Category" sheet).
create table if not exists tk_templates (
  id text primary key,                 -- stable code, e.g. d_ads1
  name text not null,
  grp text not null,                   -- Report ngày, Checking, Execution, Campaign...
  level text not null,                 -- C1..C6
  apply_h boolean not null default false,
  freq text not null,                  -- "Hằng ngày", "Thứ 6 hàng tuần", "Ngày 1, 11, 21 hàng tháng", "D-1 hàng tháng"...
  pin_minute integer,                  -- fixed start (minutes from 00:00), null = packed from 08:00
  note text,
  sort integer not null default 0,
  archived_at timestamptz,
  updated_by text references people (id),
  updated_at timestamptz not null default now()
);

-- Ad-hoc task suggestions shown in the create dialog ("Gợi ý task phát sinh").
create table if not exists tk_suggestions (
  id bigint generated always as identity primary key,
  name text not null,
  grp text not null,
  level text not null,
  apply_h boolean not null default false,
  sort integer not null default 0,
  archived_at timestamptz
);

-- Store difficulty factor H. TBD: every store is 1.0 until the Director sets values.
create table if not exists tk_store_factors (
  store_id text primary key references stores (id),
  h numeric(4, 2) not null default 1.0 check (h > 0 and h <= 5),
  updated_by text references people (id),
  updated_at timestamptz not null default now()
);

-- What a person did with a task on a day. task_key:
--   standard: "<YYYY-MM-DD>|<store_id>|<template_id>"
--   ad-hoc:   "a<id>" or, for an occurrence of a repeating one, "a<id>@<YYYY-MM-DD>"
create table if not exists tk_marks (
  person_id text not null references people (id),
  task_key text not null,
  day date not null,
  status text not null default 'todo' check (status in ('todo', 'doing', 'blocked', 'done')),
  done_at timestamptz,
  late_reason text,                    -- required when a late task is ticked done
  late_label text,                     -- how late it was at that moment, e.g. "1h05"
  updated_by text references people (id),
  updated_at timestamptz not null default now(),
  primary key (person_id, task_key)
);
create index if not exists tk_marks_day on tk_marks (day);

create table if not exists tk_adhoc (
  id bigint generated always as identity primary key,
  person_id text not null references people (id),   -- who does it
  day date not null,                                -- first (or only) day
  name text not null,
  store_id text references stores (id),
  grp text not null,
  level text not null,                              -- C1..C6 or LARK (meeting/learning: minutes / 15)
  apply_h boolean not null default false,
  start_minute integer check (start_minute between 0 and 1439),   -- null = not scheduled yet
  end_minute integer check (end_minute between 1 and 1440),
  repeat text not null default 'none' check (repeat in ('none', 'daily', 'weekly')),
  skip_days date[] not null default '{}',           -- occurrences removed from a repeating task
  source text not null check (source in ('self', 'assigned', 'paste', 'moved')),
  assigned_by text references people (id),
  moved_from date,
  goal text,
  created_by text not null references people (id),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists tk_adhoc_person_day on tk_adhoc (person_id, day);

-- Day state: plan locked, check-out (with what check-out moved, so it can be reopened).
create table if not exists tk_days (
  person_id text not null references people (id),
  day date not null,
  planned_at timestamptz,
  checked_out_at timestamptz,
  left_count integer,
  moved jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  primary key (person_id, day)
);

-- Moves to another day (with the written reason), for the moved-task rate.
create table if not exists tk_moves (
  id bigint generated always as identity primary key,
  person_id text not null references people (id),
  task_key text not null,
  from_day date not null,
  to_day date not null,
  reason text not null,
  note text,
  created_by text not null references people (id),
  created_at timestamptz not null default now(),
  undone_at timestamptz                 -- set when a check-out is reopened
);
create index if not exists tk_moves_person_day on tk_moves (person_id, from_day);

alter table tk_settings enable row level security;
alter table tk_templates enable row level security;
alter table tk_suggestions enable row level security;
alter table tk_store_factors enable row level security;
alter table tk_marks enable row level security;
alter table tk_adhoc enable row level security;
alter table tk_days enable row level security;
alter table tk_moves enable row level security;
