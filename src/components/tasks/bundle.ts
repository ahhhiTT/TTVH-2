// What the /tasks page sends to the browser. Plain serialisable data.

import type { Adhoc, DayState, Mark, Move, Settings, StoreRef, Suggestion, TaskStatus, Template } from "@/lib/tasks/types";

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
  people: { id: string; name: string }[]; // who I can assign to (me first)
  viewable: { id: string; name: string }[]; // leader: whose day I can open
  names: Record<string, string>;
  team: TeamRow[] | null;
  assigned: AssignedRow[] | null;
  catalogLoaded: boolean;
  setupNeeded: boolean;
  demo: boolean;
}
