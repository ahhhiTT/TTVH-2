import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { logAttempt, startSession } from "@/lib/auth";
import { getData } from "@/lib/data/dataset";
import { finishFlow, LARK_COOKIE } from "@/lib/lark";
import { demoMode } from "@/lib/session";

// Step 2: Lark sends the person back with a one-time code.
export async function GET(request: NextRequest) {
  if (demoMode()) redirect("/login?lark=unavailable");
  const jar = await cookies();
  const flow = jar.get(LARK_COOKIE)?.value;
  jar.delete({ name: LARK_COOKIE, path: "/auth/lark" });
  const result = await finishFlow(await getData(), request.nextUrl.origin, request.nextUrl.searchParams, flow);
  if ("error" in result) {
    if (result.email) await logAttempt(result.email, false);
    redirect(`/login?lark=${result.error}`);
  }
  await logAttempt(result.email, true);
  await startSession(result.user.id);
  redirect("/");
}
