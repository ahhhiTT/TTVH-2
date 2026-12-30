// Domain model for Công việc & SLA. Plain data shared by server and client.

export type LevelCode = "C1" | "C2" | "C3" | "C4" | "C5" | "C6";
export type AnyLevel = LevelCode | "LARK";

export interface Level {
  code: LevelCode;
  minutes: number;
  points: number;
}

export interface Settings {
  target: number;
  warn: number;
  levels: Level[];
  holidays: string[]; // days off, "YYYY-MM-DD"
}

export interface Template {
  id: string;
  name: string;
  group: string;
  level: LevelCode;
  applyH: boolean;
  freq: string;
  pin: number | null;
  note: string | null;
  sort: number;
  archivedAt: string | null;
}

export interface Suggestion {
  name: string;
  group: string;
  level: LevelCode;
  applyH: boolean;
}

export type TaskStatus = "todo" | "doing" | "blocked" | "done";

export interface Mark {
  personId: string;
  key: string;
  day: string;
  status: TaskStatus;
  doneAt: string | null;
  lateReason: string | null;
  lateLabel: string | null;
}

export type AdhocSource = "self" | "assigned" | "paste" | "moved";

export interface Adhoc {
  id: number;
  personId: string;
  day: string;
  name: string;
  storeId: string | null;
  group: string;
  level: AnyLevel;
  applyH: boolean;
  start: number | null;
  end: number | null;
  repeat: "none" | "daily" | "weekly";
  skipDays: string[];
  source: AdhocSource;
  assignedBy: string | null;
  movedFrom: string | null;
  goal: string | null;
  createdBy: string;
  archivedAt: string | null;
}

export interface DayState {
  personId: string;
  day: string;
  plannedAt: string | null;
  checkedOutAt: string | null;
  leftCount: number | null;
  moved: { key: string; adhocId: number; restore: Partial<Adhoc> | null }[];
}

export interface Move {
  personId: string;
  key: string;
  fromDay: string;
  toDay: string;
  reason: string;
}

// One store a person runs (primary Growth PIC), as the task engine needs it.
export interface StoreRef {
  id: string;
  label: string; // "Brand · Kênh"
  short: string; // brand name
  h: number; // factor H (TBD: 1 until set)
}

// A task on one day, after generation and scheduling.
export interface TaskItem {
  key: string;
  name: string;
  group: string;
  level: AnyLevel;
  storeId: string | null;
  src: "std" | AdhocSource;
  templateId: string | null;
  adhocId: number | null;
  repeat: Adhoc["repeat"];
  fixed: boolean; // standard task: time slot cannot change
  own: boolean; // created by the person themself: can be deleted
  assignedBy: string | null;
  movedFrom: string | null;
  goal: string | null;
  start: number | null;
  end: number | null;
  due: number | null; // deadline: end rounded up to the hour (dueOf)
  dur: number;
  pts: number;
  status: TaskStatus;
  late: boolean;
  lateReason: string | null;
  lateLabel: string | null;
}

// Everything the engine needs to build one person's day.
export interface PersonState {
  stores: StoreRef[];
  marks: Mark[];
  adhoc: Adhoc[];
  days: DayState[];
  moves: Move[];
}
