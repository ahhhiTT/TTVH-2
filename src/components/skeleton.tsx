// Placeholders shown while a page loads (loading.tsx). Shapes follow the real layout
// so the page does not jump when the content arrives. No text: aria-busy tells
// assistive tech the region is loading.
import { cx } from "./ui";

const Bar = ({ className }: { className?: string }) => <div aria-hidden className={cx("skel", className)} />;

function Header() {
  return (
    <div className="mb-6 flex items-stretch gap-3">
      <Bar className="w-1 rounded-full" />
      <div className="grid flex-1 gap-2">
        <Bar className="h-7 w-56 max-w-full" />
        <Bar className="h-4 w-80 max-w-full" />
      </div>
    </div>
  );
}

function Tiles({ n = 4 }: { n?: number }) {
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="rounded-2xl border border-hairline-strong bg-canvas p-4 md:p-5">
          <Bar className="h-3 w-24" />
          <Bar className="mt-3 h-7 w-32 max-w-full" />
          <Bar className="mt-3 h-3 w-20" />
        </div>
      ))}
    </div>
  );
}

function Rows({ n = 6 }: { n?: number }) {
  return (
    <div className="rounded-2xl border border-hairline-strong bg-canvas p-4 md:p-5">
      <Bar className="mb-4 h-5 w-40" />
      <div className="grid gap-3">
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <Bar className="size-5 shrink-0 rounded-md" />
            <Bar className="h-4 flex-1" />
            <Bar className="hidden h-4 w-24 sm:block" />
          </div>
        ))}
      </div>
    </div>
  );
}

function Chart() {
  return (
    <div className="mb-4 rounded-2xl border border-hairline-strong bg-canvas p-4 md:p-5">
      <Bar className="mb-4 h-5 w-48" />
      <Bar className="h-48 w-full" />
    </div>
  );
}

export function PageSkeleton({ kind = "default" }: { kind?: "default" | "dashboard" | "list" }) {
  return (
    <div aria-busy="true" aria-live="polite">
      <Header />
      {kind === "list" ? (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            <Bar className="h-9 w-40 rounded-full" />
            <Bar className="h-9 w-32 rounded-full" />
          </div>
          <Chart />
          <Rows n={8} />
        </>
      ) : kind === "dashboard" ? (
        <>
          <Tiles />
          <Chart />
          <Rows n={4} />
        </>
      ) : (
        <>
          <Tiles n={2} />
          <Rows />
        </>
      )}
    </div>
  );
}
