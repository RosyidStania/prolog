export function WeeklySummarySkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat ringkasan mingguan" className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-6">
        <div className="space-y-2.5">
          <div className="h-3.5 w-36 rounded bg-muted animate-pulse" />
          <div className="h-8 w-56 rounded bg-muted animate-pulse" />
          <div className="h-4 w-80 rounded bg-muted animate-pulse" />
        </div>
        <div className="h-11 w-44 rounded-[var(--radius-button)] bg-muted animate-pulse" />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {[1, 2, 3].map((item) => (
          <div
            key={item}
            className="rounded-[var(--radius-card)] border border-border bg-card p-5 space-y-2"
          >
            <div className="h-3.5 w-24 rounded bg-muted animate-pulse" />
            <div className="h-7 w-28 rounded bg-muted animate-pulse" />
          </div>
        ))}
      </div>

      <div className="rounded-[var(--radius-card)] border border-border bg-card p-6">
        <div className="h-5 w-40 rounded bg-muted animate-pulse" />
        <div className="mt-4 h-64 w-full rounded bg-muted/60 animate-pulse" />
      </div>

      <div className="rounded-[var(--radius-card)] border border-border bg-card p-6 space-y-2">
        <div className="h-5 w-36 rounded bg-muted animate-pulse" />
        <div className="h-4 w-3/4 rounded bg-muted animate-pulse" />
      </div>
    </div>
  );
}
