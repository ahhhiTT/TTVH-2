import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { findByEmail } from "./auth";
import { CAL_SCOPE, type UserToken } from "./lark-calendar";
import type { Data } from "./data/dataset";
import type { User } from "./data/types";

// Sign in with Lark (larksuite.com), OAuth 2.0 authorization code + PKCE.
// Env: LARK_APP_ID, LARK_APP_SECRET (self-built app of the UpBase tenant), optional
// LARK_TENANT_KEY (only accept users of that tenant). The Lark account's email or
// enterprise email must match an active person (company or personal email), the
// same rule as the password sign-in. Nobody is created from a Lark login.

const AUTHORIZE = "https://accounts.larksuite.com/open-apis/authen/v1/authorize";
const TOKEN = "https://open.larksuite.com/open-apis/authen/v2/oauth/token";
const USER_INFO = "https://open.larksuite.com/open-apis/authen/v1/user_info";
// email: contact:user.email:readonly; enterprise_email: contact:user.employee:readonly.
// Both must be enabled in the app's permission settings, or Lark shows error 20027.
const SCOPE = "contact:user.email:readonly contact:user.employee:readonly";

export const LARK_COOKIE = "ttvh2_lark";
export const callbackPath = "/auth/lark/callback";

export type LarkError = "not_configured" | "denied" | "state" | "token" | "no_email" | "tenant" | "no_account" | "unavailable";

export const larkConfigured = () => Boolean(process.env.LARK_APP_ID && process.env.LARK_APP_SECRET);

const b64url = (b: Buffer) => b.toString("base64url");

// State and PKCE verifier, kept in a short-lived httpOnly cookie between the two requests.
// calendar = "Kết nối lịch Lark" from /tasks: same consent plus calendar read and a
// refresh token (offline_access). Plain sign-in never asks for the calendar.
export function startFlow(origin: string, calendar = false) {
  const state = b64url(randomBytes(24));
  const verifier = b64url(randomBytes(48));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const url = new URL(AUTHORIZE);
  url.searchParams.set("client_id", process.env.LARK_APP_ID!);
  url.searchParams.set("redirect_uri", origin + callbackPath);
  url.searchParams.set("scope", calendar ? `${SCOPE} ${CAL_SCOPE}` : SCOPE);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  return { url: url.toString(), cookie: `${state}.${verifier}${calendar ? ".cal" : ""}` };
}

interface LarkUser {
  name?: string;
  open_id?: string;
  email?: string;
  enterprise_email?: string;
  tenant_key?: string;
}

// Code -> user access token -> user info -> active person.
export async function finishFlow(
  d: Data,
  origin: string,
  params: URLSearchParams,
  cookie: string | undefined,
): Promise<{ user: User; email: string; openId: string | null; token: UserToken; calendar: boolean } | { error: LarkError; email?: string }> {
  if (!larkConfigured()) return { error: "not_configured" };
  if (params.get("error")) return { error: "denied" };
  const [state, verifier, mode] = (cookie ?? "").split(".");
  const code = params.get("code");
  if (!state || !verifier || !code || params.get("state") !== state) return { error: "state" };

  const tokenRes = await fetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      grant_type: "authorization_code",
      client_id: process.env.LARK_APP_ID,
      client_secret: process.env.LARK_APP_SECRET,
      code,
      redirect_uri: origin + callbackPath,
      code_verifier: verifier,
    }),
    cache: "no-store",
  }).catch(() => null);
  const token = (await tokenRes?.json().catch(() => null)) as (Partial<UserToken> & { code?: number | string }) | null;
  if (!token || Number(token.code) !== 0 || !token.access_token) {
    console.error("lark token exchange failed", token?.code);
    return { error: "token" };
  }

  const infoRes = await fetch(USER_INFO, {
    headers: { Authorization: `Bearer ${token.access_token}` },
    cache: "no-store",
  }).catch(() => null);
  const info = (await infoRes?.json().catch(() => null)) as { code?: number; data?: LarkUser } | null;
  if (!info || info.code !== 0 || !info.data) {
    console.error("lark user_info failed", info?.code);
    return { error: "token" };
  }
  const u = info.data;
  const tenant = process.env.LARK_TENANT_KEY;
  if (tenant && u.tenant_key !== tenant) return { error: "tenant" };

  const emails = [u.enterprise_email, u.email].filter((e): e is string => Boolean(e?.trim()));
  if (!emails.length) return { error: "no_email" };
  for (const email of emails) {
    const user = findByEmail(d, email);
    if (user) return { user, email, openId: u.open_id ?? null, token: token as UserToken, calendar: mode === "cal" };
  }
  return { error: "no_account", email: emails[0] };
}
