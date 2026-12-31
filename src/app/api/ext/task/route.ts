import { getCurrentUser } from "@/lib/session";
import { createTasks, type NewTask } from "@/lib/tasks/actions";
import { AD_HOC_GROUPS } from "@/lib/tasks/catalog";
import { EXT_HEADER } from "@/lib/tasks/ext";
import { vnNow } from "@/lib/tasks/time";

// "Tạo task" from the extension: the full form of /tasks (store or all stores, goal, group,
// level, factor H, assignees, date, time slot or later, repeat), through the same createTasks action.
export async function POST(request: Request) {
  if (!request.headers.get(EXT_HEADER) || !request.headers.get("content-type")?.includes("application/json")) {
    return Response.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, error: "forbidden" }, { status: 401 });
  const b = (await request.json().catch(() => null)) as Partial<NewTask> | null;
  if (!b?.name?.trim()) return Response.json({ ok: false, error: "invalid" }, { status: 400 });
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const start = num(b.start);
  // The same task shape as the form on /tasks; createTasks checks every field and the assignees.
  const r = await createTasks([
    {
      name: String(b.name),
      storeId: b.storeId ? String(b.storeId) : null,
      group: typeof b.group === "string" ? b.group : AD_HOC_GROUPS[0],
      level: (b.level ?? "C2") as NewTask["level"],
      applyH: !!b.applyH,
      day: typeof b.day === "string" ? b.day : vnNow().day,
      start,
      end: start === null ? null : num(b.end),
      repeat: b.repeat === "daily" || b.repeat === "weekly" ? b.repeat : "none",
      assignees: Array.isArray(b.assignees) && b.assignees.length ? b.assignees.map(String) : [user.id],
      goal: typeof b.goal === "string" ? b.goal : "",
      source: "self",
    },
  ]);
  return Response.json(r, { status: r.ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}
