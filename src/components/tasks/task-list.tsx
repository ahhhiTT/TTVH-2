"use client";

import { useMemo, useState } from "react";
import { DAY_END, DAY_START } from "@/lib/tasks/catalog";
import { roundPt } from "@/lib/tasks/engine";
import { dm, hm, hmDue, lateLabel } from "@/lib/tasks/time";
import type { StoreRef, TaskItem, TaskStatus } from "@/lib/tasks/types";
import { cx } from "../ui";
import { btn, CalendarGlyph, CheckMark, fill, groupAccent, LateMark, LEVEL_LABEL, pts, STATUS_TONE, StatusShape, type T, TrashGlyph } from "./parts";

type Dim = "store" | "group" | "level" | "source" | "time";
const DIMS: Dim[] = ["store", "group", "level", "source", "time"];
const TIMES = Array.from({ length: (DAY_END - DAY_START) / 15 + 1 }, (_, i) => DAY_START + i * 15);

// A standard task across several stores shows as one row with a tick per store.
interface Row {
  key: string;
  items: TaskItem[];
  head: TaskItem;
  status: TaskStatus;
  late: boolean;
  pts: number;
  start: number | null;
}

function toRows(list: TaskItem[], merge: boolean): Row[] {
  const one = (x: TaskItem): Row => ({ key: x.key, items: [x], head: x, status: x.status, late: x.late, pts: x.pts, start: x.start });
  if (!merge) return list.map(one);
  const out: Row[] = [];
  const byTpl = new Map<string, Row>();
  for (const x of list) {
    if (x.src !== "std") {
      out.push(one(x));
      continue;
    }
    const r = byTpl.get(x.templateId!);
    if (!r) {
      const row = one(x);
      byTpl.set(x.templateId!, row);
      out.push(row);
      continue;
    }
    r.items.push(x);
    r.pts = roundPt(r.pts + x.pts);
    r.start = Math.min(r.start ?? 9999, x.start ?? 9999);
  }
  for (const r of out) {
    if (r.items.length < 2) continue;
    const ss = r.items.map((i) => i.status);
    r.status = ss.every((x) => x === "na") ? "na" : ss.every((x) => x === "done" || x === "na") ? "done" : ss.includes("blocked") ? "blocked" : ss.some((x) => x === "doing" || x === "done") ? "doing" : "todo";
    r.late = r.items.some((i) => i.late);
  }
  return out;
}

type Props = {
  t: T;
  list: TaskItem[];
  stores: StoreRef[];
  names: Record<string, string>;
  day: string;
  today: string;
  now: number;
  locked: boolean;
  checked: boolean;
  readOnly: boolean;
  onTick: (keys: string[], at?: { x: number; y: number }) => void;
  onStatus: (keys: string[], status: TaskStatus) => void;
  onTime: (items: { adhocId: number; start: number | null }[]) => void;
  onMove: (item: TaskItem) => void;
  onDelegate?: (item: TaskItem) => void;
  canDelegate?: (item: TaskItem) => boolean;
  onDelete: (item: TaskItem, scope: "day" | "series") => void;
  onReopen: () => void;
  onNew: () => void;
  onPaste: () => void;
};

export function TaskList(p: Props) {
  const { t } = p;
  const [q, setQ] = useState("");
  const [dims, setDims] = useState<Dim[]>(["store"]);
  const [filter, setFilter] = useState<"all" | "late" | TaskStatus>("all");
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [lateOpen, setLateOpen] = useState(true);
  const [doneOpen, setDoneOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const storeOf = useMemo(() => new Map(p.stores.map((s) => [s.id, s])), [p.stores]);

  const rows = toRows(p.list, !dims.includes("store")).filter((r) => {
    if (filter === "late" ? !r.late || r.status === "done" : filter !== "all" && r.status !== filter) return false;
    if (!q) return true;
    const text = `${r.head.name} ${r.items.map((i) => (i.storeId ? (storeOf.get(i.storeId)?.label ?? "") : "")).join(" ")}`.toLowerCase();
    return text.includes(q.toLowerCase());
  });
  // Không áp dụng sits with the finished tasks.
  const fin = (r: Row) => r.status === "done" || r.status === "na";
  const late = rows.filter((r) => r.late && !fin(r));
  const done = rows.filter(fin);
  const rest = rows.filter((r) => !fin(r) && !r.late);
  const sumPts = (rs: Row[]) => pts(rs.reduce((a, r) => a + r.pts, 0));

  const dimValue = (d: Dim, r: Row): string => {
    const x = r.head;
    switch (d) {
      case "store":
        return x.storeId ? (storeOf.get(x.storeId)?.label ?? x.storeId) : t.noStore;
      case "group":
        return x.group;
      case "level":
        return LEVEL_LABEL[x.level];
      case "source":
        return x.src === "self" || x.src === "paste" || (x.src === "moved" && x.own) ? t.sourceOwn : t.sourceGiven;
      // Grouped by deadline (end rounded up to the hour); a merged row goes by its earliest.
      case "time": {
        const dues = r.items.map((i) => i.due).filter((v): v is number => v !== null);
        return dues.length ? fill(t.dueAt, { t: hmDue(Math.min(...dues)) }) : t.timeNone;
      }
    }
  };

  // Group order comes from the whole day, done tasks included, so ticking a task never
  // moves its group: the next task of the same group simply takes its place.
  const order = useMemo(() => {
    const m = new Map<string, number>();
    const all = toRows(p.list, !dims.includes("store"));
    const dueMin = (r: Row) => Math.min(1e5, ...r.items.map((i) => i.due ?? 1e5));
    const sorted = dims.includes("time") ? [...all].sort((a, b) => dueMin(a) - dueMin(b)) : all;
    for (const d of DIMS) sorted.forEach((r) => {
      const k = `${d}|${dimValue(d, r)}`;
      if (!m.has(k)) m.set(k, m.size);
    });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.list, dims]);

  const render = (rs: Row[], level: number, path: string, mode: "late" | "plain"): React.ReactNode => {
    if (level >= dims.length)
      return <div className={cx("overflow-hidden rounded-xl border border-hairline", level > 0 && "ml-2 sm:ml-3")}>{rs.map((r) => rowView(r, mode))}</div>;
    const d = dims[level];
    const groups = new Map<string, Row[]>();
    for (const r of rs) {
      const k = dimValue(d, r);
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    return [...groups.entries()].sort((a, b) => (order.get(`${d}|${a[0]}`) ?? 1e9) - (order.get(`${d}|${b[0]}`) ?? 1e9)).map(([k, list]) => {
      const id = `${path}/${k}`;
      const isClosed = closed.has(id);
      return (
        <div key={id} className={cx("mb-2", level > 0 && "ml-2 sm:ml-3")}>
          <button
            className="flex w-full items-center gap-2 py-1.5 text-left text-[13px]"
            aria-expanded={!isClosed}
            onClick={() => setClosed((c) => {
              const n = new Set(c);
              if (n.has(id)) n.delete(id);
              else n.add(id);
              return n;
            })}
          >
            <span aria-hidden className={cx("text-muted transition-transform", isClosed && "-rotate-90")}>
              <svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 3.5 L5 6.5 L8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
            </span>
            <span className="text-muted">{t.dims[d]}:</span>
            <b className="truncate font-semibold text-ink">{k}</b>
            <span className="tabular text-muted">
              · {fill(t.count, { n: list.length })} · {sumPts(list)} P
            </span>
          </button>
          {!isClosed && render(list, level + 1, id, mode)}
        </div>
      );
    });
  };

  const rowView = (r: Row, mode: "late" | "plain") => {
    const x = r.head;
    const merged = r.items.length > 1;
    const keys = r.items.map((i) => i.key);
    const isDone = r.status === "done" || r.status === "na";
    const naReason = r.items.find((i) => i.naReason)?.naReason;
    const st = x.storeId ? storeOf.get(x.storeId) : undefined;
    const lateEnd = Math.min(...r.items.filter((i) => i.late).map((i) => i.due ?? 0));
    const reason = r.items.find((i) => i.lateReason)?.lateReason;
    const doneLateLabel = r.items.find((i) => i.status === "done" && i.lateLabel)?.lateLabel;
    const src =
      x.src === "lark"
        ? t.larkCal
        : x.src === "assigned"
        ? fill(t.assignedBy, { name: (p.names[x.assignedBy ?? ""] ?? "").split(" ").pop() ?? "" })
        : x.src === "paste"
          ? t.pasted
          : x.src === "moved"
            ? fill(t.movedFrom, { d: dm(x.movedFrom ?? p.day) })
            : x.src === "self"
              ? x.level === "LARK"
                ? t.meeting
                : t.selfMade
              : "";
    const dupBrand = (id: string) => {
      const s = storeOf.get(id);
      if (!s) return id;
      return r.items.filter((i) => storeOf.get(i.storeId ?? "")?.short === s.short).length > 1 ? s.label : s.short;
    };
    return (
      <div key={r.key} id={`r-${r.key}`} className={cx(`accent-${groupAccent(x.group)}`, "tk-row", isDone && "tk-row-done")}>
        {merged && r.items.slice(1).map((i) => <span key={i.key} id={`r-${i.key}`} className="sr-only" />)}
        {merged ? (
          <span className={cx("tabular grid h-5 min-w-5 place-items-center rounded-md px-1 text-[10.5px] font-bold", isDone ? "bg-success text-canvas" : "bg-surface-strong text-body")} title={t.mergedHint}>
            {r.status === "na" ? <StatusShape status="na" size={11} /> : isDone ? <CheckMark size={11} /> : `${r.items.filter((i) => i.status === "done").length}/${r.items.length}`}
          </span>
        ) : (
          <button
            disabled={p.locked}
            aria-label={isDone ? t.untickAria : t.tickAria}
            onClick={(e) => p.onTick(keys, { x: e.clientX, y: e.clientY })}
            className={cx("grid size-5 place-items-center rounded-md border-[1.5px] transition-colors", r.status === "na" ? "border-hairline-strong bg-surface-strong text-muted" : isDone ? "border-success bg-success text-canvas" : "border-hairline-strong bg-canvas hover:border-success")}
          >
            {r.status === "na" ? <StatusShape status="na" size={11} /> : isDone && <CheckMark size={11} />}
          </button>
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-x-3.5 gap-y-0.5">
          <div className={cx("min-w-0 flex-[1_1_220px] truncate font-medium text-ink", isDone && "line-through")} title={x.name}>
            {x.name}
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-body">
            {mode === "late" && r.late && (
              <span className="inline-flex items-center gap-1 whitespace-nowrap text-error">
                <LateMark />
                {p.day < p.today ? fill(t.lateFrom, { d: dm(p.day) }) : fill(t.lateBy, { t: lateLabel(Math.max(1, p.now - lateEnd)) })}
              </span>
            )}
            {x.fixed || x.level === "LARK" || p.locked ? (
              <span className="tabular whitespace-nowrap" title={x.fixed ? t.fixedSlot : undefined}>
                {r.start !== null ? `${hm(r.start)}${merged ? "" : `–${hm(x.end!)}`}` : t.noTime}
              </span>
            ) : (
              <span className="tabular whitespace-nowrap">
                <select
                  aria-label={t.scheduled}
                  value={x.start ?? ""}
                  onChange={(e) => p.onTime([{ adhocId: x.adhocId!, start: e.target.value === "" ? null : Number(e.target.value) }])}
                  className="h-6 rounded-full border border-hairline-strong bg-canvas px-1.5 text-xs text-ink"
                >
                  <option value="">{t.noTime}</option>
                  {TIMES.map((m) => (
                    <option key={m} value={m}>
                      {hm(m)}
                    </option>
                  ))}
                </select>
                {x.start !== null && ` → ${hm(x.end!)}`}
              </span>
            )}
            {(() => {
              const dues = r.items.map((i) => i.due).filter((v): v is number => v !== null);
              return dues.length ? (
                <span title={t.slaNote} className={cx("tabular whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold", r.late && !isDone ? "bg-error/10 text-error" : "bg-panel text-ink")}>
                  {fill(t.slaAt, { t: hmDue(Math.min(...dues)) })}
                </span>
              ) : null;
            })()}
            {merged ? (
              <span className="flex flex-wrap gap-1">
                {r.items.map((i) => (
                  <button
                    key={i.key}
                    disabled={p.locked}
                    onClick={(e) => p.onTick([i.key], { x: e.clientX, y: e.clientY })}
                    aria-label={`${i.status === "done" ? t.untickAria : t.tickAria}: ${storeOf.get(i.storeId ?? "")?.label ?? ""}`}
                    title={`${storeOf.get(i.storeId ?? "")?.label ?? ""} · ${hm(i.start ?? 0)}–${hm(i.end ?? 0)}${i.due !== null ? ` · ${fill(t.slaAt, { t: hmDue(i.due) })}` : ""}`}
                    className={cx(
                      "inline-flex min-h-[26px] items-center gap-1.5 rounded-md border px-2 text-xs font-medium",
                      i.status === "done" ? "border-success text-success" : i.late ? "border-error text-ink" : "border-hairline-strong text-ink",
                    )}
                  >
                    <span aria-hidden className={cx("grid size-3 place-items-center rounded-[3px] border-[1.5px]", i.status === "done" ? "border-success bg-success text-canvas" : "border-current")}>
                      {i.status === "done" && <CheckMark size={8} />}
                    </span>
                    {dupBrand(i.storeId ?? "")}
                  </button>
                ))}
              </span>
            ) : (
              st && !dims.includes("store") && <span>{st.label}</span>
            )}
            <span className="whitespace-nowrap rounded-full px-2 py-px text-[11px] font-semibold" style={{ color: "var(--accent)", background: "color-mix(in oklab, var(--accent) 12%, transparent)" }}>
              {x.level === "LARK" ? fill(t.minutes, { n: x.dur }) : LEVEL_LABEL[x.level]}
            </span>
            {src && <span>{src}</span>}
            {x.delegatedFrom && <span>{fill(t.fromPic, { name: p.names[x.delegatedFrom] ?? "" })}</span>}
            {naReason && (
              <span className="inline-flex items-center gap-1 text-muted" title={naReason}>
                <StatusShape status="na" size={9} />
                {t.naTag}: {naReason.length > 40 ? `${naReason.slice(0, 40)}…` : naReason}
              </span>
            )}
            {(doneLateLabel || reason) && (
              <span className="inline-flex items-center gap-1 text-warning" title={reason ? fill(t.lateReasonOf, { r: reason }) : undefined}>
                <LateMark size={8} />
                {r.items.some((i) => i.lateKind === "objective") ? t.lateObjective : t.doneLate}
                {doneLateLabel ? ` ${doneLateLabel}` : ""}
                {reason ? `: ${reason.length > 40 ? `${reason.slice(0, 40)}…` : reason}` : ""}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 max-sm:flex-col max-sm:items-end">
          <span className={cx("inline-flex items-center gap-1", STATUS_TONE[r.status])}>
            <StatusShape status={r.status} />
            <select
              disabled={p.locked}
              aria-label={t.statusFilter}
              value={r.status}
              onChange={(e) => p.onStatus(keys, e.target.value as TaskStatus)}
              className="h-7 max-w-32 rounded-full border border-hairline-strong bg-canvas px-2 text-xs font-medium text-ink"
            >
              {(["todo", "doing", "blocked", "done", "na"] as const)
                .filter((s) => !merged || s !== "done" || isDone)
                .map((s) => (
                  <option key={s} value={s}>
                    {t.status[s]}
                  </option>
                ))}
            </select>
          </span>
          {!p.locked && !isDone && !merged && p.onDelegate && p.canDelegate?.(x) && (
            <button className="inline-flex h-7 items-center gap-1 rounded-full border border-hairline-strong px-2 text-xs font-medium text-ink hover:bg-canvas-soft" onClick={() => p.onDelegate!(x)} aria-label={t.delegate}>
              <span aria-hidden>→</span>
              <span className="hidden sm:inline">{t.delegate}</span>
            </button>
          )}
          {!p.locked && !isDone && x.adhocId !== null && (
            <button className="inline-flex h-7 items-center gap-1 rounded-full border border-hairline-strong px-2 text-xs font-medium text-ink hover:bg-canvas-soft" onClick={() => p.onMove(x)} aria-label={t.moveDay}>
              <CalendarGlyph size={13} />
              <span className="hidden sm:inline">{t.moveDay}</span>
            </button>
          )}
          {!p.locked && x.own && x.adhocId !== null && (
            <button className="inline-flex h-7 items-center gap-1 rounded-full border border-hairline-strong px-2 text-xs font-medium text-error hover:bg-canvas-soft" onClick={() => setConfirmDel(confirmDel === x.key ? null : x.key)} aria-label={t.delete}>
              <TrashGlyph size={13} />
              <span className="hidden sm:inline">{t.delete}</span>
            </button>
          )}
          <span className="tabular min-w-12 text-right text-[13px] font-bold text-ink">{pts(r.pts)} P</span>
        </div>
        {confirmDel === x.key && (
          <div className="col-span-full flex flex-wrap items-center gap-2 rounded-lg bg-warning-soft px-3 py-2 text-[13px] text-ink">
            <span className="flex-1">
              {fill(t.delTitle, { name: x.name })} {t.delText}
            </span>
            <button className={cx("inline-flex", btn("secondary", "sm"))} onClick={() => { setConfirmDel(null); p.onDelete(x, "day"); }}>
              {x.repeat !== "none" ? t.delDay : t.delete}
            </button>
            {x.repeat !== "none" && (
              <button className={cx("inline-flex", btn("secondary", "sm"))} onClick={() => { setConfirmDel(null); p.onDelete(x, "series"); }}>
                {t.delSeries}
              </button>
            )}
            <button className="text-[13px] font-semibold text-body hover:text-ink" onClick={() => setConfirmDel(null)}>
              {t.cancel}
            </button>
          </div>
        )}
      </div>
    );
  };

  const section = (label: string, rs: Row[], open: boolean | null, toggle: (() => void) | null, tone: string, hint?: string, mode: "late" | "plain" = "plain") => (
    <div className="mb-3 scroll-mt-24" id={mode === "late" ? "tk-late" : undefined}>
      {toggle ? (
        <button className="mb-1.5 flex w-full items-center gap-2 py-1 text-left" aria-expanded={!!open} onClick={toggle}>
          <span className="text-sm font-semibold text-ink">{label}</span>
          <span className={cx("tabular rounded-full px-2 text-xs font-semibold", tone)}>{rs.length}</span>
          <span className="tabular text-xs text-muted">{sumPts(rs)} P</span>
          {hint && <span className="hidden text-xs text-muted sm:inline">· {hint}</span>}
          <span aria-hidden className={cx("ml-auto text-muted transition-transform", !open && "-rotate-90")}>
            <svg width="12" height="12" viewBox="0 0 10 10"><path d="M2 3.5 L5 6.5 L8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
          </span>
        </button>
      ) : (
        <div className="mb-1.5 flex items-center gap-2 py-1">
          <span className="text-sm font-semibold text-ink">{label}</span>
          <span className={cx("tabular rounded-full px-2 text-xs font-semibold", tone)}>{rs.length}</span>
          <span className="tabular text-xs text-muted">{sumPts(rs)} P</span>
        </div>
      )}
      {(open === null || open) && render(rs, 0, label, mode)}
    </div>
  );

  return (
    <section className="enter rounded-2xl border border-hairline-strong bg-canvas p-4 md:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-ink">
          {t.list} <span className="tabular text-[13px] font-normal text-muted">{fill(t.count, { n: p.list.length })}</span>
        </h3>
        {!p.readOnly && (
          <div className="flex gap-2">
            <button className={cx("inline-flex", btn("secondary", "sm"))} onClick={p.onPaste} disabled={p.locked}>
              {t.paste}
            </button>
            <button className={cx("hidden lg:inline-flex", btn("primary", "sm"))} onClick={p.onNew}>
              {t.newTask}
            </button>
          </div>
        )}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t.search}
          aria-label={t.search}
          className="h-9 min-w-0 flex-[1_1_200px] rounded-full border border-hairline-strong bg-canvas px-3.5 text-[13px] text-ink placeholder:text-muted"
        />
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t.groupBy}>
          <span className="mr-1 text-xs text-muted">{t.groupBy}</span>
          {DIMS.map((d) => (
            <button
              key={d}
              aria-pressed={dims.includes(d)}
              onClick={() => setDims((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]))}
              className={cx("h-8 rounded-full border px-3 text-xs font-semibold", dims.includes(d) ? "border-primary bg-primary text-on-primary" : "border-hairline-strong text-body hover:text-ink")}
            >
              {t.dims[d]}
            </button>
          ))}
        </div>
        <select
          aria-label={t.statusFilter}
          value={filter}
          onChange={(e) => setFilter(e.target.value as typeof filter)}
          className="h-9 rounded-full border border-hairline-strong bg-canvas px-3 text-[13px] text-ink"
        >
          <option value="all">{t.allStatus}</option>
          <option value="late">{t.lateOnly}</option>
          {(["todo", "doing", "blocked", "done"] as const).map((s) => (
            <option key={s} value={s}>
              {t.status[s]}
            </option>
          ))}
        </select>
      </div>

      {p.checked && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-panel px-3 py-2 text-[13px] text-ink">
          {t.locked}
          {!p.readOnly && (
            <button className="font-semibold text-link hover:underline" onClick={p.onReopen}>
              {t.reopen}
            </button>
          )}
        </div>
      )}

      {late.length > 0 && section(t.sectionLate, late, lateOpen, () => setLateOpen(!lateOpen), "bg-warning-soft text-error", t.sectionLateHint, "late")}
      {rest.length > 0 && section(t.sectionRest, rest, null, null, "bg-surface-strong text-ink")}
      {rows.length > 0 && !rest.length && !late.length && filter === "all" && <p className="py-3 text-center text-[13px] text-body">{t.allDone}</p>}
      {done.length > 0 && section(t.sectionDone, done, doneOpen || filter === "done", () => setDoneOpen(!doneOpen), "bg-surface-strong text-success")}
      {!rows.length && <p className="py-8 text-center text-[13px] text-body">{p.list.length ? t.noMatch : t.noTasks}</p>}
    </section>
  );
}
