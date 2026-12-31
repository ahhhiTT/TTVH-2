import { getCurrentUser } from "@/lib/session";
import { createTasks } from "@/lib/tasks/actions";
import { AD_HOC_GROUPS } from "@/lib/tasks/catalog";
import { EXT_HEADER } from "@/lib/tasks/ext";
import { vnNow } from "@/lib/tasks/time";
import type { LevelCode } from "@/lib/tasks/types";

// "Tạo task" from the extension: one own ad-hoc task for today, through the same
// createTasks action as the page (same checks: name, store, level, 15-minute slots).
export async function POST(request: Request) {
  if (!request.headers.get(EXT_HEADER) || !request.headers.get("content-type")?.includes("application/json")) {
    return Response.json({ ok: false, error: "forbidden" }, { status: 403 });
  }
  const user = await getCurrentUser();
  if (!user) return Response.json({ ok: false, error: "forbidden" }, { status: 401 });
  const b = (await request.json().catch(() => null)) as { name?: string; storeId?: string | null; level?: string; start?: number | null; end?: number | null } | null;
  if (!b?.name?.trim()) return Response.json({ ok: false, error: "invalid" }, { status: 400 });
  const start = typeof b.start === "number" ? b.start : null;
  const end = start !== null && typeof b.end === "number" ? b.end : null;
  const r = await createTasks([
    {
      name: b.name,
      storeId: b.storeId || null,
      group: AD_HOC_GROUPS[0],
      level: (b.level ?? "C2") as LevelCode,
      applyH: false,
      day: vnNow().day,
      start,
      end,
      repeat: "none",
      assignees: [user.id],
      goal: "",
      source: "self",
    },
  ]);
  return Response.json(r, { status: r.ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}
