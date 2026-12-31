// TTVH2 Công việc: service worker.
// Talks to the site with the person's own sign-in cookie (host permission), keeps the
// last answer for 30 seconds, updates the toolbar badge and relays ticks.
// The widget (content.js) never calls the site itself.

const DEFAULT_SITE = "https://trungtamvanhanh2.vercel.app";
const HEADER = { "x-ttvh2-ext": "1" };
const FRESH_MS = 30_000;

async function settings() {
  const s = await chrome.storage.sync.get({ site: DEFAULT_SITE, auto: true, hidden: [] });
  s.site = String(s.site || DEFAULT_SITE).replace(/\/+$/, "");
  return s;
}

let cache = null; // { at, data, error }

async function fetchDay(force = false) {
  if (!force && cache && Date.now() - cache.at < FRESH_MS) return cache;
  const { site } = await settings();
  let out;
  try {
    const res = await fetch(`${site}/api/ext/day`, { headers: HEADER, credentials: "include", cache: "no-store" });
    if (res.status === 401 || res.redirected) out = { error: "signin" };
    else if (res.status === 404) out = { error: "outdated" }; // the site does not have the extension API yet
    else if (!res.ok) out = { error: "offline" };
    else out = { data: await res.json() };
  } catch {
    out = { error: "offline" };
  }
  cache = { at: Date.now(), site, ...out };
  await badge(cache);
  return cache;
}

async function badge(c) {
  if (!c.data) {
    await chrome.action.setBadgeText({ text: c.error === "signin" ? "!" : "" });
    await chrome.action.setBadgeBackgroundColor({ color: "#999999" });
    return;
  }
  const s = c.data.summary;
  const left = Math.max(0, s.n - s.done);
  await chrome.action.setBadgeText({ text: left ? String(left) : "" });
  // Yellow when something is late (same colour as late tasks on the site), black otherwise.
  await chrome.action.setBadgeBackgroundColor({ color: s.late ? "#f2b705" : "#171717" });
  await chrome.action.setBadgeTextColor?.({ color: s.late ? "#171717" : "#ffffff" });
}

// Messages of the site's language (vi / en), so the widget matches the site, not Chrome's UI language.
const msgCache = {};
async function messages(locale) {
  const loc = locale === "en" ? "en" : "vi";
  if (!msgCache[loc]) {
    const res = await fetch(chrome.runtime.getURL(`_locales/${loc}/messages.json`));
    msgCache[loc] = await res.json();
  }
  return msgCache[loc];
}

async function tick(day, key, done, lateReason) {
  const { site } = await settings();
  try {
    const res = await fetch(`${site}/api/ext/status`, {
      method: "POST",
      headers: { ...HEADER, "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ day, key, done, lateReason }),
    });
    const r = await res.json().catch(() => ({ ok: false, error: "generic" }));
    if (r.ok) await fetchDay(true);
    return r;
  } catch {
    return { ok: false, error: "offline" };
  }
}

async function create(task) {
  const { site } = await settings();
  try {
    const res = await fetch(`${site}/api/ext/task`, {
      method: "POST",
      headers: { ...HEADER, "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify(task),
    });
    const r = await res.json().catch(() => ({ ok: false, error: "generic" }));
    if (r.ok) await fetchDay(true);
    return r;
  } catch {
    return { ok: false, error: "offline" };
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  (async () => {
    if (msg.type === "day") return reply(await fetchDay(!!msg.force));
    if (msg.type === "tick") return reply(await tick(msg.day, msg.key, msg.done, msg.lateReason));
    if (msg.type === "create") return reply(await create(msg.task));
    if (msg.type === "settings") return reply(await settings());
    if (msg.type === "messages") return reply(await messages(msg.locale));
    if (msg.type === "open") {
      const { site } = await settings();
      await chrome.tabs.create({ url: `${site}${msg.path || "/tasks"}` });
      return reply({ ok: true });
    }
    reply(null);
  })();
  return true; // async reply
});

// Put the widget into tabs that were already open (Chrome only adds content scripts to
// pages loaded after install). The script guards itself against running twice.
async function inject(tabId) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
}
async function injectAll() {
  const tabs = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] });
  await Promise.all(tabs.map((t) => (t.id ? inject(t.id).catch(() => {}) : null)));
}

// Toolbar button: show or hide the widget on the current tab.
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "toggle" });
    return;
  } catch {
    // No widget in this tab yet (opened before install): add it, then show it.
  }
  try {
    await inject(tab.id);
    await chrome.tabs.sendMessage(tab.id, { type: "toggle", show: true });
  } catch {
    // Pages where extensions cannot run (chrome://, the Web Store, the PDF viewer): open the site instead.
    const { site } = await settings();
    await chrome.tabs.create({ url: `${site}/tasks` });
  }
});

// Keep the badge current even when no widget is open.
chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("refresh", { periodInMinutes: 2 });
  injectAll();
});
chrome.runtime.onStartup.addListener(() => chrome.alarms.create("refresh", { periodInMinutes: 2 }));
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "refresh") fetchDay(true);
});
chrome.storage.onChanged.addListener((ch) => {
  if (ch.site) cache = null;
});
