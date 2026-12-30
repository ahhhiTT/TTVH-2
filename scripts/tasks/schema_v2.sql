-- Công việc & SLA, schema v2 (run once in Supabase > SQL Editor, after schema.sql).
-- Adds, without touching existing rows:
--   * status 'na' (Không áp dụng) with its reason
--   * leader review of late reasons (objective / personal)
--   * tk_delegations: a Growth PIC hands a standard task of a store to its Growth Support
-- Safe to run again.

alter table tk_marks drop constraint if exists tk_marks_status_check;
alter table tk_marks add constraint tk_marks_status_check
  check (status in ('todo', 'doing', 'blocked', 'done', 'na'));

alter table tk_marks add column if not exists na_reason text;            -- required with status 'na'
alter table tk_marks add column if not exists late_kind text
  check (late_kind in ('objective', 'personal'));                        -- set by a leader
alter table tk_marks add column if not exists late_reviewed_by text references people (id);
alter table tk_marks add column if not exists late_reviewed_at timestamptz;
create index if not exists tk_marks_late_open on tk_marks (day) where late_reason is not null and late_kind is null;

create table if not exists tk_delegations (
  id bigint generated always as identity primary key,
  store_id text not null references stores (id),
  template_id text not null,           -- tk_templates.id
  from_person text not null references people (id),   -- Growth PIC
  to_person text not null references people (id),     -- Growth Support of the store
  valid_from date not null,
  valid_to date,                       -- null = until taken back
  note text,
  created_by text not null references people (id),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);
create index if not exists tk_delegations_from on tk_delegations (from_person) where archived_at is null;
create index if not exists tk_delegations_to on tk_delegations (to_person) where archived_at is null;

alter table tk_delegations enable row level security;
