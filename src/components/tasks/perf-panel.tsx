"use client";

// Personal summary at the top of a person's day: today's Points as a ring, the last
// 10 working days as columns, progress by task group, and four counts. Days with no
// tick and no check-out are Missing (empty column), never 0.

import { useMemo } from "react";
import { fmtPercent } from "@/lib/format";
import { buildDay, type DaySummary, summarize } from "@/lib/tasks/engine";
import { addDays, dm, isWorkday } from "@/lib/tasks/time";
import type { PersonState, Settings, TaskItem, Template } from "@/lib/tasks/types";
import { cx } from "../ui";
import { fill, groupAccent, pts, type T } from "./parts";

type Props = {
  t: T;
  title: string;
  list: TaskItem[];
  summary: DaySummary;
  day: string;
  today: string;
  now: number;
  settings: Settings;
  templates: Template[];
  state: PersonState;
};

const DAYS = 10;

export function PerfPanel(p: Props) {
  const { t, summary: s, settings } = p;
  const target = settings.target;

  const trend = useMemo(() => {
    const end = p.day < p.today ? p.day : p.today;
    const days: string[] = [];
    for (let d = end; days.length < DAYS; d = addDays(d, -1)) if (isWorkday(d)) days.unshift(d);
    return days.map((d) => {
      const has = p.state.marks.some((m) => m.day === d) || p.state.days.some((x) => x.day === d && (x.plannedAt || x.checkedOutAt));
      if (!has) return { d, earned: null, plan: null, late: 0, done: 0, doneLate: 0 };
      const l = d === p.day ? p.list : buildDay({ day: d, today: p.today, now: p.now, settings, templates: p.templates, state: p.state });
      const x = summarize(l);
      const doneLate = l.filter((i) => i.status === "done" && i.lateReason && i.lateKind !== "objective").length;
      return { d, earned: x.earned, plan: x.plan, late: x.late + doneLate, done: x.done, doneLate };
    });
  }, [p.day, p.today, p.now, p.list, p.state, p.templates, settings]);

  const withData = trend.filter((x) => x.earned !== null);
  const avg = withData.length ? withData.reduce((a, x) => a + x.earned!, 0) / withData.length : null;
  const hit = withData.filter((x) => x.earned! >= target).length;
  const doneAll = withData.reduce((a, x) => a + x.done, 0);
  const onTime = doneAll ? (doneAll - withData.reduce((a, x) => a + x.doneLate, 0)) / doneAll : null;
  const late = withData.reduce((a, x) => a + x.late, 0);
  const top = Math.max(target * 1.25, ...withData.map((x) => x.earned!));

  const groups = useMemo(() => {
    const m = new Map<string, { plan: number; earned: number }>();
    for (const x of p.list) {
      const g = m.get(x.group) ?? { plan: 0, earned: 0 };
      g.plan += x.pts;
      if (x.status === "done") g.earned += x.pts;
      m.set(x.group, g);
    }
    return [...m.entries()].map(([group, v]) => ({ group, ...v })).sort((a, b) => b.plan - a.plan);
  }, [p.list]);

  const ratio = Math.min(1, s.earned / target);
  // Late Points (past their time, not done) follow the earned arc in yellow.
  const latePts = p.list.filter((x) => x.late && x.status !== "done").reduce((a, x) => a + x.pts, 0);
  const lateRatio = Math.min(1 - ratio, latePts / target);
  const doneLateN = p.list.filter((x) => x.status === "done" && x.lateReason && x.lateKind !== "objective").length;
  const due = s.done + s.late;
  const onTimeDay = due ? (s.done - doneLateN) / due : null;
  const lateDay = due ? (doneLateN + s.late) / due : null;
  const R = 42;
  const C = 2 * Math.PI * R;

  return (
    <section className="enter mb-4 rounded-2xl border border-hairline-strong bg-canvas p-4 md:p-5" aria-label={p.title}>
      <h3 className="mb-4 text-base font-semibold text-ink">{p.title}</h3>
      <div className="grid gap-5 lg:grid-cols-[180px_minmax(0,1fr)_minmax(0,0.9fr)]">
        {/* Today */}
        <div className="flex flex-col items-center gap-2">
          <svg width="120" height="120" viewBox="0 0 120 120" className="ring-in" role="img" aria-label={`${pts(s.earned)}/${target} P`}>
            <circle cx="60" cy="60" r={R} fill="none" stroke="var(--surface-strong)" strokeWidth="12" />
            {lateRatio > 0 && (
              <circle cx="60" cy="60" r={R} fill="none" stroke="var(--late)" strokeWidth="12" strokeDasharray={`${C * lateRatio} ${C}`} transform={`rotate(${-90 + ratio * 360} 60 60)`} />
            )}
            {ratio > 0 && <circle
              cx="60"
              cy="60"
              r={R}
              fill="none"
              stroke={s.earned >= target ? "var(--success)" : "var(--accent-blue)"}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={`${C * ratio} ${C}`}
              transform="rotate(-90 60 60)"
            />}
            <text x="60" y="58" textAnchor="middle" className="fill-[var(--ink)] text-[20px] font-semibold tabular-nums">
              {pts(s.earned)}
            </text>
            <text x="60" y="76" textAnchor="middle" className="fill-[var(--body)] text-[11px]">
              / {target} P
            </text>
          </svg>
          <div className="text-center">
            <div className="text-[13px] font-semibold text-ink">{p.day === p.today ? t.dashToday : dm(p.day)}</div>
            <div className="tabular text-xs text-body">{fill(t.dashTodaySub, { done: s.done, n: s.n })}</div>
            <div className="tabular mt-1 flex flex-wrap justify-center gap-x-3 text-xs text-body" title={t.pctNote}>
              <span className="inline-flex items-center gap-1">
                <span aria-hidden className="size-2 rounded-full bg-success" />
                {t.onTimePct} <b className="text-ink">{onTimeDay === null ? t.noData : fmtPercent(onTimeDay)}</b>
              </span>
              <span className="inline-flex items-center gap-1">
                <span aria-hidden className="size-2 rotate-45 bg-[var(--late)]" />
                {t.latePct} <b className="text-ink">{lateDay === null ? t.noData : fmtPercent(lateDay)}</b>
              </span>
            </div>
          </div>
        </div>

        {/* Last 10 working days */}
        <div className="min-w-0">
          <div className="mb-2 text-[13px] font-semibold text-ink">{t.dashTrend}</div>
          <div className="relative h-32 border-b border-hairline-strong">
            <div aria-hidden className="absolute right-0 left-0 border-t border-dashed border-ink/50" style={{ bottom: `${(target / top) * 100}%` }}>
              <span className="tabular absolute -top-4 right-0 text-[10px] text-body">{target} P</span>
            </div>
            <div className="absolute inset-0 grid items-end gap-1" style={{ gridTemplateColumns: `repeat(${trend.length}, minmax(0, 1fr))` }}>
              {trend.map((x) =>
                x.earned === null ? (
                  <div key={x.d} title={`${dm(x.d)} · ${t.noData}`} className="h-full rounded-t-md border border-dashed border-hairline-strong" />
                ) : (
                  <div
                    key={x.d}
                    title={`${dm(x.d)} · ${pts(x.earned)}/${pts(x.plan!)} P`}
                    className={cx("rounded-t-md", x.earned >= target ? "bg-success" : "bg-[var(--accent-blue)]", x.d === p.day && "ring-2 ring-ink ring-offset-1 ring-offset-canvas")}
                    style={{ height: `${Math.max(2, (x.earned / top) * 100)}%` }}
                  />
                ),
              )}
            </div>
          </div>
          <div className="mt-1 grid gap-1" style={{ gridTemplateColumns: `repeat(${trend.length}, minmax(0, 1fr))` }}>
            {trend.map((x) => (
              <span key={x.d} className={cx("tabular truncate text-center text-[10px]", x.d === p.day ? "font-semibold text-ink" : "text-muted")}>
                {dm(x.d)}
              </span>
            ))}
          </div>
          <p className="mt-2 text-xs text-body">{fill(t.dashTrendNote, { target })}</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label={t.dashAvg} value={avg === null ? t.noData : `${pts(avg)} P`} note={t.dashAvgNote} missing={avg === null} />
            <Stat label={t.dashHit} value={withData.length ? `${hit}/${withData.length}` : t.noData} missing={!withData.length} />
            <Stat label={t.dashOnTime} value={onTime === null ? t.noData : fmtPercent(onTime)} note={t.dashOnTimeNote} missing={onTime === null} />
            <Stat label={t.dashLate} value={withData.length ? String(late) : t.noData} note={t.dashLateNote} tone={late > 0 ? "warn" : undefined} missing={!withData.length} />
          </div>
        </div>

        {/* By group */}
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-ink">{t.dashGroups}</div>
          <p className="mb-2 text-xs text-body">{t.dashGroupsNote}</p>
          {groups.length ? (
            <ul className="grid gap-2">
              {groups.map((g) => (
                <li key={g.group} className={`accent-${groupAccent(g.group)}`}>
                  <div className="flex justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-ink">{g.group}</span>
                    <span className="tabular shrink-0 text-body">
                      {pts(g.earned)}/{pts(g.plan)} P
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-strong">
                    <div className="h-full rounded-full" style={{ width: `${g.plan ? (g.earned / g.plan) * 100 : 0}%`, background: "var(--accent)" }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-body">{t.noData}</p>
          )}
        </div>
      </div>
    </section>
  );
}

function Stat({ label, value, note, tone, missing }: { label: string; value: string; note?: string; tone?: "warn"; missing?: boolean }) {
  return (
    <div className="rounded-xl bg-panel px-3 py-2" title={note}>
      <div className="truncate text-[11px] text-body">{label}</div>
      <div className={cx("tabular", missing ? "text-xs leading-5 text-muted" : "text-base font-semibold", !missing && (tone === "warn" ? "text-warning" : "text-ink"))}>{value}</div>
    </div>
  );
}
