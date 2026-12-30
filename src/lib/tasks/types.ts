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
  calendar?: CalendarRules;
}

// Which Lark Calendar events become Meeting tasks (edited on /settings/tasks).
// Declined and cancelled events never count. Defaults are TBD until the Director confirms.
export interface CalendarRules {
  accepted: boolean; // accepted, or the person organises it
  tentative: boolean; // answered "maybe"
  noReply: boolean; // invited, not answered yet
  allDay: boolean; // all-day events (counted as one working day of minutes)
  outside: boolean; // events entirely outside working hours
}

// One Lark Calendar event on one day (Vietnam time), synced into tk_calendar_events.
export interface CalEvent {
  personId: string;
  id: string; // Lark instance id + "@" + day
  day: string;
  start: number | null; // minutes; null for all-day
  end: number | null;
  allDay: boolean;
  title: string;
  rsvp: "accept" | "tentative" | "needs_action" | "decline" | null; // null = could not read
  organizer: boolean;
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

// "na" = Không áp dụng: out of the plan (no Point, never late), with a reason.
export type TaskStatus = "todo" | "doing" | "blocked" | "done" | "na";
export type LateKind = "objective" | "personal";

export interface Mark {
  personId: string;
  key: string;
  day: string;
  status: TaskStatus;
  doneAt: string | null;
  lateReason: string | null;
  lateLabel: string | null;
  naReason?: string | null;
  lateKind?: LateKind | null; // leader review of a late reason
}

// A Growth PIC hands a standard task of a store to the store's Growth Support.
export interface Delegation {
  id: number;
  storeId: string;
  templateId: string;
  fromPerson: string;
  toPerson: string;
  validFrom: string;
  validTo: string | null;
  note: string | null;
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
  src: "std" | "lark" | AdhocSource;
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
  naReason: string | null;
  lateKind: LateKind | null;
  delegatedFrom: string | null; // Growth PIC who handed this task to me
  delegatedTo: string | null; // Growth Support I handed it to (shown on the PIC's day, out of their plan)
}

// Everything the engine needs to build one person's day.
export interface PersonState {
  personId?: string;
  stores: StoreRef[];
  // Delegations touching this person; supportStores = stores of tasks handed to them.
  delegations?: Delegation[];
  supportStores?: StoreRef[];
  calendar?: CalEvent[]; // synced Lark Calendar events (already this person's)
  marks: Mark[];
  adhoc: Adhoc[];
  days: DayState[];
  moves: Move[];
}
