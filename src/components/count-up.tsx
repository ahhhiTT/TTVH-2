"use client";

// Counts the number inside a formatted value up from 0 when the tile appears
// ("1.234.567", "12,34%"). The server renders the real value, so the page is right
// without JavaScript; under prefers-reduced-motion nothing moves.
import { useEffect, useRef, useState } from "react";

const NUM = /\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/;

function format(n: number, decimals: number, grouped: boolean) {
  const [int, dec] = n.toFixed(decimals).split(".");
  const body = grouped ? int.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : int;
  return dec ? `${body},${dec}` : body;
}

export function CountUp({ text, ms = 700 }: { text: string; ms?: number }) {
  const [shown, setShown] = useState(text);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const m = text.match(NUM);
    if (!m || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const raw = m[0];
    const target = Number(raw.replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(target) || target === 0) return;
    const decimals = raw.includes(",") ? raw.split(",")[1].length : 0;
    const grouped = raw.includes(".");
    const [pre, post] = [text.slice(0, m.index), text.slice((m.index ?? 0) + raw.length)];
    let raf = 0;
    const run = () => {
      const t0 = performance.now();
      const tick = (t: number) => {
        const k = Math.min(1, (t - t0) / ms);
        const eased = 1 - Math.pow(1 - k, 3);
        setShown(k >= 1 ? text : `${pre}${format(target * eased, decimals, grouped)}${post}`);
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) {
      run();
      return () => cancelAnimationFrame(raf);
    }
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      run();
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [text, ms]);

  return (
    <span ref={ref} className="tabular">
      {shown}
    </span>
  );
}
