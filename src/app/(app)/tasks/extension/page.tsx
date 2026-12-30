import { notFound } from "next/navigation";
import { MODULE_META } from "@/components/module-meta";
import { buttonPrimary, Card, Notice, PageHeader } from "@/components/ui";
import { canOpen } from "@/lib/rbac";
import { getI18n, requireUser } from "@/lib/session";
import { INTERNAL } from "@/lib/tasks/load";
import manifest from "../../../../../extension/manifest.json";

// Install guide for the browser extension (extension/ in the repo, zip built by npm run ext:pack).
export default async function ExtensionPage() {
  const user = await requireUser();
  if (!canOpen(user, "tasks") || !INTERNAL.has(user.role)) notFound();
  const { t } = await getI18n();
  const E = t.tasks.ext;
  const list = (items: readonly string[]) => (
    <ol className="grid gap-2.5">
      {items.map((s, i) => (
        <li key={i} className="flex gap-3 text-sm text-ink">
          <span className="tabular grid size-6 shrink-0 place-items-center rounded-full bg-surface-strong text-xs font-semibold">{i + 1}</span>
          <span className="pt-0.5">{s}</span>
        </li>
      ))}
    </ol>
  );
  return (
    <>
      <PageHeader accent={MODULE_META.tasks.accent} title={E.title} subtitle={E.subtitle} back={{ href: "/tasks", label: E.back }} />
      <div className="grid max-w-3xl gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <a href="/downloads/ttvh2-cong-viec.zip" download className={buttonPrimary}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              <path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {E.download}
          </a>
          <span className="text-[13px] text-body">
            {E.version.replace("{v}", manifest.version)} · {E.browsers}
          </span>
        </div>
        <Card title={E.stepsTitle}>{list(E.steps)}</Card>
        <Card title={E.useTitle}>{list(E.use)}</Card>
        <Card title={E.updateTitle}>
          <p className="text-sm text-ink">{E.update}</p>
        </Card>
        <Notice>{E.privacy}</Notice>
      </div>
    </>
  );
}
