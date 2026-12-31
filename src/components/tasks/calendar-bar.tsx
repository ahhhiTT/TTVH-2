"use client";

// "Lịch Lark" bar on one's own day: connect once, sync again, disconnect.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { disconnectCalendar, syncMyCalendar } from "@/lib/tasks/actions";
import { cx, Notice } from "../ui";
import type { Bundle } from "./bundle";
import { btn, fill, type T } from "./parts";

const when = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())} ${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}`;
};

export function CalendarBar({ status, result, t }: { status: NonNullable<Bundle["calStatus"]>; result: string | null; t: T }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const res = result && result in t.calResult ? t.calResult[result as keyof T["calResult"]] : null;

  const sync = () =>
    start(async () => {
      const r = await syncMyCalendar();
      setMsg(r.ok ? fill(t.calSynced, { n: r.events ?? 0 }) : (t.errors[r.error as keyof T["errors"]] ?? t.errors.generic));
      router.refresh();
    });
  const off = () =>
    start(async () => {
      const r = await disconnectCalendar();
      setMsg(r.ok ? t.calDisconnected : t.errors.generic);
      router.refresh();
    });

  return (
    <div className="mb-4 grid gap-2">
      {res && <Notice tone={result === "connected" ? "neutral" : "warning"}>{res}</Notice>}
      <section className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-hairline-strong bg-canvas px-4 py-3">
        <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-body" aria-hidden="true">
          <rect x="2" y="3" width="12" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" stroke="currentColor" strokeWidth="1.4" />
        </svg>
        <span className="text-[13px] font-semibold text-ink">{t.calTitle}</span>
        <span className="min-w-0 flex-1 text-xs text-body">
          {!status.configured ? t.calNotReady : status.connected ? fill(t.calOn, { t: status.lastSync ? when(status.lastSync) : t.calNever }) : t.calOff}
          {status.connected && status.temp && <span className="ml-1 font-medium text-warning">{t.calTemp}</span>}
          {status.connected && status.error && <span className="ml-1 text-warning">{status.error === "reconnect" ? t.calExpired : t.calLastError}</span>}
          {msg && <span className="ml-1 font-medium text-ink">{msg}</span>}
        </span>
        {status.configured &&
          (status.connected ? (
            <span className="flex gap-1.5">
              {status.temp && (
                <a href="/auth/lark?calendar=1" className={cx("inline-flex", btn("secondary", "sm"))}>
                  {t.calReconnect}
                </a>
              )}
              <button className={btn("secondary", "sm")} onClick={sync} disabled={pending}>
                {pending ? t.calSyncing : t.calSync}
              </button>
              <button className={cx(btn("secondary", "sm"), "text-body")} onClick={off} disabled={pending}>
                {t.calDisconnect}
              </button>
            </span>
          ) : (
            <a href="/auth/lark?calendar=1" className={cx("inline-flex", btn("primary", "sm"))}>
              {t.calConnect}
            </a>
          ))}
      </section>
    </div>
  );
}
