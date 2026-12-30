import "server-only";

// Who and which dates a report request covers: leaders see the internal people they may
// see (rbac), staff only themselves. Dates default to this week (Monday to today).
import type { Data } from "../data/dataset";
import type { User } from "../data/types";
import { isLeader, visibleUserIds } from "../rbac";
import { INTERNAL } from "./load";
import { MAX_DAYS } from "./report";
import { addDays, ISO_DAY, mondayOf, vnNow } from "./time";

export function reportScope(d: Data, user: User, fromParam?: string, toParam?: string) {
  const { day: today } = vnNow();
  let from = fromParam && ISO_DAY.test(fromParam) ? fromParam : mondayOf(today);
  let to = toParam && ISO_DAY.test(toParam) ? toParam : today;
  if (to < from) [from, to] = [to, from];
  const cut = addDays(from, MAX_DAYS - 1) < to;
  if (cut) to = addDays(from, MAX_DAYS - 1);
  const vis = visibleUserIds(d, user);
  const people = isLeader(user.role) ? d.listUsers().filter((u) => vis.has(u.id) && INTERNAL.has(u.role) && !u.archivedAt) : [user];
  return { from, to, cut, people, today };
}
