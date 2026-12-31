import "server-only";

// Lark Calendar for Công việc & SLA. Each person connects once ("Kết nối lịch Lark":
// Lark consent with calendar:calendar:readonly + offline_access); the refresh token is
// kept encrypted in lark_tokens. A sync reads the person's primary calendar
// (instance_view: recurring events expanded), works out the person's own answer from
// the attendee list, and replaces the cached rows in tk_calendar_events.
// Which events become Meeting tasks is decided by the engine (calCounts).

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { supabase } from "./db/supabase";
import { addDays } from "./tasks/time";
import type { CalEvent } from "./tasks/types";

const BASE = "https://open.larksuite.com/open-apis";
const TOKEN = `${BASE}/authen/v2/oauth/token`;
export const CAL_SCOPE = "calendar:calendar:readonly offline_access";
const VN = 7 * 3600; // Vietnam has no daylight saving
export const SYNC_BACK = 3; // days before today
export const SYNC_AHEAD = 14; // days after today (instance_view allows under 40)

// ---------- token encryption ----------
const key = () => createHash("sha256").update(`ttvh2-calendar:${process.env.LARK_APP_SECRET ?? ""}`).digest();
export function seal(s: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(s, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}
export function unseal(s: string | null | undefined): string | null {
  if (!s) return null;
  try {
    const [iv, tag, body] = s.split(".").map((x) => Buffer.from(x, "base64url"));
    const d = createDecipheriv("aes-256-gcm", key(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString("utf8");
  } catch {
    return null; // secret changed: the person reconnects
  }
}

export interface UserToken {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  refresh_token_expires_in?: number;
  scope?: string;
}

const iso = (sec: number | undefined) => (sec ? new Date(Date.now() + sec * 1000).toISOString() : null);

export async function saveToken(personId: string, t: UserToken) {
  const db = supabase();
  if (!db || !t.access_token) return false;
  const now = new Date().toISOString();
  const { error } = await db.from("lark_tokens").upsert({
    person_id: personId,
    // Empty when Lark gave no refresh token (offline_access not granted): a temporary
    // connection that works until the access token expires (about 2 hours).
    refresh_token: seal(t.refresh_token ?? ""),
    refresh_expires_at: iso(t.refresh_token_expires_in),
    access_token: seal(t.access_token),
    access_expires_at: iso(t.expires_in),
    scope: t.scope ?? null,
    connected_at: now,
    updated_at: now,
    revoked_at: null,
    last_error: null,
  });
  if (error) console.error("lark_tokens save failed", error.message);
  return !error;
}

export interface CalStatus {
  configured: boolean; // Supabase + Lark app env
  connected: boolean;
  lastSync: string | null;
  error: string | null;
  temp: boolean; // no refresh token: works ~2 hours, then needs reconnecting
}

export async function calendarStatus(personId: string): Promise<CalStatus> {
  const db = supabase();
  const configured = Boolean(db && process.env.LARK_APP_ID && process.env.LARK_APP_SECRET);
  if (!db || !configured) return { configured, connected: false, lastSync: null, error: null, temp: false };
  const { data, error } = await db.from("lark_tokens").select("revoked_at,last_sync_at,last_error,refresh_token").eq("person_id", personId).maybeSingle();
  if (error) return { configured: false, connected: false, lastSync: null, error: null, temp: false }; // schema_v3 not run
  const connected = !!data && !data.revoked_at;
  return { configured, connected, lastSync: data?.last_sync_at ?? null, error: data?.last_error ?? null, temp: connected && !unseal(data?.refresh_token) };
}

export async function disconnect(personId: string) {
  const db = supabase();
  if (!db) return;
  const now = new Date().toISOString();
  await db.from("lark_tokens").update({ revoked_at: now, access_token: null, updated_at: now }).eq("person_id", personId);
  // Cached events are derived data, not records: they go with the connection.
  await db.from("tk_calendar_events").delete().eq("person_id", personId);
}

// A valid access token, refreshed when it is about to expire (Lark rotates the refresh token).
async function accessToken(personId: string): Promise<string> {
  const db = supabase()!;
  const { data } = await db.from("lark_tokens").select("*").eq("person_id", personId).maybeSingle();
  if (!data || data.revoked_at) throw new Error("not_connected");
  const access = unseal(data.access_token);
  if (access && data.access_expires_at && Date.parse(data.access_expires_at) > Date.now() + 120_000) return access;
  const refresh = unseal(data.refresh_token);
  if (!refresh) throw new Error("reconnect");
  const res = await fetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ grant_type: "refresh_token", client_id: process.env.LARK_APP_ID, client_secret: process.env.LARK_APP_SECRET, refresh_token: refresh }),
    cache: "no-store",
  }).catch(() => null);
  const j = (await res?.json().catch(() => null)) as (UserToken & { code?: number | string }) | null;
  if (!j || Number(j.code) !== 0 || !j.access_token) {
    await db.from("lark_tokens").update({ revoked_at: new Date().toISOString(), last_error: "reconnect" }).eq("person_id", personId);
    throw new Error("reconnect");
  }
  await saveToken(personId, { ...j, refresh_token: j.refresh_token ?? refresh });
  return j.access_token;
}

async function get<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  const j = (await res.json().catch(() => null)) as { code?: number; msg?: string; data?: T } | null;
  if (!j || j.code !== 0) throw new Error(`lark ${path.split("?")[0]} ${j?.code ?? res.status}`);
  return j.data as T;
}
async function post<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}", cache: "no-store" });
  const j = (await res.json().catch(() => null)) as { code?: number; data?: T } | null;
  if (!j || j.code !== 0) throw new Error(`lark ${path} ${j?.code ?? res.status}`);
  return j.data as T;
}

interface TimeInfo {
  date?: string;
  timestamp?: string;
}
interface LarkEvent {
  event_id: string;
  summary?: string;
  start_time: TimeInfo;
  end_time: TimeInfo;
  status?: string;
  recurring_event_id?: string;
  organizer_calendar_id?: string;
  event_organizer?: { user_id?: string };
}
interface Attendee {
  type?: string;
  user_id?: string;
  rsvp_status?: string;
  is_organizer?: boolean;
}

const vnDay = (ts: number) => new Date((ts + VN) * 1000).toISOString().slice(0, 10);
const vnMinute = (ts: number) => Math.floor((((ts + VN) % 86400) + 86400) % 86400 / 60);

// One Lark event -> one row per Vietnam day it covers (clipped to that day).
export function splitEvent(personId: string, e: LarkEvent, rsvp: CalEvent["rsvp"], organizer: boolean): CalEvent[] {
  const title = (e.summary ?? "").trim().slice(0, 200) || "Lark";
  const base = { personId, title, rsvp, organizer };
  if (e.start_time.date) {
    // All-day: end date is exclusive when it is later than the start (TBD: check with real data).
    const out: CalEvent[] = [];
    const last = e.end_time.date && e.end_time.date > e.start_time.date ? addDays(e.end_time.date, -1) : e.start_time.date;
    for (let d = e.start_time.date; d <= last && out.length < 31; d = addDays(d, 1)) out.push({ ...base, id: `${e.event_id}@${d}`, day: d, start: null, end: null, allDay: true });
    return out;
  }
  const s = Number(e.start_time.timestamp);
  const en = Number(e.end_time.timestamp);
  if (!Number.isFinite(s) || !Number.isFinite(en) || en <= s) return [];
  const out: CalEvent[] = [];
  for (let d = vnDay(s); d <= vnDay(en - 1) && out.length < 31; d = addDays(d, 1)) {
    const start = d === vnDay(s) ? vnMinute(s) : 0;
    const end = d === vnDay(en - 1) ? vnMinute(en - 1) + 1 : 1440;
    out.push({ ...base, id: `${e.event_id}@${d}`, day: d, start, end: Math.min(1440, end), allDay: false });
  }
  return out;
}

const RSVP: Record<string, CalEvent["rsvp"]> = { accept: "accept", tentative: "tentative", needs_action: "needs_action", decline: "decline" };

async function myAnswer(token: string, calId: string, e: LarkEvent, openId: string | null): Promise<{ rsvp: CalEvent["rsvp"]; organizer: boolean }> {
  if (e.organizer_calendar_id === calId || (openId && e.event_organizer?.user_id === openId)) return { rsvp: "accept", organizer: true };
  for (const id of [e.event_id, e.recurring_event_id].filter(Boolean) as string[]) {
    try {
      const d = await get<{ items?: Attendee[] }>(token, `/calendar/v4/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(id)}/attendees?user_id_type=open_id&page_size=100`);
      const items = d.items ?? [];
      if (!items.some((a) => a.type === "user")) return { rsvp: "accept", organizer: true }; // personal event, no guests
      const me = openId ? items.find((a) => a.type === "user" && a.user_id === openId) : undefined;
      if (me) return { rsvp: RSVP[me.rsvp_status ?? ""] ?? null, organizer: !!me.is_organizer };
      return { rsvp: null, organizer: false };
    } catch {
      // instance ids of recurring events may not be accepted: try the series id
    }
  }
  return { rsvp: null, organizer: false };
}

async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

// Sync one person's calendar for [today - SYNC_BACK, today + SYNC_AHEAD].
export async function syncCalendar(personId: string, today: string): Promise<{ ok: true; events: number } | { ok: false; error: string }> {
  const db = supabase();
  if (!db) return { ok: false, error: "not_configured" };
  const from = addDays(today, -SYNC_BACK);
  const to = addDays(today, SYNC_AHEAD);
  try {
    const token = await accessToken(personId);
    const idRow = await db.from("lark_identities").select("open_id").eq("person_id", personId).maybeSingle();
    const openId: string | null = idRow.data?.open_id ?? null;
    const prim = await post<{ calendars?: { calendar?: { calendar_id?: string } }[] }>(token, "/calendar/v4/calendars/primary?user_id_type=open_id");
    const calId = prim.calendars?.[0]?.calendar?.calendar_id;
    if (!calId) throw new Error("no_calendar");
    const startTs = Math.floor(Date.parse(`${from}T00:00:00+07:00`) / 1000);
    const endTs = Math.floor(Date.parse(`${addDays(to, 1)}T00:00:00+07:00`) / 1000);
    const view = await get<{ items?: LarkEvent[] }>(token, `/calendar/v4/calendars/${encodeURIComponent(calId)}/events/instance_view?start_time=${startTs}&end_time=${endTs}&user_id_type=open_id`);
    const events = (view.items ?? []).filter((e) => e.status !== "cancelled");
    const answers = await pool(events, 5, (e) => myAnswer(token, calId, e, openId));
    const rows = events
      .flatMap((e, k) => splitEvent(personId, e, answers[k].rsvp, answers[k].organizer))
      .filter((x) => x.day >= from && x.day <= to);
    const now = new Date().toISOString();
    const del = await db.from("tk_calendar_events").delete().eq("person_id", personId).gte("day", from).lte("day", to);
    if (del.error) throw new Error(del.error.message);
    if (rows.length) {
      const ins = await db.from("tk_calendar_events").upsert(
        rows.map((x) => ({ person_id: personId, event_id: x.id, day: x.day, start_minute: x.start, end_minute: x.end, all_day: x.allDay, title: x.title, rsvp: x.rsvp, organizer: x.organizer, synced_at: now })),
      );
      if (ins.error) throw new Error(ins.error.message);
    }
    await db.from("lark_tokens").update({ last_sync_at: now, last_error: null }).eq("person_id", personId);
    return { ok: true, events: rows.length };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error("lark calendar sync failed", personId, error);
    await db.from("lark_tokens").update({ last_error: error.slice(0, 200) }).eq("person_id", personId);
    return { ok: false, error };
  }
}

// Everyone connected (for the scheduled sync), skipping those synced in the last `fresh` minutes.
export async function connectedPeople(fresh = 0): Promise<string[]> {
  const db = supabase();
  if (!db) return [];
  const { data, error } = await db.from("lark_tokens").select("person_id,last_sync_at").is("revoked_at", null);
  if (error) return [];
  const cut = Date.now() - fresh * 60_000;
  return (data ?? []).filter((r) => !fresh || !r.last_sync_at || Date.parse(r.last_sync_at) < cut).map((r) => r.person_id);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const toCalEvent = (r: any): CalEvent => ({
  personId: r.person_id,
  id: r.event_id,
  day: String(r.day),
  start: r.start_minute ?? null,
  end: r.end_minute ?? null,
  allDay: !!r.all_day,
  title: r.title,
  rsvp: r.rsvp ?? null,
  organizer: !!r.organizer,
});
