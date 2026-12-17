-- Lark notification schedule for /tasks (Công việc & SLA).
-- Run once in Supabase > SQL Editor, after:
--   1. Database > Extensions: turn on pg_cron and pg_net.
--   2. Vercel > Settings > Environment Variables: TASKS_CRON_SECRET set, then Redeploy.
-- Replace MA_BI_MAT (4 places) with the same value as TASKS_CRON_SECRET.
-- Safe to run again: it removes the old tk-* jobs first.
--
-- Times are UTC (Vietnam = UTC+7). Jobs fire every day; the web skips non-working days
-- (weekends that are not a double-day sale).
--   tk-plan      02:00 UTC = 09:00  remind people who have not locked the plan
--   tk-hour      xx:50 UTC 01-04, 06-09 = 08:50 ... 11:50, 13:50 ... 16:50  open tasks of the hour
--   tk-checkout  10:15 UTC = 17:15  remind check-out
--   tk-summary   10:45 UTC = 17:45  team summary to leaders

select cron.unschedule(jobname) from cron.job where jobname like 'tk-%';

select cron.schedule('tk-plan', '0 2 * * *', $$
  select net.http_post(
    url := 'https://trungtamvanhanh2.vercel.app/api/tasks/notify?slot=plan',
    headers := jsonb_build_object('Authorization', 'Bearer MA_BI_MAT', 'Content-Type', 'application/json'),
    timeout_milliseconds := 30000)
$$);

select cron.schedule('tk-hour', '50 1-4,6-9 * * *', $$
  select net.http_post(
    url := 'https://trungtamvanhanh2.vercel.app/api/tasks/notify?slot=hour',
    headers := jsonb_build_object('Authorization', 'Bearer MA_BI_MAT', 'Content-Type', 'application/json'),
    timeout_milliseconds := 30000)
$$);

select cron.schedule('tk-checkout', '15 10 * * *', $$
  select net.http_post(
    url := 'https://trungtamvanhanh2.vercel.app/api/tasks/notify?slot=checkout',
    headers := jsonb_build_object('Authorization', 'Bearer MA_BI_MAT', 'Content-Type', 'application/json'),
    timeout_milliseconds := 30000)
$$);

select cron.schedule('tk-summary', '45 10 * * *', $$
  select net.http_post(
    url := 'https://trungtamvanhanh2.vercel.app/api/tasks/notify?slot=summary',
    headers := jsonb_build_object('Authorization', 'Bearer MA_BI_MAT', 'Content-Type', 'application/json'),
    timeout_milliseconds := 30000)
$$);

-- Check: select jobname, schedule, active from cron.job where jobname like 'tk-%';
-- Last runs: select j.jobname, d.status, d.start_time from cron.job_run_details d
--   join cron.job j using (jobid) where j.jobname like 'tk-%' order by d.start_time desc limit 20;
-- Stop all: select cron.unschedule(jobname) from cron.job where jobname like 'tk-%';
