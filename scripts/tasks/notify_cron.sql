-- Lark notification schedule for /tasks (Công việc & SLA).
-- Needs the pg_cron and pg_net extensions (enabled 2026-12-18 by the migration below).
-- The shared secret is NOT in this file: each job reads it from Supabase Vault at run time.
-- One-time setup by a person (never paste the value into code or chat):
--   1. Supabase > Project Settings > Vault > Add new secret: name tasks_cron_secret, value = a long random string.
--   2. Vercel > Settings > Environment Variables: TASKS_CRON_SECRET = the same value, then Redeploy.
-- Until both are set the calls are refused (401) and nothing is sent.
-- Safe to run again: it removes the old tk-* jobs first.
--
-- Times are UTC (Vietnam = UTC+7). Jobs fire every day; the web skips non-working days.
--   tk-plan      02:00 UTC = 09:00  remind people who have not locked the plan
--   tk-hour-am/pm  08:50 ... 11:50 and 14:20 ... 17:20 (minute 50 of each one-hour slot)  open tasks of the slot
--   tk-checkout  10:15 UTC = 17:15  remind check-out
--   tk-summary   10:45 UTC = 17:45  team summary to leaders

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- One call: POST /api/tasks/notify?slot=<slot> with the secret from Vault.
create or replace function public.tk_notify(slot text) returns void
language plpgsql security definer set search_path = public, extensions as $fn$
declare secret text;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'tasks_cron_secret';
  if secret is null then return; end if;  -- not set up yet: do nothing
  perform net.http_post(
    url := 'https://trungtamvanhanh2.vercel.app/api/tasks/notify?slot=' || slot,
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret, 'Content-Type', 'application/json'),
    timeout_milliseconds := 30000);
end $fn$;
revoke all on function public.tk_notify(text) from public, anon, authenticated;

select cron.unschedule(jobname) from cron.job where jobname like 'tk-%';
select cron.schedule('tk-plan', '0 2 * * *', $$select public.tk_notify('plan')$$);
-- Minute 50 of each one-hour slot: 08:50 ... 11:50 (01:50-04:50 UTC), 14:20 ... 17:20 (07:20-10:20 UTC).
select cron.schedule('tk-hour-am', '50 1-4 * * *', $$select public.tk_notify('hour')$$);
select cron.schedule('tk-hour-pm', '20 7-10 * * *', $$select public.tk_notify('hour')$$);
select cron.schedule('tk-checkout', '15 10 * * *', $$select public.tk_notify('checkout')$$);
select cron.schedule('tk-summary', '45 10 * * *', $$select public.tk_notify('summary')$$);

-- Check: select jobname, schedule, active from cron.job where jobname like 'tk-%';
-- Last runs: select j.jobname, d.status, d.start_time from cron.job_run_details d
--   join cron.job j using (jobid) where j.jobname like 'tk-%' order by d.start_time desc limit 20;
-- Stop all: select cron.unschedule(jobname) from cron.job where jobname like 'tk-%';
