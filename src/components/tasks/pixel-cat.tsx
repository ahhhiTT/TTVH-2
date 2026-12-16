"use client";

// Pixel cat in "Tiến độ hôm nay": it grows as tasks get done, eats when a task is
// ticked, sleeps at 100%. Idle it rolls around and now and then kicks a ball of
// yarn; it chases the pointer inside its box. Hand-drawn SVG, no images, no emoji.
// Every animation stops under prefers-reduced-motion.

import { type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { fill, type T } from "./parts";

export interface CatHandle {
  feed: (points: number) => void;
}

const C: Record<string, string> = { K: "var(--cat-line)", G: "var(--cat-fur)", L: "var(--cat-belly)", P: "var(--cat-pink)", Y: "var(--cat-eye)", R: "var(--cat-yarn)", S: "var(--cat-yarn-2)" };

const SIT = ["..K........K..", ".KPK......KPK.", ".KGGKKKKKKGGK.", "KGGGGGGGGGGGGK", "KGGYKGGGGYKGGK", "KGGKKGGGGKKGGK", "KPGGGLPPLGGGPK", ".KGGGLLLLGGGK.", ".KGGLLLLLLGGK.", ".KGLLLLLLLLGK.", ".KGLLLLLLLLGK.", ".KGGLKLLKLGGK.", "..KKKKKKKKKK.."];
const FAT = ["...K........K...", "..KPK......KPK..", "..KGGKKKKKKGGK..", ".KGGGGGGGGGGGGK.", ".KGGYKGGGGYKGGK.", ".KGGKKGGGGKKGGK.", ".KPGGGLPPLGGGPK.", "KGGGGLLLLLLGGGGK", "KGGLLLLLLLLLLGGK", "KGLLLLLLLLLLLLGK", "KGLLLLLLLLLLLLGK", "KGGLLLLLLLLLLGGK", ".KGGLKLLLLKLGGK.", "..KKKKKKKKKKKK.."];
const swap = (m: string[], rows: Record<number, string>) => m.map((r, i) => rows[i] ?? r);
const FRAMES = {
  sit: { open: SIT, blink: swap(SIT, { 4: "KGGGGGGGGGGGGK", 5: "KGKKGGGGGGKKGK" }), eat: swap(SIT, { 7: ".KGGGLKKLGGGK.", 8: ".KGGLKPPKLGGK." }) },
  fat: { open: FAT, blink: swap(FAT, { 4: ".KGGGGGGGGGGGGK.", 5: ".KGKKGGGGGGKKGK." }), eat: swap(FAT, { 7: "KGGGGLLKKLLGGGGK", 8: "KGGLLLKPPKLLLGGK" }) },
};
const TAIL = ["..KK", ".KGK", ".KGK", "KGK.", "KK.."];
const LIE = ["..K.....K.........", ".KPK...KPK........", ".KGGKKKGGK........", "KGGGGGGGGGKKKKK...", "KGKKGGGKKGGGGGGKK.", "KPGGGLPLGGPGGGGGGK", ".KGGLLLLLGGGGGGGGK", ".KGLLLLLLLLLLGGGGK", "..KLLLLLLLLLLLGGK.", "...KKKKKKKKKKKKK.."];
const YARN = ["..KKKKK....", ".KRSSRRK...", "KRRRRSSRK..", "KSSRRRRSK..", "KRRSSRRRK..", "KRRRRSSRK..", "KSRRRRRSK..", ".KSSRRRK...", "..KKKKKRRRR"];

function Px({ map, x = 0, y = 0, className }: { map: string[]; x?: number; y?: number; className?: string }) {
  const rects: React.ReactNode[] = [];
  map.forEach((row, ry) => {
    let rx = 0;
    while (rx < row.length) {
      const c = row[rx];
      if (c === ".") {
        rx++;
        continue;
      }
      let n = 1;
      while (row[rx + n] === c) n++;
      rects.push(<rect key={`${ry}-${rx}`} x={x + rx} y={y + ry} width={n} height={1} fill={C[c]} />);
      rx += n;
    }
  });
  return <g className={className}>{rects}</g>;
}

const reduced = () => typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];

export function PixelCat({ ref, t, done, n }: { ref?: Ref<CatHandle>; t: T; done: number; n: number }) {
  const pct = n ? Math.round((done / n) * 100) : 0;
  const full = n > 0 && done === n;
  const fat = pct >= 60;
  const stage = useRef<HTMLDivElement>(null);
  const cat = useRef<HTMLDivElement>(null);
  const yarn = useRef<HTMLDivElement>(null);
  const lockUntil = useRef(0);
  const busy = useRef(false);
  const chase = useRef({ on: false, x: 0, tx: 0, dir: 1, jump: 0, raf: 0, said: 0 });
  const yarnPos = useRef({ x: 90, rot: 0 });
  const base = full ? t.catFull : pct === 0 ? t.catSmall : fat ? t.catBig : t.catHalf;
  const [say, setSay] = useState<string | null>(null);
  const [eating, setEating] = useState(false);
  const [fish, setFish] = useState(0);

  const speak = (text: string, ms = 2400) => {
    setSay(text);
    lockUntil.current = Date.now() + ms;
  };

  useImperativeHandle(ref, () => ({
    feed: (p: number) => {
      speak(fill(t.catEat, { p: String(p).replace(".", ",") }), 2200);
      if (reduced()) return;
      setEating(true);
      setFish((f) => f + 1);
      setTimeout(() => setEating(false), 1300);
    },
  }));

  // Hungry chatter.
  useEffect(() => {
    if (full) return;
    const id = setInterval(() => {
      if (Date.now() < lockUntil.current || chase.current.on) return;
      setSay(pick(t.catHungry));
    }, 3800);
    return () => clearInterval(id);
  }, [full, t.catHungry]);

  // Chase the pointer inside the box; jump when it is above the cat.
  useEffect(() => {
    const st = stage.current;
    const el = cat.current;
    if (!st || !el || full) return;
    const C2 = chase.current;
    const step = (time: number) => {
      if (!C2.on) return;
      const dx = C2.tx - C2.x;
      C2.x += dx * 0.12;
      if (Math.abs(dx) > 1.5) C2.dir = dx < 0 ? -1 : 1;
      el.classList.toggle("tk-cat-run", Math.abs(dx) > 2 || C2.jump > 0);
      const jy = C2.jump > 0 ? -Math.abs(Math.sin(time / 170)) * C2.jump : 0;
      el.style.transform = `translate(${C2.x.toFixed(1)}px, ${jy.toFixed(1)}px) scale(${C2.dir}, 1)`;
      C2.raf = requestAnimationFrame(step);
    };
    const stop = () => {
      C2.on = false;
      cancelAnimationFrame(C2.raf);
      el.style.transform = "";
      el.classList.remove("tk-cat-chase", "tk-cat-run");
      C2.x = 0;
      C2.jump = 0;
    };
    const move = (e: PointerEvent) => {
      if (reduced() || busy.current) return;
      const r = st.getBoundingClientRect();
      const lim = r.width / 2 - el.offsetWidth / 2 - 8;
      C2.tx = Math.max(-lim, Math.min(lim, e.clientX - (r.left + r.width / 2)));
      const top = r.bottom - 22 - el.offsetHeight;
      C2.jump = e.clientY < top - 6 ? Math.min(46, top - e.clientY + 8) : 0;
      if (!C2.on) {
        C2.on = true;
        C2.x = 0;
        el.classList.add("tk-cat-chase");
        C2.raf = requestAnimationFrame(step);
      }
      if (Date.now() - C2.said > 4500 && Date.now() > lockUntil.current) {
        C2.said = Date.now();
        speak(pick(C2.jump ? t.catJump : t.catChase));
      }
    };
    st.addEventListener("pointermove", move);
    st.addEventListener("pointerleave", stop);
    return () => {
      st.removeEventListener("pointermove", move);
      st.removeEventListener("pointerleave", stop);
      stop();
    };
  }, [full, t.catChase, t.catJump]);

  // Now and then: run to the yarn, kick it across, come back.
  useEffect(() => {
    if (full) return;
    const id = setInterval(() => {
      const el = cat.current;
      const y = yarn.current;
      const st = stage.current;
      if (!el || !y || !st || reduced() || busy.current || chase.current.on || document.hidden || el.classList.contains("tk-cat-eat") || Math.random() > 0.6) return;
      busy.current = true;
      const lim = st.clientWidth / 2 - 20;
      const Y = yarnPos.current;
      Y.x = Math.max(-lim, Math.min(lim, Y.x));
      const side = Y.x >= 0 ? 1 : -1;
      const cx = Y.x - side * (el.offsetWidth / 2 + 12);
      const m = new DOMMatrix(getComputedStyle(el).transform);
      el.style.transition = "none";
      el.style.transform = m.toString();
      el.classList.add("tk-cat-chase", "tk-cat-run");
      void el.offsetWidth;
      const d1 = Math.max(0.45, Math.min(1.4, Math.abs(cx - m.m41) / 110));
      el.style.transition = `transform ${d1}s linear`;
      el.style.transform = `translate(${cx}px, 0px) rotate(0deg) scale(${-side}, 1)`;
      const end = () => {
        el.style.transition = "";
        el.style.transform = "";
        el.classList.remove("tk-cat-chase", "tk-cat-run");
        busy.current = false;
      };
      setTimeout(() => {
        if (chase.current.on) return end();
        el.classList.remove("tk-cat-run");
        el.style.transition = "transform .14s ease-out";
        el.style.transform = `translate(${cx + side * 5}px, 0px) rotate(0deg) scale(${-side * 1.12}, .88)`;
        const nx = -side * lim * (0.35 + Math.random() * 0.6);
        Y.rot += (nx - Y.x) * 2.4;
        Y.x = nx;
        y.style.transform = `translateX(${nx}px)`;
        (y.firstElementChild as HTMLElement).style.transform = `rotate(${Y.rot}deg)`;
        if (Math.random() < 0.5 && Date.now() > lockUntil.current) speak(pick(t.catKick), 1600);
        setTimeout(() => {
          el.style.transition = "transform .16s ease-in";
          el.style.transform = `translate(${cx}px, 0px) rotate(0deg) scale(${-side}, 1)`;
          setTimeout(() => {
            const d2 = Math.max(0.45, Math.min(1.4, Math.abs(cx) / 110));
            el.classList.add("tk-cat-run");
            el.style.transition = `transform ${d2}s linear`;
            el.style.transform = `translate(0px, 0px) rotate(0deg) scale(${side}, 1)`;
            setTimeout(() => {
              el.style.transition = "transform .2s";
              el.style.transform = "translate(0px, 0px) rotate(0deg) scale(1, 1)";
              setTimeout(end, 220);
            }, d2 * 1000 + 20);
          }, 700);
        }, 160);
      }, d1 * 1000 + 30);
    }, 7000);
    return () => clearInterval(id);
  }, [full, t.catKick]);

  const W = Math.round(full ? 132 : fat ? 96 + (pct - 60) * 0.55 : 50 + pct * 0.75);
  const vw = full ? 18 : fat ? 19 : 17;
  const vh = full ? 10 : fat ? 14 : 13;
  const H = Math.round((W * vh) / vw);
  const f = fat ? FRAMES.fat : FRAMES.sit;
  const tx = fat ? 14 : 12;
  const ty = fat ? 8 : 7;
  const poke = () => speak(full ? t.catSleepPoke : pick(t.catPoke), 2500);

  return (
    <div>
      <div ref={stage} className="tk-stage" role="img" aria-label={full ? t.catSleepAria : fill(t.catAria, { pct: `${pct}%` })}>
        <div className="tk-bubble" aria-live="polite">
          {say ?? base}
        </div>
        <div
          ref={cat}
          className={full ? "tk-cat tk-cat-sleep" : eating ? "tk-cat tk-cat-eat" : "tk-cat tk-cat-play"}
          style={{ width: W, height: H, marginLeft: -W / 2 }}
          onClick={poke}
        >
          {full ? (
            <svg viewBox="0 0 18 10" aria-hidden>
              <Px map={LIE} />
            </svg>
          ) : (
            <svg viewBox={`0 0 ${vw} ${vh}`} aria-hidden>
              <g className="tk-tail" style={{ transformOrigin: `${tx + 0.5}px ${ty + 5}px` }}>
                <Px map={TAIL} x={tx} y={ty} />
              </g>
              <g className="tk-body">
                <Px map={f.open} className="tk-f-open" />
                <Px map={f.blink} className="tk-f-blink" />
                <Px map={f.eat} className="tk-f-eat" />
              </g>
            </svg>
          )}
        </div>
        {full &&
          ["z", "Z", "Z"].map((z, i) => (
            <span key={i} className="tk-zz" style={{ animationDelay: `${i}s` }}>
              {z}
            </span>
          ))}
        {fish > 0 && eating && (
          <span key={fish} className="tk-fish" aria-hidden>
            <svg viewBox="0 0 10 6" width="22" height="14">
              <path d="M1 3 C3 0, 6 0, 8 3 C6 6, 3 6, 1 3 Z M8 3 L10 1 L10 5 Z" fill="var(--accent-blue)" />
              <circle cx="3" cy="2.6" r="0.6" fill="var(--canvas)" />
            </svg>
          </span>
        )}
        <div ref={yarn} className="tk-yarn" aria-hidden style={{ transform: "translateX(90px)" }}>
          <svg viewBox="0 0 11 9">
            <Px map={YARN} />
          </svg>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 text-xs text-body">
        <span>{t.fullness}</span>
        <div className="h-2.5 flex-1 overflow-hidden rounded-[3px] bg-surface-strong" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t.fullness}>
          <i className="tk-feedbar block h-full" style={{ width: `${pct}%` }} />
        </div>
        <b className="tabular text-ink">{pct}%</b>
      </div>
      <p className="mt-1.5 text-center text-[13px] font-semibold text-ink">{full ? t.sleepHint : t.feedHint}</p>
    </div>
  );
}
