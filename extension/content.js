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
  .dot svg { position: absolute; inset: 3px; }
  .dot b { font-size: 13px; font-weight: 700; color: var(--ink); }
  .dot .lt { position: absolute; top: -3px; right: -3px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: var(--late); color: #171717; font-size: 10.5px; font-weight: 700; display: grid; place-items: center; }
  .p { width: 330px; max-width: calc(100vw - 24px); max-height: min(560px, calc(100vh - 24px)); display: flex; flex-direction: column;
       background: var(--bg); border: 1px solid var(--line); border-radius: 18px; box-shadow: 0 18px 48px rgba(0,0,0,.22); overflow: hidden;
       animation: in .18s cubic-bezier(.2,.7,.2,1); }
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
  .cb.on svg { animation: pop .26s cubic-bezier(.2,1.4,.4,1); }
  .cb.on path { stroke-dasharray: 12; animation: draw .26s ease-out .06s both; }
  .cb[disabled] { opacity: .5; cursor: default; }
  @keyframes pop { 0% { transform: scale(.6); } 60% { transform: scale(1.15); } }
  @keyframes draw { from { stroke-dashoffset: 12; } to { stroke-dashoffset: 0; } }
  .nm { flex: 1; min-width: 0; }
  .nm div { overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .it.done .nm div { text-decoration: line-through; color: var(--muted); }
  .nm small { display: block; color: var(--body); font-size: 11.5px; margin-top: 1px; }
  .nm small .lt { color: var(--lateText); font-weight: 600; }
  .pts { flex: none; font-size: 11.5px; color: var(--body); font-variant-numeric: tabular-nums; margin-top: 2px; }
  .rs { margin: 4px 14px 8px 44px; display: grid; gap: 6px; }
  .rs p { margin: 0; font-size: 12px; color: var(--lateText); }
  .rs input { width: 100%; height: 32px; border-radius: 8px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); padding: 0 10px; font-size: 13px; }
  .rs .bt { display: flex; gap: 6px; justify-content: flex-end; }
  .btn { height: 30px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line); background: var(--bg); color: var(--ink); font-weight: 600; font-size: 12.5px; cursor: pointer; }
  .btn:hover { background: var(--soft); }
  .btn.pr { background: var(--ink); color: var(--bg); border-color: var(--ink); }
  .ft { display: flex; gap: 6px; align-items: center; padding: 8px 10px; border-top: 1px solid var(--line); }
  .ft .up { flex: 1; color: var(--muted); font-size: 11px; padding-left: 4px; }
  .msg { padding: 18px 14px; color: var(--body); display: grid; gap: 10px; justify-items: start; }
  .err { color: var(--lateText); font-size: 12px; padding: 0 14px 6px; }
  /* The cat (original drawing): sits in the collapsed dot, peeks over the open panel. */
  .w { --fur:#f4a259; --fur2:#e07b39; --belly:#fff4e6; --nose:#e86f8a; --cheek:#ffb3c1; --eye:#2b2b2b; }
  @media (prefers-color-scheme: dark) { .w { --fur:#e8954d; --fur2:#c8692c; --belly:#ffe9d1; --eye:#1a1a1a; } }
  .cat { display: block; overflow: visible; }
  .cat .eyes { transform-origin: 50% 47%; animation: blink 5s infinite; }
  @keyframes blink { 0%, 94%, 100% { transform: scaleY(1); } 96% { transform: scaleY(.1); } }
  .cat .earL, .cat .earR { transform-box: fill-box; transform-origin: 50% 100%; transition: transform .2s; }
  .dot:hover .cat .earL, .peek:hover .cat .earL { transform: rotate(-12deg); }
  .dot:hover .cat .earR, .peek:hover .cat .earR { transform: rotate(12deg); }
  .cat .tail { transform-box: fill-box; transform-origin: 0% 100%; animation: tail 2.4s ease-in-out infinite; }
  @keyframes tail { 50% { transform: rotate(14deg); } }
  .cat.hop { animation: hop .5s cubic-bezier(.3,1.6,.5,1); }
  @keyframes hop { 40% { transform: translateY(-7px) scale(1.05); } }
  .dot.cat-on { width: 64px; height: 64px; overflow: visible; }
  .dot.cat-on .cat { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -54%); }
  .dot.cat-on .cnt { position: absolute; bottom: -6px; left: 50%; transform: translateX(-50%); min-width: 22px; height: 18px; padding: 0 6px; border-radius: 999px;
    background: var(--ink); color: var(--bg); font-size: 11px; font-weight: 700; display: grid; place-items: center; }
  .pw { position: relative; padding-top: 38px; }
  .pw .p { position: relative; z-index: 1; max-height: min(560px, calc(100vh - 62px)); }
  .peek { position: absolute; top: 0; right: 92px; z-index: 3; width: 58px; height: 46px; overflow: hidden; }
  .peek .cat { position: absolute; left: 0; top: 0; }
  .peek .paws { position: absolute; bottom: 0; left: 8px; right: 8px; height: 8px; display: flex; justify-content: space-between; }
  .peek .paws i { width: 13px; height: 8px; border-radius: 7px 7px 3px 3px; background: var(--fur); border: 1px solid var(--fur2); border-bottom: 0; }
  .msg .cat { margin: 2px 0 -2px; }
  @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
  `;

  const ICON = {
    min: '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M3 7h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    x: '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M4 4l6 6M10 4l-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    re: '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M11.5 7a4.5 4.5 0 1 1-1.3-3.2M11.5 2v2.5H9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    out: '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M8 2.5h3.5V6M11.5 2.5L6.5 7.5M10 8.5v3H2.5V4h3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    check: '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M2.5 6.3 L5 8.6 L9.6 3.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  // Mood from the day: happy = target reached or all done, worried = late tasks,
  // sleepy = no data / not signed in, otherwise content.
  function moodOf(d, error) {
    if (error || !d) return "sleepy";
    if (d.summary.n && d.summary.done === d.summary.n) return "happy";
    if (d.summary.earned >= d.target) return "happy";
    if (d.summary.late) return "worried";
    return "ok";
  }
  function cat(mood, size = 46, opts = {}) {
    const eyes = {
      ok: '<ellipse cx="18" cy="23" rx="2.6" ry="3.3" fill="var(--eye)"/><ellipse cx="30" cy="23" rx="2.6" ry="3.3" fill="var(--eye)"/><circle cx="18.9" cy="21.8" r=".9" fill="#fff"/><circle cx="30.9" cy="21.8" r=".9" fill="#fff"/>',
      happy: '<path d="M15 24 q3 -4 6 0 M27 24 q3 -4 6 0" fill="none" stroke="var(--eye)" stroke-width="2" stroke-linecap="round"/>',
      sleepy: '<path d="M15 23 q3 2.5 6 0 M27 23 q3 2.5 6 0" fill="none" stroke="var(--eye)" stroke-width="1.8" stroke-linecap="round"/>',
      worried: '<ellipse cx="18" cy="23.5" rx="2.4" ry="3" fill="var(--eye)"/><ellipse cx="30" cy="23.5" rx="2.4" ry="3" fill="var(--eye)"/><path d="M15 19.8 q2.8 -1.6 5.6 -2.4 M33 19.8 q-2.8 -1.6 -5.6 -2.4" fill="none" stroke="var(--eye)" stroke-width="1.3" stroke-linecap="round"/><path d="M37 12 q2 3 0 4.5 q-2 -1.5 0 -4.5z" fill="#7cc4ff"/>',
    }[mood];
    const mouth = mood === "worried"
      ? '<path d="M21.5 31.5 q2.5 -2 5 0" fill="none" stroke="var(--eye)" stroke-width="1.3" stroke-linecap="round"/>'
      : mood === "happy"
        ? '<path d="M20.5 29.5 q1.75 2.6 3.5 0 q1.75 2.6 3.5 0" fill="var(--nose)" fill-opacity=".35" stroke="var(--eye)" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>'
        : '<path d="M20.5 29.5 q1.75 2 3.5 0 q1.75 2 3.5 0" fill="none" stroke="var(--eye)" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>';
    const zz = mood === "sleepy" ? '<text x="37" y="11" font-size="8" font-weight="700" fill="var(--body)">z</text><text x="42" y="5" font-size="6" font-weight="700" fill="var(--body)">z</text>' : "";
    return `<svg class="cat${opts.hop ? " hop" : ""}" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true">
      ${opts.tail ? '<path class="tail" d="M38 40 q9 -2 7 -12" fill="none" stroke="var(--fur2)" stroke-width="4" stroke-linecap="round"/>' : ""}
      <path class="earL" d="M8 18 L10 4 L20 12 Z" fill="var(--fur)" stroke="var(--fur2)" stroke-width="1.2" stroke-linejoin="round"/>
      <path class="earR" d="M40 18 L38 4 L28 12 Z" fill="var(--fur)" stroke="var(--fur2)" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M11.5 15 L12 8 L17 12 Z M36.5 15 L36 8 L31 12 Z" fill="var(--cheek)"/>
      <ellipse cx="24" cy="26" rx="17" ry="14.5" fill="var(--fur)" stroke="var(--fur2)" stroke-width="1.2"/>
      <path d="M21 12.5 q3 3 6 0 M19 15 q5 3.5 10 0" fill="none" stroke="var(--fur2)" stroke-width="1.3" stroke-linecap="round"/>
      <ellipse cx="24" cy="31" rx="8.5" ry="6.5" fill="var(--belly)"/>
      <g class="eyes">${eyes}</g>
      <ellipse cx="12.5" cy="28.5" rx="2.8" ry="1.8" fill="var(--cheek)" opacity=".8"/><ellipse cx="35.5" cy="28.5" rx="2.8" ry="1.8" fill="var(--cheek)" opacity=".8"/>
      <path d="M22.6 27 h2.8 l-1.4 1.6 z" fill="var(--nose)"/>
      ${mouth}
      <path d="M6 26.5 l7 1 M6 30 l7 -0.5 M42 26.5 l-7 1 M42 30 l-7 -0.5" stroke="var(--fur2)" stroke-width=".9" stroke-linecap="round"/>
      ${zz}</svg>`;
  }

  const state = { open: false, cat: true, hop: false, data: null, error: null, at: 0, ask: null, busy: new Set(), err: null, pos: { corner: "br", x: 20, y: 20 } };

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

  function render() {
    const d = state.data;
    const wrap = `<style>${CSS}</style><div class="w">`;
    if (!state.open) {
      const left = d ? d.summary.n - d.summary.done : null;
      const label = `${T("expand")}${left === null ? "" : ` (${left})`}`;
      root.innerHTML = state.cat
        ? `${wrap}<button class="dot cat-on" data-a="expand" title="${esc(label)}" aria-label="${esc(label)}">
          ${ring(d ? d.summary.earned / d.target : 0, 64)}${cat(moodOf(d, state.error), 44, { hop: state.hop })}
          ${left === null || left === 0 ? "" : `<span class="cnt">${esc(left)}</span>`}
          ${d && d.summary.late ? `<span class="lt">${esc(d.summary.late)}</span>` : ""}</button></div>`
        : `${wrap}<button class="dot" data-a="expand" title="${esc(label)}" aria-label="${esc(label)}">
          ${ring(d ? d.summary.earned / d.target : 0)}<b>${left === null ? "·" : esc(left)}</b>
          ${d && d.summary.late ? `<span class="lt">${esc(d.summary.late)}</span>` : ""}</button></div>`;
      state.hop = false;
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
      const ratio = d.target ? s.earned / d.target : 0;
      const nd = nextDue(d);
      body += `<div class="sm">
        <div class="row"><div class="big">${esc(pt(s.earned))} <span>/ ${esc(d.target)} P</span></div>
          <div class="meta">${esc(T("plan", pt(s.plan)))}</div></div>
        <div class="bar"><i class="${ratio >= 1 ? "ok" : ""}" style="width:${Math.min(100, ratio * 100)}%"></i></div>
        <div class="meta"><span>${esc(T("doneOf", s.done, s.n))}</span>${s.late ? `<span class="lt">&#9670; ${esc(T("late", s.late))}</span>` : ""}</div>
        ${nd ? `<div class="due">${esc(T("nextDue", ""))}<b>${esc(hm(nd.due))}</b> · ${nd.mins > 0 ? esc(T("left", nd.mins >= 60 ? `${Math.floor(nd.mins / 60)}h${pad(nd.mins % 60)}` : `${nd.mins}'`)) : `<span class="od">${esc(T("overdue"))}</span>`}</div>` : ""}
      </div>`;
      if (!d.workday) body += `<div class="msg">${esc(T("notWorkday"))}</div>`;
      else if (!s.n) body += `<div class="msg">${esc(T("noTasks"))}</div>`;
      else {
        const now = vnMinute();
        const cur = d.groups.find((g) => g.due !== null && toMin(g.due) > now && g.items.some((t) => t.status !== "done"));
        body += `<div class="ls">`;
        if (s.done === s.n) body += `<div class="msg">${state.cat ? cat("happy", 40, { tail: true }) : ""}${esc(T("allDone"))}</div>`;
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
              <button class="cb ${on ? "on" : ""}" data-a="tick" data-k="${esc(t.key)}" ${busy || d.checkedOut ? "disabled" : ""}
                aria-label="${esc(on ? T("untick") : T("tick"))}: ${esc(t.name)}">${on ? ICON.check : ""}</button>
              <div class="nm"><div title="${esc(t.name)}">${esc(t.name)}</div>
                <small>${esc(sub)}${t.late ? ` · <span class="lt">&#9670; ${esc(T("overdue"))}</span>` : ""}</small></div>
              <div class="pts">${esc(pt(t.pts))} P</div></div>`;
            if (state.ask === t.key)
              body += `<div class="rs"><p>${esc(T("reasonAsk"))}</p><input data-r maxlength="500" placeholder="${esc(T("reasonPh"))}">
                <div class="bt"><button class="btn" data-a="cancel">${esc(T("cancel"))}</button><button class="btn pr" data-a="reason" data-k="${esc(t.key)}">${esc(T("save"))}</button></div></div>`;
          }
        }
        body += `</div>`;
      }
    }
    const day = d ? `${d.day.slice(8, 10)}/${d.day.slice(5, 7)}` : "";
    const peek = state.cat ? `<div class="peek" aria-hidden="true">${cat(moodOf(d, state.error), 58, { hop: state.hop })}<div class="paws"><i></i><i></i></div></div>` : "";
    state.hop = false;
    root.innerHTML = `${wrap}<div class="pw">${peek}<div class="p" role="dialog" aria-label="${esc(T("name"))}">
      <div class="hd" data-drag>
        <div class="t">${esc(T("today"))}<small>${esc(day)}</small>${d && d.sample ? `<span class="tag">${esc(T("sample"))}</span>` : ""}</div>
        <button class="ib" data-a="refresh" title="${esc(T("refresh"))}" aria-label="${esc(T("refresh"))}">${ICON.re}</button>
        <button class="ib" data-a="collapse" title="${esc(T("collapse"))}" aria-label="${esc(T("collapse"))}">${ICON.min}</button>
        <button class="ib" data-a="hide" title="${esc(T("hideSite"))}" aria-label="${esc(T("hideSite"))}">${ICON.x}</button>
      </div>
      ${state.err ? `<div class="err" role="alert">${esc(state.err)}</div>` : ""}
      ${body}
      <div class="ft"><span class="up">${state.at ? esc(T("updated", hm(Math.floor(((state.at / 60000 + 7 * 60) % 1440))))) : ""}</span>
        <button class="btn" data-a="open">${ICON.out} ${esc(T("open"))}</button></div>
    </div></div></div>`;
    root.querySelector("[data-r]")?.focus();
  }
  const toMin = (s) => (s === "24:00" ? 1440 : Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5)));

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
    state.error = r.error ?? null;
    state.at = r.at;
    render();
  }

  async function doTick(key, lateReason) {
    const d = state.data;
    const t = d?.groups.flatMap((g) => g.items).find((x) => x.key === key);
    if (!t) return;
    const done = t.status !== "done";
    if (done && t.late && !lateReason) {
      state.ask = key;
      return render();
    }
    state.busy.add(key);
    state.err = null;
    t.status = done ? "done" : "todo"; // instant feedback, corrected by the reload
    render();
    const r = await chrome.runtime.sendMessage({ type: "tick", day: d.day, key, done, lateReason }).catch(() => null);
    state.busy.delete(key);
    state.ask = null;
    if (r?.ok && done) state.hop = true; // the cat hops for every task done
    if (!r?.ok) state.err = r?.error === "locked" ? T("locked") : r?.error === "forbidden" ? T("signin") : T("saveFail");
    await load(true);
  }

  root.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-a]");
    if (!b) return;
    const a = b.dataset.a;
    if (a === "expand") { state.open = true; save(); render(); load(false); }
    else if (a === "collapse") { state.open = false; save(); render(); }
    else if (a === "refresh") load(true);
    else if (a === "open") chrome.runtime.sendMessage({ type: "open", path: "/tasks" });
    else if (a === "signin") chrome.runtime.sendMessage({ type: "open", path: "/login" });
    else if (a === "tick") doTick(b.dataset.k);
    else if (a === "cancel") { state.ask = null; render(); }
    else if (a === "reason") {
      const v = root.querySelector("[data-r]")?.value.trim() ?? "";
      if (v.length >= 5) doTick(b.dataset.k, v);
    } else if (a === "hide") hideHere();
  });
  root.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches?.("[data-r]")) root.querySelector('[data-a="reason"]')?.click();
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
