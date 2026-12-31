@AGENTS.md

# Marketing Ecom (TTVH2)

Internal management system for UpBase's Operations Center 2 (TTVH2), product name
"Marketing Ecom". Short term: TTVH2 only; long term: an E-commerce Operating System
for the whole Ecom division. Three axes (department, people, brands/stores), each
running Planning, Execution (checklist, SLA) and Report, plus career path / L&D.

## Stack
- Next.js 16 (App Router, Cache Components on), TypeScript, Tailwind v4.
- Data: Supabase (Postgres) through `src/lib/data/dataset.ts`, with the sample seed in
  `src/lib/data/seed.ts` as fallback. See "Data layer" below.
- Auth (`src/lib/auth.ts`): with Supabase configured, email (company or personal) + password.
  Accounts are activated with a one-time code the Director creates on /settings/data (People tab);
  passwords are scrypt hashes, sessions are revocable rows in `sessions`, 5 failed tries per
  15 min lock an email. Without Supabase (local sample) the demo account picker is used.
  Sign in with Lark (`src/lib/lark.ts`, routes `/auth/lark` + `/auth/lark/callback`) is the main
  button: OAuth code + PKCE against a self-built Lark app (env `LARK_APP_ID`, `LARK_APP_SECRET`,
  optional `LARK_TENANT_KEY`); the Lark email or enterprise email must match an active person.
  Without the env vars the button is disabled and email + password stays the way in.
- Bilingual vi/en via `src/lib/i18n/dictionaries.ts` (cookie `ttvh2_locale`).
  Every user-visible string goes in both dictionaries, no hard-coded text.
- `/` is the department homepage (public, richer when signed in). The KPI
  dashboard lives at `/overview`.
- `/reports` is one flow: shared filters (operator -> brand -> platform -> store, then
  time), the DB-backed overview, then each manifest section (`src/lib/reports.ts`) with
  its tools embedded inline. Tool files are served unchanged from `public/reports/`;
  the platform filter only decides which tools show.
- `/brand-hub` (Brand Hub, its own top-level menu item): onboarding requirements per brand/store
  (Brand Guideline, Product Information, JBP, master data), downloadable templates in
  `public/templates/` (built by `scripts/templates/build_onboarding_templates.py`, structure
  only). Raw report files are not listed here: they go straight into the database each week.
  File submission waits for security: brand documents are confidential.
- `/reports/weekly`: TikTok Shop weekly report (Kuties template). Raw exports are parsed in the
  browser (`src/lib/weekly/parse.ts`, detection by column headers, only needed columns read, PII
  never sent) into aggregated facts (`wr_facts`, daily or period). A new file of a kind replaces
  facts of that kind for the dates it covers. Template rows and formulas: `src/lib/weekly/template.ts`;
  plans, costs outside the marketplace, shop health and weekly review are typed into `wr_inputs`
  (month left empty = sum of weeks). Weeks are month-clipped Fri..Thu (`periods.ts`). Per-store
  settings (self channel accounts, product lines for booking) in `stores.report_config`.
- `/tasks` (Công việc & SLA): Point-based daily tasks. Standard tasks are generated on read from
  `tk_templates` x the person's primary store assignments x the date (`src/lib/tasks/engine.ts`,
  frequency rules in `occurs()`); only marks, ad-hoc tasks, day state (plan / check-out) and moves
  are stored (`tk_*` tables, `scripts/tasks/schema.sql`). Point rules confirmed by the Director
  16/12/2026: Cấp 1..6 = 0,5/1/2/4/6/8 Point, Meeting/Learning = minutes / 15, target 32, warning 40.
  A date-based task on a non-working day moves to the working day before (D+1 follow-ups: the
  working day after). Only primary Growth PIC stores generate tasks. Days off (`Settings.holidays`, edited
  on `/settings/tasks`, default 1/1/2027) are not working days even on a double-day sale (`setHolidays`).
  Factor H and Lark calendar sync are TBD. Catalogue is edited on `/settings/tasks`; leaders may edit factor H there for their stores.
  Rules of 30/12/2026 (schema v2, `scripts/tasks/schema_v2.sql`): status "na" (Không áp dụng, reason required) leaves
  the plan (no Point, never late); leaders review late reasons as objective (counted on time) or personal;
  a Growth PIC hands a standard task to the store's Growth Support (`tk_delegations`, today or until taken back).
  From 30/12/2026 (Hoài, pending Director confirmation) a late tick needs no reason: it is just counted late (progress,
  report); leaders classify late ticks (`late_label` set) as objective / personal.
  Deadline (SLA) = task end rounded up to the next full hour (`dueOf`, 9:05 -> 10:00); tasks outside working hours
  (start before 8:00 or end after 17:30) are due 24:00. A task is late when not done by then. The list's "Khung giờ" grouping is by deadline.
  New tasks: store "all" (`ALL_STORES`) makes one task per Growth PIC store of each receiver; an
  assigner may set a time slot or leave it to the receiver. Leaders with no store open on the team view.
  Staff may open the team view read-only (team totals + progress per person; no attention list,
  assigned list, detail table or opening another person's day): Growth team = primary PIC that day + own team.
  `/tasks/report`: per-person report over a date range (max 62 days, working days up to today; `src/lib/tasks/report.ts`):
  avg Point on days with data, % on time / late (objective lates count as on time), target days, plan and check-out usage,
  top late reasons; CSV at `/tasks/report/export`. Leaders see their visible internal people, staff only themselves.
  Lark Calendar (`src/lib/lark-calendar.ts`, `scripts/tasks/schema_v3.sql`): each person connects once from /tasks
  (`/auth/lark?calendar=1`, scopes `calendar:calendar:readonly offline_access`); refresh tokens are stored encrypted
  (key from `LARK_APP_SECRET`) in `lark_tokens`. Sync (on connect, "Đồng bộ lại", before the 9:00 and :50 notify slots)
  caches today-3..today+14 in `tk_calendar_events`; the engine turns events into Meeting tasks (key `lk|<id>`, Point =
  minutes / 15) by the rules on `/settings/tasks?tab=calendar` (`calCounts`, defaults TBD).
  Lark notifications (Director 17/12/2026, `src/lib/tasks/notify.ts`, bot in `src/lib/lark-bot.ts`):
  on assign; 9:00 plan; minute 50 of each hour (8:50-11:50, 13:50-16:50) for open tasks due the coming hour;
  17:15 check-out; 17:45 leader summary. Every message tags the receiver (`MENTION` -> <at id=open_id>).
  Scheduled ones are POSTs from Supabase pg_cron to `/api/tasks/notify?slot=` with
  `TASKS_CRON_SECRET` (`scripts/tasks/notify_cron.sql`); test buttons on `/settings/tasks?tab=notify`.
  Delivery log + failure alert (`src/lib/tasks/notify-log.ts`): every run is logged in `tk_settings` key `notify_log`
  (shown on the notify tab); people not reached are reported to admins by Lark once a day per person and reason.
  Without Supabase the module runs on an in-memory store labelled as sample.
  Browser extension "TTVH2 Công việc" (`extension/`, Chrome/Edge MV3, installed from a file, guide on `/tasks/extension`):
  corner widget on every site (Point vs target, next deadline, tasks by deadline, tick in place) + toolbar badge.
  It calls `/api/ext/day` and `/api/ext/status` (`src/lib/tasks/ext.ts`) with the person's own sign-in cookie and the
  `x-ttvh2-ext` header; ticks go through `setStatus`, "Tạo task" through `createTasks` (`/api/ext/task`), same checks as /tasks. After changing `extension/`, bump the
  manifest version and run `npm run ext:pack` (rebuilds `public/downloads/ttvh2-cong-viec.zip`).
- `/metrics`: metric dictionary for the weekly report (internal roles only), generated into
  `src/lib/metric-dictionary.ts` by `scripts/metrics/build_dictionary.py` from the Director's
  metric file. Never hand-edit the generated file; status is "confirmed" only when the file
  has a confirmed formula.

## Data rules (set by the Director, non-negotiable)
1. Never change business logic without the Director's confirmation.
2. Never generate fake data that a user could mistake for real data. Sample data
   must always be labelled as sample in the UI.
3. If a KPI formula, data source or permission is not confirmed, mark it
   `TBD` / `Not configured` (see `src/lib/kpi-definitions.ts`). Do not guess.
4. Org structure and master data must be configurable from Admin.
5. No hard deletes unless strictly needed: archive / soft delete (`archivedAt`).
6. Every important change keeps an edit history (audit log).
7. Never change the database schema or core KPI logic to fix a short-term UI bug.
8. Never present an insight as a fact. Thresholds, alerts and statuses derived
   from unconfirmed rules are labelled as such.
9. Distinguish Missing Data (`null`, shown as "Chưa có dữ liệu") from Zero (`0`).
   Ratios with a missing input or zero denominator are `null`, never `0`.
10. Report tools in `public/reports/` are the Director's files: do not edit their
    logic. Wrap them, do not rewrite them. English copies in `public/reports/en/`
    are generated by `scripts/report-i18n/` (see its README); never hand-edit them.
    Approved exception (Director, 2026-10-08): each tool loads `public/reports/_bridge.js`
    to show the dashboard's shared filter. Time filtering applies only where agreed:
    rows mode in hd2_video_koc (video post time), hd3_live_shopee (session start),
    hd3_live_tiktok (Start Time), sp_shopee (order date); calc mode in sp_po_ton_kho
    (calculation date = period end); none in HTMLCAMP, campaign_livestream_detail, sp_tiktok.
    Hooks in tool files are ASCII-only so translation token ids do not shift.

## Data layer
- `src/lib/data/dataset.ts`: `getData()` returns one snapshot per request. Reads Supabase
  (server-only secret key, cached with tag `dataset`, 1 min) or falls back to the in-code
  seed when `SUPABASE_SECRET_KEY` is missing. The UI shows which source is in use.
- Supabase project `marketing-ecom` (ref tgtcyvbwvwdhoxgfqvhk). RLS on, no policies: only the
  server reads/writes. Sample data: `scripts/sample-data/generate.ts` (master) then
  `scripts/sample-data/metrics.sql` (daily metrics + monthly targets).
- Admin `/settings/data`: writes need Supabase (real sign-in). Every write adds an
  `audit_log` row (before/after); records are archived (`archived_at`), never deleted;
  assignments are closed with `valid_to`, not removed.
- Periods (`src/lib/period.ts`): mtd = 1st..date, week = Fri..Thu, month, custom. Comparison =
  previous period of same kind (basis TBD). Monthly target only for mtd/month; split for
  week/custom is TBD.
- Report engine (`src/lib/report.ts`): store-day Missing counts, scope filters limited to
  what the viewer can see; operator attribution = full store figures (TBD).

## UI rules
- No icon library and no emoji. Any graphic is hand-written inline SVG
  (`src/components/svg.tsx`): status marks, diagrams, charts, logo.
- Numbers (Director 2026-10-23): full values, never compacted to tỷ/tr; "." thousands,
  "," decimals, max 2 decimals; % always 2 decimals. Use `src/lib/format.ts`.
- Plain, factual copy. No AI-style phrasing, no em dashes in UI text.
- Visual style follows the live expo.dev (checked 2026-10-08) on top of the tokens in
  `docs/DESIGN.md`: colors are CSS variables in `globals.css`; black is the only CTA
  color; Inter 600 for headings; pill buttons (rounded-full); 16px cards; 28–40px
  bento panels (`Panel` in `src/components/expo.tsx`); scroll reveal via `Reveal`;
  every animation is disabled under prefers-reduced-motion.
  Interaction feedback (`src/components/interactions.tsx`, mounted in the root layout): top progress bar + busy
  cursor while Next requests run (navigations, server actions; prefetches ignored), the submitting button gets
  `data-pending` (spinner, no double submit), corner toast via `showToast()` or after a settings save (`?ok=`).
  Page skeletons in `loading.tsx` (`src/components/skeleton.tsx`), `CountUp` on StatTile values. Motion CSS is
  at the end of `globals.css` ("Interaction feedback"), with its reduced-motion block.
  Status is never color-only (shape + label).
- Two themes, light and dark. Dark values live in `globals.css` (both the
  `prefers-color-scheme` block and `:root[data-theme="dark"]`, keep them in sync).
  Use tokens (`bg-canvas`, `text-ink`, `text-on-primary`), never raw hex.
- Navigation is a horizontal top bar with dropdown groups (`TopNav` in
  `src/components/top-nav.tsx`); below `lg` it becomes a slide-in drawer (`MobileNav`).
  Every page must work at 375px wide.

## Access rules
- Every app page goes through `requireUser()` and the `rbac.ts` helpers. Never read
  `Data` lists directly in a page without filtering by `visibleStoreIds` /
  `visibleUserIds`. Out-of-scope records return `notFound()` (same as missing).
- The public homepage shows only public information (UpBase public figures,
  roles, process). Names and internal data appear only when signed in.

## Commands
- `npm run dev`: local dev at http://localhost:3000
- `npm run build`: must pass before any deploy
- `npm run lint`
- `npm test`: rule checks for the task engine and Lark Calendar helpers (`src/**/*.test.ts`, node:test via tsx).

## Deploy
Push to `main` on github.com/ahhhiTT/TTVH-2; Vercel project `trungtamvanhanh2`
builds automatically. Set `DEMO_PASSWORD` to enable the password gate in `src/proxy.ts`.
