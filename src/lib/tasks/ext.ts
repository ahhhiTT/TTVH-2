import "server-only";

// Data for the "TTVH2 Công việc" browser extension (folder extension/ in the repo).
// The extension calls the site with the person's own sign-in cookie, so it sees exactly
// what /tasks shows them, nothing more. Writes go through the same server action as the
// page (setStatus), with the same checks.

import type { Data } from "../data/dataset";
import type { User } from "../data/types";
import { summarize } from "./engine";
import { serverDay } from "./load";
import { usingMemory } from "./store";
import { hmDue, isWorkday } from "./time";

export const EXT_HEADER = "x-ttvh2-ext"; // custom header: forces a CORS preflight for any web page, so only the extension can call

export interface ExtTask {
  key: string;
  name: string;
  store: string | null;
  start: number | null;
  end: number | null;
  due: number | null;
  pts: number;
  status: string;
  late: boolean;
  doneLate: boolean; // ticked after its deadline (counted late; objective lates count as on time)
  meeting: boolean;
}

export async function extDay(d: Data, user: User, day: string, locale: string) {
  const { cfg, state, list, today, minute } = await serverDay(d, user.id, day);
  const ds = state.days.find((x) => x.day === day);
  const s = summarize(list);
  const label = new Map([...(state.stores ?? []), ...(state.supportStores ?? [])].map((x) => [x.id, x.short]));
  const open = list.filter((t) => t.status !== "na");
  const tasks: ExtTask[] = open.map((t) => ({
    key: t.key,
    name: t.name,
    store: t.storeId ? (label.get(t.storeId) ?? d.getStore(t.storeId)?.name ?? null) : null,
    start: t.start,
    end: t.end,
    due: t.due,
    pts: t.pts,
    status: t.status,
    late: t.late,
    doneLate: t.status === "done" && !!t.lateLabel && t.lateKind !== "objective",
    meeting: t.level === "LARK",
  }));
  // Groups by deadline, as the "Khung giờ" view on /tasks.
  const groups = new Map<string, ExtTask[]>();
  for (const t of [...tasks].sort((a, b) => (a.due ?? 9999) - (b.due ?? 9999) || (a.start ?? 0) - (b.start ?? 0))) {
    const k = t.due === null ? "" : hmDue(t.due);
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  return {
    me: { id: user.id, name: user.name },
    // For "Tạo task" in the widget: own Growth PIC stores and the Point levels.
    stores: (state.stores ?? []).map((x) => ({ id: x.id, label: x.short })),
    levels: cfg.settings.levels.map((l) => ({ code: l.code, minutes: l.minutes, points: l.points })),
    locale, // the widget follows the language chosen on the site
    day,
    today,
    now: minute,
    workday: isWorkday(day),
    sample: usingMemory(),
    target: cfg.settings.target,
    warn: cfg.settings.warn,
    summary: { plan: s.plan, earned: s.earned, n: s.n, done: s.done, late: s.late },
    planned: !!ds?.plannedAt,
    checkedOut: !!ds?.checkedOutAt,
    groups: [...groups].map(([due, items]) => ({ due: due || null, items })),
  };
}
