import { getData } from "@/lib/data/dataset";
import { canOpen } from "@/lib/rbac";
import { getCurrentUser, getLocale } from "@/lib/session";
import { EXT_HEADER, extDay } from "@/lib/tasks/ext";
import { INTERNAL } from "@/lib/tasks/load";
import { ISO_DAY, vnNow } from "@/lib/tasks/time";

// Today's tasks for the browser extension. 401 = not signed in on the site in this browser.
export async function GET(request: Request) {
  if (!request.headers.get(EXT_HEADER)) return Response.json({ error: "forbidden" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "signin" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  if (!canOpen(user, "tasks") || !INTERNAL.has(user.role)) return Response.json({ error: "forbidden" }, { status: 403 });
  const q = new URL(request.url).searchParams.get("d");
  const day = q && ISO_DAY.test(q) ? q : vnNow().day;
  return Response.json(await extDay(await getData(), user, day, await getLocale()), { headers: { "Cache-Control": "no-store" } });
}
