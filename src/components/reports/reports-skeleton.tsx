export function ReportsSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Memuat logbook dan laporan"
      className="space-y-6"
    >
      {/* StudioPageHeader skeleton */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-44 rounded bg-surface-active animate-pulse" />
            <div className="h-[18px] w-24 rounded bg-surface-subtle animate-pulse" />
          </div>
          <div className="h-4 w-96 max-w-full rounded bg-surface-subtle animate-pulse" />
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center divide-x divide-border">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="space-y-1.5 px-3 first:pl-0 last:pr-0 sm:px-4"
              >
                <div className="h-3 w-20 rounded bg-surface-subtle animate-pulse" />
                <div className="h-6 w-14 rounded bg-surface-active animate-pulse" />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <div className="h-11 w-44 rounded-lg border border-border bg-surface-subtle animate-pulse" />
            <div className="h-11 w-40 rounded-lg bg-surface-active animate-pulse" />
          </div>
        </div>
      </header>

      {/* 3-column StudioMetricStrip skeleton */}
      <section className="overflow-hidden rounded-xl border border-border bg-surface-subtle">
        <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {[1, 2, 3].map((cell) => (
            <div key={cell} className="space-y-2.5 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="h-3 w-24 rounded bg-surface-active animate-pulse" />
                <div className="h-4 w-16 rounded bg-card animate-pulse" />
              </div>
              <div className="h-7 w-24 rounded bg-surface-active animate-pulse" />
              <div className="h-3 w-40 rounded bg-card animate-pulse" />
            </div>
          ))}
        </div>
      </section>

      {/* Live Kop preview skeleton */}
      <section className="rounded-xl border border-border bg-surface-subtle p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
          <div className="space-y-1.5">
            <div className="h-4 w-48 rounded bg-surface-active animate-pulse" />
            <div className="h-3 w-72 max-w-full rounded bg-card animate-pulse" />
          </div>
          <div className="h-11 w-36 rounded-lg border border-border bg-card animate-pulse" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5].map((item) => (
            <div
              key={item}
              className="h-4 w-48 rounded bg-surface-active animate-pulse"
            />
          ))}
        </div>
      </section>

      {/* Filter toolbar skeleton */}
      <section className="rounded-xl border border-border bg-surface-subtle p-4 space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="h-11 flex-1 rounded-lg border border-border bg-card animate-pulse" />
          <div className="flex items-center gap-2">
            <div className="h-11 w-36 rounded-lg border border-border bg-card animate-pulse" />
            <div className="h-11 w-24 rounded-lg border border-border bg-card animate-pulse" />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border pt-3">
          <div className="flex flex-wrap gap-2">
            <div className="h-11 w-44 rounded-lg border border-border bg-card animate-pulse" />
            <div className="h-11 w-44 rounded-lg border border-border bg-card animate-pulse" />
          </div>
          <div className="flex gap-2">
            <div className="h-11 w-28 rounded-lg border border-border bg-card animate-pulse" />
            <div className="h-11 w-32 rounded-lg border border-border bg-card animate-pulse" />
          </div>
        </div>
      </section>

      {/* Top Collections-style DataTable skeleton */}
      <section className="overflow-hidden rounded-xl border border-border bg-surface-subtle">
        <div className="grid grid-cols-6 gap-4 border-b border-border px-4 py-3">
          {[1, 2, 3, 4, 5, 6].map((col) => (
            <div
              key={col}
              className="h-3 w-16 rounded bg-surface-active animate-pulse"
            />
          ))}
        </div>
        <div className="divide-y divide-border">
          {[1, 2, 3, 4, 5].map((row) => (
            <div
              key={row}
              className="grid grid-cols-6 items-center gap-4 px-4 py-3.5"
            >
              <div className="h-4 w-20 rounded bg-surface-active animate-pulse" />
              <div className="col-span-2 space-y-1.5">
                <div className="h-4 w-4/5 rounded bg-surface-active animate-pulse" />
                <div className="h-3 w-3/5 rounded bg-card animate-pulse" />
              </div>
              <div className="h-5 w-16 rounded-full bg-card animate-pulse" />
              <div className="h-4 w-12 rounded bg-surface-active animate-pulse" />
              <div className="ml-auto h-9 w-24 rounded-lg bg-card animate-pulse" />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
