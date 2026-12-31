// What the /tasks page sends to the browser. Plain serialisable data.

import type { Adhoc, CalEvent, DayState, Delegation, Mark, Move, Settings, StoreRef, Suggestion, TaskStatus, Template } from "@/lib/tasks/types";

export interface TeamRow {
  id: string;
  name: string;
  stores: number;
  plan: number;
  earned: number;
  n: number;
  done: number;
  doneLate: number;
  late: number;
  latePts: number;
  waiting: number;
  load: number;
  planned: boolean;
  checkedOut: boolean;
  left: number | null;
}

export interface AssignedRow {
  adhocId: number;
  personId: string;
  personName: string;
  name: string;
  day: string;
  start: number | null;
  level: string;
  status: TaskStatus;
}

// A late reason waiting for the leader's review.
export interface LateReviewRow {
  personId: string;
  personName: string;
  key: string;
  day: string;
  task: string;
  store: string | null;
  reason: string;
  label: string | null;
}

export interface Bundle {
  meId: string;
  leader: boolean;
  personId: string;
  personName: string;
  readOnly: boolean;
  view: "me" | "team";
  teamAllowed: boolean;
  day: string;
  today: string; // server clock, Vietnam time (the browser keeps it ticking)
  now: number;
  settings: Settings;
  templates: Template[];
  suggestions: Suggestion[];
  stores: StoreRef[];
  allStores: { id: string; label: string }[];
  marks: Mark[];
  adhoc: Adhoc[];
  days: DayState[];
  moves: Move[];
  delegations: Delegation[]; // hand-overs touching the person shown
  supportStores: StoreRef[]; // stores of tasks handed to them
  calendar: CalEvent[]; // synced Lark Calendar events of the person shown
  calStatus: { configured: boolean; connected: boolean; lastSync: string | null; error: string | null; temp: boolean } | null; // own day only
  larkResult: string | null; // outcome of "Kết nối lịch Lark" (?lark=)
  supports: Record<string, { id: string; name: string }[]>; // Growth Support per own PIC store, for the day
  lateQueue: LateReviewRow[] | null; // leader: late reasons to review
  people: { id: string; name: string }[]; // who I can assign to (me first)
  viewable: { id: string; name: string }[]; // leader: whose day I can open
  names: Record<string, string>;
  team: TeamRow[] | null;
  assigned: AssignedRow[] | null;
  catalogLoaded: boolean;
  setupNeeded: boolean;
  demo: boolean;
}
