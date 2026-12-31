import "server-only";

// Messages from the bot of the Lark app used for sign-in (LARK_APP_ID, LARK_APP_SECRET).
// The app needs the Bot feature and the im:message:send_as_bot scope, and the person
// must be inside the app's availability. Lark cannot find people by their enterprise
// email (@upbase.asia), so a person is reached by the open_id saved at their last Sign in
// with Lark (table lark_identities); without one the emails are tried as a fallback.
// A failed send is logged and never breaks the caller.

import { supabase } from "./db/supabase";

const BASE = "https://open.larksuite.com/open-apis";

let cached: { token: string; until: number } | null = null;

export const botConfigured = () => Boolean(process.env.LARK_APP_ID && process.env.LARK_APP_SECRET);

async function tenantToken(): Promise<string> {
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const res = await fetch(`${BASE}/auth/v3/tenant_access_token/internal`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ app_id: process.env.LARK_APP_ID, app_secret: process.env.LARK_APP_SECRET }),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => null)) as { code?: number; tenant_access_token?: string; expire?: number } | null;
  if (!j || j.code !== 0 || !j.tenant_access_token) throw new Error(`tenant token ${j?.code ?? res.status}`);
  cached = { token: j.tenant_access_token, until: Date.now() + (j.expire ?? 7200) * 1000 };
  return cached.token;
}

export type CardColor = "blue" | "orange" | "yellow" | "green" | "red";

// Lark message card: coloured header, markdown body, optional small grey note and link button.
export function card(o: { color: CardColor; title: string; body: string; note?: string; button?: { text: string; url: string; primary?: boolean } }) {
  return {
    config: { wide_screen_mode: true },
    header: { template: o.color, title: { tag: "plain_text", content: o.title } },
    elements: [
      { tag: "markdown", content: o.body },
      ...(o.note ? [{ tag: "note", elements: [{ tag: "lark_md", content: o.note }] }] : []),
      ...(o.button ? [{ tag: "action", actions: [{ tag: "button", type: o.button.primary ? "primary" : "default", text: { tag: "plain_text", content: o.button.text }, url: o.button.url }] }] : []),
    ],
  };
}

// Text that people typed goes into card markdown: drop the characters markdown would read.
export const plain = (s: string) => s.replace(/[*_~`[\]<>]/g, "").trim();

const mask = (email: string) => email.replace(/^(.).*(@.*)$/, "$1***$2");

export type SendResult = { ok: true } | { ok: false; error: string };

export interface Recipient {
  personId: string;
  name?: string; // shown in place of the @mention when there is no open_id
  emails: string[]; // fallback when the person has never signed in with Lark
}

// Card text may hold MENTION where the receiver is tagged (Director 18/12/2026):
// <at id=open_id> when known, otherwise the name in bold.
export const MENTION = "@@mention@@";
function withMention(body: ReturnType<typeof card>, openId: string | null, name: string): ReturnType<typeof card> {
  const tag = openId ? `<at id=${openId}></at>` : `**${plain(name)}**`;
  return { ...body, elements: body.elements.map((e) => ("content" in e && typeof e.content === "string" ? { ...e, content: e.content.split(MENTION).join(tag) } : e)) };
}

async function openIdOf(personId: string): Promise<string | null> {
  const db = supabase();
  if (!db) return null;
  const { data } = await db.from("lark_identities").select("open_id").eq("person_id", personId).maybeSingle();
  return (data?.open_id as string | undefined) ?? null;
}

async function post(token: string, type: "open_id" | "email", id: string, body: ReturnType<typeof card>) {
  const res = await fetch(`${BASE}/im/v1/messages?receive_id_type=${type}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ receive_id: id, msg_type: "interactive", content: JSON.stringify(body) }),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => null)) as { code?: number; msg?: string } | null;
  return { ok: Boolean(j && j.code === 0), code: String(j?.code ?? res.status), msg: j?.msg ?? "" };
}

export async function sendCard(to: Recipient, body: ReturnType<typeof card>): Promise<SendResult> {
  if (!botConfigured()) {
    // Without the app keys nothing is sent; the message is written to the log instead.
    const shown = withMention(body, null, to.name ?? "");
    console.info("[lark-bot] not configured, not sent:", shown.header.title.content, "|", shown.elements[0] && "content" in shown.elements[0] ? shown.elements[0].content : "");
    return { ok: false, error: "not_configured" };
  }
  try {
    const token = await tenantToken();
    const openId = await openIdOf(to.personId);
    const msg = withMention(body, openId, to.name ?? "");
    const tries: ["open_id" | "email", string][] = [
      ...(openId ? [["open_id", openId] as ["open_id", string]] : []),
      ...[...new Set(to.emails.map((e) => e.trim()).filter(Boolean))].map((e) => ["email", e] as ["email", string]),
    ];
    if (!tries.length) return { ok: false, error: "no_lark_id" };
    let last = { code: "", msg: "" };
    for (const [type, id] of tries) {
      const r = await post(token, type, id, msg);
      if (r.ok) return { ok: true };
      last = r;
      console.error("[lark-bot] send failed", to.personId, type, type === "email" ? mask(id) : "", r.code, r.msg);
    }
    return { ok: false, error: openId ? last.code : "no_lark_login" };
  } catch (e) {
    console.error("[lark-bot] send error", to.personId, e instanceof Error ? e.message : e);
    return { ok: false, error: "network" };
  }
}
