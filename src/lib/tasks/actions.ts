"use server";

// Mutations for Công việc & SLA. Every function checks who is calling and what
// they may touch; the browser's copy of the day is never trusted.

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getData } from "../data/dataset";
import { getCurrentUser } from "../session";
import { AD_HOC_GROUPS, ALL_STORES, GROUP_COMPANY } from "./catalog";
import { adhocOn, levelFromMinutes, levelMinutes, summarize } from "./engine";
import { assignable, INTERNAL, serverDay, storesFor, supportOf } from "./load";
import { notifyAssigned, notifyDelegated } from "./notify";
import { audit, endDelegation, getAdhoc, getDay, getDelegation, insertAdhoc, insertDelegation, loadConfig, insertMove, reviewLateMark, saveDay, saveMarks, undoMoves, updateAdhoc } from "./store";
import { addDays, ISO_DAY, isWorkday, lateLabel, nextWorkday, vnNow } from "./time";
import { disconnect, syncCalendar } from "../lark-calendar";
import type { Adhoc, AnyLevel, DayState, LateKind, TaskStatus } from "./types";
import { isLeader, visibleUserIds } from "../rbac";

export type Result = { ok: true } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const LEVELS = new Set(["C1", "C2", "C3", "C4", "C5", "C6", "LARK"]);
const STATUSES = new Set(["todo", "doing", "blocked", "done", "na"]);
const clip = (s: unknown, n: number) => String(s ?? "").trim().slice(0, n);

async function me() {
  const user = await getCurrentUser();
  if (!user || !INTERNAL.has(user.role)) return null;
  return user;
}
const done = (): Result => {
  revalidatePath("/tasks");
  return { ok: true };
};
const locked = async (personId: string, day: string) => !!(await getDay(personId, day))?.checkedOutAt;

// ---------- status ----------
export async function setStatus(input: { day: string; keys: string[]; status: TaskStatus; lateReason?: string; naReason?: string }): Promise<Result> {
  const user = await me();
  if (!user) return fail("forbidden");
  const { day, status } = input;
  if (!ISO_DAY.test(day) || !STATUSES.has(status) || !Array.isArray(input.keys) || !input.keys.length) return fail("invalid");
  if (await locked(user.id, day)) return fail("locked");
  const d = await getData();
  const { list, today, minute } = await serverDay(d, user.id, day);
  const byKey = new Map(list.map((t) => [t.key, t]));
  const items = input.keys.map((k) => byKey.get(k));
  if (items.some((t) => !t)) return fail("invalid");
  const reason = clip(input.lateReason, 500);
  // 30/12/2026: a late tick no longer needs a reason; it is simply counted late
  // (progress bar, report). An optional reason is still stored when one is sent.
  const late = items.filter((t) => t!.late && status === "done");
  // Không áp dụng needs a reason too (Director rule 30/12/2026: out of the plan, no Point, not late).
  const naReason = clip(input.naReason, 500);
  if (status === "na" && naReason.length < 5) return fail("reason");
  await saveMarks(
    items.map((t) => ({
      personId: user.id,
      key: t!.key,
      day,
      status,
      lateReason: t!.late && status === "done" ? reason || null : null,
      lateLabel: t!.late && status === "done" ? (day < today ? `>1d` : lateLabel(Math.max(1, minute - (t!.due ?? minute)))) : null,
      naReason: status === "na" ? naReason : null,
    })),
    user.id,
  );
  if (late.length) await audit(user.id, "tk_marks", `${user.id}|${day}`, "update", null, { late: late.map((t) => t!.key), reason });
  if (status === "na") await audit(user.id, "tk_marks", `${user.id}|${day}`, "update", null, { na: input.keys, reason: naReason });
  return done();
}

// ---------- time slots (ad-hoc only; standard tasks are fixed) ----------
export async function setTimes(input: { day: string; items: { adhocId: number; start: number | null }[] }): Promise<Result> {
  const user = await me();
  if (!user) return fail("forbidden");
  if (!ISO_DAY.test(input.day) || !Array.isArray(input.items)) return fail("invalid");
  if (await locked(user.id, input.day)) return fail("locked");
  const d = await getData();
  const { cfg } = await serverDay(d, user.id, input.day);
  for (const it of input.items) {
    const a = await getAdhoc(Number(it.adhocId));
    if (!a || a.personId !== user.id || a.archivedAt) return fail("invalid");
    if (it.start !== null && (!Number.isInteger(it.start) || it.start % 15 !== 0 || it.start < 0 || it.start > 1425)) return fail("invalid");
    const dur = a.start !== null && a.end !== null ? a.end - a.start : levelMinutes(cfg.settings, a.level);
    // A task created with a start and an end keeps its length; others take the level's length.
    await updateAdhoc(a.id, { start: it.start, end: it.start === null ? null : a.end !== null ? it.start + dur : null });
  }
  return done();
}

// ---------- create ----------
export interface NewTask {
  name: string;
  storeId: string | null;
  group: string;
  level: AnyLevel | "auto";
  applyH: boolean;
  day: string;
  start: number | null;
  end: number | null;
  repeat: Adhoc["repeat"];
  assignees: string[];
  goal: string;
  source: "self" | "paste";
}

export async function createTasks(tasks: NewTask[]): Promise<Result & { count?: number }> {
  const user = await me();
  if (!user) return fail("forbidden");
  if (!Array.isArray(tasks) || !tasks.length || tasks.length > 50) return fail("invalid");
  const d = await getData();
  const allowed = new Set(assignable(d, user));
  const storeIds = new Set(d.listStores().map((s) => s.id));
  const { settings } = await loadConfig();
  const rows: Omit<Adhoc, "id">[] = [];
  for (const t of tasks) {
    const name = clip(t.name, 300);
    const assignees = [...new Set(t.assignees ?? [])];
    if (!name || !ISO_DAY.test(t.day) || !assignees.length) return fail("invalid");
    if (assignees.some((p) => p !== user.id && !allowed.has(p))) return fail("forbidden");
    const all = t.storeId === ALL_STORES;
    if (t.storeId !== null && !all && !storeIds.has(t.storeId)) return fail("invalid");
    const timed = t.start !== null;
    if (timed && (t.start! % 15 !== 0 || t.start! < 0 || (t.end !== null && (t.end % 15 !== 0 || t.end <= t.start! || t.end > 1440)))) return fail("invalid");
    let level = t.level;
    if (level === "auto") {
      if (!timed || t.end === null) return fail("invalid");
      level = levelFromMinutes(t.end - t.start!);
    }
    if (!LEVELS.has(level)) return fail("invalid");
    const group = AD_HOC_GROUPS.includes(t.group) || t.group === GROUP_COMPANY ? t.group : AD_HOC_GROUPS[0];
    for (const p of assignees) {
      const self = p === user.id;
      const targets = all ? storesFor(d, p, t.day, new Map()).map((s) => s.id) : [t.storeId];
      // With a time slot and several stores, the tasks follow one another instead of overlapping.
      const len = timed ? (t.end !== null ? t.end - t.start! : level === "LARK" ? 30 : levelMinutes(settings, level)) : 0;
      (targets.length ? targets : [null]).forEach((storeId, i) => {
        const at = timed ? Math.min(t.start! + i * len, 1440 - Math.max(15, len)) : null;
        rows.push({
          personId: p,
          day: t.day,
          name,
          storeId,
          group: self ? group : GROUP_COMPANY,
          level,
          applyH: !!t.applyH,
          // The assigner either sets a slot or leaves it to the receiver (start null).
          start: at,
          end: at !== null && (t.end !== null || level === "LARK") ? at + len : null,
          repeat: ["none", "daily", "weekly"].includes(t.repeat) ? t.repeat : "none",
          skipDays: [],
          source: self ? (t.source === "paste" ? "paste" : "self") : "assigned",
          assignedBy: self ? null : user.id,
          movedFrom: null,
          goal: clip(t.goal, 500) || null,
          createdBy: user.id,
          archivedAt: null,
        });
      });
    }
  }
  if (rows.length > 500) return fail("invalid");
  try {
    const made = await insertAdhoc(rows);
    for (const a of made.filter((x) => x.source === "assigned")) await audit(user.id, "tk_adhoc", String(a.id), "create", null, { to: a.personId, name: a.name, day: a.day, level: a.level, start: a.start });
    // Lark message to each receiver, after the response is sent.
    if (made.some((x) => x.source === "assigned")) after(() => notifyAssigned(user.id, made));
    revalidatePath("/tasks");
    return { ok: true, count: made.length };
  } catch (e) {
    console.error("createTasks", e);
    return fail("generic");
  }
}

// ---------- delete own ad-hoc task ----------
export async function deleteTask(input: { day: string; adhocId: number; scope: "day" | "series" }): Promise<Result> {
  const user = await me();
  if (!user) return fail("forbidden");
  const a = await getAdhoc(Number(input.adhocId));
  if (!a || a.archivedAt || a.personId !== user.id || a.createdBy !== user.id || a.source === "assigned") return fail("forbidden");
  if (!ISO_DAY.test(input.day) || !adhocOn(a, input.day)) return fail("invalid");
  if (await locked(user.id, input.day)) return fail("locked");
  if (a.repeat !== "none" && input.scope === "day") {
    await updateAdhoc(a.id, { skipDays: [...a.skipDays, input.day] });
    await audit(user.id, "tk_adhoc", String(a.id), "update", { skipDays: a.skipDays }, { skipDays: [...a.skipDays, input.day] });
  } else {
    const at = new Date().toISOString();
    await updateAdhoc(a.id, { archivedAt: at });
    await audit(user.id, "tk_adhoc", String(a.id), "archive", { name: a.name, day: a.day }, { archivedAt: at });
  }
  return done();
}

// Move one ad-hoc occurrence to another day. Returns what to restore on reopen.
async function moveOne(a: Adhoc, fromDay: string, toDay: string, actorId: string): Promise<DayState["moved"][number]> {
  const key = a.repeat !== "none" && a.day !== fromDay ? `a${a.id}@${fromDay}` : `a${a.id}`;
  if (a.repeat === "none") {
    const restore = { day: a.day, movedFrom: a.movedFrom, source: a.source };
    await updateAdhoc(a.id, { day: toDay, movedFrom: fromDay, source: a.source === "assigned" ? "assigned" : "moved" });
    return { key, adhocId: a.id, restore };
  }
  await updateAdhoc(a.id, { skipDays: [...a.skipDays, fromDay] });
  const [copy] = await insertAdhoc([
    { ...a, day: toDay, repeat: "none", skipDays: [], source: "moved", movedFrom: fromDay, createdBy: actorId === a.personId ? a.createdBy : actorId, archivedAt: null },
  ]);
  return { key, adhocId: copy.id, restore: null };
}

export async function moveTask(input: { day: string; adhocId: number; toDay: string; reason: string; note: string }): Promise<Result> {
  const user = await me();
  if (!user) return fail("forbidden");
  const a = await getAdhoc(Number(input.adhocId));
  const note = clip(input.note, 500);
  const reason = clip(input.reason, 120);
  if (!a || a.archivedAt || a.personId !== user.id) return fail("forbidden");
  if (!ISO_DAY.test(input.day) || !ISO_DAY.test(input.toDay) || input.toDay === input.day || !adhocOn(a, input.day)) return fail("invalid");
  await loadConfig(); // days off
  if (!isWorkday(input.toDay)) return fail("weekend");
  if (note.length < 5 || !reason) return fail("reason");
  if (await locked(user.id, input.day)) return fail("locked");
  const m = await moveOne(a, input.day, input.toDay, user.id);
  await insertMove({ personId: user.id, key: m.key, fromDay: input.day, toDay: input.toDay, reason, note, createdBy: user.id });
  await audit(user.id, "tk_adhoc", String(a.id), "update", { day: input.day }, { day: input.toDay, reason, note });
  return done();
}

// ---------- plan / check-out ----------
export async function planDay(input: { day: string; on: boolean }): Promise<Result> {
  const user = await me();
  if (!user || !ISO_DAY.test(input.day)) return fail("forbidden");
  if (await locked(user.id, input.day)) return fail("locked");
  await saveDay(user.id, input.day, { plannedAt: input.on ? new Date().toISOString() : null });
  await audit(user.id, "tk_days", `${user.id}|${input.day}`, "update", null, { planned: input.on });
  return done();
}

export async function checkOut(input: { day: string }): Promise<Result> {
  const user = await me();
  if (!user || !ISO_DAY.test(input.day)) return fail("forbidden");
  if (await locked(user.id, input.day)) return fail("locked");
  const d = await getData();
  const { list } = await serverDay(d, user.id, input.day);
  const left = list.filter((t) => t.status !== "done");
  await loadConfig(); // days off
  const to = nextWorkday(input.day);
  const moved: DayState["moved"] = [];
  // Standard tasks cannot move: unfinished ones stay on the day as not done.
  for (const t of left.filter((x) => x.adhocId !== null)) {
    const a = await getAdhoc(t.adhocId!);
    if (!a) continue;
    const m = await moveOne(a, input.day, to, user.id);
    moved.push(m);
    await insertMove({ personId: user.id, key: m.key, fromDay: input.day, toDay: to, reason: "check-out", note: null, createdBy: user.id });
  }
  const s = summarize(list);
  await saveDay(user.id, input.day, { checkedOutAt: new Date().toISOString(), leftCount: left.length, moved, plannedAt: (await getDay(user.id, input.day))?.plannedAt ?? new Date().toISOString() });
  await audit(user.id, "tk_days", `${user.id}|${input.day}`, "update", null, { checkout: true, left: left.length, moved: moved.length, earned: s.earned, plan: s.plan });
  return done();
}

export async function reopenDay(input: { day: string }): Promise<Result> {
  const user = await me();
  if (!user || !ISO_DAY.test(input.day)) return fail("forbidden");
  const ds = await getDay(user.id, input.day);
  if (!ds?.checkedOutAt) return done();
  for (const m of ds.moved) {
    if (m.restore) await updateAdhoc(m.adhocId, m.restore);
    else {
      // A repeating task: drop the copy made for the next day, put the occurrence back.
      await updateAdhoc(m.adhocId, { archivedAt: new Date().toISOString() });
      const base = await getAdhoc(Number(m.key.slice(1).split("@")[0]));
      if (base) await updateAdhoc(base.id, { skipDays: base.skipDays.filter((x) => x !== input.day) });
    }
  }
  await undoMoves(user.id, input.day, ds.moved.map((m) => m.key));
  await saveDay(user.id, input.day, { checkedOutAt: null, leftCount: null, moved: [] });
  await audit(user.id, "tk_days", `${user.id}|${input.day}`, "update", { checkout: true }, { checkout: false, restored: ds.moved.length });
  return done();
}

// ---------- leader: take back an assigned task ----------
export async function recallTask(input: { adhocId: number }): Promise<Result> {
  const user = await me();
  if (!user) return fail("forbidden");
  const a = await getAdhoc(Number(input.adhocId));
  if (!a || a.archivedAt || a.source !== "assigned" || a.assignedBy !== user.id) return fail("forbidden");
  const at = new Date().toISOString();
  await updateAdhoc(a.id, { archivedAt: at });
  await audit(user.id, "tk_adhoc", String(a.id), "archive", { to: a.personId, name: a.name }, { recalled: at });
  return done();
}

// ---------- Growth Support hand-over (PIC chooses and pushes, Director 30/12/2026) ----------
export async function delegateTask(input: { day: string; storeId: string; templateId: string; toPerson: string; ongoing: boolean; note?: string }): Promise<Result> {
  const user = await me();
  if (!user) return fail("forbidden");
  if (!ISO_DAY.test(input.day)) return fail("invalid");
  const d = await getData();
  const cfg = await loadConfig();
  if (!storesFor(d, user.id, input.day, cfg.factors).some((s) => s.id === input.storeId)) return fail("forbidden");
  if (!supportOf(d, input.storeId, input.day).some((u) => u.id === input.toPerson)) return fail("invalid");
  const tpl = cfg.templates.find((t) => t.id === input.templateId && !t.archivedAt);
  if (!tpl) return fail("invalid");
  try {
    const x = await insertDelegation(
      { storeId: input.storeId, templateId: tpl.id, fromPerson: user.id, toPerson: input.toPerson, validFrom: input.day, validTo: input.ongoing ? null : input.day, note: clip(input.note, 300) || null },
      user.id,
    );
    await audit(user.id, "tk_delegations", String(x.id), "create", null, x);
    after(() => notifyDelegated(x, tpl.name));
  } catch (e) {
    console.error("delegateTask", e);
    return fail("generic");
  }
  return done();
}

// Take a hand-over back from a day on (the PIC who made it, or a leader who sees them).
export async function revokeDelegation(input: { id: number; day: string }): Promise<Result> {
  const user = await me();
  if (!user) return fail("forbidden");
  if (!ISO_DAY.test(input.day)) return fail("invalid");
  const x = await getDelegation(Number(input.id));
  if (!x) return fail("invalid");
  const d = await getData();
  if (x.fromPerson !== user.id && !(isLeader(user.role) && visibleUserIds(d, user).has(x.fromPerson))) return fail("forbidden");
  await endDelegation(x.id, input.day, addDays(input.day, -1));
  await audit(user.id, "tk_delegations", String(x.id), "archive", x, { from: input.day });
  return done();
}

// ---------- leader review of late reasons (Director 30/12/2026) ----------
// Objective = counted as on time in the on-time rate; personal = stays late.
export async function reviewLate(input: { personId: string; key: string; kind: LateKind }): Promise<Result> {
  const user = await me();
  if (!user || !isLeader(user.role)) return fail("forbidden");
  if (input.kind !== "objective" && input.kind !== "personal") return fail("invalid");
  const d = await getData();
  if (!visibleUserIds(d, user).has(input.personId) || input.personId === user.id) return fail("forbidden");
  try {
    await reviewLateMark(input.personId, String(input.key), input.kind, user.id);
  } catch (e) {
    console.error("reviewLate", e);
    return fail("generic");
  }
  await audit(user.id, "tk_marks", `${input.personId}|${input.key}`, "update", null, { lateKind: input.kind });
  return done();
}

// ---------- Lark Calendar ----------
export async function syncMyCalendar(): Promise<Result & { events?: number }> {
  const user = await me();
  if (!user) return fail("forbidden");
  const r = await syncCalendar(user.id, vnNow().day);
  if (!r.ok) return fail(r.error === "reconnect" || r.error === "not_connected" ? "reconnect" : "sync");
  revalidatePath("/tasks");
  return { ok: true, events: r.events };
}

export async function disconnectCalendar(): Promise<Result> {
  const user = await me();
  if (!user) return fail("forbidden");
  await disconnect(user.id);
  await audit(user.id, "lark_tokens", user.id, "update", null, { disconnected: true });
  return done();
}
