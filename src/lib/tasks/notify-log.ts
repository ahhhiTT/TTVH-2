import "server-only";

// Delivery log of the Lark bot and the alert when sends fail.
// Each run (scheduled slot, assign, hand-over) that tried to send is kept in tk_settings
// under key "notify_log" (last 40 runs, no schema change). When people could not be
// reached, the admins (who can open Settings) get one Lark card, at most once a day for
// the same person and reason, so a person who never signed in with Lark does not
// trigger an alert at every slot. If the bot itself is down the alert cannot go out
// either: the log on /settings/tasks?tab=notify still shows it.

import type { Data } from "../data/dataset";
import { supabase } from "../db/supabase";
import { dictionaries } from "../i18n/dictionaries";
import { card, plain, sendCard } from "../lark-bot";
import { canOpen } from "../rbac";
import { vnNow } from "./time";

export interface Fail {
  personId: string;
  name: string;
  error: string;
}
export interface Run {
  at: string;
  kind: string; // plan | hour | checkout | summary | assign | deleg
  sent: number;
  failed: number;
  fails: Fail[];
  alerted: boolean;
}
interface Log {
  runs: Run[];
  alertDay: string | null;
  alertKeys: string[];
}

const KEY = "notify_log";
const g = globalThis as unknown as { __tkNotifyLog?: Log };
const empty = (): Log => ({ runs: [], alertDay: null, alertKeys: [] });

export async function readLog(): Promise<Log> {
  const db = supabase();
  if (!db) return g.__tkNotifyLog ?? empty();
  const { data } = await db.from("tk_settings").select("value").eq("key", KEY).maybeSingle();
  return { ...empty(), ...((data?.value as Partial<Log>) ?? {}) };
}
async function writeLog(log: Log) {
  const db = supabase();
  if (!db) {
    g.__tkNotifyLog = log;
    return;
  }
  const { error } = await db.from("tk_settings").upsert({ key: KEY, value: log, updated_at: new Date().toISOString() });
  if (error) console.error("[tasks-notify] log write failed", error.message);
}

// Human reason for an error code (shown in the alert and the log).
export function reasonOf(error: string) {
  const R = dictionaries.vi.tasksNotify.reasons;
  return (R as Record<string, string>)[error] ?? R.code.replace("{code}", error);
}

export async function recordRun(d: Data, kind: string, o: { sent: number; failed: number; fails: Fail[] }) {
  if (!o.sent && !o.failed) return;
  // Without the app keys nothing is sent by design: not a failure worth alerting.
  const fails = o.fails.filter((f) => f.error !== "not_configured");
  const log = await readLog();
  const { day } = vnNow();
  if (log.alertDay !== day) {
    log.alertDay = day;
    log.alertKeys = [];
  }
  const fresh = fails.filter((f) => !log.alertKeys.includes(`${f.personId}|${f.error}`));
  let alerted = false;
  if (fresh.length) {
    const N = dictionaries.vi.tasksNotify;
    const lines = fresh.map((f) => `• **${plain(f.name)}**: ${reasonOf(f.error)}`).join("\n");
    const body = `${N.alertIntro.replace("{kind}", (N.kinds as Record<string, string>)[kind] ?? kind)}\n${lines}\n\n${N.alertHelp}`;
    const admins = d.listUsers().filter((u) => !u.archivedAt && canOpen(u, "settings") && !fresh.some((f) => f.personId === u.id));
    for (const a of admins) {
      const r = await sendCard({ personId: a.id, name: a.name, emails: [a.personalEmail ?? "", a.email ?? ""] }, card({ color: "red", title: N.alertTitle, body }));
      alerted ||= r.ok;
    }
    if (alerted) log.alertKeys.push(...fresh.map((f) => `${f.personId}|${f.error}`));
  }
  log.runs = [{ at: new Date().toISOString(), kind, sent: o.sent, failed: fails.length, fails, alerted }, ...log.runs].slice(0, 40);
  await writeLog(log);
}
