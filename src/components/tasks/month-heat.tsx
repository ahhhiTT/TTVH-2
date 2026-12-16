"use client";

import { useMemo } from "react";
import { buildDay, summarize } from "@/lib/tasks/engine";
import { addDays, dmy, isDoubleDay, isoDay, isWorkday, weekday } from "@/lib/tasks/time";
import type { PersonState, Settings, Template } from "@/lib/tasks/types";
import { cx } from "../ui";
import { fill, pts, type T } from "./parts";

// Month calendar coloured by Point earned / target. Real data only: days before the
// person's first recorded activity in the loaded range show as "no data".
export function MonthHeat(p: { t: T; day: string; today: string; now: number; settings: Settings; templates: Template[]; state: PersonState; onPick: (d: string) => void }) {
  const { t } = p;
  const base = new Date(Number(p.day.slice(0, 4)), Number(p.day.slice(5, 7)) - 1, 1);
  const y = base.getFullYear();
  const m = base.getMonth();
  const first = isoDay(base);
  const last = new Date(y, m + 1, 0).getDate();
  const firstActivity = useMemo(() => {
    const ds = [...p.state.marks.map((x) => x.day), ...p.state.days.map((x) => x.day)].sort();
    return ds[0] ?? null;
  }, [p.state.marks, p.state.days]);
  // Changing month opens the 1st of that month, so its data is loaded.
  const month = (k: number) => p.onPick(isoDay(new Date(y, m + k, 1)));

  const cells: React.ReactNode[] = [];
  for (let i = 0; i < (weekday(first) + 6) % 7; i++) cells.push(<span key={`e${i}`} />);
  for (let dd = 1; dd <= last; dd++) {
    const d = addDays(first, dd - 1);
    if (!isWorkday(d)) {
      cells.push(
        <span key={d} aria-hidden className="tk-heat-cell tk-heat-off">
          {dd}
        </span>,
      );
      continue;
    }
    let v: number | null = null;
    let earned = 0;
    if (d <= p.today && firstActivity && d >= firstActivity) {
      earned = summarize(buildDay({ day: d, today: p.today, now: p.now, settings: p.settings, templates: p.templates, state: p.state })).earned;
      v = earned / p.settings.target;
    }
    const lv = d > p.today ? "tk-heat-future" : v === null ? "tk-heat-none" : v < 0.6 ? "tk-heat-lo" : v < 0.9 ? "tk-heat-mid" : "tk-heat-hi";
    const tip =
      d > p.today
        ? fill(t.heatFuture, { date: dmy(d) })
        : v === null
          ? `${dmy(d)} · ${t.heatNoData}`
          : fill(t.heatTip, { date: dmy(d), pct: `${Math.round(v * 100)}%`, earned: pts(earned), target: p.settings.target });
    cells.push(
      <button key={d} title={tip} aria-label={tip} onClick={() => p.onPick(d)} className={cx("tk-heat-cell", lv, d === p.day && "tk-heat-on")}>
        {dd}
        {isDoubleDay(d) && <i aria-hidden className="tk-heat-dd" />}
      </button>,
    );
  }

  return (
    <section className="enter rounded-2xl border border-hairline-strong bg-canvas p-4 md:p-5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-ink">{t.rhythm}</h3>
        <div className="flex items-center gap-1 text-[13px] font-semibold text-ink">
          <button className="grid size-7 place-items-center rounded-full border border-hairline-strong" aria-label={t.prevMonth} onClick={() => month(-1)}>
            <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden><path d="M8.5 3 L4.5 7 L8.5 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
          <span className="tabular min-w-20 whitespace-nowrap text-center">{fill(t.monthLabel, { m: m + 1, y })}</span>
          <button className="grid size-7 place-items-center rounded-full border border-hairline-strong" aria-label={t.nextMonth} onClick={() => month(1)}>
            <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden style={{ transform: "rotate(180deg)" }}><path d="M8.5 3 L4.5 7 L8.5 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {[1, 2, 3, 4, 5, 6, 0].map((w) => (
          <span key={w} className="pb-0.5 text-center text-[11px] font-medium text-muted">
            {t.weekdaysShort[w]}
          </span>
        ))}
        {cells}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-body">
        {[
          ["tk-heat-lo", t.heatLow],
          ["tk-heat-mid", t.heatMid],
          ["tk-heat-hi", t.heatHigh],
          ["tk-heat-none", t.heatNoData],
        ].map(([c, l]) => (
          <span key={c} className="inline-flex items-center gap-1.5">
            <i aria-hidden className={cx("tk-heat-key", c)} />
            {l}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <i aria-hidden className="size-1.5 rounded-full bg-[var(--accent-pink)]" />
          {t.heatDd}
        </span>
      </div>
    </section>
  );
}
