import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { logAttempt, startSession } from "@/lib/auth";
import { getData } from "@/lib/data/dataset";
import { supabase } from "@/lib/db/supabase";
import { finishFlow, LARK_COOKIE } from "@/lib/lark";
import { saveToken, syncCalendar } from "@/lib/lark-calendar";
import { vnNow } from "@/lib/tasks/time";
import { demoMode, getCurrentUser } from "@/lib/session";

// Step 2: Lark sends the person back with a one-time code.
export async function GET(request: NextRequest) {
  if (demoMode()) redirect("/login?lark=unavailable");
  const jar = await cookies();
  const flow = jar.get(LARK_COOKIE)?.value;
  jar.delete({ name: LARK_COOKIE, path: "/auth/lark" });
  const result = await finishFlow(await getData(), request.nextUrl.origin, request.nextUrl.searchParams, flow);
  if ("error" in result) {
    if (result.email) await logAttempt(result.email, false);
    redirect(flow?.endsWith(".cal") ? "/tasks?lark=failed" : `/login?lark=${result.error}`);
  }
  // open_id lets the bot message this person (Lark cannot look up enterprise emails).
  if (result.openId) {
    const db = supabase();
    await db?.from("lark_identities").upsert({ person_id: result.user.id, open_id: result.openId, updated_at: new Date().toISOString() });
  }
  // "Kết nối lịch Lark": only for the person already signed in; no new session.
  if (result.calendar) {
    const me = await getCurrentUser();
    if (!me || me.id !== result.user.id) redirect("/tasks?lark=mismatch");
    // Lark returns a refresh token only when the app has the offline_access permission.
    // Without it the connection still works until the access token expires (~2 hours).
    const temp = !result.token.refresh_token;
    if (temp) console.warn("lark calendar: no refresh_token, granted scope =", result.token.scope ?? "(none)");
    if (!(await saveToken(me.id, result.token))) redirect("/tasks?lark=setup");
    const sync = await syncCalendar(me.id, vnNow().day);
    redirect(!sync.ok ? "/tasks?lark=sync_failed" : temp ? "/tasks?lark=temp" : "/tasks?lark=connected");
  }
  await logAttempt(result.email, true);
  await startSession(result.user.id);
  redirect("/");
}
