import "server-only";

// Messages from the bot of the Lark app used for sign-in (LARK_APP_ID, LARK_APP_SECRET).
// The app needs the Bot feature and the im:message:send_as_bot scope, and the person
// must be inside the app's availability. Messages go to a person by email, so nobody
// has to authorise anything. A failed send is logged and never breaks the caller.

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

// Lark message card: coloured header, markdown body, optional link button.
export function card(o: { color: CardColor; title: string; body: string; button?: { text: string; url: string } }) {
  return {
    config: { wide_screen_mode: true },
    header: { template: o.color, title: { tag: "plain_text", content: o.title } },
    elements: [
      { tag: "markdown", content: o.body },
      ...(o.button ? [{ tag: "action", actions: [{ tag: "button", type: "default", text: { tag: "plain_text", content: o.button.text }, url: o.button.url }] }] : []),
    ],
  };
}

// Text that people typed goes into card markdown: drop the characters markdown would read.
export const plain = (s: string) => s.replace(/[*_~`[\]<>]/g, "").trim();

const mask = (email: string) => email.replace(/^(.).*(@.*)$/, "$1***$2");

export type SendResult = { ok: true } | { ok: false; error: string };

export async function sendCard(email: string, body: ReturnType<typeof card>): Promise<SendResult> {
  if (!botConfigured()) {
    // Without the app keys nothing is sent; the message is written to the log instead.
    console.info("[lark-bot] not configured, not sent:", body.header.title.content, "|", body.elements[0] && "content" in body.elements[0] ? body.elements[0].content : "");
    return { ok: false, error: "not_configured" };
  }
  try {
    const token = await tenantToken();
    const res = await fetch(`${BASE}/im/v1/messages?receive_id_type=email`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ receive_id: email, msg_type: "interactive", content: JSON.stringify(body) }),
      cache: "no-store",
    });
    const j = (await res.json().catch(() => null)) as { code?: number; msg?: string } | null;
    if (!j || j.code !== 0) {
      console.error("[lark-bot] send failed", mask(email), j?.code ?? res.status, j?.msg ?? "");
      return { ok: false, error: String(j?.code ?? res.status) };
    }
    return { ok: true };
  } catch (e) {
    console.error("[lark-bot] send error", mask(email), e instanceof Error ? e.message : e);
    return { ok: false, error: "network" };
  }
}
