import { notFound } from "next/navigation";
import { MODULE_META } from "@/components/module-meta";
import type { AssignedRow, Bundle, TeamRow } from "@/components/tasks/bundle";
import { TasksApp } from "@/components/tasks/tasks-app";
import { Notice, PageHeader } from "@/components/ui";
import { getData } from "@/lib/data/dataset";
import { canOpen, isLeader, visibleStoreIds, visibleUserIds } from "@/lib/rbac";
import { getI18n, requireUser } from "@/lib/session";
import { buildDay, summarize } from "@/lib/tasks/engine";
import { assignable, INTERNAL, personState } from "@/lib/tasks/load";
import { loadAssignedBy, loadConfig, loadState, usingMemory } from "@/lib/tasks/store";
import { addDays, ISO_DAY, mondayOf, vnNow } from "@/lib/tasks/time";

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function TasksPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  if (!canOpen(user, "tasks")) notFound();
  const [sp, d, { t }] = await Promise.all([searchParams, getData(), getI18n()]);
  const T = t.tasks;
  const header = <PageHeader accent={MODULE_META.tasks.accent} title={T.title} subtitle={T.subtitle} />;
  if (!INTERNAL.has(user.role)) {
    return (
      <>
        {header}
        <Notice>{t.common.noAccess}</Notice>
      </>
    );
  }

  const { day: today, minute } = vnNow();
  const dParam = one(sp.d);
  const day = dParam && ISO_DAY.test(dParam) ? dParam : today;
  const leader = isLeader(user.role);
  const vis = visibleUserIds(d, user);
  const internalVisible = d.listUsers().filter((u) => vis.has(u.id) && INTERNAL.has(u.role));
  const pParam = one(sp.p);
  const personId = leader && pParam && vis.has(pParam) ? pParam : user.id;
  // A leader with no store of their own lands on the team view.
  const vParam = one(sp.v);
  // Staff may open the team view too (Director 17/12/2026): progress board only, read-only.
  const view =
    (leader && (vParam === "team" || (!vParam && !pParam && !d.activeAssignments(day).some((a) => a.userId === user.id && a.isPrimary)))) || (!leader && vParam === "team")
      ? "team"
      : "me";

  // The month of the day (heat map), the week around it (week view)
  const monthStart = `${day.slice(0, 8)}01`;
  const monthEnd = addDays(`${addDays(monthStart, 32).slice(0, 8)}01`, -1);
  const mon = mondayOf(day);
  // ...and the 10 working days before it (performance panel).
  const back = addDays(day < today ? day : today, -16);
  const from = [mon, monthStart, back].sort()[0];
  const to = addDays(mon, 6) > monthEnd ? addDays(mon, 6) : monthEnd;

  const cfg = await loadConfig();
  const st = await loadState([personId], from, to);
  const ps = personState(d, cfg, st, personId, day);
  const allNames = new Map(d.users.map((u) => [u.id, u.name]));

  let team: TeamRow[] | null = null;
  let assigned: AssignedRow[] | null = null;
  if (view === "team") {
    // Staff see the Growth team: everyone with a primary store that day, plus their own team.
    const pic = new Set(d.activeAssignments(day).filter((a) => a.isPrimary).map((a) => a.userId));
    const members = leader ? internalVisible : d.listUsers().filter((u) => !u.archivedAt && INTERNAL.has(u.role) && (pic.has(u.id) || (!!user.teamId && u.teamId === user.teamId) || u.id === user.id));
    const ids = members.map((u) => u.id);
    const ts = await loadState(ids, day, day);
    team = members
      .map((u) => {
        const state = personState(d, cfg, ts, u.id, day);
        const list = buildDay({ day, today, now: minute, settings: cfg.settings, templates: cfg.templates, state });
        const s = summarize(list);
        const ds = state.days.find((x) => x.day === day);
        return {
          id: u.id,
          name: u.name,
          stores: state.stores.length,
          plan: s.plan,
          earned: s.earned,
          n: s.n,
          done: s.done,
          doneLate: list.filter((x) => x.status === "done" && x.lateReason).length,
          late: s.late,
          latePts: list.filter((x) => x.late && x.status !== "done").reduce((a, x) => a + x.pts, 0),
          // Fields only the leader view shows stay empty for staff.
          waiting: leader ? s.waiting : 0,
          load: leader ? s.load : 0,
          planned: leader ? !!ds?.plannedAt : false,
          checkedOut: leader ? !!ds?.checkedOutAt : false,
          left: leader ? (ds?.leftCount ?? null) : null,
        };
      })
      .sort((a, b) => b.late - a.late || a.name.localeCompare(b.name));
    const given = leader ? await loadAssignedBy(user.id, addDays(today, -14)) : [];
    const gs = await loadState([...new Set(given.map((a) => a.personId))], addDays(today, -14), addDays(today, 60));
    assigned = given.map((a) => ({
      adhocId: a.id,
      personId: a.personId,
      personName: allNames.get(a.personId) ?? a.personId,
      name: a.name,
      day: a.day,
      start: a.start,
      level: a.level,
      status: gs.marks.find((m) => m.personId === a.personId && m.key === `a${a.id}`)?.status ?? "todo",
    }));
  }

  // Only stores and people the user may see (rbac), never the full lists.
  const own = new Set(ps.stores.map((s) => s.id));
  const visStores = visibleStoreIds(d, user);
  const scope = d.listStores().filter((s) => visStores.has(s.id));
  const allStores = [
    ...ps.stores.map((s) => ({ id: s.id, label: s.label })),
    ...scope.filter((s) => !own.has(s.id)).map((s) => ({ id: s.id, label: s.name })).sort((a, b) => a.label.localeCompare(b.label)),
  ];
  const people = assignable(d, user)
    .map((id) => ({ id, name: allNames.get(id) ?? id }))
    .sort((a, b) => Number(b.id === user.id) - Number(a.id === user.id) || a.name.localeCompare(b.name));

  // Names the page needs: me, the person shown, people I can assign to, who assigned their tasks.
  const nameIds = new Set([user.id, personId, ...people.map((x) => x.id), ...ps.adhoc.map((a) => a.assignedBy).filter((x): x is string => !!x)]);
  const names: Record<string, string> = Object.fromEntries([...nameIds].map((id) => [id, allNames.get(id) ?? id]));

  const bundle: Bundle = {
    meId: user.id,
    leader,
    personId,
    personName: allNames.get(personId) ?? personId,
    readOnly: personId !== user.id,
    view,
    teamAllowed: true,
    day,
    today,
    now: minute,
    settings: cfg.settings,
    templates: cfg.templates.filter((x) => !x.archivedAt),
    suggestions: cfg.suggestions,
    stores: ps.stores,
    allStores,
    marks: ps.marks,
    adhoc: ps.adhoc,
    days: ps.days,
    moves: ps.moves,
    people,
    viewable: leader ? internalVisible.map((u) => ({ id: u.id, name: u.name })).sort((a, b) => a.name.localeCompare(b.name)) : [],
    names,
    team,
    assigned,
    catalogLoaded: cfg.catalogLoaded,
    setupNeeded: cfg.setupNeeded,
    demo: usingMemory(),
  };

  return (
    <>
      {header}
      <TasksApp bundle={bundle} t={T} />
    </>
  );
}
