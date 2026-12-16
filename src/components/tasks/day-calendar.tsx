"use client";

import { useEffect, useRef, useState } from "react";
import { DAY_END, DAY_START } from "@/lib/tasks/catalog";
import { buildDay, type DaySummary, summarize } from "@/lib/tasks/engine";
import { addDays, dm, hm, isWorkday, mondayOf, weekday } from "@/lib/tasks/time";
import type { PersonState, Settings, StoreRef, TaskItem, Template } from "@/lib/tasks/types";
import { cx } from "../ui";
import { btn, CheckMark, fill, groupAccent, LEVEL_LABEL, pct0, pts, type T } from "./parts";

const PX = 2; // pixels per minute
const TIMES = Array.from({ length: (DAY_END - DAY_START) / 15 + 1 }, (_, i) => DAY_START + i * 15);

type Props = {
  t: T;
  list: TaskItem[];
  mode: "day" | "store" | "week";
  setMode: (m: "day" | "store" | "week") => void;
  stores: StoreRef[];
  summary: DaySummary;
  day: string;
  today: string;
  now: number;
  locked: boolean;
  weekData: { settings: Settings; templates: Template[]; state: PersonState };
  onTick: (keys: string[], at?: { x: number; y: number }) => void;
  onTime: (items: { adhocId: number; start: number | null }[]) => void;
  onAutofit: () => void;
  onPickDay: (d: string) => void;
};

export function DayCalendar(p: Props) {
  const { t, summary: s } = p;
  const wait = p.list.filter((x) => x.adhocId !== null && x.start === null);
  const placed = p.list.filter((x) => x.adhocId !== null && x.start !== null && x.level !== "LARK");
  const showTray = p.mode !== "week" && (wait.length > 0 || placed.length > 0);
  const used = s.meetMinutes + s.taskMinutes;
  const h = (m: number) => `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, "0") : ""}`;

  return (
    <section className="enter min-w-0 rounded-2xl border border-hairline-strong bg-canvas p-4 md:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <div className="mb-1 flex items-baseline justify-between gap-2 text-[13px]">
            <span className="font-semibold text-ink">{t.load}</span>
            <span className={cx("tabular", s.load > 1 ? "font-semibold text-error" : "text-body")}>{pct0(s.load)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-strong" role="progressbar" aria-valuenow={Math.round(s.load * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={t.load}>
            <div className={cx("h-full rounded-full", s.load > 1 ? "bg-error" : "bg-success")} style={{ width: `${Math.min(100, s.load * 100)}%` }} />
          </div>
          <div className="tabular mt-1 text-xs text-body">{fill(t.loadLine, { used: h(used), meet: h(s.meetMinutes), task: h(s.taskMinutes) })}</div>
        </div>
        <div className="flex rounded-full border border-hairline-strong p-0.5" role="tablist" aria-label={t.calendar}>
          {(["day", "store", "week"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={p.mode === m}
              onClick={() => p.setMode(m)}
              className={cx("h-8 rounded-full px-3 text-[13px] font-semibold", p.mode === m ? "bg-primary text-on-primary" : "text-body hover:text-ink")}
            >
              {m === "day" ? t.calDay : m === "store" ? t.calStore : t.calWeek}
            </button>
          ))}
        </div>
      </div>
      {!p.stores.length && <p className="mb-3 rounded-lg bg-panel px-3 py-2 text-[13px] text-body">{t.noStores}</p>}

      {p.mode === "week" ? (
        <WeekView {...p} />
      ) : (
        <div className={cx("grid gap-4", showTray && "xl:grid-cols-[minmax(0,1fr)_240px]")}>
          <TimeGrid {...p} />
          {showTray && <Tray {...p} wait={wait} placed={placed} />}
        </div>
      )}
    </section>
  );
}

function TimeGrid(p: Props) {
  const { t } = p;
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<string | null>(null);
  const byStore = p.mode === "store";
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = Math.max(0, ((p.day === p.today ? p.now : 540) - 540) * PX);
    // Scroll once per day shown, not on every clock tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.day]);

  const cols: { k: string; label: string; sub?: string }[] = byStore
    ? [{ k: "", label: t.laneCommon }, ...p.stores.map((s) => ({ k: s.id, label: s.label }))]
    : [
        { k: "m", label: t.laneMeet },
        { k: "t", label: t.laneTask },
      ];
  const colOf = (x: TaskItem) => (byStore ? Math.max(0, cols.findIndex((c, i) => i > 0 && c.k === x.storeId)) : x.level === "LARK" ? 0 : 1);
  const raw = p.list.filter((x) => x.start !== null && x.start < DAY_END && x.end! > DAY_START);
  const short = (x: TaskItem) => x.src === "std" && x.dur < 15;
  const gridCols = byStore ? `44px repeat(${cols.length}, minmax(150px, 1fr))` : "44px minmax(0, 1fr) minmax(0, 1.6fr)";
  const height = (DAY_END - DAY_START) * PX + 12;
  const top = (m: number) => (Math.max(DAY_START, m) - DAY_START) * PX;

  const lanes = cols.map((_, i) => {
    const blocks: { short: boolean; items: TaskItem[]; start: number; end: number }[] = [];
    for (const x of raw.filter((r) => colOf(r) === i)) {
      const last = blocks[blocks.length - 1];
      if (short(x) && last?.short && x.start! - last.end <= 5 && x.group === last.items[0].group) {
        last.items.push(x);
        last.end = Math.max(last.end, x.end!);
      } else blocks.push({ short: short(x), items: [x], start: x.start!, end: x.end! });
    }
    return blocks;
  });

  const head = cols.map((c, i) => {
    if (!byStore) return <span key={c.k} className="pl-2">{c.label}</span>;
    const its = p.list.filter((x) => colOf(x) === i);
    const plan = its.reduce((a, x) => a + x.pts, 0);
    const done = its.filter((x) => x.status === "done").reduce((a, x) => a + x.pts, 0);
    return (
      <span key={c.k || "common"} className="min-w-0 border-l border-hairline px-2 first:border-0" title={c.label}>
        <b className="block truncate font-semibold text-ink">{c.label}</b>
        <span className="tabular">
          {pts(done)}/{pts(plan)} P · {fill(t.count, { n: its.length })}
        </span>
      </span>
    );
  });

  const grid = (
    <div style={{ minWidth: byStore ? 44 + cols.length * 150 : undefined }}>
      <div className="grid pb-1.5 text-xs text-muted" style={{ gridTemplateColumns: gridCols }}>
        <span />
        {head}
      </div>
      <div ref={box} className="relative max-h-[520px] overflow-y-auto rounded-xl border border-hairline">
        <div className="relative grid" style={{ gridTemplateColumns: gridCols, height }}>
          {Array.from({ length: (DAY_END - DAY_START) / 30 + 1 }, (_, i) => DAY_START + i * 30).map((m) => (
            <div key={m} className={cx("pointer-events-none absolute right-0 left-0 border-t", m % 60 ? "border-dashed border-hairline" : "border-hairline-strong")} style={{ top: top(m) }}>
              {m % 60 === 0 && <span className="tabular absolute top-0.5 left-1.5 text-[10px] text-muted">{hm(m)}</span>}
            </div>
          ))}
          <div aria-hidden className="pointer-events-none absolute right-0 left-0 bg-panel opacity-70" style={{ top: top(720), height: 90 * PX }} />
          <div />
          {lanes.map((blocks, i) => (
            <div key={i} className="relative border-l border-hairline">
              {blocks.map((b) => {
                const H = Math.max(14, (b.end - b.start) * PX - 1);
                const small = H < 34;
                const id = `${i}-${b.start}`;
                if (b.items.length > 1) {
                  const n = b.items.length;
                  const dn = b.items.filter((x) => x.status === "done").length;
                  const groups = [...new Set(b.items.map((x) => x.group))];
                  return (
                    <div key={id}>
                      <button
                        className={cx(`accent-${groupAccent(groups[0])}`, "tk-ev tk-ev-group", dn === n && "tk-ev-done")}
                        style={{ top: top(b.start), height: H }}
                        aria-expanded={open === id}
                        title={`${hm(b.start)}–${hm(b.end)} · ${fill(t.shortBlock, { n })} · ${t.shortBlockHint}`}
                        onClick={() => setOpen(open === id ? null : id)}
                      >
                        {small ? (
                          <b className="truncate">
                            {hm(b.start)} {fill(t.shortBlock, { n })} <span className="font-normal opacity-80">· {fill(t.doneOf, { done: dn, n })}</span>
                          </b>
                        ) : (
                          <>
                            <b className="truncate">
                              {fill(t.shortBlock, { n })} · {groups.join(", ")}
                            </b>
                            <span className="tabular truncate opacity-80">
                              {hm(b.start)}–{hm(b.end)} · {fill(t.doneOf, { done: dn, n })}
                            </span>
                          </>
                        )}
                      </button>
                      {open === id && (
                        <div className="absolute right-1 left-1 z-10 min-w-[220px] rounded-xl border border-hairline-strong bg-canvas p-2 shadow-[0_8px_24px_var(--shadow-hover)]" style={{ top: top(b.start) + H + 2 }}>
                          {b.items.map((x) => (
                            <div key={x.key} className="flex items-center gap-2 py-1 text-[12.5px] [&+&]:border-t [&+&]:border-hairline">
                              <button
                                disabled={p.locked}
                                aria-label={x.status === "done" ? t.untickAria : t.tickAria}
                                onClick={(e) => p.onTick([x.key], { x: e.clientX, y: e.clientY })}
                                className={cx("grid size-[18px] shrink-0 place-items-center rounded-[5px] border-[1.5px]", x.status === "done" ? "border-success bg-success text-canvas" : "border-hairline-strong bg-canvas")}
                              >
                                {x.status === "done" && <CheckMark size={10} />}
                              </button>
                              <span className={cx("min-w-0 flex-1 truncate", x.status === "done" && "text-muted line-through")} title={x.name}>
                                {hm(x.start!)} {x.name}
                                {!byStore && x.storeId && <> · {p.stores.find((s) => s.id === x.storeId)?.short}</>}
                              </span>
                              <span className="tabular text-body">{pts(x.pts)} P</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                }
                const x = b.items[0];
                const st = p.stores.find((s) => s.id === x.storeId);
                const storeTxt = byStore && colOf(x) > 0 ? "" : st ? `${st.short} · ` : "";
                return (
                  <a
                    key={x.key}
                    href={`#r-${encodeURIComponent(x.key)}`}
                    className={cx(`accent-${groupAccent(x.group)}`, "tk-ev", x.status === "done" && "tk-ev-done", x.late && "tk-ev-late")}
                    style={{ top: top(x.start!), height: H }}
                    title={`${hm(x.start!)}–${hm(x.end!)} ${x.name}${st ? ` · ${st.label}` : ""}`}
                  >
                    {small ? (
                      <b className="truncate">
                        {hm(x.start!)} {x.name}{" "}
                        <span className="font-normal opacity-80">
                          · {storeTxt}
                          {pts(x.pts)} P
                        </span>
                      </b>
                    ) : (
                      <>
                        <b className="truncate">{x.name}</b>
                        <span className="tabular truncate opacity-80">
                          {hm(x.start!)}–{hm(x.end!)} · {storeTxt}
                          {x.level === "LARK" ? fill(t.minutes, { n: x.dur }) : LEVEL_LABEL[x.level]} · {pts(x.pts)} P
                        </span>
                      </>
                    )}
                  </a>
                );
              })}
            </div>
          ))}
          {p.day === p.today && p.now > DAY_START && p.now < DAY_END && (
            <div aria-hidden className="pointer-events-none absolute right-0 left-11 z-[5] border-t-2 border-error" style={{ top: top(p.now) }}>
              <span className="absolute -top-[5px] -left-[5px] size-2 rounded-full bg-error" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return byStore ? <div className="min-w-0 overflow-x-auto">{grid}</div> : <div className="min-w-0">{grid}</div>;
}

function Tray(p: Props & { wait: TaskItem[]; placed: TaskItem[] }) {
  const { t } = p;
  const [help, setHelp] = useState(false);
  const row = (x: TaskItem, scheduled: boolean) => (
    <div key={x.key} className="flex items-center gap-2 py-1.5 [&+&]:border-t [&+&]:border-hairline">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-ink" title={x.name}>
          {x.name}
        </div>
        <div className="tabular text-xs text-body">
          {x.level === "LARK" ? fill(t.minutes, { n: x.dur }) : LEVEL_LABEL[x.level]} · {pts(x.pts)} P
        </div>
      </div>
      <select
        disabled={p.locked}
        aria-label={t.scheduled}
        value={x.start ?? ""}
        onChange={(e) => p.onTime([{ adhocId: x.adhocId!, start: e.target.value === "" ? null : Number(e.target.value) }])}
        className="tabular h-8 rounded-full border border-hairline-strong bg-canvas px-2 text-xs text-ink"
      >
        <option value="">{scheduled ? t.unschedule : t.noTime}</option>
        {TIMES.map((m) => (
          <option key={m} value={m}>
            {hm(m)}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <aside className="min-w-0 rounded-xl bg-panel p-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-[13px] font-semibold text-ink">
          {t.unscheduled} <span className="tabular rounded-full bg-canvas px-1.5 text-xs">{p.wait.length}</span>
        </h4>
        <button className="grid size-5 place-items-center rounded-full border border-hairline-strong text-[11px] font-semibold text-body" aria-expanded={help} aria-label={t.help} onClick={() => setHelp(!help)}>
          ?
        </button>
      </div>
      {help && <p className="mt-2 rounded-lg bg-canvas p-2 text-xs leading-relaxed text-body">{t.trayHelp}</p>}
      <div className="mt-1">{p.wait.length ? p.wait.map((x) => row(x, false)) : <p className="py-2 text-xs text-body">{t.allScheduled}</p>}</div>
      {p.wait.length > 0 && (
        <button className={cx("mt-2 flex w-full", btn("secondary", "sm"))} disabled={p.locked} onClick={p.onAutofit}>
          {t.autofit}
        </button>
      )}
      <h4 className="mt-4 text-[13px] font-semibold text-ink">{t.scheduled}</h4>
      <div className="mt-1">{p.placed.length ? p.placed.map((x) => row(x, true)) : <p className="py-2 text-xs text-body">{t.noneYet}</p>}</div>
    </aside>
  );
}

function WeekView(p: Props) {
  const { t } = p;
  const mon = mondayOf(p.day);
  const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i)).filter(isWorkday);
  return (
    <div className="overflow-x-auto">
      <div className="grid items-start gap-2" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(130px, 1fr))` }}>
        {days.map((d) => {
          const l = d === p.day ? p.list : buildDay({ day: d, today: p.today, now: p.now, ...p.weekData });
          const s = summarize(l);
          const blocks: { group: string; start: number; end: number; n: number; done: number }[] = [];
          for (const x of l.filter((y) => y.start !== null && y.start < DAY_END + 60)) {
            const last = blocks[blocks.length - 1];
            if (last && last.group === x.group && x.start! - last.end <= 5) {
              last.end = x.end!;
              last.n++;
              if (x.status === "done") last.done++;
            } else blocks.push({ group: x.group, start: x.start!, end: x.end!, n: 1, done: x.status === "done" ? 1 : 0 });
          }
          return (
            <button
              key={d}
              onClick={() => p.onPickDay(d)}
              className={cx("lift flex min-w-0 flex-col self-start rounded-xl border p-2 text-left", d === p.day ? "border-ink" : "border-hairline-strong")}
            >
              <div className="text-[13px] font-semibold text-ink">
                {t.weekdaysShort[weekday(d)]} {dm(d)}
              </div>
              <div className="tabular mb-2 text-xs text-body">
                {pts(s.earned)}/{pts(s.plan)} P · {fill(t.doneOf, { done: s.done, n: s.n })}
              </div>
              <div className="grid w-full gap-1">
                {blocks.slice(0, 9).map((b) => (
                  <div key={`${b.start}-${b.group}`} className={cx(`accent-${groupAccent(b.group)}`, "rounded-md border-l-[3px] px-1.5 py-0.5 text-[11px]")} style={{ borderColor: "var(--accent)", background: "color-mix(in oklab, var(--accent) 10%, transparent)" }}>
                    <div className="truncate font-semibold text-ink">{b.group}</div>
                    <div className="tabular text-body">
                      {hm(b.start)} · {b.done}/{b.n}
                    </div>
                  </div>
                ))}
                {blocks.length > 9 && <div className="text-[11px] text-body">+{blocks.length - 9}</div>}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
