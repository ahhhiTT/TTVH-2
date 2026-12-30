// Small shared pieces for the task screens. No icon library, no emoji: marks are inline SVG.

import type { Dictionary } from "@/lib/i18n/dictionaries";
import { fmtNumber } from "@/lib/format";
import type { TaskStatus } from "@/lib/tasks/types";
import type { Accent } from "../module-meta";

export type T = Dictionary["tasks"];

// Pill buttons without a display class, so callers can set inline-flex / hidden safely.
export function btn(kind: "primary" | "secondary", size: "sm" | "md" | "icon" = "md") {
  return [
    "items-center justify-center gap-1.5 rounded-full font-semibold transition-[background-color,border-color,transform,box-shadow] duration-150 active:scale-[0.97] disabled:opacity-50",
    size === "sm" ? "h-9 px-3 text-[13px]" : size === "icon" ? "size-9 shrink-0" : "h-10 px-4 text-sm",
    kind === "primary" ? "bg-primary text-on-primary hover:bg-primary-active hover:shadow-[0_6px_16px_var(--shadow-hover)]" : "border border-hairline-strong bg-canvas text-ink hover:border-ink/30 hover:bg-canvas-soft",
  ].join(" ");
}

export const fill = (s: string, vars: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined ? `{${k}}` : String(vars[k])));
export const pts = (n: number) => fmtNumber(Math.round(n * 10) / 10);
export const pct0 = (n: number) => `${Math.round(n * 100)}%`;

const GROUP_ACCENT: Record<string, Accent> = {
  "Report ngày": "blue",
  "Report tuần": "blue",
  "Report tháng": "blue",
  Report: "blue",
  Checking: "cyan",
  Execution: "orange",
  Meeting: "green",
  Learning: "green",
  "Plan tháng": "purple",
  Research: "purple",
  Campaign: "pink",
  "Công ty": "purple",
};
export const groupAccent = (g: string): Accent => GROUP_ACCENT[g] ?? "blue";

export const LEVEL_LABEL: Record<string, string> = { C1: "Cấp 1", C2: "Cấp 2", C3: "Cấp 3", C4: "Cấp 4", C5: "Cấp 5", C6: "Cấp 6", LARK: "Lark" };

// Status shape (never color only): ring = to do, half = in progress, square = blocked, check = done.
export function StatusShape({ status, size = 10 }: { status: TaskStatus; size?: number }) {
  const s = size;
  if (status === "done")
    return (
      <svg width={s} height={s} viewBox="0 0 10 10" aria-hidden>
        <circle cx="5" cy="5" r="4.5" fill="currentColor" />
        <path d="M2.8 5.2 L4.4 6.7 L7.3 3.6" fill="none" stroke="var(--canvas)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  if (status === "na")
    return (
      <svg width={s} height={s} viewBox="0 0 10 10" aria-hidden>
        <circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" strokeWidth="1.3" />
        <path d="M2.3 7.7 L7.7 2.3" stroke="currentColor" strokeWidth="1.3" />
      </svg>
    );
  if (status === "doing")
    return (
      <svg width={s} height={s} viewBox="0 0 10 10" aria-hidden>
        <circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" strokeWidth="1.3" />
        <path d="M5 1 A4 4 0 0 1 5 9 Z" fill="currentColor" />
      </svg>
    );
  if (status === "blocked")
    return (
      <svg width={s} height={s} viewBox="0 0 10 10" aria-hidden>
        <rect x="1" y="1" width="8" height="8" rx="1.5" fill="currentColor" />
      </svg>
    );
  return (
    <svg width={s} height={s} viewBox="0 0 10 10" aria-hidden>
      <circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 1.6" />
    </svg>
  );
}

export function LateMark({ size = 9 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" aria-hidden>
      <path d="M5 0.6 L9.6 9.2 H0.4 Z" fill="currentColor" />
    </svg>
  );
}

export function CheckMark({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden>
      <path d="M2.5 6.3 L5 8.6 L9.6 3.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CalendarGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
      <rect x="2" y="3" width="12" height="11" rx="2" />
      <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
    </svg>
  );
}

export function TrashGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" />
    </svg>
  );
}

export const STATUS_TONE: Record<TaskStatus, string> = {
  todo: "text-muted",
  doing: "text-link",
  blocked: "text-warning",
  done: "text-success",
  na: "text-muted",
};
