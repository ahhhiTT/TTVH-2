import "server-only";

// Lark notifications for the task module (approved by the Director 17/12/2026):
// - assign:   right after a leader gives someone a task
// - plan:     9:00, people who have not locked today's plan
// - hour:     minute 50 of each hour (8:50 ... 11:50, 13:50 ... 16:50), open tasks whose
//             deadline (end rounded up to the hour, dueOf) is the coming full hour
// - checkout: 17:15, people who have not checked out
// - summary:  17:45, team summary to each leader (people they can see)
// Scheduled kinds run only on working days and only send when there is something to say.

import { connectedPeople, syncCalendar } from "../lark-calendar";
import { getData, type Data } from "../data/dataset";
import type { User } from "../data/types";
import { dictionaries } from "../i18n/dictionaries";
import { botConfigured, card, MENTION, plain, sendCard, type SendResult } from "../lark-bot";
import { isLeader, visibleUserIds } from "../rbac";
import { END_OF_DAY } from "./catalog";
import { buildDay, roundPt, summarize } from "./engine";
import { INTERNAL, personState } from "./load";
import { type Fail, recordRun } from "./notify-log";
import { loadConfig, loadState } from "./store";
import { dmy, hm, isWorkday, nextWorkday, parseDay, vnNow } from "./time";
import type { Adhoc, AnyLevel, Delegation, TaskItem } from "./types";

export type Slot = "plan" | "hour" | "checkout" | "summary";
export const SLOTS: Slot[] = ["plan", "hour", "checkout", "summary"];

const N = dictionaries.vi.tasksNotify;
const A = dictionaries.vi.tasksAdmin;
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const pt = (x: number) => String(roundPt(x)).replace(".", ",");
const dayLabel = (day: string) => `${N.weekdays[parseDay(day).getDay()]}, ${dmy(day).slice(0, 5)}`;
const levelLabel = (l: AnyLevel) => (l === "LARK" ? A.lark : fill(A.levelName, { n: l.slice(1) }));
const bullets = (lines: string[]) => lines.map((l) => `• ${l}`).join("\n");
// Every message opens by tagging the receiver (Director 18/12/2026).
const greet = () => `${fill(N.greet, { at: MENTION })}\n\n`;
const b = (x: string | number) => `**${x}**`;

export function siteUrl() {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return "http://localhost:3000";
}
const tasksUrl = (q = "") => `${siteUrl()}/tasks${q}`;

export const emailOf = (u: User) => u.email?.trim() || u.personalEmail?.trim() || null;
// Bot recipient: open_id from the last Lark sign-in, emails only as a fallback.
export const recipientOf = (u: User) => ({ personId: u.id, name: u.name, emails: [u.personalEmail ?? "", u.email ?? ""] });

function storeName(d: Data, id: string | null) {
  if (!id) return N.noStore;
  return plain(d.getStore(id)?.name ?? N.noStore);
}

type Outcome = { sent: number; skipped: number; failed: number; errors: string[]; fails: Fail[] };
const outcome = (): Outcome => ({ sent: 0, skipped: 0, failed: 0, errors: [], fails: [] });
async function deliver(o: Outcome, user: User, c: ReturnType<typeof card>) {
  const r: SendResult = await sendCard(recipientOf(user), c);
  if (r.ok) o.sent++;
  else {
    o.failed++;
    if (!o.errors.includes(r.error)) o.errors.push(r.error);
    o.fails.push({ personId: user.id, name: user.name, error: r.error });
  }
}

// ---------- assign ----------

export function assignCard(d: Data, assigner: User, tasks: Adhoc[], test = false) {
  const first = tasks[0];
  const who = plain(assigner.name);
  const name = plain(first.name);
  const slot = (a: Adhoc) => (a.start === null ? N.selfSchedule : a.end !== null ? `${hm(a.start)}–${hm(a.end)}` : hm(a.start));
  const lines: string[] = [];
  let intro: string;
  if (tasks.length === 1) {
    intro = fill(N.assignIntro, { who, name });
    lines.push(`${N.store}: ${b(storeName(d, first.storeId))}`, `${N.day}: ${b(dmy(first.day))}`, `${N.slot}: ${b(slot(first))}`);
    lines.push(`${N.level}: ${b(levelLabel(first.level))}`);
    if (first.goal) lines.push(`${N.goal}: ${plain(first.goal)}`);
  } else {
    intro = fill(N.assignIntroMany, { who, n: tasks.length, name });
    for (const a of tasks) lines.push(`${b(storeName(d, a.storeId))} · ${dmy(a.day)} · ${b(slot(a))}`);
    lines.push(`${N.level}: ${b(levelLabel(first.level))}`);
    if (first.goal) lines.push(`${N.goal}: ${plain(first.goal)}`);
  }
  const waiting = tasks.some((a) => a.start === null);
  return card({
    color: "blue",
    title: (test ? N.testTag : "") + (tasks.length === 1 ? N.assignTitle : fill(N.assignTitleMany, { n: tasks.length })),
    body: `${greet()}${intro}\n${bullets(lines)}\n\n${waiting ? N.assignWaiting : N.assignInList}`,
    button: { text: N.assignButton, url: tasksUrl(first.day !== vnNow().day ? `?d=${first.day}` : "") },
  });
}

// Called after createTasks: one message per receiver, grouping the tasks they got.
export async function notifyAssigned(assignerId: string, made: Adhoc[]) {
  if (!botConfigured()) return;
  const given = made.filter((a) => a.source === "assigned");
  if (!given.length) return;
  const d = await getData();
  const assigner = d.getUser(assignerId);
  if (!assigner) return;
  const o = outcome();
  for (const personId of new Set(given.map((a) => a.personId))) {
    const user = d.getUser(personId);
    if (!user || user.archivedAt) continue;
    await deliver(o, user, assignCard(d, assigner, given.filter((a) => a.personId === personId)));
  }
  if (o.failed) console.error("[tasks-notify] assign", o);
  await recordRun(d, "assign", o);
}

// A Growth PIC handed a standard task to this Growth Support.
export async function notifyDelegated(x: Delegation, taskName: string) {
  if (!botConfigured()) return;
  const d = await getData();
  const from = d.getUser(x.fromPerson);
  const to = d.getUser(x.toPerson);
  if (!from || !to || to.archivedAt) return;
  const lines = [`${N.store}: ${b(storeName(d, x.storeId))}`, `${N.day}: ${b(x.validTo === null ? fill(N.delegOngoing, { d: dmy(x.validFrom) }) : dmy(x.validFrom))}`];
  if (x.note) lines.push(`${N.goal}: ${plain(x.note)}`);
  const o = outcome();
  await deliver(
    o,
    to,
    card({
      color: "blue",
      title: N.delegTitle,
      body: `${greet()}${fill(N.delegIntro, { who: plain(from.name), name: plain(taskName) })}\n${bullets(lines)}\n\n${N.assignInList}`,
      button: { text: N.assignButton, url: tasksUrl(x.validFrom !== vnNow().day ? `?d=${x.validFrom}` : "") },
    }),
  );
  if (o.failed) console.error("[tasks-notify] delegate", o);
  await recordRun(d, "deleg", o);
}

// ---------- scheduled kinds ----------

type Person = { user: User; list: TaskItem[]; planned: boolean; out: boolean };

async function loadPeople(d: Data, day: string, now: number, only?: string) {
  const cfg = await loadConfig();
  const users = d.listUsers().filter((u) => !u.archivedAt && INTERNAL.has(u.role) && (!only || u.id === only));
  const st = await loadState(
    users.map((u) => u.id),
    day,
    day,
  );
  const people: Person[] = users.map((user) => {
    const state = personState(d, cfg, st, user.id, day);
    const ds = state.days.find((x) => x.day === day);
    return {
      user,
      list: buildDay({ day, today: day, now, settings: cfg.settings, templates: cfg.templates, state }),
      planned: !!ds?.plannedAt,
      out: !!ds?.checkedOutAt,
    };
  });
  return { cfg, people, st };
}

function planCard(p: Person, day: string, target: number, warn: number, test: boolean) {
  const s = summarize(p.list);
  const lines = [fill(N.planWaiting, { n: s.waiting })];
  const carried = p.list.filter((x) => x.movedFrom).length;
  if (carried) lines.push(fill(N.planCarried, { n: carried }));
  return card({
    color: "orange",
    title: (test ? N.testTag : "") + N.planTitle,
    body: `${greet()}${fill(N.planIntro, { day: dayLabel(day), n: s.n, plan: pt(s.plan), target })}\n${bullets(lines)}\n\n${s.plan > warn ? `${fill(N.planOver, { warn })}\n` : ""}${N.planAsk}`,
    button: { text: N.planButton, url: tasksUrl() },
  });
}

// Short reminder: one line per task name (stores merged), the rule in a small grey note.
function hourCard(d: Data, items: TaskItem[], due: number, minute: number, test: boolean) {
  const groups = new Map<string, TaskItem[]>();
  for (const x of items) groups.set(x.name, [...(groups.get(x.name) ?? []), x]);
  const max = 5;
  const rows = [...groups.values()];
  const lines = rows.slice(0, max).map((g) => {
    const stores = [...new Set(g.map((x) => x.storeId).filter(Boolean))];
    const where = stores.length > 1 ? fill(N.hourStores, { n: stores.length }) : stores.length === 1 ? storeName(d, stores[0]!) : "";
    return `${b(plain(g[0].name))}${where ? ` · ${where}` : ""}`;
  });
  if (rows.length > max) lines.push(fill(N.hourMore, { n: rows.slice(max).reduce((a, g) => a + g.length, 0) }));
  const left = due - minute;
  const total = items.reduce((a, x) => a + x.pts, 0);
  return card({
    color: "orange",
    title: (test ? N.testTag : "") + fill(N.hourTitle, { n: items.length, due: hm(due) }),
    body: `${MENTION}${left > 0 && left <= 60 ? ` · ${fill(N.hourLeft, { m: left })}` : ""}\n\n${bullets(lines)}`,
    note: fill(N.hourNote, { due: hm(due), p: pt(total) }),
    button: { text: N.hourButton, url: tasksUrl(), primary: true },
  });
}

function outCard(p: Person, day: string, target: number, test: boolean) {
  const s = summarize(p.list);
  // Tasks due at 24:00 (after hours) are still on time at 17:15, so they are left out.
  const open = p.list.filter((x) => x.status !== "done" && x.status !== "na" && x.due !== END_OF_DAY);
  const fixed = open.filter((x) => x.src === "std" || x.src === "lark").length;
  const adhoc = open.length - fixed;
  const lines: string[] = [];
  if (fixed) lines.push(fill(N.outFixed, { n: fixed }));
  if (adhoc) lines.push(fill(N.outAdhoc, { n: adhoc, day: dayLabel(nextWorkday(day)) }));
  return card({
    color: "yellow",
    title: (test ? N.testTag : "") + N.outTitle,
    body: `${greet()}${fill(N.outIntro, { done: s.done, n: s.n, earned: pt(s.earned), target })}${lines.length ? `\n${bullets(lines)}` : ""}\n\n${N.outAsk}`,
    button: { text: N.outButton, url: tasksUrl() },
  });
}

function summaryCard(d: Data, leader: User, people: Person[], day: string, target: number, test: boolean) {
  const vis = visibleUserIds(d, leader);
  const team = people.filter((p) => vis.has(p.user.id) && p.list.length > 0);
  const sums = team.map((p) => ({ p, s: summarize(p.list) }));
  const tot = sums.reduce((a, { s }) => ({ earned: a.earned + s.earned, plan: a.plan + s.plan, done: a.done + s.done, n: a.n + s.n }), { earned: 0, plan: 0, done: 0, n: 0 });
  const list = (names: string[], cap = 6) => (names.length > cap ? `${names.slice(0, cap).join(", ")} ${fill(N.sumMore, { n: names.length - cap })}` : names.join(", "));
  const below = sums.filter(({ s }) => s.earned < target).sort((a, b) => a.s.earned - b.s.earned);
  const late = sums.filter(({ s }) => s.late > 0).sort((a, b) => b.s.late - a.s.late);
  const open = team.filter((p) => !p.planned || !p.out);
  const lines = [fill(N.sumHit, { target, n: sums.length - below.length })];
  if (below.length) lines.push(fill(N.sumBelow, { list: list(below.map(({ p, s }) => `${b(plain(p.user.name))} ${pt(s.earned)}/${target} P`)) }));
  if (late.length) lines.push(fill(N.sumLate, { list: list(late.map(({ p, s }) => `${b(plain(p.user.name))} (${fill(N.sumLateCount, { n: s.late })})`)) }));
  if (open.length) lines.push(fill(N.sumOpen, { list: list(open.map((p) => plain(p.user.name)), 8) }));
  const given = people.flatMap((p) => p.list.filter((x) => x.assignedBy === leader.id));
  if (given.length) lines.push(fill(N.sumAssigned, { done: given.filter((x) => x.status === "done").length, n: given.length, late: given.filter((x) => x.late).length }));
  return {
    size: team.length,
    card: card({
      color: "green",
      title: (test ? N.testTag : "") + fill(N.sumTitle, { day: dayLabel(day) }),
      body: `${greet()}${fill(N.sumTeam, { earned: pt(tot.earned), plan: pt(tot.plan), done: tot.done, n: tot.n, out: team.filter((p) => p.out).length, people: team.length })}\n${bullets(lines)}`,
      button: { text: N.sumButton, url: tasksUrl("?v=team") },
    }),
  };
}

// Runs one scheduled kind for everyone (cron), or for one person ignoring the send
// conditions (test button). `hour` defaults to the current Vietnam hour.
// Sync every connected calendar not synced in the last `fresh` minutes (3 at a time).
export async function syncAll(day: string, fresh: number) {
  const ids = await connectedPeople(fresh);
  let ok = 0;
  for (let i = 0; i < ids.length; i += 3) {
    const r = await Promise.all(ids.slice(i, i + 3).map((id) => syncCalendar(id, day)));
    ok += r.filter((x) => x.ok).length;
  }
  return { people: ids.length, ok };
}

export async function runSlot(slot: Slot, opts: { only?: string; test?: boolean } = {}) {
  const r = await runSlotInner(slot, opts);
  if (!opts.test && "fails" in r) await recordRun(await getData(), slot, r);
  return r;
}

async function runSlotInner(slot: Slot, opts: { only?: string; test?: boolean }) {
  const o = outcome();
  const { day, minute } = vnNow();
  await loadConfig(); // days off
  if (!opts.test && !isWorkday(day)) return { ...o, note: "not a working day" };
  const d = await getData();
  // Refresh Lark Calendars first, so the plan and reminders include today's meetings.
  if (!opts.test && (slot === "plan" || slot === "hour")) await syncAll(day, 40);
  const { cfg, people } = await loadPeople(d, day, minute, slot === "summary" ? undefined : opts.only);
  const { target, warn } = cfg.settings;
  const test = !!opts.test;

  if (slot === "summary") {
    const leaders = d.listUsers().filter((u) => !u.archivedAt && isLeader(u.role) && (!opts.only || u.id === opts.only));
    for (const leader of leaders) {
      const r = summaryCard(d, leader, people, day, target, test);
      if (!r.size && !test) o.skipped++;
      else await deliver(o, leader, r.card);
    }
    return o;
  }

  // The coming full hour: 8:50 -> tasks due 9:00, 13:50 -> tasks due 14:00.
  const comingDue = (Math.floor(minute / 60) + 1) * 60;
  for (const p of people) {
    if (!p.list.length && !test) continue;
    if (slot === "plan") {
      if (p.planned && !test) o.skipped++;
      else await deliver(o, p.user, planCard(p, day, target, warn, test));
    } else if (slot === "checkout") {
      if (p.out && !test) o.skipped++;
      else await deliver(o, p.user, outCard(p, day, target, test));
    } else {
      const open = (due: number) => p.list.filter((x) => x.due === due && x.status !== "done" && x.status !== "na");
      let due = comingDue;
      // A test with nothing due in the coming hour shows the first deadline that still has open tasks.
      if (test && !open(due).length) due = Math.min(...p.list.filter((x) => x.due !== null && x.status !== "done" && x.status !== "na").map((x) => x.due!), comingDue);
      const items = open(due);
      if (!items.length && !test) o.skipped++;
      else await deliver(o, p.user, hourCard(d, items, due, minute, test));
    }
  }
  return o;
}
