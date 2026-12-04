export function DraftsTodaySkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat draf hari ini" className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-6">
        <div className="space-y-2.5">
          <div className="h-3.5 w-24 rounded bg-muted animate-pulse" />
          <div className="h-8 w-52 rounded bg-muted animate-pulse" />
          <div className="h-4 w-72 rounded bg-muted animate-pulse" />
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="h-11 w-36 rounded-[var(--radius-button)] bg-muted animate-pulse" />
          <div className="h-11 w-32 rounded-[var(--radius-button)] bg-muted animate-pulse" />
        </div>
      </div>

      <div className="space-y-3">
        {[1, 2, 3].map((item) => (
          <div
            key={item}
            className="rounded-[var(--radius-card)] border border-border bg-card p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="h-4 w-32 rounded bg-muted animate-pulse" />
              <div className="h-4 w-20 rounded bg-muted animate-pulse" />
            </div>
            <div className="h-5 w-3/4 rounded bg-muted animate-pulse" />
            <div className="h-4 w-1/2 rounded bg-muted animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}
