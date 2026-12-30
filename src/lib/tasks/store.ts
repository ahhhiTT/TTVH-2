import "server-only";

// Storage for Công việc & SLA. With Supabase configured: the tk_* tables
// (scripts/tasks/schema.sql). Without it (local sample): an in-memory store that
// lives as long as the dev server, so the screens can be tried; the UI labels it.

import { supabase } from "../db/supabase";
import { DEFAULT_SETTINGS, DEFAULT_SUGGESTIONS, DEFAULT_TEMPLATES } from "./catalog";
import { toCalEvent } from "../lark-calendar";
import { setHolidays } from "./time";
import type { Adhoc, CalEvent, DayState, Delegation, LateKind, LevelCode, Mark, Move, Settings, Suggestion, TaskStatus, Template } from "./types";

export interface TaskConfig {
  settings: Settings;
  templates: Template[];
  suggestions: Suggestion[];
  factors: Map<string, number>;
  catalogLoaded: boolean; // false = defaults from code, not yet loaded into the database
  setupNeeded: boolean; // true = tk_* tables missing (schema.sql not run)
}

export interface TaskState {
  marks: Mark[];
  adhoc: Adhoc[];
  days: DayState[];
  moves: Move[];
  delegations?: Delegation[];
  calendar?: CalEvent[];
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const toTemplate = (r: any): Template => ({
  id: r.id,
  name: r.name,
  group: r.grp,
  level: r.level,
  applyH: !!r.apply_h,
  freq: r.freq,
  pin: r.pin_minute ?? null,
  note: r.note ?? null,
  sort: r.sort ?? 0,
  archivedAt: r.archived_at ?? null,
});
const toMark = (r: any): Mark => ({
  personId: r.person_id,
  key: r.task_key,
  day: String(r.day),
  status: r.status,
  doneAt: r.done_at ?? null,
  lateReason: r.late_reason ?? null,
  lateLabel: r.late_label ?? null,
  naReason: r.na_reason ?? null,
  lateKind: r.late_kind ?? null,
});
const toDelegation = (r: any): Delegation => ({
  id: Number(r.id),
  storeId: r.store_id,
  templateId: r.template_id,
  fromPerson: r.from_person,
  toPerson: r.to_person,
  validFrom: String(r.valid_from),
  validTo: r.valid_to ? String(r.valid_to) : null,
  note: r.note ?? null,
});
const toAdhoc = (r: any): Adhoc => ({
  id: Number(r.id),
  personId: r.person_id,
  day: String(r.day),
  name: r.name,
  storeId: r.store_id ?? null,
  group: r.grp,
  level: r.level,
  applyH: !!r.apply_h,
  start: r.start_minute ?? null,
  end: r.end_minute ?? null,
  repeat: r.repeat,
  skipDays: (r.skip_days ?? []).map(String),
  source: r.source,
  assignedBy: r.assigned_by ?? null,
  movedFrom: r.moved_from ? String(r.moved_from) : null,
  goal: r.goal ?? null,
  createdBy: r.created_by,
  archivedAt: r.archived_at ?? null,
});
const toDay = (r: any): DayState => ({
  personId: r.person_id,
  day: String(r.day),
  plannedAt: r.planned_at ?? null,
  checkedOutAt: r.checked_out_at ?? null,
  leftCount: r.left_count ?? null,
  moved: r.moved ?? [],
});
export const adhocRow = (a: Partial<Adhoc>) => {
  const row: Record<string, unknown> = {};
  if (a.personId !== undefined) row.person_id = a.personId;
  if (a.day !== undefined) row.day = a.day;
  if (a.name !== undefined) row.name = a.name;
  if (a.storeId !== undefined) row.store_id = a.storeId;
  if (a.group !== undefined) row.grp = a.group;
  if (a.level !== undefined) row.level = a.level;
  if (a.applyH !== undefined) row.apply_h = a.applyH;
  if (a.start !== undefined) row.start_minute = a.start;
  if (a.end !== undefined) row.end_minute = a.end;
  if (a.repeat !== undefined) row.repeat = a.repeat;
  if (a.skipDays !== undefined) row.skip_days = a.skipDays;
  if (a.source !== undefined) row.source = a.source;
  if (a.assignedBy !== undefined) row.assigned_by = a.assignedBy;
  if (a.movedFrom !== undefined) row.moved_from = a.movedFrom;
  if (a.goal !== undefined) row.goal = a.goal;
  if (a.createdBy !== undefined) row.created_by = a.createdBy;
  if (a.archivedAt !== undefined) row.archived_at = a.archivedAt;
  return row;
};

// ---------- in-memory store (local sample only) ----------
interface Mem {
  delegations?: (Delegation & { archived?: boolean })[];
  marks: Map<string, Mark>;
  adhoc: Adhoc[];
  days: Map<string, DayState>;
  moves: (Move & { id: number; undone: boolean })[];
  seq: number;
}
const g = globalThis as unknown as { __tkMem?: Mem };
const mem = (): Mem => (g.__tkMem ??= { marks: new Map(), adhoc: [], days: new Map(), moves: [], seq: 1 });

export const usingMemory = () => supabase() === null;

const missingTable = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message ?? ""));

// Also registers the days off for isWorkday() in this server instance.
export async function loadConfig(): Promise<TaskConfig> {
  const cfg = await readConfig();
  setHolidays(cfg.settings.holidays);
  return cfg;
}

async function readConfig(): Promise<TaskConfig> {
  const db = supabase();
  const fallback: TaskConfig = {
    settings: DEFAULT_SETTINGS,
    templates: DEFAULT_TEMPLATES,
    suggestions: DEFAULT_SUGGESTIONS,
    factors: new Map(),
    catalogLoaded: false,
    setupNeeded: false,
  };
  if (!db) return fallback;
  const [s, t, sg, f] = await Promise.all([
    db.from("tk_settings").select("key,value"),
    db.from("tk_templates").select("*").order("sort").order("id"),
    db.from("tk_suggestions").select("*").is("archived_at", null).order("sort").order("id"),
    db.from("tk_store_factors").select("store_id,h"),
  ]);
  if (missingTable(s.error) || missingTable(t.error)) return { ...fallback, setupNeeded: true };
  for (const r of [s, t, sg, f]) if (r.error) throw new Error(`tasks config: ${r.error.message}`);
  const main = (s.data ?? []).find((r: any) => r.key === "main")?.value as Partial<Settings> | undefined;
  const templates = (t.data ?? []).map(toTemplate);
  return {
    settings: { ...DEFAULT_SETTINGS, ...(main ?? {}) },
    templates: templates.length ? templates : DEFAULT_TEMPLATES,
    suggestions: (sg.data ?? []).length
      ? (sg.data ?? []).map((r: any) => ({ name: r.name, group: r.grp, level: r.level as LevelCode, applyH: !!r.apply_h }))
      : DEFAULT_SUGGESTIONS,
    factors: new Map((f.data ?? []).map((r: any) => [r.store_id, Number(r.h)])),
    catalogLoaded: templates.length > 0,
    setupNeeded: false,
  };
}

export async function loadState(personIds: string[], from: string, to: string): Promise<TaskState> {
  if (!personIds.length) return { marks: [], adhoc: [], days: [], moves: [] };
  const db = supabase();
  if (!db) {
    const m = mem();
    const ids = new Set(personIds);
    return {
      marks: [...m.marks.values()].filter((x) => ids.has(x.personId) && x.day >= from && x.day <= to),
      adhoc: m.adhoc.filter((a) => ids.has(a.personId) && !a.archivedAt && a.day <= to && (a.day >= from || a.repeat !== "none")),
      days: [...m.days.values()].filter((x) => ids.has(x.personId) && x.day >= from && x.day <= to),
      moves: m.moves.filter((x) => ids.has(x.personId) && !x.undone && x.fromDay >= from && x.fromDay <= to),
      delegations: (m.delegations ?? []).filter((x) => !x.archived && (ids.has(x.fromPerson) || ids.has(x.toPerson)) && x.validFrom <= to && (x.validTo === null || x.validTo >= from)),
    };
  }
  const list = personIds.join(",");
  const dl = await db
    .from("tk_delegations")
    .select("*")
    .is("archived_at", null)
    .or(`from_person.in.(${list}),to_person.in.(${list})`)
    .lte("valid_from", to)
    .limit(5000);
  // Before schema_v2.sql has run there is no tk_delegations: no hand-overs.
  if (dl.error && !missingTable(dl.error)) throw new Error(`tasks delegations: ${dl.error.message}`);
  const delegations = dl.error ? [] : (dl.data ?? []).map(toDelegation).filter((x) => x.validTo === null || x.validTo >= from);
  // Lark Calendar events (schema_v3.sql); none before it has run.
  const cal = await db.from("tk_calendar_events").select("*").in("person_id", personIds).gte("day", from).lte("day", to).limit(5000);
  if (cal.error && !missingTable(cal.error)) throw new Error(`tasks calendar: ${cal.error.message}`);
  const calendar = cal.error ? [] : (cal.data ?? []).map(toCalEvent);
  const [mk, ad, dy, mv] = await Promise.all([
    db.from("tk_marks").select("*").in("person_id", personIds).gte("day", from).lte("day", to).limit(20000),
    db
      .from("tk_adhoc")
      .select("*")
      .in("person_id", personIds)
      .is("archived_at", null)
      .lte("day", to)
      .or(`day.gte.${from},repeat.neq.none`)
      .limit(5000),
    db.from("tk_days").select("*").in("person_id", personIds).gte("day", from).lte("day", to),
    db.from("tk_moves").select("person_id,task_key,from_day,to_day,reason").in("person_id", personIds).is("undone_at", null).gte("from_day", from).lte("from_day", to),
  ]);
  if (missingTable(mk.error)) return { marks: [], adhoc: [], days: [], moves: [] };
  for (const r of [mk, ad, dy, mv]) if (r.error) throw new Error(`tasks state: ${r.error.message}`);
  return {
    marks: (mk.data ?? []).map(toMark),
    adhoc: (ad.data ?? []).map(toAdhoc),
    days: (dy.data ?? []).map(toDay),
    moves: (mv.data ?? []).map((r: any) => ({ personId: r.person_id, key: r.task_key, fromDay: String(r.from_day), toDay: String(r.to_day), reason: r.reason })),
    delegations,
    calendar,
  };
}

// Tasks a leader gave to others, from a date on (for the "Task đã giao" list).
export async function loadAssignedBy(userId: string, from: string): Promise<Adhoc[]> {
  const db = supabase();
  if (!db) return mem().adhoc.filter((a) => a.assignedBy === userId && a.source === "assigned" && !a.archivedAt && a.day >= from);
  const { data, error } = await db
    .from("tk_adhoc")
    .select("*")
    .eq("assigned_by", userId)
    .eq("source", "assigned")
    .is("archived_at", null)
    .gte("day", from)
    .order("day")
    .limit(500);
  if (missingTable(error)) return [];
  if (error) throw new Error(error.message);
  return (data ?? []).map(toAdhoc);
}

// ---------- writes ----------
export async function getAdhoc(id: number): Promise<Adhoc | null> {
  const db = supabase();
  if (!db) return mem().adhoc.find((a) => a.id === id) ?? null;
  const { data, error } = await db.from("tk_adhoc").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toAdhoc(data) : null;
}

export async function getDay(personId: string, day: string): Promise<DayState | null> {
  const db = supabase();
  if (!db) return mem().days.get(`${personId}|${day}`) ?? null;
  const { data, error } = await db.from("tk_days").select("*").eq("person_id", personId).eq("day", day).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toDay(data) : null;
}

export async function saveMarks(rows: { personId: string; key: string; day: string; status: TaskStatus; lateReason?: string | null; lateLabel?: string | null; naReason?: string | null }[], actorId: string) {
  const db = supabase();
  const at = new Date().toISOString();
  if (!db) {
    for (const r of rows)
      mem().marks.set(`${r.personId}|${r.key}`, {
        personId: r.personId,
        key: r.key,
        day: r.day,
        status: r.status,
        doneAt: r.status === "done" ? at : null,
        lateReason: r.status === "done" ? (r.lateReason ?? null) : null,
        lateLabel: r.status === "done" ? (r.lateLabel ?? null) : null,
        naReason: r.status === "na" ? (r.naReason ?? null) : null,
        lateKind: null,
      });
    return;
  }
  const base = (r: (typeof rows)[number]) => ({
    person_id: r.personId,
    task_key: r.key,
    day: r.day,
    status: r.status,
    done_at: r.status === "done" ? at : null,
    late_reason: r.status === "done" ? (r.lateReason ?? null) : null,
    late_label: r.status === "done" ? (r.lateLabel ?? null) : null,
    updated_by: actorId,
    updated_at: at,
  });
  // v2 columns (schema_v2.sql): a new tick clears an old review.
  const { error } = await db.from("tk_marks").upsert(rows.map((r) => ({ ...base(r), na_reason: r.status === "na" ? (r.naReason ?? null) : null, late_kind: null, late_reviewed_by: null, late_reviewed_at: null })));
  if (!error) return;
  if (rows.some((r) => r.status === "na") || !/na_reason|late_kind|PGRST204/.test(`${error.code} ${error.message}`)) throw new Error(error.message);
  // Before schema_v2.sql has run: save without the v2 columns.
  const retry = await db.from("tk_marks").upsert(rows.map(base));
  if (retry.error) throw new Error(retry.error.message);
}

// Leader review of a late reason (schema_v2.sql).
export async function reviewLateMark(personId: string, key: string, kind: LateKind, actorId: string) {
  const db = supabase();
  if (!db) {
    const m = mem().marks.get(`${personId}|${key}`);
    if (m) m.lateKind = kind;
    return;
  }
  const { error } = await db
    .from("tk_marks")
    .update({ late_kind: kind, late_reviewed_by: actorId, late_reviewed_at: new Date().toISOString() })
    .eq("person_id", personId)
    .eq("task_key", key);
  if (error) throw new Error(error.message);
}

// Late ticks not classified yet (objective / personal), for the people a leader sees.
export async function loadLateToReview(personIds: string[], from: string, to: string): Promise<Mark[]> {
  if (!personIds.length) return [];
  const db = supabase();
  if (!db) return [...mem().marks.values()].filter((m) => personIds.includes(m.personId) && m.day >= from && m.day <= to && m.status === "done" && m.lateLabel && !m.lateKind);
  const { data, error } = await db
    .from("tk_marks")
    .select("*")
    .in("person_id", personIds)
    .gte("day", from)
    .lte("day", to)
    .eq("status", "done")
    .not("late_label", "is", null) // every task ticked after its deadline (a reason is optional now)
    .is("late_kind", null)
    .order("day", { ascending: false })
    .limit(300);
  if (error) {
    if (/late_kind/.test(error.message)) return [];
    throw new Error(error.message);
  }
  return (data ?? []).map(toMark);
}

export async function insertDelegation(x: Omit<Delegation, "id">, actorId: string): Promise<Delegation> {
  const db = supabase();
  if (!db) {
    const m = mem();
    const row = { ...x, id: m.seq++ };
    (m.delegations ??= []).push(row);
    return row;
  }
  const { data, error } = await db
    .from("tk_delegations")
    .insert({ store_id: x.storeId, template_id: x.templateId, from_person: x.fromPerson, to_person: x.toPerson, valid_from: x.validFrom, valid_to: x.validTo, note: x.note, created_by: actorId })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return toDelegation(data);
}

export async function getDelegation(id: number): Promise<Delegation | null> {
  const db = supabase();
  if (!db) return (mem().delegations ?? []).find((x) => x.id === id && !x.archived) ?? null;
  const { data, error } = await db.from("tk_delegations").select("*").eq("id", id).is("archived_at", null).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toDelegation(data) : null;
}

// Take a hand-over back from a day on: end it the day before, or archive it if it had not started.
export async function endDelegation(id: number, fromDay: string, prevDay: string) {
  const db = supabase();
  if (!db) {
    const x = (mem().delegations ?? []).find((y) => y.id === id);
    if (!x) return;
    if (x.validFrom >= fromDay) x.archived = true;
    else x.validTo = prevDay;
    return;
  }
  const cur = await getDelegation(id);
  if (!cur) return;
  const patch = cur.validFrom >= fromDay ? { archived_at: new Date().toISOString() } : { valid_to: prevDay };
  const { error } = await db.from("tk_delegations").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function insertAdhoc(rows: Omit<Adhoc, "id">[]): Promise<Adhoc[]> {
  const db = supabase();
  if (!db) {
    const m = mem();
    const out = rows.map((r) => ({ ...r, id: m.seq++ }));
    m.adhoc.push(...out);
    return out;
  }
  const { data, error } = await db.from("tk_adhoc").insert(rows.map(adhocRow)).select("*");
  if (error) throw new Error(error.message);
  return (data ?? []).map(toAdhoc);
}

export async function updateAdhoc(id: number, patch: Partial<Adhoc>) {
  const db = supabase();
  if (!db) {
    const a = mem().adhoc.find((x) => x.id === id);
    if (a) Object.assign(a, patch);
    return;
  }
  const { error } = await db.from("tk_adhoc").update(adhocRow(patch)).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function saveDay(personId: string, day: string, patch: Partial<Omit<DayState, "personId" | "day">>) {
  const db = supabase();
  if (!db) {
    const k = `${personId}|${day}`;
    const prev = mem().days.get(k) ?? { personId, day, plannedAt: null, checkedOutAt: null, leftCount: null, moved: [] };
    mem().days.set(k, { ...prev, ...patch });
    return;
  }
  const row: Record<string, unknown> = { person_id: personId, day, updated_at: new Date().toISOString() };
  if (patch.plannedAt !== undefined) row.planned_at = patch.plannedAt;
  if (patch.checkedOutAt !== undefined) row.checked_out_at = patch.checkedOutAt;
  if (patch.leftCount !== undefined) row.left_count = patch.leftCount;
  if (patch.moved !== undefined) row.moved = patch.moved;
  const { error } = await db.from("tk_days").upsert(row);
  if (error) throw new Error(error.message);
}

export async function insertMove(m: Move & { note: string | null; createdBy: string }) {
  const db = supabase();
  if (!db) {
    mem().moves.push({ ...m, id: mem().seq++, undone: false });
    return;
  }
  const { error } = await db.from("tk_moves").insert({
    person_id: m.personId,
    task_key: m.key,
    from_day: m.fromDay,
    to_day: m.toDay,
    reason: m.reason,
    note: m.note,
    created_by: m.createdBy,
  });
  if (error) throw new Error(error.message);
}

export async function undoMoves(personId: string, fromDay: string, keys: string[]) {
  if (!keys.length) return;
  const db = supabase();
  if (!db) {
    for (const x of mem().moves) if (x.personId === personId && x.fromDay === fromDay && keys.includes(x.key)) x.undone = true;
    return;
  }
  const { error } = await db
    .from("tk_moves")
    .update({ undone_at: new Date().toISOString() })
    .eq("person_id", personId)
    .eq("from_day", fromDay)
    .in("task_key", keys)
    .is("undone_at", null);
  if (error) throw new Error(error.message);
}

export async function audit(actorId: string, entity: string, entityId: string, action: "create" | "update" | "archive" | "restore", before: unknown, after: unknown) {
  const db = supabase();
  if (!db) return;
  const { error } = await db.from("audit_log").insert({ actor_id: actorId, entity, entity_id: entityId, action, before, after });
  if (error) throw new Error(`audit_log: ${error.message}`);
}
/* eslint-enable @typescript-eslint/no-explicit-any */
