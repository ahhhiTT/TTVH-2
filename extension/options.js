// Settings page: site address, auto show, hidden sites.
const T = (k) => chrome.i18n.getMessage(k) || k;
const DEFAULT_SITE = "https://trungtamvanhanh2.vercel.app";
document.documentElement.lang = chrome.i18n.getUILanguage().startsWith("vi") ? "vi" : "en";
document.querySelectorAll("[data-i]").forEach((n) => (n.textContent = T(n.dataset.i)));
const $ = (id) => document.getElementById(id);

async function draw() {
  const s = await chrome.storage.sync.get({ site: DEFAULT_SITE, auto: true, hidden: [], cat: true });
  $("site").value = s.site;
  $("auto").checked = s.auto;
  $("cat").checked = s.cat !== false;
  const ul = $("hidden");
  ul.textContent = "";
  if (!s.hidden.length) {
    const li = document.createElement("li");
    li.textContent = T("optNone");
    ul.append(li);
  }
  for (const h of s.hidden) {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = h;
    const b = document.createElement("button");
    b.textContent = T("optRemove");
    b.onclick = async () => {
      await chrome.storage.sync.set({ hidden: s.hidden.filter((x) => x !== h) });
      draw();
    };
    li.append(span, b);
    ul.append(li);
  }
}

$("save").onclick = async () => {
  let site;
  try {
    site = new URL($("site").value.trim()).origin;
  } catch {
    $("msg").textContent = T("optPermDenied");
    return;
  }
  // A site other than the built-in ones needs the person's permission first.
  const ok = await chrome.permissions.request({ origins: [`${site}/*`] }).catch(() => false);
  if (!ok && !(await chrome.permissions.contains({ origins: [`${site}/*`] }))) {
    $("msg").textContent = T("optPermDenied");
    return;
  }
  await chrome.storage.sync.set({ site, auto: $("auto").checked, cat: $("cat").checked });
  $("msg").textContent = T("optSaved");
  draw();
};
draw();
