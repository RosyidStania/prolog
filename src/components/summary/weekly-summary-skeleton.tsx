export function WeeklySummarySkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat ringkasan" className="space-y-6">
      <header className="space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="h-7 w-48 rounded bg-surface-active animate-pulse" />
              <div className="h-[18px] w-20 rounded bg-surface-subtle animate-pulse" />
            </div>
            <div className="h-4 w-80 max-w-full rounded bg-surface-subtle animate-pulse" />
          </div>

          <div className="flex flex-wrap items-center gap-4 lg:justify-end">
            <div className="flex items-center divide-x divide-border">
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="space-y-1.5 px-3 first:pl-0 last:pr-0 sm:px-4"
                >
                  <div className="h-3 w-16 rounded bg-surface-subtle animate-pulse" />
                  <div className="h-6 w-12 rounded bg-surface-active animate-pulse" />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="h-11 w-72 max-w-full rounded-lg border border-border bg-surface-subtle animate-pulse" />
              <div className="h-11 w-32 rounded-lg border border-border bg-surface-subtle animate-pulse" />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div className="flex items-center gap-1.5">
            <div className="h-11 w-11 rounded-lg border border-border bg-surface-subtle animate-pulse" />
            <div className="h-11 w-48 rounded-lg border border-border bg-surface-subtle animate-pulse" />
            <div className="h-11 w-11 rounded-lg border border-border bg-surface-subtle animate-pulse" />
          </div>
          <div className="h-4 w-44 rounded bg-surface-subtle animate-pulse" />
        </div>
      </header>

      <section className="overflow-hidden rounded-xl border border-border bg-surface-subtle">
        <div className="grid grid-cols-1 divide-y divide-border md:grid-cols-4 md:divide-x md:divide-y-0">
          {[1, 2, 3, 4].map((cell) => (
            <div key={cell} className="space-y-2.5 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="h-3 w-24 rounded bg-surface-active animate-pulse" />
                <div className="h-4 w-14 rounded bg-card animate-pulse" />
              </div>
              <div className="h-7 w-20 rounded bg-surface-active animate-pulse" />
              <div className="h-3 w-32 rounded bg-card animate-pulse" />
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface-subtle p-5 lg:col-span-2">
          <div className="space-y-2">
            <div className="h-5 w-40 rounded bg-surface-active animate-pulse" />
            <div className="h-3.5 w-64 max-w-full rounded bg-card animate-pulse" />
          </div>
          <div className="mt-5 h-72 w-full rounded-lg bg-surface-active/60 animate-pulse" />
        </div>

        <div className="rounded-xl border border-border bg-surface-subtle p-5 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <div className="h-5 w-32 rounded bg-surface-active animate-pulse" />
            <div className="h-3.5 w-48 rounded bg-card animate-pulse" />
          </div>
          <div className="mx-auto h-[148px] w-[148px] rounded-full border-8 border-surface-active animate-pulse" />
          <div className="space-y-2">
            <div className="h-16 w-full rounded-lg border border-border bg-card animate-pulse" />
            <div className="h-11 w-full rounded-lg border border-border bg-card animate-pulse" />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-surface-subtle p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="h-5 w-40 rounded bg-surface-active animate-pulse" />
          <div className="h-6 w-28 rounded-full bg-card animate-pulse" />
        </div>
        <div className="h-4 w-3/4 rounded bg-card animate-pulse" />
        <div className="h-14 w-full rounded-lg border border-border bg-card animate-pulse" />
      </div>
    </div>
  );
}
