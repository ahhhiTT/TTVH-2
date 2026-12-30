import { setStatus } from "@/lib/tasks/actions";
import { EXT_HEADER } from "@/lib/tasks/ext";

// Tick / untick from the extension. Same checks as the page: own day only, a late
// tick needs a reason, a checked-out day is locked.
export async function POST(request: Request) {
  if (!request.headers.get(EXT_HEADER) || !request.headers.get("content-type")?.includes("application/json")) {
    return Response.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as { day?: string; key?: string; done?: boolean; lateReason?: string } | null;
  if (!body?.day || !body.key) return Response.json({ ok: false, error: "invalid" }, { status: 400 });
  const r = await setStatus({ day: body.day, keys: [body.key], status: body.done ? "done" : "todo", lateReason: body.lateReason });
  return Response.json(r, { status: r.ok ? 200 : r.error === "forbidden" ? 401 : 400, headers: { "Cache-Control": "no-store" } });
}
