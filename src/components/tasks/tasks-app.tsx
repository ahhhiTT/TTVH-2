"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { checkOut, createTasks, delegateTask, deleteTask, moveTask, type NewTask, planDay, recallTask, reopenDay, type Result, revokeDelegation, reviewLate, setStatus, setTimes } from "@/lib/tasks/actions";
import { DAY_END } from "@/lib/tasks/catalog";
import { autoFit, buildDay, gaps, levelMinutes, summarize } from "@/lib/tasks/engine";
import { addDays, dmy, isDoubleDay, isHoliday, isWorkday, nextWorkday, setHolidays, vnNow, weekday } from "@/lib/tasks/time";
import type { Mark, TaskItem, TaskStatus } from "@/lib/tasks/types";
import { cx, Notice } from "../ui";
import type { Bundle } from "./bundle";
import { CalendarBar } from "./calendar-bar";
import { DayCalendar } from "./day-calendar";
import { DayFlow } from "./day-flow";
import { CheckoutDialog, DelegateDialog, MoveDialog, NaDialog, NewTaskDialog, PasteDialog, PlanDialog } from "./dialogs";
import { MonthHeat } from "./month-heat";
import { PerfPanel } from "./perf-panel";
import { btn, fill, pts, type T } from "./parts";
import { PixelCat, type CatHandle } from "./pixel-cat";
import { TaskList } from "./task-list";
import { TeamView } from "./team-view";

type Dlg =
  | null
  | { kind: "na"; items: TaskItem[] }
  | { kind: "delegate"; item: TaskItem }
  | { kind: "plan" }
  | { kind: "checkout" }
  | { kind: "move"; item: TaskItem }
  | { kind: "new"; name?: string }
  | { kind: "paste" };

export function TasksApp({ bundle, t }: { bundle: Bundle; t: T }) {
  // Days off for isWorkday() in the browser, from the server's settings.
  setHolidays(bundle.settings.holidays);
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Optimistic copy of the data, only valid for the server bundle it was made from.
  const [opt, setOpt] = useState<{ base: Bundle; data: Bundle } | null>(null);
  const data = opt && opt.base === bundle ? opt.data : bundle;
  const [clock, setClock] = useState({ day: bundle.today, minute: bundle.now });
  const [dlg, setDlg] = useState<Dlg>(null);
  const [toastMsg, setToastMsg] = useState<{ text: string; id: number } | null>(null);
  const [cal, setCal] = useState<"day" | "store" | "week">("day");
  const catRef = useRef<CatHandle>(null);
  const confettiRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = setInterval(() => setClock(vnNow()), 30_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!toastMsg) return;
    const id = setTimeout(() => setToastMsg(null), 3200);
    return () => clearTimeout(id);
  }, [toastMsg]);

  const { day } = data;
  const today = clock.day;
  const now = clock.minute;
  const state = useMemo(
    () => ({ personId: data.personId, stores: data.stores, calendar: data.calendar, marks: data.marks, adhoc: data.adhoc, days: data.days, moves: data.moves, delegations: data.delegations, supportStores: data.supportStores }),
    [data.personId, data.stores, data.calendar, data.marks, data.adhoc, data.days, data.moves, data.delegations, data.supportStores],
  );
  const allMyStores = useMemo(() => [...data.stores, ...data.supportStores.filter((s) => !data.stores.some((x) => x.id === s.id))], [data.stores, data.supportStores]);
  // Hand-overs I made that are active on the day shown.
  const handed = data.delegations.filter((x) => x.fromPerson === data.personId && x.validFrom <= day && (x.validTo === null || day <= x.validTo));
  const list = useMemo(
    () => buildDay({ day, today, now, settings: data.settings, templates: data.templates, state }),
    [day, today, now, data.settings, data.templates, state],
  );
  const s = summarize(list);
  const ds = data.days.find((x) => x.day === day);
  const planned = !!ds?.plannedAt;
  const checked = !!ds?.checkedOutAt;
  const locked = checked || data.readOnly;
  const movedCount = data.moves.filter((m) => m.fromDay === day).length;

  const toast = (text: string) => setToastMsg({ text, id: Date.now() });
  const go = (params: Record<string, string | null>) => {
    const q = new URLSearchParams();
    const base: Record<string, string | null> = { d: day, p: data.personId === data.meId ? null : data.personId, v: data.leader || data.view === "team" ? data.view : null, ...params };
    for (const [k, v] of Object.entries(base)) if (v) q.set(k, v);
    router.push(`/tasks${q.size ? `?${q}` : ""}`);
  };
  const patch = (f: (b: Bundle) => Bundle) => setOpt({ base: bundle, data: f(data) });
  const run = <R extends Result>(fn: () => Promise<R>, after?: (r: R) => void) =>
    startTransition(async () => {
      let r: R | null = null;
      try {
        r = await fn();
      } catch {
        r = null;
      }
      if (!r || !r.ok) {
        setOpt(null);
        toast((r && !r.ok && t.errors[r.error as keyof T["errors"]]) || t.errors.generic);
      } else after?.(r);
    });

  // ---------- celebrations ----------
  const confetti = () => {
    const box = confettiRef.current;
    if (!box || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const colors = ["var(--accent-green)", "var(--accent-blue)", "var(--accent-orange)", "var(--accent-pink)", "var(--accent-purple)", "var(--accent-cyan)"];
    for (let i = 0; i < 60; i++) {
      const e = document.createElement("i");
      const w = 6 + Math.random() * 6;
      e.className = "tk-confetti";
      e.style.cssText = `left:${Math.random() * 100}vw;width:${w}px;height:${w * 1.5}px;background:${colors[i % colors.length]};--dx:${(Math.random() - 0.5) * 240}px;--r:${(Math.random() - 0.5) * 1080}deg;--t:${1.6 + Math.random() * 1.4}s;animation-delay:${Math.random() * 0.3}s`;
      box.appendChild(e);
      setTimeout(() => e.remove(), 3400);
    }
  };
  const floatPoints = (x: number, y: number, text: string) => {
    const box = confettiRef.current;
    if (!box || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const e = document.createElement("div");
    e.className = "tk-float tabular";
    e.textContent = text;
    e.style.left = `${x}px`;
    e.style.top = `${y}px`;
    box.appendChild(e);
    setTimeout(() => e.remove(), 1000);
  };
  const celebrate = (before: TaskItem[], after: TaskItem[], at?: { x: number; y: number }) => {
    const b = summarize(before);
    const a = summarize(after);
    const gain = Math.round((a.earned - b.earned) * 10) / 10;
    if (gain <= 0) return;
    catRef.current?.feed(gain);
    floatPoints(at?.x ?? innerWidth / 2, at?.y ?? innerHeight / 2, `+${pts(gain)} P`);
    const storeDone = (l: TaskItem[], id: string) => l.filter((x) => x.storeId === id && x.src === "std").every((x) => x.status === "done");
    let big = "";
    for (const st of data.stores) if (!storeDone(before, st.id) && storeDone(after, st.id)) big = fill(t.toastStore, { s: st.label });
    if (b.earned < data.settings.target && a.earned >= data.settings.target) big = fill(t.toastTarget, { target: data.settings.target });
    if (a.done === a.n && b.done < b.n) big = t.toastAll;
    if (big) {
      toast(big);
      confetti();
    } else if (Math.random() < 0.18) toast(t.toastPraise[Math.floor(Math.random() * t.toastPraise.length)]);
  };

  // ---------- task actions ----------
  const withMarks = (keys: string[], status: TaskStatus, reason: string | null) => (b: Bundle): Bundle => {
    const set = new Set(keys);
    const rest = b.marks.filter((m) => !set.has(m.key));
    const add: Mark[] = keys.map((key) => ({
      personId: b.personId,
      key,
      day,
      status,
      doneAt: status === "done" ? new Date().toISOString() : null,
      lateReason: status === "done" ? reason : null,
      lateLabel: null,
      naReason: status === "na" ? reason : null,
    }));
    return { ...b, marks: [...rest, ...add] };
  };
  const applyStatus = (items: TaskItem[], status: TaskStatus, reason: string | null, at?: { x: number; y: number }) => {
    const keys = items.map((i) => i.key);
    const next = withMarks(keys, status, reason)(data);
    if (status === "done") {
      const after = buildDay({ day, today, now, settings: data.settings, templates: data.templates, state: { ...state, marks: next.marks } });
      celebrate(list, after, at);
    }
    setOpt({ base: bundle, data: next });
    run(() => setStatus({ day, keys, status, lateReason: status === "done" ? (reason ?? undefined) : undefined, naReason: status === "na" ? (reason ?? undefined) : undefined }));
  };
  const blocked = () => {
    if (checked) toast(t.lockedToast);
    return locked;
  };
  const onTick = (keys: string[], at?: { x: number; y: number }) => {
    if (blocked()) return;
    const items = keys.map((k) => list.find((x) => x.key === k)).filter((x): x is TaskItem => !!x);
    if (!items.length) return;
    if (items.every((i) => i.status === "done")) return applyStatus(items, "todo", null);
    const todo = items.filter((i) => i.status !== "done");
    applyStatus(todo, "done", null, at);
  };
  const onStatus = (keys: string[], status: TaskStatus) => {
    if (blocked()) return;
    const items = keys.map((k) => list.find((x) => x.key === k)).filter((x): x is TaskItem => !!x);
    if (status === "done") {
      const todo = items.filter((i) => i.status !== "done");
      return applyStatus(todo, "done", null);
    }
    if (status === "na") return setDlg({ kind: "na", items });
    applyStatus(items, status, null);
  };
  const onTime = (items: { adhocId: number; start: number | null }[]) => {
    if (blocked() || !items.length) return;
    patch((b) => ({
      ...b,
      adhoc: b.adhoc.map((a) => {
        const it = items.find((x) => x.adhocId === a.id);
        if (!it) return a;
        const dur = a.start !== null && a.end !== null ? a.end - a.start : null;
        return { ...a, start: it.start, end: it.start === null ? null : dur !== null ? it.start + dur : null };
      }),
    }));
    run(() => setTimes({ day, items }));
  };
  const onDelete = (item: TaskItem, scope: "day" | "series") => {
    if (blocked() || item.adhocId === null) return;
    patch((b) => ({
      ...b,
      adhoc: b.adhoc.map((a) => (a.id !== item.adhocId ? a : scope === "day" && a.repeat !== "none" ? { ...a, skipDays: [...a.skipDays, day] } : { ...a, archivedAt: new Date().toISOString() })),
    }));
    run(() => deleteTask({ day, adhocId: item.adhocId!, scope }));
  };
  const autofill = () => {
    const fits = autoFit(list, day === today ? now : 0);
    onTime(fits.map((f) => ({ adhocId: f.adhocId, start: f.start })));
  };

  // ---------- day actions ----------
  const sched = list.filter((x) => x.start !== null);
  const planIssues = {
    gaps: gaps(list, day === today ? now : 0),
    waiting: list.filter((x) => x.start === null).length,
    overload: s.load > 1 ? s.load : null,
    after: sched.filter((x) => x.start! >= DAY_END && x.templateId !== "d_ads3").length,
  };
  const freeMinutes = planIssues.gaps.reduce((a, [x, y]) => a + y - x, 0);
  const lockPlan = () => {
    patch((b) => ({ ...b, days: [...b.days.filter((x) => x.day !== day), { personId: b.personId, day, plannedAt: new Date().toISOString(), checkedOutAt: null, leftCount: null, moved: [] }] }));
    run(() => planDay({ day, on: true }), () => toast(t.toastPlan));
    setDlg(null);
  };
  const onPlan = () => {
    if (blocked()) return;
    if (planIssues.waiting || planIssues.overload || planIssues.after || freeMinutes >= 30) setDlg({ kind: "plan" });
    else lockPlan();
  };
  const onUnplan = () => {
    if (blocked()) return;
    patch((b) => ({ ...b, days: b.days.map((x) => (x.day === day ? { ...x, plannedAt: null } : x)) }));
    run(() => planDay({ day, on: false }), () => toast(t.toastUnplan));
  };
  const left = list.filter((x) => x.status !== "done");
  const doCheckout = () => {
    setDlg(null);
    const clean = left.length === 0;
    run(() => checkOut({ day }), () => {
      toast(clean ? t.toastCheckoutClean : t.toastCheckout);
      if (clean) confetti();
    });
  };
  const onCheckout = () => {
    if (blocked()) return;
    if (left.length) setDlg({ kind: "checkout" });
    else doCheckout();
  };
  const onReopen = () => {
    if (data.readOnly) return;
    run(() => reopenDay({ day }), () => toast(t.toastReopen));
  };
  const onMove = (item: TaskItem) => {
    if (blocked() || item.adhocId === null) return;
    setDlg({ kind: "move", item });
  };

  // ---------- header ----------
  const hour = Math.floor(now / 60);
  const greet = hour < 11 ? t.greeting.morning : hour < 14 ? t.greeting.noon : hour < 18 ? t.greeting.afternoon : t.greeting.evening;
  const ratio = s.earned / data.settings.target;
  const tagline =
    day < today ? t.tagline.past : day > today ? t.tagline.future : ratio >= 1 ? t.tagline.reached : ratio >= 0.6 ? t.tagline.near : ratio >= 0.25 ? t.tagline.going : t.tagline.start;
  const dayTag = isHoliday(day) ? t.holidayTag : isDoubleDay(day) ? (weekday(day) % 6 === 0 ? t.doubleDayWeekend : t.doubleDay) : !isWorkday(day) ? t.weekend : null;
  const firstName = data.personName.split(" ").pop();

  const streak = useMemo(() => {
    let n = 0;
    let d = addDays(today, -1);
    for (let i = 0; i < 40; i++) {
      while (!isWorkday(d)) d = addDays(d, -1);
      if (d < `${day.slice(0, 7)}-01` && d < addDays(today, -31)) break;
      const l = buildDay({ day: d, today, now, settings: data.settings, templates: data.templates, state });
      const has = data.marks.some((m) => m.day === d);
      if (has && summarize(l).earned / data.settings.target >= 0.9) {
        n++;
        d = addDays(d, -1);
      } else break;
    }
    return n;
  }, [today, now, day, data.settings, data.templates, data.marks, state]);

  const notices = (
    <div className="mb-4 grid gap-2 empty:hidden">
      {data.setupNeeded && <Notice tone="warning">{t.setupNotice}</Notice>}
      {data.demo && <Notice>{t.demoNotice}</Notice>}
      {!data.setupNeeded && !data.catalogLoaded && !data.demo && <Notice>{t.catalogNotice}</Notice>}
      {data.readOnly && <Notice>{fill(t.readOnly, { name: data.personName })}</Notice>}
    </div>
  );

  return (
    <div className="accent-green">
      {notices}

      <div className="enter mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-[-0.4px] text-ink md:text-2xl">
            {greet}, {firstName}
            {streak >= 2 && data.view === "me" && (
              <span className="tk-streak ml-2 align-[3px]" title={t.streakHint}>
                {fill(t.streak, { n: streak })}
              </span>
            )}
          </h2>
          {data.view === "me" && <p className="mt-1 text-sm font-medium text-ink">{tagline}</p>}
          <p className="mt-0.5 text-[13px] text-body">
            {t.weekdays[weekday(day)]}, {dmy(day)}
            {dayTag && <> · {dayTag}</>}
            {data.view === "me" && <> · {fill(t.summaryLine, { done: s.done, n: s.n, earned: pts(s.earned), target: data.settings.target })}</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(data.leader || data.teamAllowed) && (
            <div className="flex rounded-full border border-hairline-strong p-0.5" role="tablist">
              {(["me", "team"] as const).map((v) => (
                <button
                  key={v}
                  role="tab"
                  aria-selected={data.view === v}
                  onClick={() => go({ v, p: null })}
                  className={cx("h-8 rounded-full px-3 text-[13px] font-semibold", data.view === v ? "bg-primary text-on-primary" : "text-body hover:text-ink")}
                >
                  {v === "me" ? t.tabMe : t.tabTeam}
                </button>
              ))}
            </div>
          )}
          {data.leader && data.view === "me" && data.viewable.length > 1 && (
            <label className="flex items-center gap-2 text-[13px] text-body">
              <span className="sr-only sm:not-sr-only">{t.viewing}</span>
              <select
                className="h-9 max-w-48 rounded-full border border-hairline-strong bg-canvas px-3 text-[13px] text-ink"
                value={data.personId}
                onChange={(e) => go({ p: e.target.value === data.meId ? null : e.target.value })}
              >
                {data.viewable.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <DateNav day={day} today={today} t={t} onGo={(d) => go({ d })} />
          <a href="/tasks/report" className={cx("inline-flex", btn("secondary", "sm"))}>
            {t.reportLink}
          </a>
          <a href="/tasks/extension" className={cx("hidden lg:inline-flex", btn("secondary", "sm"))}>
            {t.extLink}
          </a>
        </div>
      </div>

      {data.view !== "team" && data.calStatus && <CalendarBar status={data.calStatus} result={data.larkResult} t={t} />}

      {data.view === "team" && data.team ? (
        <TeamView
          t={t}
          day={day}
          today={today}
          team={data.team}
          limited={!data.leader}
          assigned={data.assigned ?? []}
          lateQueue={data.lateQueue ?? []}
          onReview={(personId, key, kind) => run(() => reviewLate({ personId, key, kind }))}
          settings={data.settings}
          onOpen={(id) => go({ v: "me", p: id === data.meId ? null : id })}
          onRecall={(id) => run(() => recallTask({ adhocId: id }))}
          onNew={() => setDlg({ kind: "new" })}
        />
      ) : (
        <>
          <PerfPanel
            t={t}
            title={data.readOnly ? fill(t.dashOf, { name: data.personName }) : t.dash}
            list={list}
            summary={s}
            day={day}
            today={today}
            now={now}
            settings={data.settings}
            templates={data.templates}
            state={state}
          />
          {!data.readOnly && !locked && (
            <form
              className="enter mb-3 flex items-center gap-2 rounded-full border border-hairline-strong bg-canvas p-1.5 pl-4 shadow-[0_1px_0_var(--hairline)] focus-within:border-ink/40"
              onSubmit={(e) => {
                e.preventDefault();
                const v = String(new FormData(e.currentTarget).get("q") ?? "").trim();
                setDlg({ kind: "new", name: v });
                e.currentTarget.reset();
              }}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="shrink-0 text-body">
                <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              <input name="q" aria-label={t.newTask} placeholder={t.quickPh} title={t.quickHint} maxLength={300} className="h-9 min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted" />
              <button className={cx("inline-flex shrink-0", btn("primary", "sm"))}>{t.newTask}</button>
            </form>
          )}
          <DayFlow
            t={t}
            list={list}
            stores={allMyStores}
            summary={s}
            settings={data.settings}
            day={day}
            today={today}
            now={now}
            planned={planned}
            checked={checked}
            leftCount={ds?.leftCount ?? null}
            moved={movedCount}
            readOnly={data.readOnly}
            onPlan={onPlan}
            onUnplan={onUnplan}
            onCheckout={onCheckout}
            onReopen={onReopen}
            onTick={onTick}
          />

          <div className="mb-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
            <DayCalendar
              t={t}
              list={list}
              mode={cal}
              setMode={setCal}
              stores={data.stores}
              summary={s}
              day={day}
              today={today}
              now={now}
              locked={locked}
              weekData={{ settings: data.settings, templates: data.templates, state }}
              onTick={onTick}
              onTime={onTime}
              onAutofit={autofill}
              onPickDay={(d) => go({ d })}
            />
            <div className="grid content-start gap-4">
              <section className="enter rounded-2xl border border-hairline-strong bg-canvas p-4 md:p-5">
                <h3 className="mb-3 text-base font-semibold text-ink">{t.progress}</h3>
                <PixelCat ref={catRef} t={t} done={s.done} n={s.n} />
                <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[13px] text-body">
                  <span>
                    {t.earned} <b className="tabular text-ink">{pts(s.earned)}/{data.settings.target} P</b>
                  </span>
                  <span>
                    {t.planned} <b className="tabular text-ink">{pts(s.plan)} P</b>
                  </span>
                </div>
                <p className={cx("mt-1 text-center text-[13px] font-medium", s.plan > data.settings.warn ? "text-error" : s.plan < data.settings.target ? "text-warning" : "text-success")}>
                  {s.plan > data.settings.warn
                    ? fill(t.planOver, { warn: data.settings.warn })
                    : s.plan < data.settings.target
                      ? fill(t.planShort, { n: pts(data.settings.target - s.plan), target: data.settings.target })
                      : fill(t.planOk, { target: data.settings.target })}
                </p>
              </section>
              <MonthHeat t={t} day={day} today={today} now={now} settings={data.settings} templates={data.templates} state={state} onPick={(d) => go({ d })} />
            </div>
          </div>

          <TaskList
            t={t}
            list={list}
            stores={data.stores}
            names={data.names}
            day={day}
            today={today}
            now={now}
            locked={locked}
            checked={checked}
            readOnly={data.readOnly}
            onTick={onTick}
            onStatus={onStatus}
            onTime={onTime}
            onMove={onMove}
            onDelegate={(item) => setDlg({ kind: "delegate", item })}
            canDelegate={(item) => !data.readOnly && item.src === "std" && !item.delegatedFrom && (data.supports[item.storeId ?? ""]?.length ?? 0) > 0}
            onDelete={onDelete}
            onReopen={onReopen}
            onNew={() => setDlg({ kind: "new" })}
            onPaste={() => setDlg({ kind: "paste" })}
          />
          {handed.length > 0 && (
            <section className="enter mt-4 rounded-2xl border border-hairline-strong bg-canvas p-4 md:p-5">
              <h3 className="mb-2 text-[15px] font-semibold text-ink">
                {t.handedTitle} <span className="tabular text-body">({handed.length})</span>
              </h3>
              <ul className="grid gap-1.5">
                {handed.map((x) => (
                  <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-panel px-3 py-2 text-[13px]">
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">{data.templates.find((tp) => tp.id === x.templateId)?.name ?? x.templateId}</span>
                    <span className="text-body">{data.stores.find((s) => s.id === x.storeId)?.label ?? ""}</span>
                    <span className="text-body">
                      → <b className="text-ink">{data.names[x.toPerson] ?? ""}</b> · {x.validTo === null ? t.handedOngoing : t.handedToday}
                    </span>
                    {!data.readOnly && !locked && (
                      <button className={cx("inline-flex", btn("secondary", "sm"))} onClick={() => run(() => revokeDelegation({ id: x.id, day }), () => toast(t.toastTakenBack))}>
                        {t.takeBack}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {/* Mobile action bar */}
      {!data.readOnly && (
        <div className="tk-mbar">
          <button className={cx("flex flex-1", btn("secondary"))} onClick={() => setDlg({ kind: "new" })}>
            {t.newTask}
          </button>
          {data.view === "me" &&
            (!planned ? (
              <button className={cx("flex flex-1", btn("primary"))} onClick={onPlan}>
                {t.doPlan}
              </button>
            ) : !checked ? (
              <button className={cx("flex flex-1", btn("primary"))} onClick={onCheckout}>
                {t.doCheckout}
              </button>
            ) : (
              <button className={cx("flex flex-1", btn("primary"))} onClick={onReopen}>
                {t.reopen}
              </button>
            ))}
        </div>
      )}

      {dlg?.kind === "na" && (
        <NaDialog
          t={t}
          items={dlg.items}
          onClose={() => setDlg(null)}
          onSubmit={(reason) => {
            setDlg(null);
            applyStatus(dlg.items, "na", reason);
          }}
        />
      )}
      {dlg?.kind === "delegate" && (
        <DelegateDialog
          t={t}
          item={dlg.item}
          storeLabel={allMyStores.find((s) => s.id === dlg.item.storeId)?.label ?? ""}
          supports={data.supports[dlg.item.storeId ?? ""] ?? []}
          onClose={() => setDlg(null)}
          onSubmit={(v) => {
            const it = dlg.item;
            setDlg(null);
            run(
              () => delegateTask({ day, storeId: it.storeId!, templateId: it.templateId!, toPerson: v.toPerson, ongoing: v.ongoing, note: v.note }),
              () => toast(fill(t.toastDelegated, { name: data.names[v.toPerson] ?? (data.supports[it.storeId ?? ""] ?? []).find((u) => u.id === v.toPerson)?.name ?? "" })),
            );
          }}
        />
      )}
      {dlg?.kind === "plan" && (
        <PlanDialog
          t={t}
          day={day}
          issues={{ ...planIssues, freeMinutes }}
          onClose={() => setDlg(null)}
          onAutofit={() => {
            autofill();
            setDlg(null);
          }}
          onConfirm={lockPlan}
        />
      )}
      {dlg?.kind === "checkout" && (
        <CheckoutDialog
          t={t}
          left={left.length}
          movable={left.filter((x) => x.adhocId !== null).length}
          fixed={left.filter((x) => x.src === "std").length}
          to={dmy(nextWorkday(day))}
          onClose={() => setDlg(null)}
          onConfirm={doCheckout}
        />
      )}
      {dlg?.kind === "move" && (
        <MoveDialog
          t={t}
          item={dlg.item}
          day={day}
          onClose={() => setDlg(null)}
          onSubmit={(toDay, reason, note) => {
            setDlg(null);
            run(() => moveTask({ day, adhocId: dlg.item.adhocId!, toDay, reason, note }));
          }}
        />
      )}
      {dlg?.kind === "new" && (
        <NewTaskDialog
          t={t}
          meId={data.meId}
          leader={data.leader}
          day={day > today ? day : today}
          people={data.people}
          stores={data.allStores}
          suggestions={data.suggestions}
          levels={data.settings.levels}
          levelMinutes={(c) => levelMinutes(data.settings, c)}
          initialName={dlg.name}
          onClose={() => setDlg(null)}
          onSubmit={(task: NewTask) => {
            setDlg(null);
            const others = task.assignees.filter((id) => id !== data.meId);
            run(
              () => createTasks([task]),
              (r) => {
                const n = r.ok && "count" in r && r.count ? r.count : task.assignees.length;
                const who = others.length === 1 ? (data.people.find((x) => x.id === others[0])?.name ?? "") : fill(t.peopleCount, { n: others.length });
                toast(others.length ? fill(t.toastAssigned, { n, who }) : fill(t.toastCreated, { n }));
              },
            );
          }}
        />
      )}
      {dlg?.kind === "paste" && (
        <PasteDialog
          t={t}
          meId={data.meId}
          day={day}
          stores={data.stores}
          onClose={() => setDlg(null)}
          onSubmit={(tasks: NewTask[]) => {
            setDlg(null);
            run(
              () => createTasks(tasks),
              (r) => toast(fill(t.toastCreated, { n: r.ok && "count" in r && r.count ? r.count : tasks.length })),
            );
          }}
        />
      )}

      <div ref={confettiRef} aria-hidden className="pointer-events-none fixed inset-0 z-[60] overflow-hidden" />
      {toastMsg && (
        <div key={toastMsg.id} role="status" className="tk-toast">
          {toastMsg.text}
        </div>
      )}
    </div>
  );
}

function DateNav({ day, today, t, onGo }: { day: string; today: string; t: T; onGo: (d: string) => void }) {
  const quick = [
    { d: addDays(today, -1), label: t.yesterday },
    { d: today, label: t.today },
    { d: addDays(today, 1), label: t.tomorrow },
  ];
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button className={cx("inline-flex", btn("secondary", "icon"))} aria-label={t.prevDay} onClick={() => onGo(addDays(day, -1))}>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
          <path d="M8.5 3 L4.5 7 L8.5 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <label className="relative">
        <span className="sr-only">{t.pickDate}</span>
        <input
          type="date"
          value={day}
          onChange={(e) => e.target.value && onGo(e.target.value)}
          // Click anywhere on the field (not only the small icon) to open the calendar.
          onClick={(e) => {
            try {
              e.currentTarget.showPicker?.();
            } catch {
              // showPicker is not allowed in some frames; the native icon still works.
            }
          }}
          className="tabular h-9 cursor-pointer rounded-full border border-hairline-strong bg-canvas px-3 text-[13px] font-semibold text-ink hover:border-ink/30"
        />
      </label>
      <button className={cx("inline-flex", btn("secondary", "icon"))} aria-label={t.nextDay} onClick={() => onGo(addDays(day, 1))}>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden style={{ transform: "rotate(180deg)" }}>
          <path d="M8.5 3 L4.5 7 L8.5 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {quick.map((q) => (
        <button
          key={q.label}
          aria-pressed={q.d === day}
          className={cx("inline-flex", btn(q.d === day ? "primary" : "secondary", "sm"))}
          onClick={() => q.d !== day && onGo(q.d)}
        >
          {q.label}
        </button>
      ))}
    </div>
  );
}

