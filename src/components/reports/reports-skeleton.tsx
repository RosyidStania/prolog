export function ReportsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat logbook dan laporan" className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-6">
        <div className="space-y-2.5">
          <div className="h-3.5 w-32 rounded bg-muted animate-pulse" />
          <div className="h-8 w-64 rounded bg-muted animate-pulse" />
          <div className="h-4 w-80 rounded bg-muted animate-pulse" />
        </div>
        <div className="flex gap-2">
          <div className="h-11 w-44 rounded-[var(--radius-button)] bg-muted animate-pulse" />
          <div className="h-11 w-40 rounded-[var(--radius-button)] bg-muted animate-pulse" />
        </div>
      </div>

      <div className="rounded-[var(--radius-card)] border border-border bg-card p-5 space-y-4">
        <div className="grid gap-3 sm:grid-cols-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-10 rounded-[var(--radius-button)] bg-muted animate-pulse"
            />
          ))}
        </div>
        <div className="h-56 rounded bg-muted/50 animate-pulse" />
      </div>
    </div>
  );
}
