import { notFound } from "next/navigation";
import { MODULE_META } from "@/components/module-meta";
import { buttonPrimary, buttonSecondary, cx, Notice, PageHeader } from "@/components/ui";
import { getData } from "@/lib/data/dataset";
import { fmtPercent } from "@/lib/format";
import { canOpen } from "@/lib/rbac";
import { getI18n, requireUser } from "@/lib/session";
import { INTERNAL } from "@/lib/tasks/load";
import { computeReport, type ReportRow } from "@/lib/tasks/report";
import { reportScope } from "@/lib/tasks/report-scope";
import { addDays, dmy, mondayOf } from "@/lib/tasks/time";

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const pt = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
const th = "whitespace-nowrap px-3 py-2.5 text-left text-xs font-semibold text-body";
const td = "whitespace-nowrap px-3 py-2.5 text-[13px] text-ink";

export default async function TasksReportPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  if (!canOpen(user, "tasks") || !INTERNAL.has(user.role)) notFound();
  const [sp, d, { t }] = await Promise.all([searchParams, getData(), getI18n()]);
  const R = t.tasksReport;
  const { from, to, cut, people, today } = reportScope(d, user, one(sp.from), one(sp.to));
  const { rows, target, days } = await computeReport(d, people, from, to);
  const shown = rows.filter((r) => r.dataDays > 0 || r.plannedDays > 0);
  const missing = t.tasks.noData;

  // Presets (weeks start on Monday, like the task screens).
  const mon = mondayOf(today);
  const monthStart = `${today.slice(0, 8)}01`;
  const lastMonthStart = `${addDays(monthStart, -1).slice(0, 8)}01`;
  const presets: [string, string, string][] = [
    [R.thisWeek, mon, today],
    [R.lastWeek, addDays(mon, -7), addDays(mon, -1)],
    [R.thisMonth, monthStart, today],
    [R.lastMonth, lastMonthStart, addDays(monthStart, -1)],
  ];

  const sum = (f: (r: ReportRow) => number) => shown.reduce((a, r) => a + f(r), 0);
  const dataDays = sum((r) => r.dataDays);
  const earnedTotal = sum((r) => (r.avgPts ?? 0) * r.dataDays);
  const due = sum((r) => r.due);
  const totals = {
    avg: dataDays ? earnedTotal / dataDays : null,
    onTime: due ? sum((r) => r.onTime) / due : null,
    late: due ? sum((r) => r.late) / due : null,
    plan: shown.length && days.length ? sum((r) => r.plannedDays) / (shown.length * days.length) : null,
    out: shown.length && days.length ? sum((r) => r.checkedOutDays) / (shown.length * days.length) : null,
  };
  const pctOr = (v: number | null) => (v === null ? missing : fmtPercent(v));

  return (
    <>
      <PageHeader accent={MODULE_META.tasks.accent} title={R.title} subtitle={R.subtitle} back={{ href: "/tasks", label: R.back }} />

      <form className="mb-4 flex flex-wrap items-end gap-2" action="/tasks/report">
        <label className="grid gap-1 text-xs font-medium text-body">
          {R.from}
          <input type="date" name="from" defaultValue={from} className="h-10 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm text-ink" />
        </label>
        <label className="grid gap-1 text-xs font-medium text-body">
          {R.to}
          <input type="date" name="to" defaultValue={to} className="h-10 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm text-ink" />
        </label>
        <button className={buttonPrimary}>{R.apply}</button>
        <div className="flex flex-wrap gap-1.5">
          {presets.map(([label, a, b]) => (
            <a key={label} href={`/tasks/report?from=${a}&to=${b}`} className={cx(buttonSecondary, a === from && b === to && "border-primary")}>
              {label}
            </a>
          ))}
        </div>
        <a href={`/tasks/report/export?from=${from}&to=${to}`} className={cx(buttonSecondary, "ml-auto")}>
          {R.export}
        </a>
      </form>

      <p className="mb-1 text-[13px] font-semibold text-ink">{R.range.replace("{from}", dmy(from)).replace("{to}", dmy(to)).replace("{n}", String(days.length))}</p>
      <p className="mb-4 max-w-4xl text-xs text-body">{R.note}</p>
      {cut && <Notice tone="warning">{R.tooLong}</Notice>}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          [R.kAvg, totals.avg === null ? missing : `${pt(totals.avg)} / ${target} P`],
          [R.kOnTime, pctOr(totals.onTime)],
          [R.kLate, pctOr(totals.late)],
          [R.kPlan, pctOr(totals.plan)],
          [R.kOut, pctOr(totals.out)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-hairline-strong bg-canvas p-4">
            <div className="text-xs text-body">{k}</div>
            <div className="tabular mt-1 text-lg font-semibold text-ink">{v}</div>
          </div>
        ))}
      </div>

      {rows.length === 0 ? (
        <Notice>{R.none}</Notice>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-hairline-strong bg-canvas">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px]">
              <thead className="border-b border-hairline bg-panel">
                <tr>
                  {[R.colName, R.colData, R.colAvg, R.colPlanAvg, R.colHit, R.colDone, R.colNa, R.colOnTime, R.colLate, R.colPlan, R.colOut, R.colReasons].map((h) => (
                    <th key={h} className={th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-hairline last:border-0">
                    <td className={cx(td, "font-medium")}>{r.name}</td>
                    <td className={cx(td, "tabular")}>
                      {r.dataDays}/{r.workdays}
                    </td>
                    <td className={cx(td, "tabular font-semibold")}>{r.avgPts === null ? <span className="font-normal text-muted">{missing}</span> : pt(r.avgPts)}</td>
                    <td className={cx(td, "tabular text-body")}>{r.planAvg === null ? "" : pt(r.planAvg)}</td>
                    <td className={cx(td, "tabular")}>{r.dataDays ? `${r.hitDays}/${r.dataDays}` : ""}</td>
                    <td className={cx(td, "tabular")}>{r.dataDays ? `${r.done}/${r.tasks}` : ""}</td>
                    <td className={cx(td, "tabular")}>{r.na || ""}</td>
                    <td className={cx(td, "tabular")}>{r.onTimeRate === null ? <span className="text-muted">{missing}</span> : fmtPercent(r.onTimeRate)}</td>
                    <td className={cx(td, "tabular", (r.lateRate ?? 0) > 0 && "text-warning")}>{r.lateRate === null ? "" : fmtPercent(r.lateRate)}</td>
                    <td className={cx(td, "tabular")}>
                      {r.plannedDays}/{r.workdays}
                    </td>
                    <td className={cx(td, "tabular")}>
                      {r.checkedOutDays}/{r.workdays}
                    </td>
                    <td className={cx(td, "max-w-[280px] truncate whitespace-normal text-xs text-body")} title={r.reasons.map((x) => `${x.text} (${x.n})`).join("\n")}>
                      {r.reasons.map((x) => `${x.text} (${x.n})`).join(" · ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
