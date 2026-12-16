"use client";

import { dmy } from "@/lib/tasks/time";
import type { Settings } from "@/lib/tasks/types";
import { cx, td, th } from "../ui";
import type { AssignedRow, TeamRow } from "./bundle";
import { btn, fill, LateMark, LEVEL_LABEL, pct0, pts, STATUS_TONE, StatusShape, type T } from "./parts";

export function TeamView(p: {
  t: T;
  day: string;
  team: TeamRow[];
  assigned: AssignedRow[];
  settings: Settings;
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
  const total = p.team.reduce((a, r) => ({ plan: a.plan + r.plan, earned: a.earned + r.earned }), { plan: 0, earned: 0 });

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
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
        <section className="enter rounded-2xl border border-hairline-strong bg-canvas p-4 md:p-5">
          <h3 className="mb-2 text-base font-semibold text-ink">{t.teamTable}</h3>
          <div className="tabular text-[28px] font-semibold tracking-[-0.8px] text-ink">
            {pts(total.earned)} <span className="text-base font-normal text-body">/ {pts(total.plan)} P</span>
          </div>
          <p className="mt-1 text-[13px] text-body">
            {t.earned} / {t.planned} · {fill(t.peopleCount, { n: p.team.length })}
          </p>
          <button className={cx("mt-4 flex w-full", btn("primary"))} onClick={p.onNew}>
            {t.newTask}
          </button>
        </section>
      </div>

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

      <section className="enter overflow-hidden rounded-2xl border border-hairline-strong bg-canvas">
        <h3 className="border-b border-hairline px-4 py-3.5 text-base font-semibold text-ink md:px-5">{t.assignedList}</h3>
        {p.assigned.length ? (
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
                {p.assigned.map((a) => (
                  <tr key={a.adhocId} className="border-b border-hairline last:border-0">
                    <td className={cx(td, "font-medium")}>{a.name}</td>
                    <td className={td}>{a.personName}</td>
                    <td className={cx(td, "tabular")}>{dmy(a.day)}</td>
                    <td className={td}>{LEVEL_LABEL[a.level] ?? a.level}</td>
                    <td className={td}>
                      <span className={cx("inline-flex items-center gap-1.5 text-[13px]", STATUS_TONE[a.status])}>
                        <StatusShape status={a.status} />
                        {t.status[a.status]}
                      </span>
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
    </div>
  );
}
