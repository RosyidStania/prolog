export function DraftsTodaySkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat draf hari ini" className="space-y-6">
      <header className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="h-7 w-40 rounded bg-surface-active animate-pulse" />
          <div className="flex flex-wrap gap-2">
            <div className="h-11 w-32 rounded-lg border border-border bg-surface-subtle animate-pulse" />
            <div className="h-11 w-36 rounded-lg bg-surface-active animate-pulse" />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="h-11 w-56 rounded-lg border border-border bg-surface-subtle animate-pulse" />
            <div className="h-11 w-32 rounded-lg border border-border bg-surface-subtle animate-pulse" />
          </div>
          <div className="h-11 w-40 rounded-lg border border-border bg-surface-subtle animate-pulse" />
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="h-11 w-72 max-w-full rounded-lg border border-border bg-surface-subtle animate-pulse" />
            <div className="h-11 w-full rounded-lg border border-border bg-surface-subtle sm:w-72 animate-pulse" />
          </div>

          <div className="space-y-3">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="rounded-xl border border-border bg-surface-subtle p-4 sm:p-5"
              >
                <div className="flex items-start gap-3.5">
                  <div className="h-10 w-10 shrink-0 rounded-lg border border-border bg-card animate-pulse" />
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex items-center justify-between gap-4">
                      <div className="h-4 w-36 rounded bg-surface-active animate-pulse" />
                      <div className="h-4 w-16 rounded bg-surface-active animate-pulse" />
                    </div>
                    <div className="h-5 w-3/4 rounded bg-surface-active animate-pulse" />
                    <div className="h-4 w-1/2 rounded bg-card animate-pulse" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-surface-subtle p-4 sm:p-5 space-y-3">
            <div className="h-4 w-40 rounded bg-surface-active animate-pulse" />
            <div className="h-6 w-24 rounded bg-surface-active animate-pulse" />
            <div className="h-1.5 w-full rounded-full bg-surface-active animate-pulse" />
          </div>
        </div>
      </div>
    </div>
  );
}
