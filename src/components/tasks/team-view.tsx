"use client";

import { useState } from "react";
import { dmy, hm } from "@/lib/tasks/time";
import type { Settings } from "@/lib/tasks/types";
import { cx, td, th } from "../ui";
import type { LateKind } from "@/lib/tasks/types";
import type { AssignedRow, LateReviewRow, TeamRow } from "./bundle";
import { fmtPercent } from "@/lib/format";
import { btn, fill, LateMark, LEVEL_LABEL, pct0, pts, STATUS_TONE, StatusShape, type T } from "./parts";

export function TeamView(p: {
  t: T;
  day: string;
  today: string;
  team: TeamRow[];
  assigned: AssignedRow[];
  lateQueue?: LateReviewRow[];
  onReview?: (personId: string, key: string, kind: LateKind) => void;
  settings: Settings;
  // Staff: team totals and the progress board only, read-only.
  limited?: boolean;
  onOpen: (personId: string) => void;
  onRecall: (adhocId: number) => void;
  onNew: () => void;
}) {
  const { t, settings } = p;
  const notes = p.team
    .map((r) => ({
      r,
      items: [
        r.late ? fill(t.attLate, { n: r.late }) : null,
        r.plan > settings.warn ? fill(t.attOver, { p: pts(r.plan), warn: settings.warn }) : null,
        !r.planned && r.stores > 0 ? t.attNoPlan : null,
        r.checkedOut && r.left ? fill(t.attLeft, { n: r.left }) : null,
      ].filter(Boolean) as string[],
    }))
    .filter((x) => x.items.length);
  const total = p.team.reduce(
    (a, r) => ({ plan: a.plan + r.plan, earned: a.earned + r.earned, n: a.n + r.n, done: a.done + r.done, doneLate: a.doneLate + r.doneLate, late: a.late + r.late }),
    { plan: 0, earned: 0, n: 0, done: 0, doneLate: 0, late: 0 },
  );
  // Out of tasks already due: done on time vs late (done late, or past their time and not done).
  const due = total.done + total.late;
  const onTime = due ? (total.done - total.doneLate) / due : null;
  const lateShare = due ? (total.doneLate + total.late) / due : null;
  const [openOnly, setOpenOnly] = useState(false);
  const overdue = (a: AssignedRow) => a.status !== "done" && a.day < p.today;
  const as = {
    n: p.assigned.length,
    done: p.assigned.filter((a) => a.status === "done").length,
    doing: p.assigned.filter((a) => a.status === "doing").length,
    late: p.assigned.filter(overdue).length,
  };
  const shown = openOnly ? p.assigned.filter((a) => a.status !== "done") : p.assigned;
  const working = p.team.filter((r) => r.n > 0);
  const scale = Math.max(settings.warn, ...working.map((r) => r.plan));

  return (
    <div className="grid gap-4">
      {p.limited && <p className="rounded-xl bg-panel px-4 py-2.5 text-[13px] text-body">{t.teamReadOnly}</p>}
      <div className={cx("grid gap-4", !p.limited && "lg:grid-cols-[minmax(0,1fr)_320px]")}>
        {!p.limited && (
        <section className="enter rounded-2xl border border-hairline-strong bg-canvas p-4 md:p-5">
          <h3 className="mb-3 text-base font-semibold text-ink">
            {t.attention} <span className="tabular text-[13px] font-normal text-muted">{dmy(p.day)}</span>
          </h3>
          {notes.length ? (
            <ul className="grid gap-1.5">
              {notes.map(({ r, items }) => (
                <li key={r.id}>
                  <button onClick={() => p.onOpen(r.id)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-panel px-3 py-2 text-left text-[13px] hover:bg-surface-strong">
                    <b className="font-semibold text-ink">{r.name}</b>
                    {items.map((x) => (
                      <span key={x} className="inline-flex items-center gap-1 text-warning">
                        <LateMark size={8} />
                        {x}
                      </span>
                    ))}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-body">{t.attentionNone}</p>
          )}
        </section>
        )}
        <section className="enter rounded-2xl border border-hairline-strong bg-canvas p-4 md:p-5">
          <h3 className="mb-2 text-base font-semibold text-ink">{t.teamTable}</h3>
          <div className="tabular text-[28px] font-semibold tracking-[-0.8px] text-ink">
            {pts(total.earned)} <span className="text-base font-normal text-body">/ {pts(total.plan)} P</span>
          </div>
          <p className="mt-1 text-[13px] text-body">
            {t.earned} / {t.planned} · {fill(t.peopleCount, { n: p.team.length })}
          </p>
          <Bar value={total.plan ? total.earned / total.plan : 0} label={`${t.earned} / ${t.planned}`} />
          <div className="tabular mt-3 text-[13px] text-body">
            {t.teamDone}: <b className="text-ink">{total.done}/{total.n}</b>
          </div>
          <Stack n={total.n} parts={[[total.done - total.doneLate, "bg-success"], [total.doneLate + total.late, "bg-[var(--late)]"]]} label={t.teamDone} />
          <div className="tabular mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]" title={t.pctNote}>
            <span className="inline-flex items-center gap-1.5 text-body">
              <span aria-hidden className="size-2.5 rounded-full bg-success" />
              {t.onTimePct}: <b className="text-ink">{onTime === null ? t.noData : fmtPercent(onTime)}</b>
            </span>
            <span className="inline-flex items-center gap-1.5 text-body">
              <span aria-hidden className="size-2.5 rotate-45 bg-[var(--late)]" />
              {t.latePct}: <b className="text-ink">{lateShare === null ? t.noData : fmtPercent(lateShare)}</b>
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">{t.pctNote}</p>
          {!p.limited && (
            <>
              <button className={cx("mt-4 flex w-full", btn("primary"))} onClick={p.onNew}>
                {t.newTask}
              </button>
              <a href="/settings/tasks?tab=factors" className={cx("mt-2 flex w-full", btn("secondary"))}>
                {t.hEdit}
              </a>
            </>
          )}
        </section>
      </div>

      <section className="enter rounded-2xl border border-hairline-strong bg-canvas p-4 md:p-5">
        <h3 className="text-base font-semibold text-ink">{t.teamProgress}</h3>
        <p className="mb-3 text-xs text-body">{fill(t.teamProgressNote, { target: settings.target })}</p>
        {working.length ? (
          <ul className="grid gap-2.5">
            {working.map((r) => (
              <li key={r.id}>
                <button disabled={p.limited} onClick={() => p.onOpen(r.id)} className="grid w-full grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-1 py-0.5 text-left enabled:hover:bg-panel disabled:cursor-default">
                  <span className="truncate text-[13px] font-medium text-ink">{r.name}</span>
                  <span className="relative h-3 overflow-hidden rounded-full bg-surface-strong" title={`${pts(r.earned)}/${pts(r.plan)} P`}>
                    <span className="absolute inset-y-0 left-0 rounded-full bg-[var(--accent-blue)] opacity-25" style={{ width: `${(r.plan / scale) * 100}%` }} />
                    <span className="absolute inset-y-0 rounded-r-full bg-[var(--late)]" style={{ left: `${(r.earned / scale) * 100}%`, width: `${(r.latePts / scale) * 100}%` }} />
                    <span className={cx("absolute inset-y-0 left-0 rounded-full", r.earned >= settings.target ? "bg-success" : "bg-[var(--accent-blue)]")} style={{ width: `${(r.earned / scale) * 100}%` }} />
                    <span aria-hidden className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `${(settings.target / scale) * 100}%` }} />
                  </span>
                  <span className="tabular w-28 text-right text-xs text-body">
                    <b className="text-ink">{pts(r.earned)}</b>/{pts(r.plan)} P · {r.done}/{r.n}
                    {r.late > 0 && (
                      <span className="ml-1 inline-flex items-center gap-0.5 text-error" title={fill(t.attLate, { n: r.late })}>
                        <LateMark size={8} />
                        {r.late}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-body">{t.noData}</p>
        )}
      </section>

      {!p.limited && (
      <>
      <section className="enter rounded-2xl border border-hairline-strong bg-canvas p-4 md:p-5">
        <h3 className="text-base font-semibold text-ink">
          {t.reviewTitle} {(p.lateQueue?.length ?? 0) > 0 && <span className="tabular text-body">({p.lateQueue!.length})</span>}
        </h3>
        <p className="mb-3 text-xs text-body">{t.reviewHint}</p>
        {p.lateQueue?.length ? (
          <ul className="grid gap-2">
            {p.lateQueue.map((r) => (
              <li key={`${r.personId}|${r.key}`} className="grid gap-2 rounded-xl bg-panel px-3 py-2.5 text-[13px] sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <div className="truncate">
                    <b className="text-ink">{r.personName}</b> · <span className="tabular">{dmy(r.day)}</span> · {r.task}
                    {r.store && <span className="text-body"> · {r.store}</span>}
                  </div>
                  <div className="mt-0.5 inline-flex items-start gap-1 text-warning">
                    <LateMark size={8} />
                    <span>
                      {r.label && <span className="tabular">{r.label} · </span>}
                      {r.reason}
                    </span>
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button className={cx("inline-flex", btn("secondary", "sm"))} onClick={() => p.onReview?.(r.personId, r.key, "objective")}>
                    {t.objective}
                  </button>
                  <button className={cx("inline-flex", btn("secondary", "sm"))} onClick={() => p.onReview?.(r.personId, r.key, "personal")}>
                    {t.personal}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-body">{t.reviewNone}</p>
        )}
      </section>

      <section className="enter overflow-hidden rounded-2xl border border-hairline-strong bg-canvas">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-4 py-3.5 md:px-5">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-ink">{t.assignedList}</h3>
            {as.n > 0 && <p className="tabular text-xs text-body">{fill(t.assignedSummary, as)}</p>}
          </div>
          <div className="flex items-center gap-2">
            {as.n > 0 && (
              <div className="flex rounded-full border border-hairline-strong p-0.5 text-xs" role="tablist" aria-label={t.assignedFilter}>
                {[false, true].map((v) => (
                  <button key={String(v)} role="tab" aria-selected={openOnly === v} onClick={() => setOpenOnly(v)} className={cx("h-7 rounded-full px-3 font-semibold", openOnly === v ? "bg-primary text-on-primary" : "text-body hover:text-ink")}>
                    {v ? t.assignedOpen : t.filterAll}
                  </button>
                ))}
              </div>
            )}
            <button className={cx("inline-flex", btn("primary", "sm"))} onClick={p.onNew}>
              {t.newTask}
            </button>
          </div>
        </div>
        {as.n > 0 && (
          <div className="px-4 pt-3 md:px-5">
            <Bar value={as.done / as.n} label={t.assignedList} />
          </div>
        )}
        {shown.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px]">
              <thead className="border-b border-hairline">
                <tr>
                  <th className={th}>{t.colTask}</th>
                  <th className={th}>{t.colTo}</th>
                  <th className={th}>{t.colDay}</th>
                  <th className={th}>{t.level}</th>
                  <th className={th}>{t.colStatus}</th>
                  <th className={th} />
                </tr>
              </thead>
              <tbody>
                {shown.map((a) => (
                  <tr key={a.adhocId} className="border-b border-hairline last:border-0">
                    <td className={cx(td, "font-medium")}>{a.name}</td>
                    <td className={td}>{a.personName}</td>
                    <td className={cx(td, "tabular")}>
                      {dmy(a.day)}
                      {a.start !== null && <span className="text-body"> · {hm(a.start)}</span>}
                    </td>
                    <td className={td}>{LEVEL_LABEL[a.level] ?? a.level}</td>
                    <td className={td}>
                      <span className={cx("inline-flex items-center gap-1.5 text-[13px]", STATUS_TONE[a.status])}>
                        <StatusShape status={a.status} />
                        {t.status[a.status]}
                      </span>
                      {overdue(a) && (
                        <span className="ml-2 inline-flex items-center gap-1 text-[13px] font-semibold text-error">
                          <LateMark size={8} />
                          {t.overdue}
                        </span>
                      )}
                    </td>
                    <td className={cx(td, "text-right")}>
                      {a.status !== "done" && (
                        <button className={cx("inline-flex", btn("secondary", "sm"))} onClick={() => p.onRecall(a.adhocId)}>
                          {t.recall}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-4 py-6 text-[13px] text-body md:px-5">{t.assignedNone}</p>
        )}
      </section>

      <section className="enter overflow-hidden rounded-2xl border border-hairline-strong bg-canvas">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead className="border-b border-hairline">
              <tr>
                <th className={th}>{t.colPerson}</th>
                <th className={cx(th, "text-right")}>{t.colStores}</th>
                <th className={cx(th, "text-right")}>{t.colPlan}</th>
                <th className={cx(th, "text-right")}>{t.colEarned}</th>
                <th className={cx(th, "text-right")}>{t.load}</th>
                <th className={cx(th, "text-right")}>{t.colLate}</th>
                <th className={cx(th, "text-right")}>{t.colWaiting}</th>
                <th className={th}>{t.colPlanState}</th>
                <th className={th}>{t.colCheckout}</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {p.team.map((r) => (
                <tr key={r.id} className="border-b border-hairline last:border-0">
                  <td className={cx(td, "font-medium")}>{r.name}</td>
                  <td className={cx(td, "tabular text-right")}>{r.stores}</td>
                  <td className={cx(td, "tabular text-right", r.plan > settings.warn && "font-semibold text-error")}>{pts(r.plan)}</td>
                  <td className={cx(td, "tabular text-right")}>{pts(r.earned)}</td>
                  <td className={cx(td, "tabular text-right", r.load > 1 && "text-error")}>{pct0(r.load)}</td>
                  <td className={cx(td, "tabular text-right", r.late > 0 && "font-semibold text-error")}>{r.late}</td>
                  <td className={cx(td, "tabular text-right")}>{r.waiting}</td>
                  <td className={td}>{r.planned ? t.yes : t.no}</td>
                  <td className={td}>{r.checkedOut ? (r.left ? fill(t.stepCheckoutLeft, { n: r.left }) : t.yes) : t.no}</td>
                  <td className={cx(td, "text-right")}>
                    <button className="text-[13px] font-semibold text-link hover:underline" onClick={() => p.onOpen(r.id)}>
                      {t.openDay}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      </>
      )}
    </div>
  );
}

function Bar({ value, label }: { value: number; label: string }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-strong" role="progressbar" aria-label={label} aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-success" style={{ width: `${v * 100}%` }} />
    </div>
  );
}

// One bar split into coloured parts of n (the rest stays grey).
function Stack({ n, parts, label }: { n: number; parts: [number, string][]; label: string }) {
  return (
    <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-surface-strong" role="img" aria-label={label}>
      {parts.map(([v, c], i) => (
        <div key={i} className={c} style={{ width: `${n ? (Math.max(0, v) / n) * 100 : 0}%` }} />
      ))}
    </div>
  );
}
