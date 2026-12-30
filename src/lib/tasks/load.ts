import "server-only";

import type { Data } from "../data/dataset";
import type { User } from "../data/types";
import { visibleUserIds } from "../rbac";
import { buildDay } from "./engine";
import { loadConfig, loadState, type TaskConfig, type TaskState } from "./store";
import { vnNow } from "./time";
import type { PersonState, StoreRef } from "./types";

export const INTERNAL = new Set(["director", "manager", "teamlead", "staff"]);

// Stores a person runs as primary Growth PIC on a day. Growth Support assignments
// do not generate standard tasks.
export function storesFor(d: Data, personId: string, day: string, factors: Map<string, number>): StoreRef[] {
  return d
    .activeAssignments(day)
    .filter((a) => a.userId === personId && a.isPrimary)
    .map((a) => d.getStore(a.storeId))
    .filter((s): s is NonNullable<typeof s> => !!s && s.archivedAt === null)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => ({ id: s.id, label: s.name, short: d.getBrand(s.brandId)?.name ?? s.name, h: factors.get(s.id) ?? 1 }));
}

// Growth Support people of a store on a day (who a PIC may hand tasks to).
export function supportOf(d: Data, storeId: string, day: string) {
  return d
    .activeAssignments(day)
    .filter((a) => a.storeId === storeId && !a.isPrimary)
    .map((a) => d.getUser(a.userId))
    .filter((u): u is NonNullable<typeof u> => !!u && !u.archivedAt && INTERNAL.has(u.role));
}

export function personState(d: Data, cfg: TaskConfig, st: TaskState, personId: string, day: string): PersonState {
  const delegations = (st.delegations ?? []).filter((x) => x.fromPerson === personId || x.toPerson === personId);
  const supportStores = [...new Set(delegations.filter((x) => x.toPerson === personId).map((x) => x.storeId))]
    .map((id) => d.getStore(id))
    .filter((s): s is NonNullable<typeof s> => !!s && s.archivedAt === null)
    .map((s) => ({ id: s.id, label: s.name, short: d.getBrand(s.brandId)?.name ?? s.name, h: cfg.factors.get(s.id) ?? 1 }));
  return {
    personId,
    delegations,
    supportStores,
    stores: storesFor(d, personId, day, cfg.factors),
    calendar: (st.calendar ?? []).filter((e) => e.personId === personId),
    marks: st.marks.filter((m) => m.personId === personId),
    adhoc: st.adhoc.filter((a) => a.personId === personId),
    days: st.days.filter((x) => x.personId === personId),
    moves: st.moves.filter((x) => x.personId === personId),
  };
}

// Server-side build of one person's day (used by actions to check what the browser sent).
export async function serverDay(d: Data, personId: string, day: string) {
  const cfg = await loadConfig();
  const st = await loadState([personId], day, day);
  const { day: today, minute } = vnNow();
  const state = personState(d, cfg, st, personId, day);
  return { cfg, state, list: buildDay({ day, today, now: minute, settings: cfg.settings, templates: cfg.templates, state }), today, minute };
}

// Who the user may assign tasks to: leaders their visible people, staff their own team.
export function assignable(d: Data, user: User) {
  const vis = visibleUserIds(d, user);
  return d
    .listUsers()
    .filter((u) => INTERNAL.has(u.role) && (vis.has(u.id) || (user.teamId !== null && u.teamId === user.teamId)))
    .map((u) => u.id);
}
