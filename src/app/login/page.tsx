import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { LoginForm } from "@/components/auth-forms";
import { buttonPrimary, cx } from "@/components/ui";
import { demoSignIn } from "@/lib/actions";
import { getData } from "@/lib/data/dataset";
import type { Role } from "@/lib/data/types";
import { type LarkError, larkConfigured } from "@/lib/lark";
import { demoMode, getCurrentUser, getI18n } from "@/lib/session";

const ROLE_ORDER: Role[] = ["director", "manager", "teamlead", "staff", "viewer", "brand"];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ lark?: string }> }) {
  if (await getCurrentUser()) redirect("/");
  const { locale, t } = await getI18n();

  if (!demoMode()) {
    const { lark } = await searchParams;
    const larkError = lark && lark in t.login.larkErrors ? t.login.larkErrors[lark as LarkError] : null;
    const ready = larkConfigured();
    return (
      <AuthCard t={t} locale={locale}>
        <h1 className="text-[22px] font-semibold tracking-[-0.5px]">{t.login.title}</h1>
        <p className="mt-1 mb-5 text-sm text-body">{t.login.larkTitle}</p>
        {larkError && (
          <p role="alert" className="mb-3 rounded-md bg-warning-soft px-3 py-2 text-[13px] text-warning">
            {larkError}
          </p>
        )}
        {ready ? (
          // Plain link: the route handler redirects to Lark (not a client-side navigation).
          <a href="/auth/lark" className={cx(buttonPrimary, "w-full")}>
            {t.login.lark}
          </a>
        ) : (
          <>
            <button disabled className={cx(buttonPrimary, "w-full")}>
              {t.login.lark}
            </button>
            {lark !== "not_configured" && <p className="mt-2 text-[12.5px] text-muted">{t.login.larkNotReady}</p>}
          </>
        )}
        <div className="my-5 h-px bg-hairline" />
        <details open={!ready} className="group">
          <summary className="cursor-pointer text-sm font-medium text-ink">{t.login.orEmail}</summary>
          <div className="mt-4">
            <LoginForm t={t.login} />
            <p className="mt-4 text-sm text-body">
              {t.login.firstTime}{" "}
              <Link href="/activate" className="font-medium text-ink underline underline-offset-4">
                {t.login.activateLink}
              </Link>
            </p>
            <p className="mt-1 text-[12.5px] text-muted">{t.login.forgot}</p>
          </div>
        </details>
      </AuthCard>
    );
  }

  // Demo mode: no database configured (local sample data only).
  const users = (await getData()).listUsers();
  return (
    <AuthCard t={t} locale={locale}>
      <h1 className="text-[22px] font-semibold tracking-[-0.5px]">{t.login.title}</h1>
      <p className="mt-1 text-sm text-body">{t.app.tagline}</p>
      <div className="my-6 h-px bg-hairline" />
      <form action={demoSignIn} className="space-y-3">
        <label htmlFor="userId" className="block text-sm font-medium text-ink">
          {t.login.pick}
        </label>
        <select
          id="userId"
          name="userId"
          defaultValue="u01"
          className="h-11 w-full rounded-md border border-hairline-strong bg-canvas px-3 text-base text-ink focus:border-2 focus:border-ink focus:outline-none sm:text-sm"
        >
          {ROLE_ORDER.map((role) => {
            const members = users.filter((u) => u.role === role);
            if (members.length === 0) return null;
            return (
              <optgroup key={role} label={t.roles[role]}>
                {members.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}, {u.title}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
        <p className="text-xs text-body">{t.login.subtitle}</p>
        <button type="submit" className={cx(buttonPrimary, "w-full")}>
          {t.login.enter}
        </button>
      </form>
    </AuthCard>
  );
}
