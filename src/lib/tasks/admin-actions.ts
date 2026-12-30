"use server";

// Director-only edits of the task catalogue (/settings/tasks). Every change is
// written to audit_log with before/after; templates are archived, never deleted.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getData } from "../data/dataset";
import { supabase, writesEnabled } from "../db/supabase";
import { canOpen, isLeader, visibleStoreIds } from "../rbac";
import { getCurrentUser } from "../session";
import { DEFAULT_SETTINGS, DEFAULT_SUGGESTIONS, DEFAULT_TEMPLATES } from "./catalog";
import { dictionaries } from "../i18n/dictionaries";
import { botConfigured, sendCard } from "../lark-bot";
import { assignCard, recipientOf, runSlot, SLOTS, type Slot } from "./notify";
import { audit, loadConfig } from "./store";
import { isoDay, parseDay, vnNow } from "./time";
import type { Adhoc, CalendarRules, Level, LevelCode, Settings } from "./types";

const LEVELS = ["C1", "C2", "C3", "C4", "C5", "C6"];
const back = (tab: string, q: string) => `/settings/tasks?tab=${tab}&${q}`;

async function guard(tab: string) {
  const user = await getCurrentUser();
  // Factor H: leaders too (for the stores they see); everything else: the Director.
  if (!user || !(canOpen(user, "settings") || (tab === "factors" && isLeader(user.role)))) redirect("/login");
  if (!writesEnabled()) redirect(back(tab, "err=readonly"));
  return { user, db: supabase()! };
}
const hhmm = (s: string) => {
  const m = s.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return v >= 0 && v < 1440 ? v : null;
};
const done = (tab: string) => {
  revalidatePath("/settings/tasks");
  revalidatePath("/tasks");
  redirect(back(tab, "ok=1"));
};

// One click: copy the default catalogue (from the approved sheet) into the database.
export async function loadDefaults() {
  const { user, db } = await guard("templates");
  const { count } = await db.from("tk_templates").select("*", { count: "exact", head: true });
  if ((count ?? 0) > 0) redirect(back("templates", "err=exists"));
  const rows = DEFAULT_TEMPLATES.map((t) => ({ id: t.id, name: t.name, grp: t.group, level: t.level, apply_h: t.applyH, freq: t.freq, pin_minute: t.pin, sort: t.sort, updated_by: user.id }));
  const e1 = (await db.from("tk_templates").insert(rows)).error;
  const e2 = (await db.from("tk_suggestions").insert(DEFAULT_SUGGESTIONS.map((s, i) => ({ name: s.name, grp: s.group, level: s.level, apply_h: s.applyH, sort: (i + 1) * 10 })))).error;
  const e3 = (await db.from("tk_settings").upsert({ key: "main", value: DEFAULT_SETTINGS, updated_by: user.id })).error;
  if (e1 || e2 || e3) redirect(back("templates", "err=db"));
  await audit(user.id, "tk_templates", "catalogue", "create", null, { templates: rows.length, suggestions: DEFAULT_SUGGESTIONS.length, settings: DEFAULT_SETTINGS });
  done("templates");
}

// Form fields: "<field>|<id>" for existing rows, "<field>|new" for the add row.
export async function saveTemplates(formData: FormData) {
  const { user, db } = await guard("templates");
  const cfg = await loadConfig();
  if (!cfg.catalogLoaded) redirect(back("templates", "err=notloaded"));
  const get = (f: string, id: string) => String(formData.get(`${f}|${id}`) ?? "").trim();
  for (const t of cfg.templates) {
    const pinText = get("pin", t.id);
    const next = {
      name: get("name", t.id).slice(0, 300),
      grp: get("grp", t.id).slice(0, 60),
      level: get("level", t.id),
      apply_h: formData.get(`h|${t.id}`) === "on",
      freq: get("freq", t.id).slice(0, 120),
      pin_minute: pinText ? hhmm(pinText) : null,
      sort: Number(get("sort", t.id)) || 0,
      archived_at: formData.get(`arch|${t.id}`) === "on" ? (t.archivedAt ?? new Date().toISOString()) : null,
    };
    if (!next.name || !next.grp || !next.freq || !LEVELS.includes(next.level) || (pinText && next.pin_minute === null)) redirect(back("templates", `err=invalid&row=${t.id}`));
    const before = { name: t.name, grp: t.group, level: t.level, apply_h: t.applyH, freq: t.freq, pin_minute: t.pin, sort: t.sort, archived_at: t.archivedAt };
    const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) => (k === "archived_at" ? !!before[k] !== !!next[k] : before[k] !== next[k]));
    if (!changed.length) continue;
    const { error } = await db.from("tk_templates").update({ ...next, updated_by: user.id, updated_at: new Date().toISOString() }).eq("id", t.id);
    if (error) redirect(back("templates", "err=db"));
    await audit(user.id, "tk_templates", t.id, next.archived_at && !t.archivedAt ? "archive" : !next.archived_at && t.archivedAt ? "restore" : "update", Object.fromEntries(changed.map((k) => [k, before[k]])), Object.fromEntries(changed.map((k) => [k, next[k]])));
  }
  const newName = get("name", "new");
  if (newName) {
    const id = get("id", "new");
    const pinText = get("pin", "new");
    const row = {
      id,
      name: newName.slice(0, 300),
      grp: get("grp", "new").slice(0, 60),
      level: get("level", "new"),
      apply_h: formData.get("h|new") === "on",
      freq: get("freq", "new").slice(0, 120),
      pin_minute: pinText ? hhmm(pinText) : null,
      sort: Number(get("sort", "new")) || (cfg.templates.length + 1) * 10,
      updated_by: user.id,
    };
    if (!/^[a-z0-9_]{2,40}$/.test(id) || cfg.templates.some((t) => t.id === id) || !row.grp || !row.freq || !LEVELS.includes(row.level) || (pinText && row.pin_minute === null))
      redirect(back("templates", "err=invalid&row=new"));
    const { error } = await db.from("tk_templates").insert(row);
    if (error) redirect(back("templates", "err=db"));
    await audit(user.id, "tk_templates", id, "create", null, row);
  }
  done("templates");
}

export async function saveSettings(formData: FormData) {
  const { user, db } = await guard("settings");
  const cfg = await loadConfig();
  const num = (k: string) => Number(String(formData.get(k) ?? "").replace(",", "."));
  const levels: Level[] = LEVELS.map((c) => ({ code: c as LevelCode, minutes: num(`min|${c}`), points: num(`pt|${c}`) }));
  // Days off: one per line, dd/mm/yyyy or yyyy-mm-dd.
  const holidays: string[] = [];
  for (const raw of String(formData.get("holidays") ?? "").split(/[\n,;]+/)) {
    const v = raw.trim();
    if (!v) continue;
    const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/) ?? null;
    const iso = m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : v;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || isoDay(parseDay(iso)) !== iso) redirect(back("settings", "err=holiday"));
    if (!holidays.includes(iso)) holidays.push(iso);
  }
  holidays.sort();
  const next: Settings = { ...cfg.settings, target: num("target"), warn: num("warn"), levels, holidays };
  const ok =
    next.target > 0 && next.target <= 100 && next.warn >= next.target && next.warn <= 200 && levels.every((l) => Number.isFinite(l.minutes) && l.minutes > 0 && l.minutes <= 480 && Number.isFinite(l.points) && l.points >= 0 && l.points <= 40);
  if (!ok) redirect(back("settings", "err=invalid"));
  const { error } = await db.from("tk_settings").upsert({ key: "main", value: next, updated_by: user.id, updated_at: new Date().toISOString() });
  if (error) redirect(back("settings", "err=db"));
  await audit(user.id, "tk_settings", "main", "update", cfg.settings, next);
  done("settings");
}

// Which Lark Calendar events count as Meeting tasks (TBD until the Director confirms).
export async function saveCalendarRules(formData: FormData) {
  const { user, db } = await guard("calendar");
  const cfg = await loadConfig();
  const on = (k: string) => formData.get(k) === "on";
  const rules: CalendarRules = { accepted: on("accepted"), tentative: on("tentative"), noReply: on("noReply"), allDay: on("allDay"), outside: on("outside") };
  const next: Settings = { ...cfg.settings, calendar: rules };
  const { error } = await db.from("tk_settings").upsert({ key: "main", value: next, updated_by: user.id, updated_at: new Date().toISOString() });
  if (error) redirect(back("calendar", "err=db"));
  await audit(user.id, "tk_settings", "main", "update", { calendar: cfg.settings.calendar ?? null }, { calendar: rules });
  done("calendar");
}

// Factor H per store (TBD until the Director sets it).
export async function saveFactors(formData: FormData) {
  const { user, db } = await guard("factors");
  const cfg = await loadConfig();
  const d = await getData();
  const rows: { store_id: string; h: number; updated_by: string }[] = [];
  const changes: Record<string, { from: number; to: number }> = {};
  const vis = canOpen(user, "settings") ? null : visibleStoreIds(d, user);
  for (const s of d.listStores()) {
    if (vis && !vis.has(s.id)) continue;
    const raw = String(formData.get(`h|${s.id}`) ?? "").trim().replace(",", ".");
    if (!raw) continue;
    const h = Number(raw);
    if (!Number.isFinite(h) || h <= 0 || h > 5) redirect(back("factors", `err=invalid&row=${s.id}`));
    const prev = cfg.factors.get(s.id) ?? 1;
    if (prev === h) continue;
    rows.push({ store_id: s.id, h, updated_by: user.id });
    changes[s.id] = { from: prev, to: h };
  }
  if (rows.length) {
    const { error } = await db.from("tk_store_factors").upsert(rows);
    if (error) redirect(back("factors", "err=db"));
    await audit(user.id, "tk_store_factors", "batch", "update", null, changes);
  }
  done("factors");
}

// "Send a test to yourself" buttons on the Lark notifications tab. Needs no database
// write, so it also works before the catalogue is loaded.
export async function testNotify(formData: FormData) {
  const user = await getCurrentUser();
  if (!user || !canOpen(user, "settings")) redirect("/login");
  const kind = String(formData.get("kind") ?? "");
  const to = (q: string) => redirect(`/settings/tasks?tab=notify&${q}`);
  if (!botConfigured()) to("nerr=noapp");
  let r: { sent: number; errors: string[] };
  if (kind === "assign") {
    const d = await getData();
    const { day } = vnNow();
    const sample: Adhoc = {
      id: 0,
      personId: user.id,
      day,
      name: dictionaries.vi.tasksNotify.testTaskName,
      storeId: null,
      group: "Công ty",
      level: "C3",
      applyH: false,
      start: 600,
      end: null,
      repeat: "none",
      skipDays: [],
      source: "assigned",
      assignedBy: user.id,
      movedFrom: null,
      goal: null,
      createdBy: user.id,
      archivedAt: null,
    };
    const res = await sendCard(recipientOf(user), assignCard(d, user, [sample], true));
    r = { sent: res.ok ? 1 : 0, errors: res.ok ? [] : [res.error] };
  } else if ((SLOTS as string[]).includes(kind)) {
    r = await runSlot(kind as Slot, { only: user.id, test: true });
  } else to("nerr=kind");
  if (r!.sent > 0) to("nok=1");
  to(`nerr=send&code=${encodeURIComponent(r!.errors[0] ?? "")}`);
}
