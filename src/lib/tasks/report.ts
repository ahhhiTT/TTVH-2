import "server-only";

// Period report for Công việc & SLA: per person over a date range (working days only).
// Every figure is computed from the same day build as the task screens. A day counts as
// "with data" when the person ticked a task, locked the plan or checked out; averages and
// rates use those days only, and are null (Chưa có dữ liệu) when there are none.

import type { Data } from "../data/dataset";
import type { User } from "../data/types";
import { buildDay, summarize } from "./engine";
import { personState } from "./load";
import { loadConfig, loadState } from "./store";
import { addDays, isWorkday, vnNow } from "./time";

export interface ReportRow {
  id: string;
  name: string;
  workdays: number; // working days in the range (up to today)
  dataDays: number;
  plannedDays: number;
  checkedOutDays: number;
  avgPts: number | null; // Points earned per day with data
  planAvg: number | null; // planned Points per day with data
  hitDays: number; // days with data on target
  tasks: number;
  done: number;
  na: number;
  due: number; // done + past their time and not done
  onTime: number; // done not late, or late judged objective
  late: number; // done late (not objective) + past their time and not done
  onTimeRate: number | null;
  lateRate: number | null;
  reasons: { text: string; n: number }[]; // most frequent late reasons
}

export const MAX_DAYS = 62;

export async function computeReport(d: Data, people: User[], from: string, to: string): Promise<{ rows: ReportRow[]; target: number; days: string[] }> {
  const cfg = await loadConfig();
  const { day: today, minute } = vnNow();
  const last = to < today ? to : today;
  const days: string[] = [];
  for (let x = from; x <= last && days.length < MAX_DAYS; x = addDays(x, 1)) if (isWorkday(x)) days.push(x);
  const st = await loadState(
    people.map((u) => u.id),
    from,
    last,
  );
  const target = cfg.settings.target;
  const rows = people.map((u) => {
    const r: ReportRow = {
      id: u.id,
      name: u.name,
      workdays: days.length,
      dataDays: 0,
      plannedDays: 0,
      checkedOutDays: 0,
      avgPts: null,
      planAvg: null,
      hitDays: 0,
      tasks: 0,
      done: 0,
      na: 0,
      due: 0,
      onTime: 0,
      late: 0,
      onTimeRate: null,
      lateRate: null,
      reasons: [],
    };
    let earned = 0;
    let plan = 0;
    const reasons = new Map<string, number>();
    for (const day of days) {
      const state = personState(d, cfg, st, u.id, day);
      const ds = state.days.find((x) => x.day === day);
      const has = state.marks.some((m) => m.day === day) || !!ds?.plannedAt || !!ds?.checkedOutAt;
      if (ds?.plannedAt) r.plannedDays++;
      if (ds?.checkedOutAt) r.checkedOutDays++;
      if (!has) continue;
      r.dataDays++;
      const list = buildDay({ day, today, now: minute, settings: cfg.settings, templates: cfg.templates, state });
      const s = summarize(list);
      earned += s.earned;
      plan += s.plan;
      if (s.earned >= target) r.hitDays++;
      r.tasks += s.n;
      r.done += s.done;
      r.na += list.filter((x) => x.status === "na").length;
      const doneLate = list.filter((x) => x.status === "done" && x.lateReason && x.lateKind !== "objective");
      r.due += s.done + s.late;
      r.onTime += s.done - doneLate.length;
      r.late += doneLate.length + s.late;
      for (const x of list) if (x.status === "done" && x.lateReason) reasons.set(x.lateReason.trim(), (reasons.get(x.lateReason.trim()) ?? 0) + 1);
    }
    if (r.dataDays) {
      r.avgPts = Math.round((earned / r.dataDays) * 10) / 10;
      r.planAvg = Math.round((plan / r.dataDays) * 10) / 10;
    }
    if (r.due) {
      r.onTimeRate = r.onTime / r.due;
      r.lateRate = r.late / r.due;
    }
    r.reasons = [...reasons.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([text, n]) => ({ text, n }));
    return r;
  });
  return { rows: rows.sort((a, b) => a.name.localeCompare(b.name)), target, days };
}
