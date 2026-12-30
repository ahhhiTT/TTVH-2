import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection, type NextRequest } from "next/server";
import { LARK_COOKIE, larkConfigured, startFlow } from "@/lib/lark";
import { demoMode } from "@/lib/session";

// Step 1 of Sign in with Lark: send the browser to Lark's consent page.
export async function GET(request: NextRequest) {
  await connection(); // fresh state per click, never prerendered
  if (demoMode()) redirect("/login?lark=unavailable");
  if (!larkConfigured()) redirect("/login?lark=not_configured");
  const { url, cookie } = startFlow(request.nextUrl.origin, request.nextUrl.searchParams.get("calendar") === "1");
  (await cookies()).set(LARK_COOKIE, cookie, {
    httpOnly: true,
    sameSite: "lax", // sent on Lark's top-level redirect back to us
    secure: process.env.NODE_ENV === "production",
    path: "/auth/lark",
    maxAge: 600,
  });
  redirect(url);
}
