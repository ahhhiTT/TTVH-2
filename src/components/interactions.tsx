"use client";

// Site-wide feedback while the app works:
// - a thin progress bar at the top and a busy cursor while a page loads or a server
//   action runs (tracked from Next's own requests: RSC navigations and actions, not prefetches);
// - the button that submitted a form shows a spinner and cannot be pressed twice;
// - a toast in the corner, from window events ("app:toast") or after a settings form saved (?ok=).
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

export type ToastDetail = { text: string };
export const showToast = (text: string) => window.dispatchEvent(new CustomEvent<ToastDetail>("app:toast", { detail: { text } }));

type Busy = { fetches: number; nav: boolean; sawFetch: boolean; timer: number | null };

function tracked(input: RequestInfo | URL, init?: RequestInit) {
  const h = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  if (h.has("next-router-prefetch") || h.has("next-router-segment-prefetch")) return false;
  return h.has("rsc") || h.has("next-action");
}

function Engine({ saved }: { saved: string }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const [bar, setBar] = useState<"idle" | "run" | "done">("idle");
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null);
  const busy = useRef<Busy>({ fetches: 0, nav: false, sawFetch: false, timer: null });
  const showTimer = useRef<number | null>(null);
  const first = useRef(true);

  useEffect(() => {
    const b = busy.current;
    const on = () => b.fetches > 0 || b.nav;
    const sync = () => {
      const html = document.documentElement;
      if (on()) {
        if (!html.dataset.busy) {
          html.dataset.busy = "1";
          // Short actions finish before the bar would flash.
          showTimer.current ??= window.setTimeout(() => setBar("run"), 120);
        }
        return;
      }
      delete html.dataset.busy;
      if (showTimer.current) window.clearTimeout(showTimer.current);
      showTimer.current = null;
      document.querySelectorAll("[data-pending]").forEach((el) => {
        el.removeAttribute("data-pending");
        el.removeAttribute("aria-busy");
      });
      setBar((s) => (s === "run" ? "done" : s));
    };
    const startNav = () => {
      b.nav = true;
      b.sawFetch = false;
      if (b.timer) window.clearTimeout(b.timer);
      b.timer = window.setTimeout(() => {
        b.nav = false;
        sync();
      }, 10_000);
      sync();
    };
    (window as unknown as { __appEndNav?: () => void }).__appEndNav = () => {
      b.nav = false;
      if (b.timer) window.clearTimeout(b.timer);
      sync();
    };

    const orig = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      if (!tracked(input, init)) return orig(input, init);
      b.fetches++;
      b.sawFetch = true;
      sync();
      return orig(input, init).finally(() => {
        b.fetches = Math.max(0, b.fetches - 1);
        // A form or click that only ran an action (no new URL) ends with its requests.
        if (b.fetches === 0 && b.nav && b.sawFetch) b.nav = false;
        sync();
      });
    };

    const onClick = (e: MouseEvent) => {
      // Next's <Link> calls preventDefault itself, so defaultPrevented does not mean "cancelled" here.
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname.startsWith("/auth/") || url.pathname.includes("/export")) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      startNav();
    };
    const onSubmit = (e: SubmitEvent) => {
      if (e.defaultPrevented) return;
      const btn = e.submitter as HTMLElement | null;
      if (btn && !btn.closest("dialog")) {
        btn.setAttribute("data-pending", "");
        btn.setAttribute("aria-busy", "true");
      }
      startNav();
    };
    const onToast = (e: Event) => setToast({ text: (e as CustomEvent<ToastDetail>).detail.text, id: Date.now() });
    document.addEventListener("click", onClick);
    document.addEventListener("submit", onSubmit);
    window.addEventListener("app:toast", onToast);
    return () => {
      window.fetch = orig;
      document.removeEventListener("click", onClick);
      document.removeEventListener("submit", onSubmit);
      window.removeEventListener("app:toast", onToast);
    };
  }, []);

  // A new URL means the navigation finished.
  const key = `${pathname}?${search.toString()}`;
  useEffect(() => {
    (window as unknown as { __appEndNav?: () => void }).__appEndNav?.();
    if (first.current) {
      first.current = false;
      return;
    }
    // Settings forms redirect back with ?ok=... after a save.
    if (pathname.startsWith("/settings") && search.get("ok")) showToast(saved);
  }, [key, pathname, search, saved]);

  useEffect(() => {
    if (bar !== "done") return;
    const id = window.setTimeout(() => setBar("idle"), 450);
    return () => window.clearTimeout(id);
  }, [bar]);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  return (
    <>
      <div
        aria-hidden
        className="nav-progress"
        style={{
          transform: `scaleX(${bar === "idle" ? 0 : bar === "run" ? 0.7 : 1})`,
          opacity: bar === "run" ? 1 : 0,
          transition: bar === "run" ? "transform 8s cubic-bezier(0.1, 0.6, 0.2, 1), opacity 150ms" : bar === "idle" ? "none" : undefined,
        }}
      />
      {toast && (
        <div key={toast.id} role="status" className="app-toast">
          <svg width="14" height="14" viewBox="0 0 12 12" aria-hidden>
            <path d="M2.5 6.3 L5 8.6 L9.6 3.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {toast.text}
        </div>
      )}
    </>
  );
}

export function Interactions({ saved }: { saved: string }) {
  return (
    <Suspense fallback={null}>
      <Engine saved={saved} />
    </Suspense>
  );
}
