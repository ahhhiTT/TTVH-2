// TTVH2 Công việc: the corner widget, drawn on every page inside a closed shadow root
// so the page's CSS cannot change it and the page's scripts cannot read it.
// Collapsed: a small ring (Point earned / target) with the number of tasks left.
// Open: Point bar, next deadline, tasks grouped by deadline, tick in place.
(() => {
  if (window.top !== window || window.__ttvh2Widget) return;
  window.__ttvh2Widget = true;

  let dict = null; // messages of the site's language, once known
  const T = (k, ...a) => {
    const m = dict?.[k]?.message;
    if (!m) return chrome.i18n.getMessage(k, a.map(String)) || k;
    return m.replace(/\$p(\d)\$/g, (_, i) => String(a[Number(i) - 1] ?? ""));
  };
  const host = location.hostname;
  const pad = (n) => String(n).padStart(2, "0");
  const hm = (m) => (m >= 1440 ? "24:00" : `${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
  const pt = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const vnMinute = () => {
    const d = new Date(Date.now() + 7 * 3600_000);
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  };

  const el = document.createElement("ttvh2-widget");
  el.style.cssText = "all: initial; position: fixed; z-index: 2147483646;";
  const root = el.attachShadow({ mode: "closed" });

  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; font-family: Inter, "Segoe UI", system-ui, -apple-system, sans-serif; }
  .w { --bg:#fff; --ink:#171717; --body:#60646c; --muted:#999; --line:#dcdee0; --soft:#f5f5f7; --ok:#16a34a; --late:#f2b705; --lateText:#ab6400; --blue:#0d74ce;
       color: var(--ink); font-size: 13px; line-height: 1.35; }
  @media (prefers-color-scheme: dark) {
    .w { --bg:#171717; --ink:#ededed; --body:#a1a4aa; --muted:#7a7d83; --line:#2e2f33; --soft:#1f2023; --ok:#3fb950; --late:#e3b53b; --lateText:#e3b53b; --blue:#4aa3ff; }
  }
  .dot { width: 56px; height: 56px; border-radius: 999px; background: var(--bg); border: 1px solid var(--line);
         box-shadow: 0 10px 30px rgba(0,0,0,.18); display: grid; place-items: center; cursor: pointer; position: relative; padding: 0; }
  .dot:hover { transform: translateY(-2px); }
  .dot > svg { position: absolute; inset: 3px; }
  .dot b { font-size: 13px; font-weight: 700; color: var(--ink); }
  .dot .lt { position: absolute; top: -3px; right: -3px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: var(--late); color: #171717; font-size: 10.5px; font-weight: 700; display: grid; place-items: center; }
  .p { width: 330px; max-width: calc(100vw - 24px); max-height: min(560px, calc(100vh - 24px)); display: flex; flex-direction: column;
       background: var(--bg); border: 1px solid var(--line); border-radius: 18px; box-shadow: 0 18px 48px rgba(0,0,0,.22); overflow: hidden; }
  .p.enter { animation: in .18s cubic-bezier(.2,.7,.2,1); }
  @keyframes in { from { opacity: 0; transform: translateY(6px) scale(.98); } }
  .hd { display: flex; align-items: center; gap: 8px; padding: 10px 10px 10px 14px; border-bottom: 1px solid var(--line); cursor: grab; user-select: none; }
  .hd:active { cursor: grabbing; }
  .hd .t { flex: 1; min-width: 0; font-weight: 600; font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .hd .t small { font-weight: 500; color: var(--body); margin-left: 4px; }
  .ib { width: 28px; height: 28px; border-radius: 999px; border: 0; background: transparent; color: var(--body); display: grid; place-items: center; cursor: pointer; padding: 0; }
  .ib:hover { background: var(--soft); color: var(--ink); }
  .ib:focus-visible, button:focus-visible, input:focus-visible { outline: 2px solid var(--blue); outline-offset: 2px; }
  .sm { padding: 12px 14px; border-bottom: 1px solid var(--line); }
  .row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
  .big { font-size: 22px; font-weight: 700; letter-spacing: -.4px; }
  .big span { font-size: 13px; font-weight: 500; color: var(--body); }
  .bar { height: 8px; border-radius: 999px; background: var(--soft); overflow: hidden; margin: 8px 0 6px; position: relative; }
  .bar i { position: absolute; inset: 0 auto 0 0; border-radius: 999px; background: var(--blue); transition: width .5s cubic-bezier(.2,.7,.2,1); }
  .bar i.ok { background: var(--ok); }
  .bar i.lt { background: var(--late); border-radius: 0; }
  .bar i.ol { border-radius: 0; background: repeating-linear-gradient(135deg, var(--late) 0 3px, transparent 3px 6px); opacity: .9; }
  .lg { display: flex; flex-wrap: wrap; gap: 2px 10px; font-size: 11px; color: var(--body); margin-bottom: 4px; }
  .lg span { display: inline-flex; align-items: center; gap: 4px; }
  .lg i { display: inline-block; width: 9px; height: 9px; border-radius: 2px; }
  .lg .a { background: var(--blue); }
  .lg .b { background: var(--late); clip-path: polygon(50% 0, 100% 100%, 0 100%); border-radius: 0; }
  .lg .c { background: repeating-linear-gradient(135deg, var(--late) 0 2px, transparent 2px 4px); outline: 1px solid var(--late); }
  .nt { padding: 10px 14px 12px; border-bottom: 1px solid var(--line); display: grid; gap: 8px; background: var(--soft); }
  .nt input, .nt select { width: 100%; height: 32px; border-radius: 8px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); padding: 0 8px; font-size: 13px; }
  .nt .two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .nt label { display: grid; gap: 3px; font-size: 11px; font-weight: 600; color: var(--body); }
  .nt .bt { display: flex; gap: 6px; justify-content: flex-end; align-items: center; }
  .nt .bt span { flex: 1; font-size: 11.5px; color: var(--lateText); }
  .ok-msg { padding: 6px 14px; font-size: 12px; color: var(--ok); font-weight: 600; }
  .meta { color: var(--body); font-size: 12px; display: flex; flex-wrap: wrap; gap: 4px 10px; }
  .meta .lt { color: var(--lateText); font-weight: 600; }
  .due { margin-top: 8px; font-size: 12px; color: var(--body); }
  .due b { color: var(--ink); }
  .due .od { color: var(--lateText); font-weight: 600; }
  .tag { display: inline-block; margin-left: 6px; padding: 1px 6px; border-radius: 999px; border: 1px dashed var(--lateText); color: var(--lateText); font-size: 10.5px; font-weight: 600; }
  .ls { overflow: auto; padding: 4px 0 8px; }
  .g { padding: 8px 14px 2px; font-size: 11px; font-weight: 700; letter-spacing: .6px; text-transform: uppercase; color: var(--muted); display: flex; justify-content: space-between; }
  .g.now { color: var(--blue); }
  .g.past { color: var(--lateText); }
  .it { display: flex; align-items: flex-start; gap: 10px; padding: 6px 14px; transition: background-color .12s; }
  .it:hover { background: var(--soft); }
  .cb { flex: none; width: 20px; height: 20px; margin-top: 1px; border-radius: 6px; border: 1.5px solid var(--line); background: var(--bg); display: grid; place-items: center; cursor: pointer; padding: 0; color: #fff; transition: border-color .12s, background-color .12s; }
  .cb:hover { border-color: var(--ok); }
  .cb.on { background: var(--ok); border-color: var(--ok); }
  .cb.on.just svg { animation: pop .26s cubic-bezier(.2,1.4,.4,1); }
  .cb.on.just path { stroke-dasharray: 12; animation: draw .26s ease-out .06s both; }
  .cb[disabled] { opacity: .5; cursor: default; }
  @keyframes pop { 0% { transform: scale(.6); } 60% { transform: scale(1.15); } }
  @keyframes draw { from { stroke-dashoffset: 12; } to { stroke-dashoffset: 0; } }
  .nm { flex: 1; min-width: 0; }
  .nm div { overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .it.done .nm div { text-decoration: line-through; color: var(--muted); }
  .nm small { display: block; color: var(--body); font-size: 11.5px; margin-top: 1px; }
  .nm small .lt { color: var(--lateText); font-weight: 600; }
  .pts { flex: none; font-size: 11.5px; color: var(--body); font-variant-numeric: tabular-nums; margin-top: 2px; }
  .btn { height: 30px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); font-weight: 600; font-size: 12.5px; cursor: pointer; }
  .btn:hover { background: var(--soft); }
  .btn.pr { background: var(--ink); color: var(--bg); border-color: var(--ink); }
  .ft { display: flex; gap: 6px; align-items: center; padding: 8px 10px; border-top: 1px solid var(--line); }
  .ft .up { flex: 1; color: var(--muted); font-size: 11px; padding-left: 4px; }
  .msg { padding: 18px 14px; color: var(--body); display: grid; gap: 10px; justify-items: start; }
  .err { color: var(--lateText); font-size: 12px; padding: 0 14px 6px; }
  /* Pixel cat: the same drawing and colours as the cat on /tasks (fixed art colours, both themes). */
  .w { --cat-line:#34353d; --cat-fur:#a9adb7; --cat-belly:#eef0f4; --cat-pink:#ffa9bf; --cat-eye:#ffffff; --cat-yarn:#ff7aa2; --cat-yarn-2:#ffd3e0; --fish:#0d74ce; }
  @media (prefers-color-scheme: dark) { .w { --fish:#5aa9f0; } }
  .px { display: block; overflow: visible; shape-rendering: crispEdges; }
  .f-blink, .f-eat { opacity: 0; }
  .play .f-open { animation: blink-a 4s steps(1) infinite; }
  .play .f-blink { animation: blink-b 4s steps(1) infinite; }
  .eat .f-open { animation: chomp-b .3s steps(1) infinite; }
  .eat .f-eat { animation: chomp-a .3s steps(1) infinite; }
  .tail { animation: swish 1.2s ease-in-out infinite alternate; }
  .run .body { animation: bob .22s steps(2) infinite; }
  .play .body { animation: bob .5s steps(2) infinite; }
  @keyframes blink-a { 0%, 92%, 100% { opacity: 1; } 93%, 97% { opacity: 0; } }
  @keyframes blink-b { 0%, 92%, 100% { opacity: 0; } 93%, 97% { opacity: 1; } }
  @keyframes chomp-a { 0% { opacity: 1; } 50% { opacity: 0; } }
  @keyframes chomp-b { 0% { opacity: 0; } 50% { opacity: 1; } }
  @keyframes swish { from { transform: rotate(-14deg); } to { transform: rotate(16deg); } }
  @keyframes bob { 50% { transform: translateY(-.5px); } }
  @keyframes breathe { 50% { transform: scale(1.04, 1.07); } }
  .sleep .px { transform-origin: 50% 100%; animation: breathe 2.6s ease-in-out infinite; }

  /* Collapsed: cat sits inside the Point ring. */
  .dot.cat-on { width: 64px; height: 64px; overflow: visible; }
  .dot.cat-on .kit { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -48%); }
  .dot.cat-on .cnt { position: absolute; bottom: -6px; left: 50%; transform: translateX(-50%); min-width: 22px; height: 18px; padding: 0 6px; border-radius: 999px;
    background: var(--ink); color: var(--bg); font-size: 11px; font-weight: 700; display: grid; place-items: center; }

  /* Open: the cat lives on the roof of the panel. */
  .pw { position: relative; padding-top: 46px; }
  .pw.nocat { padding-top: 0; }
  .pw .p { position: relative; z-index: 1; max-height: min(560px, calc(100vh - 70px)); }
  .roofw { position: absolute; left: 0; top: 0; width: 100%; z-index: 3; pointer-events: none; }
  .roof { position: relative; height: 46px; }
  .kc { position: absolute; bottom: -2px; left: 0; pointer-events: auto; cursor: pointer; transition: left 1s linear; }
  .kc .flip { transform-origin: 50% 100%; transition: transform .25s; }
  .kc.jump .flip { animation: jump .6s cubic-bezier(.3,.9,.5,1); }
  @keyframes jump { 35% { translate: 0 -22px; } 70% { translate: 0 0; scale: 1.1 .88; } 100% { translate: 0 0; scale: 1 1; } }
  .kc.climb-r { transform-origin: 100% 100%; transition: transform .9s ease-in-out, left 1s linear; }
  .kc.climb-l { transform-origin: 0% 100%; transition: transform .9s ease-in-out, left 1s linear; }
  .yarn { position: absolute; bottom: -1px; width: 15px; height: 12px; transition: left 1.2s cubic-bezier(.15,.75,.3,1); }
  .yarn .px { transition: transform 1.2s cubic-bezier(.15,.75,.3,1); transform-origin: 4.5px 4.5px; }
  .bub { position: absolute; bottom: calc(100% + 4px); left: 50%; transform: translateX(-50%); white-space: nowrap; border: 2px solid var(--cat-line); border-radius: 4px;
    background: #fff; color: var(--cat-line); padding: 2px 8px; font-size: 11.5px; font-weight: 700; box-shadow: 2px 2px 0 rgba(52,53,61,.2); pointer-events: none; animation: in .15s ease-out; }
  .fish { position: absolute; width: 18px; height: 11px; animation: fish .7s ease-in forwards; }
  @keyframes fish { from { transform: translateY(-46px) rotate(-40deg); opacity: 0; } 30% { opacity: 1; } to { transform: translateY(6px) rotate(20deg) scale(.6); opacity: 0; } }
  .zz { position: absolute; font-weight: 800; font-size: 12px; color: var(--cat-line); opacity: 0; animation: zz 3s ease-out infinite; }
  @media (prefers-color-scheme: dark) { .zz { color: #d7d9df; } }
  @keyframes zz { 0% { transform: translate(0, 0); opacity: 0; } 20% { opacity: 1; } 100% { transform: translate(18px, -30px); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
  `;

  const ICON = {
    min: '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 7h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    x: '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M4 4l6 6M10 4l-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    plus: '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M7 2.5v9M2.5 7h9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    re: '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M11.5 7a4.5 4.5 0 1 1-1.3-3.2M11.5 2v2.5H9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    out: '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M8 2.5h3.5V6M11.5 2.5L6.5 7.5M10 8.5v3H2.5V4h3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    check: '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M2.5 6.3 L5 8.6 L9.6 3.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  // ---------- Pixel cat (same maps as src/components/tasks/pixel-cat.tsx) ----------
  const PXC = { K: "var(--cat-line)", G: "var(--cat-fur)", L: "var(--cat-belly)", P: "var(--cat-pink)", Y: "var(--cat-eye)", R: "var(--cat-yarn)", S: "var(--cat-yarn-2)" };
  const SIT = ["..K........K..", ".KPK......KPK.", ".KGGKKKKKKGGK.", "KGGGGGGGGGGGGK", "KGGYKGGGGYKGGK", "KGGKKGGGGKKGGK", "KPGGGLPPLGGGPK", ".KGGGLLLLGGGK.", ".KGGLLLLLLGGK.", ".KGLLLLLLLLGK.", ".KGLLLLLLLLGK.", ".KGGLKLLKLGGK.", "..KKKKKKKKKK.."];
  const FAT = ["...K........K...", "..KPK......KPK..", "..KGGKKKKKKGGK..", ".KGGGGGGGGGGGGK.", ".KGGYKGGGGYKGGK.", ".KGGKKGGGGKKGGK.", ".KPGGGLPPLGGGPK.", "KGGGGLLLLLLGGGGK", "KGGLLLLLLLLLLGGK", "KGLLLLLLLLLLLLGK", "KGLLLLLLLLLLLLGK", "KGGLLLLLLLLLLGGK", ".KGGLKLLLLKLGGK.", "..KKKKKKKKKKKK.."];
  const swap = (m, rows) => m.map((r, i) => rows[i] ?? r);
  const FRAMES = {
    sit: { open: SIT, blink: swap(SIT, { 4: "KGGGGGGGGGGGGK", 5: "KGKKGGGGGGKKGK" }), eat: swap(SIT, { 7: ".KGGGLKKLGGGK.", 8: ".KGGLKPPKLGGK." }) },
    fat: { open: FAT, blink: swap(FAT, { 4: ".KGGGGGGGGGGGGK.", 5: ".KGKKGGGGGGKKGK." }), eat: swap(FAT, { 7: "KGGGGLLKKLLGGGGK", 8: "KGGLLLKPPKLLLGGK" }) },
  };
  const TAIL = ["..KK", ".KGK", ".KGK", "KGK.", "KK.."];
  const LIE = ["..K.....K.........", ".KPK...KPK........", ".KGGKKKGGK........", "KGGGGGGGGGKKKKK...", "KGKKGGGKKGGGGGGKK.", "KPGGGLPLGGPGGGGGGK", ".KGGLLLLLGGGGGGGGK", ".KGLLLLLLLLLLGGGGK", "..KLLLLLLLLLLLGGK.", "...KKKKKKKKKKKKK.."];
  const YARN = ["..KKKKK....", ".KRSSRRK...", "KRRRRSSRK..", "KSSRRRRSK..", "KRRSSRRRK..", "KRRRRSSRK..", "KSRRRRRSK..", ".KSSRRRK...", "..KKKKKRRRR"];
  function px(map, x = 0, y = 0, cls = "") {
    let out = "";
    map.forEach((row, ry) => {
      let rx = 0;
      while (rx < row.length) {
        const c = row[rx];
        if (c === ".") { rx++; continue; }
        let n = 1;
        while (row[rx + n] === c) n++;
        out += `<rect x="${x + rx}" y="${y + ry}" width="${n}" height="1" fill="${PXC[c]}"/>`;
        rx += n;
      }
    });
    return `<g class="${cls}">${out}</g>`;
  }
  // Fullness as on /tasks: share of today's tasks done.
  const pctOf = (d) => (d && d.summary.n ? Math.round((d.summary.done / d.summary.n) * 100) : 0);
  const isFull = (d) => !!d && d.summary.n > 0 && d.summary.done === d.summary.n;
  // The cat drawing; w = width in px. Grows with fullness like the web cat.
  function kitty(d, w) {
    if (isFull(d)) return `<svg class="px" width="${Math.round(w * 1.25)}" height="${Math.round((w * 1.25 * 10) / 18)}" viewBox="0 0 18 10" aria-hidden="true">${px(LIE)}</svg>`;
    const fat = pctOf(d) >= 60;
    const f = fat ? FRAMES.fat : FRAMES.sit;
    const vw = fat ? 19 : 17, vh = fat ? 14 : 13, tx = fat ? 14 : 12, ty = fat ? 8 : 7;
    return `<svg class="px" width="${w}" height="${Math.round((w * vh) / vw)}" viewBox="0 0 ${vw} ${vh}" aria-hidden="true">
      <g class="tail" style="transform-origin:${tx + 0.5}px ${ty + 5}px">${px(TAIL, tx, ty)}</g>
      <g class="body">${px(f.open, 0, 0, "f-open")}${px(f.blink, 0, 0, "f-blink")}${px(f.eat, 0, 0, "f-eat")}</g></svg>`;
  }
  const catW = (d) => { const p = pctOf(d); return Math.round(p >= 60 ? 42 + (p - 60) * 0.25 : 30 + p * 0.2); };
  const FISH = '<svg class="px" viewBox="0 0 10 6" width="18" height="11"><path d="M1 3 C3 0, 6 0, 8 3 C6 6, 3 6, 1 3 Z M8 3 L10 1 L10 5 Z" fill="var(--fish)"/><circle cx="3" cy="2.6" r=".6" fill="#fff"/></svg>';
  const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // The page part is redrawn on every update; the roof (where the cat roams) is not,
  // so the cat keeps walking between updates.
  root.innerHTML = `<style>${CSS}</style><div class="ui"></div><div class="w roofw" hidden><div class="roof"></div></div>`;
  const ui = root.querySelector(".ui");

  const state = { form: { open: false, name: "", store: "", level: "C2", start: "", err: "", busy: false }, okMsg: "", open: false, cat: true, data: null, error: null, at: 0, ask: null, busy: new Set(), err: null, pos: { corner: "br", x: 20, y: 20 } };

  function place() {
    const { corner, x, y } = state.pos;
    el.style.top = el.style.bottom = el.style.left = el.style.right = "auto";
    el.style[corner[0] === "t" ? "top" : "bottom"] = `${y}px`;
    el.style[corner[1] === "l" ? "left" : "right"] = `${x}px`;
    // Keep it on screen after a resize or on a small window.
    requestAnimationFrame(() => {
      if (!el.isConnected) return;
      const r = el.getBoundingClientRect();
      if (r.right > innerWidth || r.left < 0 || r.bottom > innerHeight || r.top < 0) {
        el.style.left = el.style.top = "auto";
        el.style.right = el.style.bottom = "12px";
      }
    });
  }

  function ring(ratio, px = 50) {
    const r = 23, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, ratio));
    return `<svg width="${px - 6}" height="${px - 6}" viewBox="0 0 50 50" aria-hidden="true">
      <circle cx="25" cy="25" r="${r}" fill="none" stroke="var(--soft)" stroke-width="4"/>
      <circle cx="25" cy="25" r="${r}" fill="none" stroke="${v >= 1 ? "var(--ok)" : "var(--blue)"}" stroke-width="4" stroke-linecap="round"
        stroke-dasharray="${c * v} ${c}" transform="rotate(-90 25 25)"/></svg>`;
  }

  function nextDue(d) {
    const now = vnMinute();
    const open = d.groups.flatMap((g) => g.items).filter((t) => t.status !== "done" && t.due !== null);
    if (!open.length) return null;
    const ahead = open.filter((t) => t.due > now);
    const due = Math.min(...(ahead.length ? ahead : open).map((t) => t.due));
    return { due, mins: due - now };
  }

  // Point bar: on time (blue / green at target), done late (yellow), still late and open (yellow stripes).
  function bar(d) {
    const items = d.groups.flatMap((g) => g.items);
    const sum = (f) => items.filter(f).reduce((a, t) => a + t.pts, 0);
    const onTime = sum((t) => t.status === "done" && !t.doneLate);
    const doneLate = sum((t) => t.status === "done" && t.doneLate);
    const openLate = sum((t) => t.status !== "done" && t.late);
    const scale = Math.max(d.target || 1, onTime + doneLate + openLate);
    const w = (v) => `${Math.min(100, (v / scale) * 100)}%`;
    const reached = onTime + doneLate >= d.target;
    const lateTasks = items.filter((t) => t.status !== "done" && t.late).length;
    return `<div class="bar" role="img" aria-label="${esc(T("barAria", pt(onTime), pt(doneLate), lateTasks))}">
        <i class="${reached && !doneLate ? "ok" : ""}" style="width:${w(onTime)}"></i>
        <i class="lt" style="left:${w(onTime)};width:${w(doneLate)}"></i>
        <i class="ol" style="left:${w(onTime + doneLate)};width:${w(openLate)}"></i></div>
      ${doneLate || openLate ? `<div class="lg"><span><i class="a"></i>${esc(T("lgOnTime", pt(onTime)))}</span>${doneLate ? `<span><i class="b"></i>${esc(T("lgDoneLate", pt(doneLate)))}</span>` : ""}${openLate ? `<span><i class="c"></i>${esc(T("lgOpenLate", lateTasks))}</span>` : ""}</div>` : ""}`;
  }

  // "Tạo task": name, store, level, optional time (today). Values live in state so a refresh keeps them.
  function slots(now) {
    const out = [];
    for (let m = Math.max(480, Math.ceil(now / 15) * 15); m <= 1035; m += 15) out.push(m);
    return out;
  }
  function newForm(d) {
    const f = state.form;
    const lv = d.levels || [];
    return `<form class="nt" data-f>
      <input name="name" maxlength="300" placeholder="${esc(T("ntName"))}" value="${esc(f.name)}" required>
      <div class="two">
        <label>${esc(T("ntStore"))}<select name="store"><option value="">${esc(T("ntNoStore"))}</option>${(d.stores || []).map((x) => `<option value="${esc(x.id)}" ${f.store === x.id ? "selected" : ""}>${esc(x.label)}</option>`).join("")}</select></label>
        <label>${esc(T("ntLevel"))}<select name="level">${lv.map((l) => `<option value="${esc(l.code)}" ${f.level === l.code ? "selected" : ""}>${esc(T("ntLevelOpt", l.code.slice(1), pt(l.points), l.minutes))}</option>`).join("")}</select></label>
      </div>
      <label>${esc(T("ntTime"))}<select name="start"><option value="">${esc(T("ntNoTime"))}</option>${slots(vnMinute()).map((m) => `<option value="${m}" ${String(f.start) === String(m) ? "selected" : ""}>${hm(m)}</option>`).join("")}</select></label>
      <div class="bt"><span role="alert">${esc(f.err || "")}</span><button type="button" class="btn" data-a="ntCancel">${esc(T("cancel"))}</button><button class="btn pr" ${f.busy ? "disabled" : ""}>${esc(T("ntCreate"))}</button></div>
    </form>`;
  }

  function render() {
    const d = state.data;
    const wrap = `<div class="w">`;
    if (!state.open) {
      const left = d ? d.summary.n - d.summary.done : null;
      const label = `${T("expand")}${left === null ? "" : ` (${left})`}`;
      ui.innerHTML = state.cat
        ? `${wrap}<button class="dot cat-on" data-a="expand" title="${esc(label)}" aria-label="${esc(label)}">
          ${ring(d ? d.summary.earned / d.target : 0, 64)}<span class="kit ${isFull(d) ? "sleep" : "play"}">${kitty(d, isFull(d) ? 30 : 30)}</span>
          ${left === null || left === 0 ? "" : `<span class="cnt">${esc(left)}</span>`}
          ${d && d.summary.late ? `<span class="lt">${esc(d.summary.late)}</span>` : ""}</button></div>`
        : `${wrap}<button class="dot" data-a="expand" title="${esc(label)}" aria-label="${esc(label)}">
          ${ring(d ? d.summary.earned / d.target : 0)}<b>${left === null ? "·" : esc(left)}</b>
          ${d && d.summary.late ? `<span class="lt">${esc(d.summary.late)}</span>` : ""}</button></div>`;
      roofOff();
      return;
    }
    let body = "";
    if (state.error === "signin") {
      body = `<div class="msg">${esc(T("signin"))}<button class="btn pr" data-a="signin">${esc(T("signinBtn"))}</button></div>`;
    } else if (state.error === "outdated") {
      body = `<div class="msg">${esc(T("outdated"))}<button class="btn" data-a="refresh">${esc(T("retry"))}</button></div>`;
    } else if (state.error) {
      body = `<div class="msg">${esc(T("offline"))}<button class="btn" data-a="refresh">${esc(T("retry"))}</button></div>`;
    } else if (!d) {
      body = `<div class="msg">…</div>`;
    } else {
      const s = d.summary;
      const nd = nextDue(d);
      body += `<div class="sm">
        <div class="row"><div class="big">${esc(pt(s.earned))} <span>/ ${esc(d.target)} P</span></div>
          <div class="meta">${esc(T("plan", pt(s.plan)))}${d.sample ? `<span class="tag">${esc(T("sample"))}</span>` : ""}</div></div>
        ${bar(d)}
        <div class="meta"><span>${esc(T("doneOf", s.done, s.n))}</span>${s.late ? `<span class="lt">&#9670; ${esc(T("late", s.late))}</span>` : ""}</div>
        ${nd ? `<div class="due">${esc(T("nextDue", ""))}<b>${esc(hm(nd.due))}</b> · ${nd.mins > 0 ? esc(T("left", nd.mins >= 60 ? `${Math.floor(nd.mins / 60)}h${pad(nd.mins % 60)}` : `${nd.mins}'`)) : `<span class="od">${esc(T("overdue"))}</span>`}</div>` : ""}
      </div>`;
      if (state.form.open && !d.checkedOut) body += newForm(d);
      if (state.okMsg) body += `<div class="ok-msg" role="status">${esc(state.okMsg)}</div>`;
      if (!d.workday) body += `<div class="msg">${esc(T("notWorkday"))}</div>`;
      else if (!s.n) body += `<div class="msg">${esc(T("noTasks"))}</div>`;
      else {
        const now = vnMinute();
        const cur = d.groups.find((g) => g.due !== null && toMin(g.due) > now && g.items.some((t) => t.status !== "done"));
        body += `<div class="ls">`;
        if (s.done === s.n) body += `<div class="msg">${esc(T("allDone"))}</div>`;
        for (const g of d.groups) {
          const gm = g.due === null ? null : toMin(g.due);
          const openN = g.items.filter((t) => t.status !== "done").length;
          const cls = cur && g === cur ? "now" : gm !== null && gm <= now && openN ? "past" : "";
          body += `<div class="g ${cls}"><span>${esc(g.due === null ? T("noTime") : T("dueAt", g.due))}</span><span>${g.items.length - openN}/${g.items.length}</span></div>`;
          for (const t of g.items) {
            const on = t.status === "done";
            const busy = state.busy.has(t.key);
            const sub = [t.meeting ? T("meeting") : t.store, t.start !== null ? `${hm(t.start)}${t.end !== null ? `–${hm(t.end)}` : ""}` : null].filter(Boolean).join(" · ");
            body += `<div class="it ${on ? "done" : ""}">
              <button class="cb ${on ? "on" : ""}${state.just === t.key ? " just" : ""}" data-a="tick" data-k="${esc(t.key)}" ${busy || d.checkedOut ? "disabled" : ""}
                aria-label="${esc(on ? T("untick") : T("tick"))}: ${esc(t.name)}">${on ? ICON.check : ""}</button>
              <div class="nm"><div title="${esc(t.name)}">${esc(t.name)}</div>
                <small>${esc(sub)}${t.late ? ` · <span class="lt">&#9670; ${esc(T("overdue"))}</span>` : ""}</small></div>
              <div class="pts">${esc(pt(t.pts))} P</div></div>`;
          }
        }
        body += `</div>`;
      }
    }
    const day = d ? `${d.day.slice(8, 10)}/${d.day.slice(5, 7)}` : "";
    // Keep the list where the person scrolled it, and keep focus on the box they used.
    const prevTop = ui.querySelector(".ls")?.scrollTop ?? 0;
    const focusKey = root.activeElement?.dataset?.k;
    const focusField = root.activeElement?.closest?.("[data-f]") ? root.activeElement.name : null;
    const enter = state.enter;
    state.enter = false;
    ui.innerHTML = `${wrap}<div class="pw${state.cat ? "" : " nocat"}"><div class="p${enter ? " enter" : ""}" role="dialog" aria-label="${esc(T("name"))}">
      <div class="hd" data-drag>
        <div class="t">${esc(T("today"))}<small>${esc(day)}</small></div>
        ${d && !d.checkedOut ? `<button class="ib" data-a="ntOpen" title="${esc(T("newTask"))}" aria-label="${esc(T("newTask"))}">${ICON.plus}</button>` : ""}
        <button class="ib" data-a="refresh" title="${esc(T("refresh"))}" aria-label="${esc(T("refresh"))}">${ICON.re}</button>
        <button class="ib" data-a="collapse" title="${esc(T("collapse"))}" aria-label="${esc(T("collapse"))}">${ICON.min}</button>
        <button class="ib" data-a="hide" title="${esc(T("hideSite"))}" aria-label="${esc(T("hideSite"))}">${ICON.x}</button>
      </div>
      ${state.err ? `<div class="err" role="alert">${esc(state.err)}</div>` : ""}
      ${body}
      <div class="ft"><span class="up">${state.at ? esc(T("updated", hm(Math.floor(((state.at / 60000 + 7 * 60) % 1440))))) : ""}</span>
        <button class="btn" data-a="open">${ICON.out} ${esc(T("open"))}</button></div>
    </div></div></div>`;
    const ls = ui.querySelector(".ls");
    if (ls && !enter) ls.scrollTop = prevTop;
    if (focusKey) ui.querySelector(`.cb[data-k="${window.CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
    if (focusField) {
      const n = ui.querySelector(`[data-f] [name="${focusField}"]`);
      n?.focus({ preventScroll: true });
      if (n?.setSelectionRange) n.setSelectionRange(n.value.length, n.value.length);
    }
    roofOn();
  }
  const toMin = (s) => (s === "24:00" ? 1440 : Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5)));

  // ---------- The cat on the roof of the open panel ----------
  const roofCat = (() => {
    const wrapEl = root.querySelector(".roofw");
    const roof = wrapEl.firstElementChild;
    let epoch = 0; // bumped to cut short whatever the cat is doing (a fish arrived, the panel closed)
    let on = false, timer = 0, x = 60, dir = 1, busy = false, key = "", kc = null, yarnEl = null, yarnX = 220, yarnRot = 0, sayT = 0;
    const W = () => roof.clientWidth || 330;
    const cw = () => kc?.offsetWidth || 30;
    const later = (ms) => {
      const g = epoch;
      return new Promise((ok, stop) => setTimeout(() => (g === epoch && kc ? ok() : stop(new Error("stop"))), ms));
    };

    function say(text, ms = 2200) {
      if (!kc) return;
      kc.querySelector(".bub")?.remove();
      const b = document.createElement("div");
      b.className = "bub";
      b.textContent = text;
      kc.append(b);
      clearTimeout(sayT);
      sayT = setTimeout(() => b.remove(), ms);
    }
    function draw() {
      const d = state.data, full = isFull(d), w = catW(d);
      const k = `${full}|${w}|${pctOf(d) >= 60}`;
      if (k === key && kc) return;
      key = k;
      x = Math.min(x, W() - 50);
      roof.innerHTML = `${full ? "" : `<div class="yarn" style="left:${yarnX}px"><svg class="px" viewBox="0 0 11 9" width="15" height="12" style="transform:rotate(${yarnRot}deg)">${px(YARN)}</svg></div>`}
        <div class="kc ${full ? "sleep" : "play"}" style="left:${x}px"><div class="flip" style="transform:scaleX(${dir})">${kitty(d, full ? 34 : w)}</div></div>
        ${full ? [0, 1, 2].map((i) => `<span class="zz" style="left:${x + 10}px;bottom:18px;animation-delay:${i}s">${i ? "Z" : "z"}</span>`).join("") : ""}`;
      kc = roof.querySelector(".kc");
      yarnEl = roof.querySelector(".yarn");
      kc.addEventListener("click", () => say(isFull(state.data) ? T("catSleepPoke") : pick([T("catPoke1"), T("catPoke2"), T("catPoke3")]), 2400));
    }
    const face = (dd) => {
      dir = dd;
      kc.querySelector(".flip").style.transform = `scaleX(${dir})`;
    };
    async function walk(tx) {
      tx = Math.max(0, Math.min(W() - cw(), tx));
      const dist = Math.abs(tx - x);
      if (dist < 4) return;
      face(tx < x ? -1 : 1);
      kc.classList.add("run");
      kc.style.transitionDuration = `${Math.max(0.4, dist / 70)}s`;
      kc.style.left = `${tx}px`;
      x = tx;
      await later(Math.max(400, (dist / 70) * 1000) + 30);
      kc?.classList.remove("run");
    }
    async function jump() {
      kc.classList.add("jump");
      await later(620);
      kc?.classList.remove("jump");
    }
    // Climb down the side of the panel and back up.
    async function climb() {
      const right = Math.random() < 0.6;
      await walk(right ? W() - cw() : 0);
      if (!on || !kc) return;
      face(right ? 1 : -1);
      kc.classList.add(right ? "climb-r" : "climb-l", "run");
      kc.style.transform = right ? "rotate(90deg)" : "rotate(-90deg)";
      await later(950);
      if (!kc) return;
      kc.style.transform = right ? "rotate(90deg) translateX(34px)" : "rotate(-90deg) translateX(-34px)";
      await later(1100);
      if (!kc) return;
      kc.style.transform = right ? "rotate(90deg)" : "rotate(-90deg)";
      await later(1000);
      if (!kc) return;
      kc.style.transform = "";
      await later(900);
      kc?.classList.remove("climb-r", "climb-l", "run");
      face(right ? -1 : 1);
    }
    async function kick() {
      if (!yarnEl) return;
      const side = yarnX > x ? 1 : -1;
      await walk(yarnX - side * (cw() + 2));
      if (!on || !yarnEl) return;
      face(side);
      const nx = Math.max(0, Math.min(W() - 16, yarnX + side * (60 + Math.random() * 120) * (Math.random() < 0.3 ? -1 : 1)));
      yarnRot += (nx - yarnX) * 2.4;
      yarnX = nx;
      yarnEl.style.left = `${nx}px`;
      yarnEl.firstElementChild.style.transform = `rotate(${yarnRot}deg)`;
      if (Math.random() < 0.5) say(pick([T("catKick1"), T("catKick2")]), 1500);
      await jump();
    }
    async function act() {
      if (!on || busy || !kc || document.hidden || reducedMotion() || isFull(state.data) || kc.classList.contains("eat")) return;
      busy = true;
      try {
        const r = Math.random();
        if (r < 0.34) await walk(Math.random() * W());
        else if (r < 0.5) await jump();
        else if (r < 0.68) await climb();
        else if (r < 0.84) await kick();
        else say(pick([T("catHungry1"), T("catHungry2"), T("catHungry3"), T("catHungry4")]), 2400);
      } catch {
        // interrupted
      } finally {
        busy = false;
      }
    }
    return {
      on() {
        if (!state.cat || !state.open) return this.off();
        const pw = ui.querySelector(".pw");
        if (!pw) return;
        wrapEl.hidden = false;
        draw();
        if (!on) {
          on = true;
          timer = setInterval(act, 3200);
        }
      },
      off() {
        epoch++;
        on = false;
        clearInterval(timer);
        wrapEl.hidden = true;
        roof.innerHTML = "";
        kc = null;
        key = "";
      },
      cheer() {
        if (on && kc) say(T("catNewTask"), 2000);
      },
      // A task was done: a fish drops onto the roof and the cat eats it.
      async eat(points) {
        if (!on || !kc) return;
        // Stop climbing / walking and sit up on the roof to eat.
        epoch++;
        kc.classList.remove("climb-r", "climb-l", "run", "jump");
        kc.style.transform = "";
        say(T("catEat", pt(points)), 2200);
        if (reducedMotion()) return;
        const f = document.createElement("div");
        f.className = "fish";
        f.style.left = `${x + cw() / 2 - 9}px`;
        f.style.bottom = `${kc.offsetHeight - 4}px`;
        f.innerHTML = FISH;
        roof.append(f);
        setTimeout(() => f.remove(), 750);
        kc.classList.replace("play", "eat");
        const k = kc;
        setTimeout(() => k.classList.replace("eat", "play"), 1300);
      },
    };
  })();
  function roofOn() { roofCat.on(); }
  function roofOff() { roofCat.off(); }

  async function load(force) {
    const r = await chrome.runtime.sendMessage({ type: "day", force }).catch(() => null);
    if (!r) {
      // The extension was reloaded or updated: this copy of the widget can no longer reach it.
      state.error = "offline";
      return render();
    }
    if (r.data?.locale && dict?.__loc !== r.data.locale) {
      dict = await chrome.runtime.sendMessage({ type: "messages", locale: r.data.locale }).catch(() => null);
      if (dict) dict.__loc = r.data.locale;
    }
    state.data = r.data ?? null;
    const sig = JSON.stringify([r.data ?? null, r.error ?? null, state.err]);
    state.error = r.error ?? null;
    state.at = r.at;
    if (sig === state.sig && state.open) {
      const up = ui.querySelector(".up");
      if (up) up.textContent = T("updated", hm(Math.floor((state.at / 60000 + 7 * 60) % 1440)));
      return;
    }
    state.sig = sig;
    render();
  }

  async function doTick(key) {
    const d = state.data;
    const t = d?.groups.flatMap((g) => g.items).find((x) => x.key === key);
    if (!t) return;
    const done = t.status !== "done";
    state.busy.add(key);
    state.err = null;
    t.status = done ? "done" : "todo"; // instant feedback, corrected by the reload
    state.just = done ? key : null;
    render();
    const r = await chrome.runtime.sendMessage({ type: "tick", day: d.day, key, done }).catch(() => null);
    state.busy.delete(key);
    if (!r?.ok)
      state.err =
        r?.error === "locked" ? T("locked")
        : r?.error === "forbidden" ? T("signin")
        : r?.error === "reason" ? T("needReason") // the site still asks for a late reason (older version of the site)
        : T("saveFail");
    await load(true);
    if (r?.ok && done) roofCat.eat(t.pts); // a fish for every task done
    setTimeout(() => { if (state.just === key) state.just = null; }, 400);
  }

  root.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-a]");
    if (!b) return;
    const a = b.dataset.a;
    if (a === "expand") { state.open = true; state.enter = true; save(); render(); load(false); }
    else if (a === "collapse") { state.open = false; save(); render(); }
    else if (a === "refresh") load(true);
    else if (a === "ntOpen") {
      state.form.open = !state.form.open;
      state.form.err = "";
      if (state.form.open && !state.form.store && state.data?.stores?.length === 1) state.form.store = state.data.stores[0].id;
      render();
      if (state.form.open) ui.querySelector('[data-f] [name="name"]')?.focus();
    } else if (a === "ntCancel") { state.form.open = false; render(); }
    else if (a === "open") chrome.runtime.sendMessage({ type: "open", path: "/tasks" });
    else if (a === "signin") chrome.runtime.sendMessage({ type: "open", path: "/login" });
    else if (a === "tick") doTick(b.dataset.k);
    else if (a === "hide") hideHere();
  });
  root.addEventListener("input", (e) => {
    const n = e.target;
    if (!n.closest?.("[data-f]")) return;
    state.form[n.name] = n.value;
  });
  root.addEventListener("change", (e) => {
    const n = e.target;
    if (n.closest?.("[data-f]")) state.form[n.name] = n.value;
  });
  root.addEventListener("submit", async (e) => {
    if (!e.target.matches?.("[data-f]")) return;
    e.preventDefault();
    const f = state.form;
    if (!f.name.trim()) return;
    const lv = (state.data.levels || []).find((l) => l.code === f.level);
    const start = f.start === "" ? null : Number(f.start);
    f.busy = true;
    f.err = "";
    render();
    const r = await chrome.runtime.sendMessage({
      type: "create",
      task: { name: f.name.trim(), storeId: f.store || null, level: f.level, start, end: start === null ? null : Math.min(1440, start + (lv ? lv.minutes : 15)) },
    }).catch(() => null);
    f.busy = false;
    if (r?.ok) {
      state.form = { open: false, name: "", store: f.store, level: f.level, start: "", err: "", busy: false };
      state.okMsg = T("ntCreated");
      setTimeout(() => { state.okMsg = ""; render(); }, 2500);
      await load(true);
      roofCat.cheer();
    } else {
      f.err = r?.error === "forbidden" ? T("signin") : T("saveFail");
      render();
    }
  });
  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.open) { state.open = false; save(); render(); }
  });

  // Drag by the header (or the collapsed dot); on release, stick to the nearest corner.
  let drag = null;
  root.addEventListener("pointerdown", (e) => {
    const h = e.target.closest?.("[data-drag], .dot");
    if (!h || e.target.closest?.(".ib")) return;
    const r = el.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false, sx: e.clientX, sy: e.clientY };
  });
  window.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
    drag.moved = true;
    el.style.right = el.style.bottom = "auto";
    el.style.left = `${Math.max(0, Math.min(innerWidth - 60, e.clientX - drag.dx))}px`;
    el.style.top = `${Math.max(0, Math.min(innerHeight - 60, e.clientY - drag.dy))}px`;
  }, true);
  window.addEventListener("pointerup", (e) => {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    if (!moved) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const top = r.top + r.height / 2 < innerHeight / 2, left = r.left + r.width / 2 < innerWidth / 2;
    state.pos = { corner: `${top ? "t" : "b"}${left ? "l" : "r"}`, x: Math.max(8, left ? r.left : innerWidth - r.right), y: Math.max(8, top ? r.top : innerHeight - r.bottom) };
    place();
    save();
    // A drag of the dot must not also open it.
    root.querySelector(".dot")?.addEventListener("click", (ev) => ev.stopImmediatePropagation(), { once: true, capture: true });
  }, true);

  function save() { chrome.storage.local.set({ pos: state.pos, open: state.open }); }

  async function hideHere() {
    const { hidden = [] } = await chrome.storage.sync.get({ hidden: [] });
    if (!hidden.includes(host)) await chrome.storage.sync.set({ hidden: [...hidden, host] });
    el.remove();
  }

  let shown = false;
  function show() {
    if (shown) return;
    shown = true;
    place();
    render();
    (document.body || document.documentElement).appendChild(el);
    load(false);
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type !== "toggle") return;
    if (!shown || !el.isConnected || msg.show) {
      shown = false;
      state.open = true;
      state.enter = true;
      show();
    } else {
      el.remove();
    }
  });

  (async () => {
    const [{ pos, open }, { auto, hidden, cat }] = await Promise.all([
      chrome.storage.local.get({ pos: null, open: false }),
      chrome.storage.sync.get({ auto: true, hidden: [], cat: true }),
    ]);
    state.cat = cat !== false;
    if (pos) state.pos = pos;
    state.open = !!open;
    if (auto && !hidden.includes(host)) show();
  })();

  // Keep it fresh while the tab is in front; the countdown ticks every minute.
  setInterval(() => {
    if (shown && el.isConnected && document.visibilityState === "visible") load(false);
  }, 60_000);
  window.addEventListener("resize", () => shown && place());
  chrome.storage.onChanged.addListener((ch) => {
    if (ch.cat) {
      state.cat = ch.cat.newValue !== false;
      if (shown) render();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (shown && document.visibilityState === "visible") load(false);
  });
})();
