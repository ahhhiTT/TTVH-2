"use client";

import { DAY_END, DAY_START } from "@/lib/tasks/catalog";
import type { DaySummary } from "@/lib/tasks/engine";
import { hm } from "@/lib/tasks/time";
import type { Settings, StoreRef, TaskItem } from "@/lib/tasks/types";
import { cx } from "../ui";
import { btn, CheckMark, fill, pct0, pts, type T } from "./parts";

// Three steps of a day (lock plan, work, check-out) and what to do now / next.
export function DayFlow(p: {
  t: T;
  list: TaskItem[];
  stores: StoreRef[];
  summary: DaySummary;
  settings: Settings;
  day: string;
  today: string;
  now: number;
  planned: boolean;
  checked: boolean;
  leftCount: number | null;
  moved: number;
  readOnly: boolean;
  onPlan: () => void;
  onUnplan: () => void;
  onCheckout: () => void;
  onReopen: () => void;
  onTick: (keys: string[], at?: { x: number; y: number }) => void;
}) {
  const { t, summary: s, settings, planned, checked } = p;
  const step = (ok: boolean, cur: boolean, n: number, title: string, sub: string) => (
    <div className="flex items-center gap-2">
      <span
        className={cx(
          "grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold",
          ok ? "bg-success text-canvas" : cur ? "bg-primary text-on-primary" : "bg-surface-strong text-body",
        )}
      >
        {ok ? <CheckMark size={12} /> : n}
      </span>
      <div className="leading-tight">
        <div className="text-[13px] font-semibold text-ink">{title}</div>
        <div className="hidden text-xs text-body sm:block">{sub}</div>
      </div>
    </div>
  );
  const line = (ok: boolean) => <span aria-hidden className={cx("h-0.5 w-3 rounded-full sm:w-7", ok ? "bg-success" : "bg-hairline-strong")} />;

  const chips = [
    s.earned > settings.warn ? { cls: "bg-warning-soft text-warning", text: fill(t.chipOverWarn, { warn: settings.warn }) } : null,
    s.earned <= settings.warn && s.plan > settings.warn ? { cls: "bg-warning-soft text-warning", text: fill(t.chipPlanOverWarn, { plan: pts(s.plan), warn: settings.warn }) } : null,
    s.load > 1 ? { cls: "bg-warning-soft text-warning", text: fill(t.chipOverload, { pct: pct0(s.load) }) } : null,
    p.moved ? { cls: "bg-surface-strong text-ink", text: fill(t.chipMoved, { n: p.moved }) } : null,
  ].filter(Boolean) as { cls: string; text: string }[];

  // Now / next, merged by task (one line per standard task across stores).
  const undone = p.list.filter((x) => x.status !== "done" && x.start !== null);
  const label = (x: TaskItem) => {
    const st = p.stores.find((s2) => s2.id === x.storeId);
    return st ? st.short : x.level === "LARK" ? t.meeting : x.group;
  };
  const item = (x: TaskItem, big = false) => (
    <div key={x.key} className="flex items-center gap-3 py-1.5 [&+&]:border-t [&+&]:border-dashed [&+&]:border-hairline-strong">
      {!p.readOnly && !checked && (
        <button
          className="grid size-5 shrink-0 place-items-center rounded-md border-[1.5px] border-hairline-strong bg-canvas hover:border-success"
          aria-label={`${t.tickAria}: ${x.name}`}
          onClick={(e) => p.onTick([x.key], { x: e.clientX, y: e.clientY })}
        />
      )}
      <div className="min-w-0 flex-1">
        <div className={cx("truncate text-ink", big ? "text-[15px] font-semibold" : "text-sm font-medium")} title={x.name}>
          {x.name}
        </div>
        <div className="tabular text-xs text-body">
          {hm(x.start!)}–{hm(x.end!)} · {label(x)} · {pts(x.pts)} P
        </div>
      </div>
      <a href={`#r-${encodeURIComponent(x.key)}`} className="text-[13px] font-semibold text-link hover:underline">
        {t.see}
      </a>
    </div>
  );
  const lateN = p.list.filter((x) => x.late).length;
  let left: React.ReactNode = null;
  let right: React.ReactNode = null;
  if (p.day > p.today) {
    left = (
      <>
        <h4 className="text-xs font-semibold text-muted">{t.firstOfDay}</h4>
        {undone.length ? undone.slice(0, 2).map((x) => item(x, true)) : <p className="mt-1 text-[13px] text-body">{t.noTasks}</p>}
      </>
    );
    right = (
      <>
        <h4 className="text-xs font-semibold text-muted">{t.next}</h4>
        {undone.length > 2 ? undone.slice(2, 5).map((x) => item(x)) : <p className="mt-1 text-[13px] text-body">{t.nothingNext}</p>}
      </>
    );
  } else if (p.day === p.today) {
    const cur = undone.filter((x) => x.start! <= p.now && x.end! > p.now);
    const nxt = undone.filter((x) => x.start! > p.now).slice(0, 3);
    left =
      p.now >= DAY_END ? (
        <>
          <h4 className="text-xs font-semibold text-muted">
            {t.afterHours} · {hm(p.now)}
          </h4>
          <p className="mt-1 text-[13px] text-body">{s.done < s.n ? fill(t.afterHoursLeft, { n: s.n - s.done }) : t.afterHoursDone}</p>
        </>
      ) : p.now < DAY_START ? (
        <>
          <h4 className="text-xs font-semibold text-muted">
            {t.beforeHours} · {hm(p.now)}
          </h4>
          <p className="mt-1 text-[13px] text-body">{t.beforeHoursText}</p>
        </>
      ) : (
        <>
          <h4 className="flex items-center gap-1.5 text-xs font-semibold text-muted">
            {cur.length > 0 && <span aria-hidden className="tk-live size-1.5 rounded-full bg-error" />}
            {t.now} · {hm(p.now)}
          </h4>
          {cur.length ? (
            cur.slice(0, 2).map((x) => item(x, true))
          ) : (
            <p className="mt-1 text-[13px] text-body">
              {t.freeSlot} {lateN > 0 && fill(t.lateHint, { n: lateN })}
            </p>
          )}
        </>
      );
    right = (
      <>
        <h4 className="text-xs font-semibold text-muted">{t.next}</h4>
        {nxt.length ? nxt.map((x) => item(x)) : <p className="mt-1 text-[13px] text-body">{t.nothingNext}</p>}
      </>
    );
  }

  return (
    <section className="enter mb-4 rounded-2xl border border-hairline-strong bg-canvas p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 sm:gap-2.5">
          {step(planned, !planned, 1, t.stepPlan, planned ? t.stepPlanDone : t.stepPlanTodo)}
          {line(planned)}
          {step(checked, planned && !checked, 2, t.stepWork, fill(t.stepWorkSub, { done: s.done, n: s.n, earned: pts(s.earned) }))}
          {line(checked)}
          {step(checked, false, 3, t.stepCheckout, checked ? (p.leftCount ? fill(t.stepCheckoutLeft, { n: p.leftCount }) : t.stepCheckoutDone) : t.stepCheckoutTodo)}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {chips.map((c) => (
            <span key={c.text} className={cx("rounded-full px-2.5 py-1 text-xs font-semibold", c.cls)}>
              {c.text}
            </span>
          ))}
          {!p.readOnly &&
            (!planned ? (
              <button className={cx("hidden lg:inline-flex", btn("primary"))} onClick={p.onPlan}>
                {t.doPlan}
              </button>
            ) : !checked ? (
              <>
                <button className={cx("inline-flex", btn("secondary"))} title={t.editPlanHint} onClick={p.onUnplan}>
                  {t.editPlan}
                </button>
                <button className={cx("hidden lg:inline-flex", btn("primary"))} onClick={p.onCheckout}>
                  {t.doCheckout}
                </button>
              </>
            ) : (
              <>
                <span className={cx("rounded-full px-2.5 py-1 text-xs font-semibold", p.leftCount ? "bg-warning-soft text-warning" : "bg-surface-strong text-ink")}>
                  {p.leftCount ? fill(t.stepCheckoutLeft, { n: p.leftCount }) : t.stepCheckoutDone}
                </span>
                <button className={cx("hidden lg:inline-flex", btn("secondary"))} title={t.reopenHint} onClick={p.onReopen}>
                  {t.reopen}
                </button>
              </>
            ))}
        </div>
      </div>
      {(left || right) && (
        <div className="mt-3 grid gap-x-6 gap-y-3 border-t border-hairline pt-3 md:grid-cols-2">
          <div className="min-w-0">{left}</div>
          <div className="min-w-0">{right}</div>
        </div>
      )}
    </section>
  );
}
