import { getData } from "@/lib/data/dataset";
import { canOpen } from "@/lib/rbac";
import { getCurrentUser, getI18n } from "@/lib/session";
import { INTERNAL } from "@/lib/tasks/load";
import { computeReport } from "@/lib/tasks/report";
import { reportScope } from "@/lib/tasks/report-scope";

// CSV of the report for the same scope as the page (Excel opens UTF-8 with the BOM).
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || !canOpen(user, "tasks") || !INTERNAL.has(user.role)) return new Response("Not found", { status: 404 });
  const url = new URL(request.url);
  const d = await getData();
  const { from, to, people } = reportScope(d, user, url.searchParams.get("from") ?? undefined, url.searchParams.get("to") ?? undefined);
  const { rows } = await computeReport(d, people, from, to);
  const cell = (v: string | number | null) => {
    const s = v === null ? "" : typeof v === "number" ? String(v).replace(".", ",") : v;
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const pct = (v: number | null) => (v === null ? "" : (Math.round(v * 10000) / 100).toFixed(2).replace(".", ","));
  const R = (await getI18n()).t.tasksReport;
  const head = [R.colName, R.colWorkdays, R.colData, R.colAvg, R.colPlanAvg, R.colHit, R.colDone, R.colTasks, R.colNa, R.colOnTime, R.colLate, R.colPlan, R.colOut, R.colReasons].map((h) => cell(h));
  const lines = [head.join(";")].concat(
    rows.map((r) =>
      [r.name, r.workdays, r.dataDays, r.avgPts, r.planAvg, r.hitDays, r.done, r.tasks, r.na, pct(r.onTimeRate), pct(r.lateRate), r.plannedDays, r.checkedOutDays, r.reasons.map((x) => `${x.text} (${x.n})`).join(" | ")]
        .map((v) => (typeof v === "string" && /^\d+,\d{2}$/.test(v) ? v : cell(v as string | number | null)))
        .join(";"),
    ),
  );
  return new Response("\ufeff" + lines.join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="cong-viec-sla_${from}_${to}.csv"`, "Cache-Control": "no-store" },
  });
}
