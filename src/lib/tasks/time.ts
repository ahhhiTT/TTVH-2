// Dates and clock for the task module. Everything is Vietnam time (the team works
// in Hanoi and the server runs in UTC), dates are "YYYY-MM-DD" strings, times are
// minutes from 00:00.

export const TZ = "Asia/Ho_Chi_Minh";

const pad = (n: number) => String(n).padStart(2, "0");

export const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function vnNow(at: Date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return { day: `${get("year")}-${get("month")}-${get("day")}`, minute: Number(get("hour")) * 60 + Number(get("minute")) };
}

export const parseDay = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (s: string, n: number) => {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return isoDay(d);
};
export const weekday = (s: string) => parseDay(s).getDay(); // 0 = Sunday

// Double-day sale: the day number equals the month number (1/1, 2/2 ... 12/12).
export const isDoubleDay = (s: string) => {
  const d = parseDay(s);
  return d.getDate() === d.getMonth() + 1;
};

// Days off set by the Director on /settings/tasks (Settings.holidays). Loaded with the
// config on the server (loadConfig) and from the page data in the browser; a day off
// wins over a double-day sale (1/1/2027 is both, and the team does not work).
let daysOff = new Set<string>();
export const setHolidays = (days: readonly string[] | undefined) => {
  daysOff = new Set(days ?? []);
};
export const isHoliday = (s: string) => daysOff.has(s);

// Working days: Monday to Friday, plus a double-day sale that falls on a weekend,
// minus the days off.
export const isWorkday = (s: string) => {
  if (daysOff.has(s)) return false;
  const w = weekday(s);
  return (w >= 1 && w <= 5) || isDoubleDay(s);
};

export function nextWorkday(s: string) {
  let d = addDays(s, 1);
  while (!isWorkday(d)) d = addDays(d, 1);
  return d;
}

export function mondayOf(s: string) {
  const w = weekday(s);
  return addDays(s, w === 0 ? -6 : 1 - w);
}

export const hm = (m: number) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
// A deadline at the end of the day reads 24:00, not 00:00.
export const hmDue = (m: number) => (m >= 1440 ? "24:00" : hm(m));
export const dmy = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
export const dm = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;

// "1h05" / "40 phút" style label for how late something is.
export const lateLabel = (minutes: number) =>
  minutes >= 60 ? `${Math.floor(minutes / 60)}h${minutes % 60 ? pad(minutes % 60) : ""}` : `${minutes}'`;
