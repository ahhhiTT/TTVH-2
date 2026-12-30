# TTVH2 Công việc (browser extension)

Small widget in a corner of every page: Point today vs target, next deadline, tasks
grouped by deadline (as the "Khung giờ" view on /tasks), tick in place. The toolbar
badge shows tasks left (yellow when something is late).

- Chrome / Edge, Manifest V3. Installed from a file ("Load unpacked"), no store.
- Reads `/api/ext/day` and writes `/api/ext/status` on the site with the person's own
  sign-in cookie: same data and the same checks as /tasks. Not signed in -> the widget
  asks to sign in on the site.
- Settings (right click the icon > Options): site address, show on every site, hidden sites.

Release: bump `version` in `manifest.json`, then `npm run ext:pack` to rebuild
`public/downloads/ttvh2-cong-viec.zip` (linked from /tasks/extension). People update by
downloading the new zip, replacing the folder and pressing reload on chrome://extensions.
