import Link from "next/link";
import { readLog } from "@/lib/tasks/notify-log";
import { DEFAULT_CAL_RULES } from "@/lib/tasks/engine";
import { notFound } from "next/navigation";
import { MODULE_META } from "@/components/module-meta";
import { buttonPrimary, buttonSecondary, Card, cx, Notice, PageHeader, Tbd, td, th } from "@/components/ui";
import { getData } from "@/lib/data/dataset";
import { writesEnabled } from "@/lib/db/supabase";
import { canOpen, isLeader, visibleStoreIds } from "@/lib/rbac";
import { getI18n, requireUser } from "@/lib/session";
import { botConfigured } from "@/lib/lark-bot";
import { loadDefaults, saveFactors, saveCalendarRules, saveSettings, saveTemplates, testNotify } from "@/lib/tasks/admin-actions";
import { emailOf } from "@/lib/tasks/notify";
import { dmy } from "@/lib/tasks/time";
import { loadConfig } from "@/lib/tasks/store";
import { hm } from "@/lib/tasks/time";

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const input = "h-9 w-full min-w-0 rounded-lg border border-hairline-strong bg-canvas px-2 text-[13px] text-ink";
const LEVELS = ["C1", "C2", "C3", "C4", "C5", "C6"] as const;
const vnStamp = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};

export default async function TaskCatalogPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  // Leaders may edit factor H of the stores they see (Hoài, 30/12/2026); the rest is the Director's.
  const admin = canOpen(user, "settings");
  if (!admin && !isLeader(user.role)) notFound();
  const [sp, d, { t }, cfg] = await Promise.all([searchParams, getData(), getI18n(), loadConfig()]);
  const A = t.tasksAdmin;
  const tabs = admin ? (["templates", "settings", "factors", "calendar", "notify"] as const) : (["factors"] as const);
  const tab = (tabs as readonly string[]).find((k) => k === one(sp.tab)) ?? tabs[0];
  const visStores = visibleStoreIds(d, user);
  const N = t.tasksNotify;
  const err = one(sp.err);
  const canWrite = writesEnabled() && !cfg.setupNeeded;
  const groups = [...new Set(cfg.templates.map((x) => x.group))];
  const log = admin ? await readLog() : null;
  const lastFailed = log?.runs[0]?.failed ?? 0;

  return (
    <>
      <PageHeader
        accent={MODULE_META.settings.accent}
        title={A.title}
        subtitle={A.subtitle}
        back={admin ? { href: "/settings", label: t.nav.settings } : { href: "/tasks?v=team", label: t.tasks.title }}
      />
      <div className="mb-4 grid gap-2">
        {!writesEnabled() && <Notice tone="warning">{A.readonly}</Notice>}
        {cfg.setupNeeded && <Notice tone="warning">{t.tasks.setupNotice}</Notice>}
        {err && <Notice tone="warning">{A.errors[err as keyof typeof A.errors] ?? A.errors.db}{one(sp.row) ? ` (${one(sp.row)})` : ""}</Notice>}
        {one(sp.ok) && <Notice>{A.saved}</Notice>}
      </div>
      {lastFailed > 0 && tab !== "notify" && (
        <div className="mb-4">
          <Notice tone="warning">
            {N.lastFailed.replace("{n}", String(lastFailed))}{" "}
            <Link href="/settings/tasks?tab=notify" className="font-semibold underline">
              {N.tab}
            </Link>
          </Notice>
        </div>
      )}
      <div className="mb-5 flex flex-wrap gap-2" role="tablist">
        {(tabs as readonly (keyof typeof A.tabs)[]).map((k) => (
          <Link
            key={k}
            role="tab"
            aria-selected={tab === k}
            href={`/settings/tasks?tab=${k}`}
            className={cx("h-9 rounded-full border px-4 text-[13px] leading-9 font-semibold", tab === k ? "border-primary bg-primary text-on-primary" : "border-hairline-strong text-body hover:text-ink")}
          >
            {A.tabs[k]}
          </Link>
        ))}
      </div>

      {tab === "templates" && (
        <Card title={A.tabs.templates} hint={t.tasks.count.replace("{n}", String(cfg.templates.filter((x) => !x.archivedAt).length))} padded={false}>
          {!cfg.catalogLoaded ? (
            <div className="p-4 md:p-5">
              <p className="mb-3 text-sm text-body">{A.notLoaded}</p>
              <form action={loadDefaults}>
                <button className={buttonPrimary} disabled={!canWrite}>
                  {A.loadDefaults}
                </button>
              </form>
            </div>
          ) : (
            <form action={saveTemplates}>
              <datalist id="tk-groups">
                {groups.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1080px]">
                  <thead className="border-b border-hairline">
                    <tr>
                      <th className={cx(th, "w-16")}>{A.sort}</th>
                      <th className={th}>{A.name}</th>
                      <th className={cx(th, "w-40")}>{A.group}</th>
                      <th className={cx(th, "w-28")}>{A.level}</th>
                      <th className={cx(th, "w-14")}>H</th>
                      <th className={cx(th, "w-52")}>{A.freq}</th>
                      <th className={cx(th, "w-24")}>{A.pin}</th>
                      <th className={cx(th, "w-20")}>{A.archived}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cfg.templates.map((x) => (
                      <tr key={x.id} className={cx("border-b border-hairline", x.archivedAt && "opacity-50")}>
                        <td className={td}>
                          <input name={`sort|${x.id}`} defaultValue={x.sort} className={input} inputMode="numeric" aria-label={A.sort} />
                        </td>
                        <td className={td}>
                          <input name={`name|${x.id}`} defaultValue={x.name} className={input} aria-label={A.name} required />
                          <div className="mt-0.5 font-mono text-[11px] text-muted">{x.id}</div>
                        </td>
                        <td className={td}>
                          <input name={`grp|${x.id}`} defaultValue={x.group} list="tk-groups" className={input} aria-label={A.group} required />
                        </td>
                        <td className={td}>
                          <select name={`level|${x.id}`} defaultValue={x.level} className={input} aria-label={A.level}>
                            {LEVELS.map((l) => (
                              <option key={l} value={l}>
                                {A.levelName.replace("{n}", l.slice(1))}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className={cx(td, "text-center")}>
                          <input type="checkbox" name={`h|${x.id}`} defaultChecked={x.applyH} className="size-4" aria-label={A.applyH} />
                        </td>
                        <td className={td}>
                          <input name={`freq|${x.id}`} defaultValue={x.freq} className={input} aria-label={A.freq} required />
                        </td>
                        <td className={td}>
                          <input name={`pin|${x.id}`} defaultValue={x.pin !== null ? hm(x.pin) : ""} placeholder="HH:MM" className={input} aria-label={A.pin} />
                        </td>
                        <td className={cx(td, "text-center")}>
                          <input type="checkbox" name={`arch|${x.id}`} defaultChecked={!!x.archivedAt} className="size-4" aria-label={A.archived} />
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-canvas-soft">
                      <td className={td}>
                        <input name="sort|new" className={input} inputMode="numeric" aria-label={A.sort} />
                      </td>
                      <td className={td}>
                        <input name="name|new" placeholder={A.newName} className={input} aria-label={A.newName} />
                        <input name="id|new" placeholder={A.newId} className={cx(input, "mt-1 font-mono")} aria-label={A.newId} />
                      </td>
                      <td className={td}>
                        <input name="grp|new" list="tk-groups" className={input} aria-label={A.group} />
                      </td>
                      <td className={td}>
                        <select name="level|new" defaultValue="C2" className={input} aria-label={A.level}>
                          {LEVELS.map((l) => (
                            <option key={l} value={l}>
                              {A.levelName.replace("{n}", l.slice(1))}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className={cx(td, "text-center")}>
                        <input type="checkbox" name="h|new" className="size-4" aria-label={A.applyH} />
                      </td>
                      <td className={td}>
                        <input name="freq|new" placeholder="Hằng ngày" className={input} aria-label={A.freq} />
                      </td>
                      <td className={td}>
                        <input name="pin|new" placeholder="HH:MM" className={input} aria-label={A.pin} />
                      </td>
                      <td className={td} />
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline p-4 md:px-5">
                <p className="text-xs text-body">{A.freqHelp}</p>
                <button className={buttonPrimary} disabled={!canWrite}>
                  {A.save}
                </button>
              </div>
            </form>
          )}
        </Card>
      )}

      {tab === "settings" && (
        <Card title={A.tabs.settings}>
          <form action={saveSettings} className="grid gap-5">
            <div className="grid max-w-md grid-cols-2 gap-3">
              <label className="grid gap-1.5 text-[13px] font-medium text-ink">
                {A.target}
                <input name="target" defaultValue={cfg.settings.target} className={input} inputMode="decimal" />
              </label>
              <label className="grid gap-1.5 text-[13px] font-medium text-ink">
                {A.warn}
                <input name="warn" defaultValue={cfg.settings.warn} className={input} inputMode="decimal" />
              </label>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full max-w-lg">
                <thead className="border-b border-hairline">
                  <tr>
                    <th className={th}>{A.level}</th>
                    <th className={th}>{A.minutes}</th>
                    <th className={th}>Point</th>
                  </tr>
                </thead>
                <tbody>
                  {cfg.settings.levels.map((l) => (
                    <tr key={l.code} className="border-b border-hairline">
                      <td className={cx(td, "font-medium")}>{A.levelName.replace("{n}", l.code.slice(1))}</td>
                      <td className={td}>
                        <input name={`min|${l.code}`} defaultValue={l.minutes} className={input} inputMode="numeric" aria-label={A.minutes} />
                      </td>
                      <td className={td}>
                        <input name={`pt|${l.code}`} defaultValue={String(l.points).replace(".", ",")} className={input} inputMode="decimal" aria-label="Point" />
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td className={cx(td, "font-medium")}>{A.lark}</td>
                    <td className={cx(td, "text-body")} colSpan={2}>
                      {A.larkRule}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <label className="grid max-w-md gap-1.5 text-[13px] font-medium text-ink">
              {A.holidays}
              <textarea name="holidays" rows={6} defaultValue={cfg.settings.holidays.map(dmy).join("\n")} className={cx(input, "h-auto py-2 font-mono")} placeholder="01/01/2027" />
              <span className="text-xs font-normal text-body">{A.holidaysHelp}</span>
            </label>
            <div>
              <button className={buttonPrimary} disabled={!canWrite}>
                {A.save}
              </button>
            </div>
          </form>
        </Card>
      )}

      {tab === "calendar" && (
        <Card title={A.tabs.calendar} hint={<Tbd />}>
          <form action={saveCalendarRules} className="grid max-w-2xl gap-4">
            <p className="text-[13px] text-body">{A.calHelp}</p>
            <div className="grid gap-2.5">
              {(["accepted", "tentative", "noReply", "allDay", "outside"] as const).map((k) => (
                <label key={k} className="flex items-start gap-2.5 text-[13px] text-ink">
                  <input type="checkbox" name={k} defaultChecked={(cfg.settings.calendar ?? DEFAULT_CAL_RULES)[k]} className="mt-0.5 h-4 w-4 accent-primary" />
                  <span>
                    <span className="font-medium">{A.calRule[k]}</span>
                    <span className="block text-xs text-body">{A.calRuleHint[k]}</span>
                  </span>
                </label>
              ))}
            </div>
            <p className="text-xs text-body">{A.calAlways}</p>
            <div>
              <button className={buttonPrimary} disabled={!canWrite}>
                {A.save}
              </button>
            </div>
          </form>
        </Card>
      )}

      {tab === "factors" && (
        <Card title={A.tabs.factors} hint={<Tbd />} padded={false}>
          <p className="px-4 pt-4 text-[13px] text-body md:px-5">{A.factorHelp}</p>
          <form action={saveFactors}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px]">
                <thead className="border-b border-hairline">
                  <tr>
                    <th className={th}>{t.common.stores}</th>
                    <th className={cx(th, "w-28")}>H</th>
                  </tr>
                </thead>
                <tbody>
                  {d
                    .listStores()
                    .filter((s) => admin || visStores.has(s.id))
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((s) => (
                      <tr key={s.id} className="border-b border-hairline">
                        <td className={td}>{s.name}</td>
                        <td className={td}>
                          <input name={`h|${s.id}`} defaultValue={String(cfg.factors.get(s.id) ?? 1).replace(".", ",")} className={input} inputMode="decimal" aria-label={`H ${s.name}`} />
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end border-t border-hairline p-4 md:px-5">
              <button className={buttonPrimary} disabled={!canWrite}>
                {A.save}
              </button>
            </div>
          </form>
        </Card>
      )}
      {tab === "notify" && (
        <Card title={N.tab}>
          <div className="grid gap-5">
            <p className="max-w-3xl text-[13px] text-body">{N.intro}</p>
            {one(sp.nok) && <Notice>{N.testOk}</Notice>}
            {one(sp.nerr) && (
              <Notice tone="warning">
                {one(sp.nerr) === "noapp"
                  ? N.testNoApp
                  : one(sp.nerr) === "noemail"
                    ? N.testNoEmail
                    : one(sp.code) === "no_lark_login"
                      ? N.testNoLark
                      : N.testFail.replace("{code}", one(sp.code) || "?")}
              </Notice>
            )}
            <dl className="grid max-w-2xl gap-2 text-[13px]">
              {[
                [N.statusApp, botConfigured()],
                [N.statusSecret, Boolean(process.env.TASKS_CRON_SECRET)],
              ].map(([label, ok]) => (
                <div key={String(label)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-panel px-3 py-2">
                  <dt className="text-ink">{label}</dt>
                  <dd className={cx("inline-flex items-center gap-1.5 font-semibold", ok ? "text-success" : "text-warning")}>
                    <span aria-hidden className={cx("inline-block size-2", ok ? "rounded-full bg-success" : "rotate-45 bg-warning")} />
                    {ok ? N.set : N.notSet}
                  </dd>
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-panel px-3 py-2">
                <dt className="text-ink">{N.statusEmail}</dt>
                <dd className="font-semibold text-ink">{emailOf(user) ?? N.notSet}</dd>
              </div>
            </dl>
            <div>
              <h3 className="text-sm font-semibold text-ink">{N.testTitle}</h3>
              <p className="mt-1 mb-3 text-xs text-body">{N.testHint}</p>
              <form action={testNotify} className="flex flex-wrap gap-2">
                {(["assign", "plan", "hour", "checkout", "summary"] as const).map((k) => (
                  <button key={k} name="kind" value={k} className={buttonSecondary}>
                    {N.kinds[k]}
                  </button>
                ))}
              </form>
            </div>
            <p className="text-xs text-body">{N.cronHelp}</p>
            <div>
              <h3 className="text-sm font-semibold text-ink">{N.logTitle}</h3>
              <p className="mt-1 mb-3 text-xs text-body">{N.logHint}</p>
              {!log || !log.runs.length ? (
                <p className="text-[13px] text-muted">{N.logEmpty}</p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-hairline">
                  <table className="w-full min-w-[560px]">
                    <thead className="border-b border-hairline bg-panel">
                      <tr>
                        <th className={th}>{N.logWhen}</th>
                        <th className={th}>{N.logKind}</th>
                        <th className={th}>{N.logSent}</th>
                        <th className={th}>{N.logFailed}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {log.runs.map((r) => (
                        <tr key={r.at + r.kind} className="border-b border-hairline align-top last:border-0">
                          <td className={cx(td, "tabular whitespace-nowrap")}>{vnStamp(r.at)}</td>
                          <td className={td}>{(N.kinds as Record<string, string>)[r.kind] ?? r.kind}</td>
                          <td className={cx(td, "tabular")}>{r.sent}</td>
                          <td className={td}>
                            {r.failed ? (
                              <span className="grid gap-0.5 text-warning">
                                <span className="inline-flex items-center gap-1.5 font-semibold">
                                  <span aria-hidden className="inline-block size-2 rotate-45 bg-warning" />
                                  {r.failed}
                                  {r.alerted && <span className="font-normal text-body">· {N.logAlerted}</span>}
                                </span>
                                {r.fails.map((f) => (
                                  <span key={f.personId + f.error} className="text-xs text-body">
                                    {f.name}: {(N.reasons as Record<string, string>)[f.error] ?? N.reasons.code.replace("{code}", f.error)}
                                  </span>
                                ))}
                              </span>
                            ) : (
                              <span className="tabular text-body">0</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </Card>
      )}
      <div className="mt-6">
        <Link href="/tasks" className={buttonSecondary}>
          {t.tasks.title}
        </Link>
      </div>
    </>
  );
}
