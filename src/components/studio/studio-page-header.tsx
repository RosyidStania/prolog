import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface StudioPageHeaderKpi {
  label: string;
  value: string;
  hint?: string;
}

export interface StudioPageHeaderProps {
  title: string;
  badge?: string;
  subtitle?: string;
  kpis?: StudioPageHeaderKpi[];
  actions?: ReactNode;
  toolbar?: ReactNode;
  className?: string;
}

/**
 * Shared Geiger Studio page header with title, optional mono tag badge,
 * optional inline KPI counters, action buttons, and secondary toolbar.
 */
export function StudioPageHeader({
  title,
  badge,
  subtitle,
  kpis,
  actions,
  toolbar,
  className,
}: StudioPageHeaderProps) {
  const hasRightBlock = Boolean((kpis && kpis.length > 0) || actions);

  return (
    <header className={cn("space-y-4", className)}>
      <div
        className={cn(
          "flex flex-col gap-3 lg:flex-row lg:justify-between",
          subtitle || (kpis && kpis.length > 0)
            ? "lg:items-start"
            : "lg:items-center"
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {title}
            </h1>
            {badge ? (
              <span className="inline-flex h-[18px] items-center rounded border border-border bg-surface-subtle px-1.5 font-mono text-[9px] uppercase leading-none tracking-widest text-text-secondary">
                {badge}
              </span>
            ) : null}
          </div>
          {subtitle ? (
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              {subtitle}
            </p>
          ) : null}
        </div>

        {hasRightBlock ? (
          <div className="flex flex-wrap items-center gap-4 lg:justify-end">
            {kpis && kpis.length > 0 ? (
              <dl className="flex flex-wrap items-stretch divide-x divide-border">
                {kpis.map((kpi) => (
                  <div
                    key={kpi.label}
                    className="min-w-0 px-3 first:pl-0 last:pr-0 sm:px-4"
                  >
                    <dt className="text-[11px] font-medium uppercase tracking-wider text-text-secondary">
                      {kpi.label}
                    </dt>
                    <dd className="mt-1 text-2xl font-bold leading-none tabular-nums text-foreground">
                      {kpi.value}
                    </dd>
                    {kpi.hint ? (
                      <dd className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                        {kpi.hint}
                      </dd>
                    ) : null}
                  </div>
                ))}
              </dl>
            ) : null}

            {actions ? (
              <div className="flex flex-wrap items-center gap-2">{actions}</div>
            ) : null}
          </div>
        ) : null}
      </div>

      {toolbar ? <div>{toolbar}</div> : null}
    </header>
  );
}
