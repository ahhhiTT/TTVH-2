// Task engine: which standard tasks happen on a day, where they sit in the day,
// how many Point each one is worth, and the day totals. Pure functions, used by
// the server (actions, team views) and the browser (instant updates).
//
// Rules confirmed by the Director (Point system, 16/12/2026):
//   1 Point = 15 minutes, rounded to 1 decimal. Cấp 1..6 = 5/15/30/60/90/120 minutes
//   = 0,5/1/2/4/6/8 Point. Meeting and Learning ("Theo lịch Lark") = real minutes / 15.
//   Target 32 Point per person per day, above 40 the leader reviews the day.
//   Standard tasks are generated per primary store (Growth PIC only, Director 16/12/2026);
//   their time slot is fixed.
//   Factor H multiplies tasks marked "Áp dụng H": values are TBD (1,0 until set).

import { DAY_END, DAY_START, dueOf, GROUP_COMPANY, GROUP_MEETING, WORK, WORK_MINUTES } from "./catalog";
import { addDays, isDoubleDay, isWorkday, parseDay, weekday } from "./time";
import type { Adhoc, AnyLevel, CalendarRules, CalEvent, Delegation, LevelCode, PersonState, Settings, StoreRef, TaskItem, Template } from "./types";

export const roundPt = (n: number) => Math.round(n * 10) / 10;

export function levelMinutes(settings: Settings, level: AnyLevel) {
  if (level === "LARK") return 15;
  return settings.levels.find((l) => l.code === level)?.minutes ?? 15;
}

export function points(settings: Settings, level: AnyLevel, minutes: number, factor = 1) {
  if (level === "LARK") return roundPt(minutes / 15);
  const base = settings.levels.find((l) => l.code === level)?.points ?? 0;
  return roundPt(base * factor);
}

// "Task phát sinh khác": level suggested from the planned duration.
export function levelFromMinutes(m: number): LevelCode {
  return m <= 15 ? "C2" : m <= 30 ? "C3" : m <= 60 ? "C4" : m <= 90 ? "C5" : "C6";
}

// Frequency text from the catalogue -> does the rule name this calendar date?
function matches(f: string, day: string) {
  const date = parseDay(day).getDate();
  if (f === "Hằng ngày") return true;
  if (f.startsWith("Thứ 6")) return weekday(day) === 5;
  if (f.startsWith("Ngày cuối")) return addDays(day, 1).endsWith("-01");
  if (f === "Linh hoạt") return false;
  if (/D-1/.test(f) && isDoubleDay(addDays(day, 1))) return true;
  if (/D\+1/.test(f) && isDoubleDay(addDays(day, -1))) return true;
  if (/DDay|đôi/i.test(f) && isDoubleDay(day)) return true;
  return (f.replace(/D[-+]1/g, "").match(/\d+/g) ?? []).map(Number).includes(date);
}

// Does the task happen on this working day? A date-based task whose date falls on a
// non-working day moves to the last working day before it (Director, 16/12/2026).
// Follow-up tasks ("D+1 ...": report and clean-up after a campaign) cannot run before
// the campaign, so they move to the next working day instead.
export function occurs(freq: string, day: string) {
  const f = freq.trim();
  if (!isWorkday(day)) return false;
  if (matches(f, day)) return true;
  if (f === "Hằng ngày" || f.startsWith("Thứ 6")) return false;
  if (/D\+1/.test(f)) {
    for (let d = addDays(day, -1); !isWorkday(d); d = addDays(d, -1)) if (matches(f, d)) return true;
    return false;
  }
  for (let d = addDays(day, 1); !isWorkday(d); d = addDays(d, 1)) if (matches(f, d)) return true;
  return false;
}

export function adhocOn(a: Adhoc, day: string) {
  if (a.archivedAt || a.skipDays.includes(day)) return false;
  if (a.day === day) return true;
  if (a.repeat === "none" || day < a.day) return false;
  return a.repeat === "daily" ? isWorkday(day) : weekday(day) === weekday(a.day);
}

export const adhocKey = (a: Adhoc, day: string) => (a.repeat !== "none" && a.day !== day ? `a${a.id}@${day}` : `a${a.id}`);
export const stdKey = (day: string, storeId: string, templateId: string) => `${day}|${storeId}|${templateId}`;

export const delegationOn = (x: Delegation, day: string) => x.validFrom <= day && (x.validTo === null || day <= x.validTo);

const inWork = (a: number, b: number) => WORK.some(([x, y]) => a >= x && b <= y);

// Lark Calendar rules. TBD until the Director confirms: accepted and "maybe" count,
// not answered, all-day and outside working hours do not.
export const DEFAULT_CAL_RULES: CalendarRules = { accepted: true, tentative: true, noReply: false, allDay: false, outside: false };
export const calKey = (id: string) => `lk|${id}`;

export function calCounts(e: CalEvent, rules: CalendarRules = DEFAULT_CAL_RULES) {
  if (e.rsvp === "decline") return false;
  if (e.allDay) {
    if (!rules.allDay) return false;
  } else if (!rules.outside && e.start !== null && e.end !== null && (e.end <= DAY_START || e.start >= DAY_END)) return false;
  if (e.organizer || e.rsvp === "accept") return rules.accepted;
  if (e.rsvp === "tentative") return rules.tentative;
  return rules.noReply; // needs_action or unknown
}

export interface BuildInput {
  day: string;
  today: string;
  now: number; // minutes, Vietnam time
  settings: Settings;
  templates: Template[];
  state: PersonState;
}

export function buildDay({ day, today, now, settings, templates, state }: BuildInput): TaskItem[] {
  const marks = new Map(state.marks.map((m) => [m.key, m]));
  const factor = new Map(state.stores.map((s) => [s.id, s.h]));
  const list: TaskItem[] = [];

  // Standard tasks handed to a Growth Support leave the PIC's day and join the Support's.
  const dels = (state.delegations ?? []).filter((x) => delegationOn(x, day));
  const handed = new Set(dels.filter((x) => x.toPerson !== state.personId).map((x) => `${x.storeId}|${x.templateId}`));
  const support: { store: StoreRef; from: string; templateId: string }[] = [];
  for (const x of dels) {
    const store = state.supportStores?.find((s) => s.id === x.storeId);
    if (x.toPerson === state.personId && store) support.push({ store, from: x.fromPerson, templateId: x.templateId });
  }
  for (const t of templates) {
    if (t.archivedAt || !occurs(t.freq, day)) continue;
    const targets: { s: StoreRef; from: string | null }[] = [
      ...state.stores.filter((s) => !handed.has(`${s.id}|${t.id}`)).map((s) => ({ s, from: null })),
      ...support.filter((x) => x.templateId === t.id).map((x) => ({ s: x.store, from: x.from })),
    ];
    for (const { s, from } of targets) {
      const dur = levelMinutes(settings, t.level);
      list.push({
        key: stdKey(day, s.id, t.id),
        name: t.name,
        group: t.group,
        level: t.level,
        storeId: s.id,
        src: "std",
        templateId: t.id,
        adhocId: null,
        repeat: "none",
        fixed: true,
        own: false,
        assignedBy: null,
        movedFrom: null,
        goal: null,
        start: null,
        end: null,
        dur,
        pts: points(settings, t.level, dur, t.applyH ? s.h : 1),
        status: "todo",
        due: null,
        late: false,
        lateReason: null,
        lateLabel: null,
        naReason: null,
        lateKind: null,
        delegatedFrom: from,
        delegatedTo: null,
      });
    }
  }

  for (const a of state.adhoc) {
    if (!adhocOn(a, day)) continue;
    const dur = a.start !== null && a.end !== null ? a.end - a.start : levelMinutes(settings, a.level);
    const company = a.source === "assigned" || (a.source === "moved" && a.assignedBy !== null);
    list.push({
      key: adhocKey(a, day),
      name: a.name,
      group: company ? GROUP_COMPANY : a.group,
      level: a.level,
      storeId: a.storeId,
      src: a.source,
      templateId: null,
      adhocId: a.id,
      repeat: a.repeat,
      fixed: false,
      own: a.createdBy === a.personId && a.source !== "assigned",
      assignedBy: a.assignedBy,
      movedFrom: a.movedFrom,
      goal: a.goal,
      start: a.start,
      end: a.start !== null ? a.start + dur : null,
      dur,
      pts: points(settings, a.level, dur, a.applyH && a.storeId ? (factor.get(a.storeId) ?? 1) : 1),
      status: "todo",
      due: null,
      late: false,
      lateReason: null,
      lateLabel: null,
      naReason: null,
      lateKind: null,
      delegatedFrom: null,
      delegatedTo: null,
    });
  }

  // Lark Calendar events: Meeting tasks at their own time (Point = minutes / 15).
  for (const e of state.calendar ?? []) {
    if (e.day !== day || !calCounts(e, settings.calendar ?? DEFAULT_CAL_RULES)) continue;
    const dur = e.allDay ? WORK_MINUTES : Math.max(0, (e.end ?? 0) - (e.start ?? 0));
    list.push({
      key: calKey(e.id),
      name: e.title,
      group: GROUP_MEETING,
      level: "LARK",
      storeId: null,
      src: "lark",
      templateId: null,
      adhocId: null,
      repeat: "none",
      fixed: true,
      own: false,
      assignedBy: null,
      movedFrom: null,
      goal: null,
      start: e.allDay ? null : e.start,
      end: e.allDay ? null : e.end,
      dur,
      pts: points(settings, "LARK", dur),
      status: "todo",
      due: null,
      late: false,
      lateReason: null,
      lateLabel: null,
      naReason: null,
      lateKind: null,
      delegatedFrom: null,
      delegatedTo: null,
    });
  }

  // Scheduling: ad-hoc tasks with a time keep it, pinned standard tasks go to their
  // slot, the rest are packed from 08:00 inside working hours, in catalogue order.
  const occ: [number, number][] = list.filter((t) => t.start !== null).map((t) => [t.start!, t.end!]);
  const free = (a: number, b: number) => occ.every(([x, y]) => b <= x || a >= y);
  const fit = (from: number, dur: number, workOnly: boolean) => {
    for (let a = from; a < 1440; a += 5) if ((!workOnly || inWork(a, a + dur)) && free(a, a + dur)) return a;
    for (let a = DAY_END; a < 1440; a += 5) if (free(a, a + dur)) return a;
    return from;
  };
  const place = (t: TaskItem, a: number) => {
    t.start = a;
    t.end = a + t.dur;
    occ.push([a, t.end]);
  };
  const pinOf = new Map(templates.map((t) => [t.id, t.pin]));
  const std = list.filter((t) => t.src === "std");
  for (const t of std) {
    const pin = pinOf.get(t.templateId!);
    if (pin !== null && pin !== undefined) place(t, fit(pin, t.dur, WORK.some(([x, y]) => pin >= x && pin < y)));
  }
  for (const t of std) if (t.start === null) place(t, fit(DAY_START, t.dur, true));

  for (const t of list) {
    const m = marks.get(t.key);
    t.status = m?.status ?? "todo";
    t.lateReason = m?.lateReason ?? null;
    t.lateLabel = m?.lateLabel ?? null;
    t.naReason = m?.naReason ?? null;
    t.lateKind = m?.lateKind ?? null;
    t.due = t.end === null ? null : dueOf(t.end, t.start ?? t.end);
    // Không áp dụng: never late.
    t.late = t.status !== "done" && t.status !== "na" && t.due !== null && (day < today || (day === today && t.due <= now));
  }
  return list.sort((a, b) => (a.start ?? 9999) - (b.start ?? 9999));
}

export interface DaySummary {
  plan: number;
  earned: number;
  meetMinutes: number;
  taskMinutes: number;
  load: number; // scheduled minutes inside working hours / 480
  waiting: number; // not scheduled yet
  n: number;
  done: number;
  doing: number;
  blocked: number;
  late: number;
}

// Tasks marked "Không áp dụng" are out of the plan: no Point, not counted.
export function summarize(all: TaskItem[]): DaySummary {
  const list = all.filter((t) => t.status !== "na");
  const sch = list.filter((t) => t.start !== null);
  const isMeet = (t: TaskItem) => t.level === "LARK";
  const meetMinutes = sch.filter(isMeet).reduce((a, t) => a + t.dur, 0);
  const taskMinutes = sch.filter((t) => !isMeet(t) && t.start! >= DAY_START && t.start! < DAY_END).reduce((a, t) => a + t.dur, 0);
  return {
    plan: roundPt(list.reduce((a, t) => a + t.pts, 0)),
    earned: roundPt(list.filter((t) => t.status === "done").reduce((a, t) => a + t.pts, 0)),
    meetMinutes,
    taskMinutes,
    load: (meetMinutes + taskMinutes) / WORK_MINUTES,
    waiting: list.filter((t) => t.start === null && t.src !== "lark").length,
    n: list.length,
    done: list.filter((t) => t.status === "done").length,
    doing: list.filter((t) => t.status === "doing").length,
    blocked: list.filter((t) => t.status === "blocked").length,
    late: list.filter((t) => t.late).length,
  };
}

// Free 15-minute-aligned gaps inside working hours (from `from` on), for the plan check.
export function gaps(list: TaskItem[], from = DAY_START) {
  const sch = list.filter((t) => t.start !== null).sort((a, b) => a.start! - b.start!);
  const out: [number, number][] = [];
  for (const [a, b] of WORK) {
    let c = Math.max(a, Math.ceil(from / 15) * 15);
    for (const t of sch) {
      if (t.end! <= a || t.start! >= b) continue;
      if (t.start! - c >= 15) out.push([c, t.start!]);
      c = Math.max(c, t.end!);
    }
    if (b - c >= 15) out.push([c, b]);
  }
  return out;
}

// Earliest free working slots for the unscheduled tasks (15-minute steps).
export function autoFit(list: TaskItem[], from = DAY_START) {
  const occ: [number, number][] = list.filter((t) => t.start !== null).map((t) => [t.start!, t.end!]);
  const out: { key: string; adhocId: number; start: number }[] = [];
  for (const t of list) {
    if (t.start !== null || t.adhocId === null) continue;
    for (let a = Math.ceil(Math.max(DAY_START, from) / 15) * 15; a + t.dur <= DAY_END; a += 15) {
      if (inWork(a, a + t.dur) && occ.every(([x, y]) => a + t.dur <= x || a >= y)) {
        occ.push([a, a + t.dur]);
        out.push({ key: t.key, adhocId: t.adhocId, start: a });
        break;
      }
    }
  }
  return out;
}
