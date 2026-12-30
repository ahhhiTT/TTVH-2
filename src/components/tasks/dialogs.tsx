"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import type { NewTask } from "@/lib/tasks/actions";
import { AD_HOC_GROUPS, ALL_STORES, DAY_END, DAY_START, dueOf, END_OF_DAY, GROUP_LEARNING, GROUP_MEETING } from "@/lib/tasks/catalog";
import { levelFromMinutes } from "@/lib/tasks/engine";
import { dmy, hm, hmDue, isWorkday, lateLabel, nextWorkday } from "@/lib/tasks/time";
import type { Level, LevelCode, StoreRef, Suggestion, TaskItem } from "@/lib/tasks/types";
import { buttonPrimary, buttonSecondary, cx } from "../ui";
import { fill, LateMark, LEVEL_LABEL, pts, type T } from "./parts";

const field = "h-10 w-full rounded-xl border border-hairline-strong bg-canvas px-3 text-sm text-ink";
const label = "grid gap-1.5 text-[13px] font-medium text-ink";
const TIMES = Array.from({ length: (DAY_END - DAY_START) / 15 + 1 }, (_, i) => DAY_START + i * 15);

function Modal({ title, sub, onClose, children, footer, wide }: { title: string; sub?: ReactNode; onClose: () => void; children?: ReactNode; footer: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cx("m-auto w-[calc(100%-32px)] rounded-2xl border border-hairline-strong bg-canvas p-0 text-ink shadow-[0_24px_64px_var(--shadow-hover)] backdrop:bg-black/40", wide ? "max-w-3xl" : "max-w-lg")}
    >
      <div className="max-h-[85vh] overflow-y-auto p-5 md:p-6">
        <h2 className="text-lg font-semibold tracking-[-0.3px]">{title}</h2>
        {sub && <div className="mt-1 text-[13px] text-body">{sub}</div>}
        <div className="mt-4">{children}</div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">{footer}</div>
      </div>
    </dialog>
  );
}

const Err = ({ show, t }: { show: boolean; t: T }) => (show ? <span className="text-xs font-medium text-error" role="alert">{t.required}</span> : null);
const Req = () => <span className="text-error">*</span>;

export function LateDialog({ t, items, day, today, now, onClose, onSubmit }: { t: T; items: TaskItem[]; day: string; today: string; now: number; onClose: () => void; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  const [err, setErr] = useState(false);
  const late = items.filter((i) => i.late);
  const end = Math.min(...late.map((i) => i.due ?? 0));
  const by = day < today ? fill(t.lateFrom, { d: dmy(day) }) : lateLabel(Math.max(1, now - end));
  const submit = () => (reason.trim().length < 5 ? setErr(true) : onSubmit(reason.trim()));
  return (
    <Modal
      title={t.lateTitle}
      onClose={onClose}
      sub={
        <>
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
            <span className="text-error"><LateMark /></span>
            {items[0].name}
            {items.length > 1 && ` (${items.length})`}
          </span>
          <br />
          {fill(t.lateText, { end: hmDue(end), t: by })}
        </>
      }
      footer={
        <>
          <button className={buttonSecondary} onClick={onClose}>{t.cancel}</button>
          <button className={buttonPrimary} onClick={submit}>{t.lateSubmit}</button>
        </>
      }
    >
      <label className={label}>
        <span>{t.lateReason} <Req /></span>
        <textarea
          rows={3}
          value={reason}
          onChange={(e) => { setReason(e.target.value); setErr(false); }}
          aria-invalid={err}
          className={cx(field, "h-auto py-2", err && "border-error")}
        />
        {err && <span className="text-xs font-medium text-error" role="alert">{t.lateMin}</span>}
      </label>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {t.lateQuick.map((q) => (
          <button key={q} type="button" className="rounded-full border border-hairline-strong px-2.5 py-1 text-xs text-ink hover:bg-canvas-soft" onClick={() => { setReason((r) => (r.trim() ? `${r.trim()}; ${q}` : q)); setErr(false); }}>
            {q}
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function PlanDialog({ t, day, issues, onClose, onAutofit, onConfirm }: { t: T; day: string; issues: { gaps: [number, number][]; waiting: number; overload: number | null; after: number; freeMinutes: number }; onClose: () => void; onAutofit: () => void; onConfirm: () => void }) {
  const items: ReactNode[] = [];
  if (issues.freeMinutes >= 30) items.push(fill(t.planGaps, { n: issues.gaps.length, list: issues.gaps.map(([a, b]) => `${hm(a)}–${hm(b)}`).join(", ") }));
  if (issues.waiting) items.push(fill(t.planWaiting, { n: issues.waiting }));
  if (issues.overload) items.push(fill(t.planOverload, { pct: `${Math.round(issues.overload * 100)}%` }));
  if (issues.after) items.push(fill(t.planAfter, { n: issues.after }));
  return (
    <Modal
      title={t.planTitle}
      sub={fill(t.planIntro, { date: dmy(day) })}
      onClose={onClose}
      footer={
        <>
          <button className={buttonSecondary} onClick={onClose}>{t.planBack}</button>
          {issues.waiting > 0 && <button className={buttonSecondary} onClick={onAutofit}>{t.planAutofit}</button>}
          <button className={buttonPrimary} onClick={onConfirm}>{t.planConfirm}</button>
        </>
      }
    >
      <ul className="grid gap-2">
        {items.map((x, i) => (
          <li key={i} className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2 text-[13px] text-ink">
            <span className="mt-0.5 text-warning"><LateMark /></span>
            {x}
          </li>
        ))}
      </ul>
    </Modal>
  );
}

export function CheckoutDialog({ t, left, movable, fixed, to, onClose, onConfirm }: { t: T; left: number; movable: number; fixed: number; to: string; onClose: () => void; onConfirm: () => void }) {
  return (
    <Modal
      title={fill(t.coTitle, { n: left })}
      sub={t.coSure}
      onClose={onClose}
      footer={
        <>
          <button className={buttonSecondary} onClick={onClose}>{t.coBack}</button>
          <button className={buttonPrimary} onClick={onConfirm}>{t.coConfirm}</button>
        </>
      }
    >
      <ul className="grid gap-1.5 text-[13px] text-body">
        {movable > 0 && <li>{fill(t.coMove, { n: movable, d: to })}</li>}
        {fixed > 0 && <li>{fill(t.coStay, { n: fixed })}</li>}
      </ul>
    </Modal>
  );
}

export function MoveDialog({ t, item, day, onClose, onSubmit }: { t: T; item: TaskItem; day: string; onClose: () => void; onSubmit: (toDay: string, reason: string, note: string) => void }) {
  const [to, setTo] = useState(nextWorkday(day));
  const [reason, setReason] = useState(t.moveReasons[0]);
  const [note, setNote] = useState("");
  const [err, setErr] = useState(false);
  const weekend = !!to && !isWorkday(to);
  const submit = () => (note.trim().length < 5 || !to || to === day || weekend ? setErr(true) : onSubmit(to, reason, note.trim()));
  return (
    <Modal
      title={t.moveTitle}
      sub={item.name}
      onClose={onClose}
      footer={
        <>
          <button className={buttonSecondary} onClick={onClose}>{t.cancel}</button>
          <button className={buttonPrimary} onClick={submit}>{t.moveSubmit}</button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          <span>{t.moveTo} <Req /></span>
          <input type="date" value={to} min={day} onChange={(e) => setTo(e.target.value)} className={cx(field, (err && (!to || to === day)) || weekend ? "border-error" : "")} />
          {weekend && <span className="text-xs font-medium text-error">{t.moveWeekend}</span>}
        </label>
        <label className={label}>
          <span>{t.moveReason}</span>
          <select value={reason} onChange={(e) => setReason(e.target.value)} className={field}>
            {t.moveReasons.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        <label className={cx(label, "sm:col-span-2")}>
          <span>{t.moveNote} <Req /></span>
          <textarea rows={2} value={note} placeholder={t.moveNotePh} onChange={(e) => { setNote(e.target.value); setErr(false); }} className={cx(field, "h-auto py-2", err && note.trim().length < 5 && "border-error")} />
          <Err show={err && note.trim().length < 5} t={t} />
        </label>
      </div>
    </Modal>
  );
}

export function NewTaskDialog(p: {
  t: T;
  meId: string;
  leader: boolean;
  day: string;
  people: { id: string; name: string }[];
  stores: { id: string; label: string }[];
  suggestions: Suggestion[];
  levels: Level[];
  levelMinutes: (c: LevelCode) => number;
  onClose: () => void;
  onSubmit: (task: NewTask) => void;
}) {
  const { t } = p;
  const [name, setName] = useState("");
  const [storeId, setStoreId] = useState("");
  const [goal, setGoal] = useState("");
  const [group, setGroup] = useState(AD_HOC_GROUPS[0]);
  const [level, setLevel] = useState<LevelCode | "auto" | "LARK">("C2");
  const [applyH, setApplyH] = useState(false);
  const [assignees, setAssignees] = useState<string[]>(p.leader ? [] : [p.meId]);
  const [day, setDay] = useState(p.day);
  // No time slot: the task waits in "Chưa xếp giờ". Leaders giving work default to that.
  const [later, setLater] = useState(p.leader);
  const [guide, setGuide] = useState(false);
  const [start, setStart] = useState(Math.min(990, Math.max(DAY_START, 540)));
  const [end, setEnd] = useState(Math.min(990, Math.max(DAY_START, 540)) + 30);
  const [repeat, setRepeat] = useState<NewTask["repeat"]>("none");
  const [err, setErr] = useState<Record<string, boolean>>({});
  const self = assignees.length === 1 && assignees[0] === p.meId;
  const meeting = group === GROUP_MEETING || group === GROUP_LEARNING;
  const effLevel = meeting ? "LARK" : level === "auto" && later ? "C2" : level;
  const others = p.people.filter((x) => x.id !== p.meId).map((x) => x.id);

  const pickSuggestion = (i: string) => {
    const s = p.suggestions[Number(i)];
    if (!s) return;
    setName(s.name);
    setGroup(AD_HOC_GROUPS.includes(s.group) ? s.group : AD_HOC_GROUPS[0]);
    setLevel(s.level);
    setApplyH(s.applyH);
  };
  const toggle = (id: string) => setAssignees((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  const submit = () => {
    const e: Record<string, boolean> = { name: !name.trim(), assign: !assignees.length, day: !day, time: !later && (level === "auto" || meeting) && end <= start };
    setErr(e);
    if (Object.values(e).some(Boolean)) return;
    p.onSubmit({
      name: name.trim(),
      storeId: storeId || null,
      group,
      level: effLevel,
      applyH,
      day,
      start: later ? null : start,
      // A fixed level gives the length; "auto" and meetings use the chosen end time.
      end: !later && (effLevel === "auto" || effLevel === "LARK") ? end : null,
      repeat,
      assignees,
      goal: goal.trim(),
      source: "self",
    });
  };

  return (
    <Modal
      wide
      title={t.newTitle}
      sub={t.newSub}
      onClose={p.onClose}
      footer={
        <>
          <button className={buttonSecondary} onClick={p.onClose}>{t.cancel}</button>
          <button className={buttonPrimary} onClick={submit}>{t.create}</button>
        </>
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid content-start gap-3">
          <label className={label}>
            <span>{t.suggestion}</span>
            <select className={field} defaultValue="" onChange={(e) => pickSuggestion(e.target.value)}>
              <option value="">{t.suggestionNone}</option>
              {p.suggestions.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}
            </select>
          </label>
          <label className={label}>
            <span>{t.name} <Req /></span>
            <input className={cx(field, err.name && "border-error")} value={name} aria-invalid={!!err.name} onChange={(e) => { setName(e.target.value); setErr((x) => ({ ...x, name: false })); }} />
            <Err show={!!err.name} t={t} />
          </label>
          <label className={label}>
            <span>{t.store}</span>
            <select className={field} value={storeId} onChange={(e) => setStoreId(e.target.value)}>
              <option value="">{t.storeNone}</option>
              <option value={ALL_STORES}>{t.storeAll}</option>
              {p.stores.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            {storeId === ALL_STORES && <span className="text-xs font-normal text-body">{t.storeAllNote}</span>}
          </label>
          <label className={label}>
            <span>{t.goal}</span>
            <input className={field} value={goal} onChange={(e) => setGoal(e.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className={label}>
              <span>{t.group}</span>
              <select className={field} value={group} onChange={(e) => setGroup(e.target.value)}>
                {AD_HOC_GROUPS.map((g) => <option key={g}>{g}</option>)}
              </select>
            </label>
            <label className={label}>
              <span>{t.level}</span>
              {meeting ? (
                <span className="flex h-10 items-center text-xs text-body">{t.levelLark}</span>
              ) : (
                <select className={field} value={level === "LARK" ? "C2" : level} onChange={(e) => setLevel(e.target.value as LevelCode | "auto")}>
                  {!later && <option value="auto">{t.levelAuto}</option>}
                  {p.levels.map((l) => <option key={l.code} value={l.code}>{LEVEL_LABEL[l.code]} · {pts(l.points)} P</option>)}
                </select>
              )}
            </label>
          </div>
          <div className="rounded-xl bg-panel px-3 py-2 text-xs text-body">
            <button type="button" className="flex w-full items-center justify-between font-semibold text-ink" aria-expanded={guide} onClick={() => setGuide(!guide)}>
              {t.levelGuide}
              <span aria-hidden>{guide ? "−" : "+"}</span>
            </button>
            {guide && (
              <ul className="tabular mt-1.5 grid gap-0.5">
                {p.levels.map((l) => (
                  <li key={l.code} className={cx(l.code === level && !meeting && "font-semibold text-ink")}>
                    {fill(t.levelRow, { label: LEVEL_LABEL[l.code], m: l.minutes, p: pts(l.points) })}
                  </li>
                ))}
                <li className={cx(meeting && "font-semibold text-ink")}>{t.levelGuideLark}</li>
              </ul>
            )}
          </div>
          <label className="flex items-center gap-2 text-[13px] text-ink">
            <input type="checkbox" checked={applyH} onChange={(e) => setApplyH(e.target.checked)} className="size-4" />
            {t.applyH}
          </label>
        </div>

        <div className="grid content-start gap-3">
          <div className={label}>
            <span className="flex flex-wrap items-center gap-x-2">
              <span>{t.assignTo} <Req /></span>
              <span className="text-xs font-normal text-muted">· {fill(t.selected, { n: assignees.length })}</span>
              <span className="ml-auto flex gap-2 text-xs font-semibold">
                <button type="button" className="text-link hover:underline" onClick={() => setAssignees(p.people.map((x) => x.id))}>{t.assignAll}</button>
                {!p.leader && <button type="button" className="text-link hover:underline" onClick={() => setAssignees(others)}>{t.assignOthers}</button>}
                <button type="button" className="text-link hover:underline" onClick={() => setAssignees([])}>{t.assignNone}</button>
              </span>
            </span>
            <div className={cx("flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-xl p-1", err.assign && "outline outline-1 outline-error")}>
              {p.people.map((x) => (
                <button
                  type="button"
                  key={x.id}
                  aria-pressed={assignees.includes(x.id)}
                  onClick={() => { toggle(x.id); setErr((e) => ({ ...e, assign: false })); }}
                  className={cx("h-8 rounded-full border px-3 text-xs font-medium", assignees.includes(x.id) ? "border-primary bg-primary text-on-primary" : "border-hairline-strong text-ink")}
                >
                  {x.name}
                </button>
              ))}
            </div>
            <Err show={!!err.assign} t={t} />
          </div>
          <label className={label}>
            <span>{t.date} <Req /></span>
            <input type="date" className={cx(field, err.day && "border-error")} value={day} onChange={(e) => setDay(e.target.value)} />
            <Err show={!!err.day} t={t} />
          </label>
          <div className={label}>
            <span>{t.schedule}</span>
            <div className="flex flex-wrap gap-1.5">
              {[false, true].map((v) => (
                <button type="button" key={String(v)} aria-pressed={later === v} onClick={() => { setLater(v); if (v && level === "auto") setLevel("C2"); }} className={cx("h-8 rounded-full border px-3 text-xs font-semibold", later === v ? "border-primary bg-primary text-on-primary" : "border-hairline-strong text-ink")}>
                  {self ? (v ? t.scheduleLater : t.scheduleNow) : v ? t.scheduleAssignee : t.scheduleFixed}
                </button>
              ))}
            </div>
          </div>
          {later ? (
            <p className="rounded-xl bg-panel px-3 py-2 text-xs text-body">
              {self ? t.scheduleLaterNote : t.scheduleAssigneeNote}
              <span className="mt-1 block">{t.slaLater}</span>
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <label className={label}>
                <span>{t.start}</span>
                <select className={field} value={start} onChange={(e) => { const v = Number(e.target.value); setStart(v); if (end <= v) setEnd(Math.min(DAY_END, v + 30)); }}>
                  {TIMES.slice(0, -1).map((m) => <option key={m} value={m}>{hm(m)}</option>)}
                </select>
              </label>
              {level === "auto" || meeting ? (
                <label className={label}>
                  <span>{t.end}</span>
                  <select className={cx(field, err.time && "border-error")} value={end} onChange={(e) => setEnd(Number(e.target.value))}>
                    {TIMES.filter((m) => m > start).map((m) => <option key={m} value={m}>{hm(m)}</option>)}
                  </select>
                </label>
              ) : (
                <div className={label}>
                  <span>{t.end}</span>
                  <span className="tabular flex h-10 items-center text-sm text-body">{hm(start + p.levelMinutes(level as LevelCode))}</span>
                </div>
              )}
              {level === "auto" && !meeting && (
                <p className="col-span-2 text-xs text-body">
                  {t.levelAuto}: <b className="text-ink">{LEVEL_LABEL[levelFromMinutes(end - start)]}</b>
                </p>
              )}
              {!self && <p className="col-span-2 text-xs text-body">{t.scheduleFixedNote}</p>}
              {(() => {
                const fin = level === "auto" || meeting ? end : start + p.levelMinutes(level as LevelCode);
                return (
                  <p className="col-span-2 rounded-xl bg-panel px-3 py-2 text-xs text-body">
                    <b className="tabular text-sm text-ink">{fill(t.slaPlanned, { t: hmDue(dueOf(fin, start)) })}</b>
                    <span className="block">{dueOf(fin, start) >= END_OF_DAY ? t.slaAfterHours : fill(t.slaRule, { end: hm(fin) })}</span>
                  </p>
                );
              })()}
            </div>
          )}
          <label className={label}>
            <span>{t.repeat}</span>
            <select className={field} value={repeat} onChange={(e) => setRepeat(e.target.value as NewTask["repeat"])}>
              <option value="none">{t.repeatNone}</option>
              <option value="daily">{t.repeatDaily}</option>
              <option value="weekly">{t.repeatWeekly}</option>
            </select>
          </label>
          {!self && assignees.length > 0 && <p className="rounded-xl bg-panel px-3 py-2 text-xs text-body">{fill(t.assignNote, { n: assignees.length })}</p>}
        </div>
      </div>
    </Modal>
  );
}

// "14h-15h Họp brand @doji mai !gấp" style lines.
function parseLines(text: string, day: string, stores: StoreRef[]) {
  const H12 = (h: string) => (Number(h) < 7 ? Number(h) + 12 : Number(h));
  return text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((line) => {
      let s = line;
      let start: number | null = null;
      let end: number | null = null;
      let storeId: string | null = null;
      let d = day;
      const r = s.match(/(\d{1,2})h(\d{2})?\s*-\s*(\d{1,2})h(\d{2})?/);
      if (r) {
        start = H12(r[1]) * 60 + (Number(r[2]) || 0);
        end = H12(r[3]) * 60 + (Number(r[4]) || 0);
        s = s.replace(r[0], "");
      } else {
        const m = s.match(/(\d{1,2})h(\d{2})?/);
        if (m) {
          start = H12(m[1]) * 60 + (Number(m[2]) || 0);
          s = s.replace(m[0], "");
        }
      }
      if (/(^|\s)mai(\s|$)/i.test(s)) {
        d = nextWorkday(day);
        s = s.replace(/(^|\s)mai(\s|$)/i, " ");
      }
      const at = s.match(/@(\S+)/);
      if (at) {
        const k = at[1].toLowerCase();
        storeId = stores.find((x) => x.short.toLowerCase().startsWith(k) || x.label.toLowerCase().startsWith(k))?.id ?? null;
        s = s.replace(at[0], "");
      }
      s = s.replace(/!g[aấ]p/i, "").replace(/\s+/g, " ").trim();
      if (start !== null) start = Math.round(start / 15) * 15;
      if (end !== null) end = Math.round(end / 15) * 15;
      if (end !== null && start !== null && end <= start) end = null;
      const meeting = /^h[oọ]p/i.test(s);
      return { name: s || line, start, end, storeId, day: d, meeting };
    });
}

export function PasteDialog({ t, meId, day, stores, onClose, onSubmit }: { t: T; meId: string; day: string; stores: StoreRef[]; onClose: () => void; onSubmit: (tasks: NewTask[]) => void }) {
  const [text, setText] = useState("");
  const rows = parseLines(text, day, stores);
  const tasks: NewTask[] = rows.map((r) => ({
    name: r.name,
    storeId: r.storeId,
    group: r.meeting ? GROUP_MEETING : AD_HOC_GROUPS[0],
    level: r.meeting ? "LARK" : r.start !== null && r.end !== null ? levelFromMinutes(r.end - r.start) : "C2",
    applyH: false,
    day: r.day,
    start: r.start,
    end: r.meeting ? (r.end ?? (r.start !== null ? r.start + 30 : null)) : r.end,
    repeat: "none",
    assignees: [meId],
    goal: "",
    source: "paste",
  }));
  return (
    <Modal
      wide
      title={t.pasteTitle}
      sub={t.pasteHelp}
      onClose={onClose}
      footer={
        <>
          <button className={buttonSecondary} onClick={onClose}>{t.cancel}</button>
          <button className={buttonPrimary} disabled={!tasks.length} onClick={() => onSubmit(tasks.filter((x) => x.start === null || x.start < 1440))}>
            {fill(t.pasteCreate, { n: tasks.length })}
          </button>
        </>
      }
    >
      <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} className={cx(field, "h-auto py-2 font-mono text-[13px]")} placeholder={"14h-15h Họp brand @CM24\n9h30 Order design @DOJI\nBáo cáo đột xuất mai"} />
      {tasks.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-xs font-semibold text-muted">{t.pastePreview}</div>
          <ul className="grid gap-1 text-[13px]">
            {tasks.map((x, i) => (
              <li key={i} className="flex flex-wrap gap-x-2 rounded-lg bg-panel px-3 py-1.5">
                <b className="font-medium text-ink">{x.name}</b>
                <span className="tabular text-body">
                  {dmy(x.day)}
                  {x.start !== null && ` · ${hm(x.start)}${x.end !== null ? `–${hm(x.end)}` : ""}`} · {x.level === "LARK" ? t.meeting : LEVEL_LABEL[x.level as LevelCode]}
                  {x.storeId && ` · ${stores.find((s) => s.id === x.storeId)?.label}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}

// Không áp dụng: out of the plan, with a reason (Director 30/12/2026).
export function NaDialog({ t, items, onClose, onSubmit }: { t: T; items: TaskItem[]; onClose: () => void; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  const [err, setErr] = useState(false);
  const submit = () => (reason.trim().length < 5 ? setErr(true) : onSubmit(reason.trim()));
  return (
    <Modal
      title={t.naTitle}
      onClose={onClose}
      sub={
        <>
          <span className="font-semibold text-ink">
            {items[0].name}
            {items.length > 1 && ` (${items.length})`}
          </span>
          <br />
          {t.naHint}
        </>
      }
      footer={
        <>
          <button className={buttonSecondary} onClick={onClose}>{t.cancel}</button>
          <button className={buttonPrimary} onClick={submit}>{t.naConfirm}</button>
        </>
      }
    >
      <label className={label}>
        <span>{t.naReason} <Req /></span>
        <textarea rows={3} value={reason} placeholder={t.naPlaceholder} onChange={(e) => { setReason(e.target.value); setErr(false); }} aria-invalid={err} className={cx(field, "h-auto py-2", err && "border-error")} />
        {err && <span className="text-xs font-medium text-error" role="alert">{t.lateMin}</span>}
      </label>
    </Modal>
  );
}

// A Growth PIC hands a standard task to the store's Growth Support.
export function DelegateDialog({ t, item, storeLabel, supports, onClose, onSubmit }: { t: T; item: TaskItem; storeLabel: string; supports: { id: string; name: string }[]; onClose: () => void; onSubmit: (v: { toPerson: string; ongoing: boolean; note: string }) => void }) {
  const [to, setTo] = useState(supports[0]?.id ?? "");
  const [ongoing, setOngoing] = useState(false);
  const [note, setNote] = useState("");
  return (
    <Modal
      title={t.delegateTitle}
      onClose={onClose}
      sub={
        <>
          <span className="font-semibold text-ink">{item.name}</span> · {storeLabel}
          <br />
          {t.delegateHint}
        </>
      }
      footer={
        <>
          <button className={buttonSecondary} onClick={onClose}>{t.cancel}</button>
          <button className={buttonPrimary} disabled={!to} onClick={() => onSubmit({ toPerson: to, ongoing, note: note.trim() })}>{t.delegateConfirm}</button>
        </>
      }
    >
      {supports.length ? (
        <div className="grid gap-4">
          <label className={label}>
            <span>{t.delegateTo} <Req /></span>
            <select className={field} value={to} onChange={(e) => setTo(e.target.value)}>
              {supports.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap gap-1.5">
            {[false, true].map((v) => (
              <button type="button" key={String(v)} aria-pressed={ongoing === v} onClick={() => setOngoing(v)} className={cx("h-8 rounded-full border px-3 text-xs font-semibold", ongoing === v ? "border-primary bg-primary text-on-primary" : "border-hairline-strong text-ink")}>
                {v ? t.scopeOngoing : t.scopeDay}
              </button>
            ))}
          </div>
          <label className={label}>
            <span>{t.delegateNote}</span>
            <input className={field} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
      ) : (
        <p className="text-[13px] text-body">{t.noSupport}</p>
      )}
    </Modal>
  );
}
