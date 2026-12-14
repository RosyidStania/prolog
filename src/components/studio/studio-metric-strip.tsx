import Link from "next/link";
import { cn } from "@/lib/utils";

export type StudioMetricBadgeTone = "neutral" | "emerald" | "sky" | "amber";

export interface StudioMetricItem {
  label: string;
  value: string;
  hint?: string;
  badge?: {
    label: string;
    tone?: StudioMetricBadgeTone;
  };
  href?: string;
}

export interface StudioMetricStripProps {
  items: StudioMetricItem[];
  columns?: 2 | 3 | 4;
  className?: string;
}

const BADGE_TONE_CLASSES: Record<StudioMetricBadgeTone, string> = {
  neutral: "border-border bg-card text-text-secondary",
  emerald:
    "border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] text-[var(--badge-emerald-fg)]",
  sky: "border-[var(--badge-sky-border)] bg-[var(--badge-sky-bg)] text-[var(--badge-sky-fg)]",
  amber:
    "border-[var(--signal-border)] bg-[var(--signal-bg)] text-[var(--signal-fg)]",
};

const GRID_COLUMN_CLASSES: Record<2 | 3 | 4, string> = {
  2: "grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-border",
  3: "grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border",
  4: "grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-border",
};

function renderMetricCellBody(item: StudioMetricItem) {
  const badgeTone = item.badge?.tone ?? "neutral";

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-text-secondary">
          {item.label}
        </span>
        {item.badge ? (
          <span
            className={cn(
              "inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none",
              BADGE_TONE_CLASSES[badgeTone]
            )}
          >
            {item.badge.label}
          </span>
        ) : null}
      </div>

      <div className="mt-2 text-2xl font-bold leading-none tabular-nums text-foreground">
        {item.value}
      </div>

      {item.hint ? (
        <p className="mt-1.5 text-xs text-muted-foreground">{item.hint}</p>
      ) : null}
    </>
  );
}

/**
 * Segmented metric strip rendered as a single bordered surface divided by 1px hairlines.
 */
export function StudioMetricStrip({
  items,
  columns,
  className,
}: StudioMetricStripProps) {
  const resolvedColumns: 2 | 3 | 4 =
    columns ?? (items.length <= 2 ? 2 : items.length === 3 ? 3 : 4);

  return (
    <section
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-surface-subtle",
        className
      )}
    >
      <div className={cn("grid", GRID_COLUMN_CLASSES[resolvedColumns])}>
        {items.map((item) => {
          const cellClasses =
            "flex min-w-0 flex-col justify-between p-4 text-left";

          if (item.href) {
            return (
              <Link
                key={item.label}
                href={item.href}
                className={cn(
                  cellClasses,
                  "transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                )}
              >
                {renderMetricCellBody(item)}
              </Link>
            );
          }

          return (
            <div key={item.label} className={cellClasses}>
              {renderMetricCellBody(item)}
            </div>
          );
        })}
      </div>
    </section>
  );
}
