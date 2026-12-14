import { cn } from "@/lib/utils";

export interface StudioRingGaugeProps {
  valuePercent: number;
  centerValue: string;
  centerLabel: string;
  footerText?: string;
  size?: number;
  className?: string;
}

/**
 * Monochrome circular progress gauge using CSS token strokes and tabular-nums readout.
 */
export function StudioRingGauge({
  valuePercent,
  centerValue,
  centerLabel,
  footerText,
  size = 148,
  className,
}: StudioRingGaugeProps) {
  const safeSize = Number.isFinite(size) && size > 0 ? size : 148;
  const clampedPercent = Number.isFinite(valuePercent)
    ? Math.min(100, Math.max(0, valuePercent))
    : 0;

  const strokeWidth = 10;
  const center = safeSize / 2;
  const radius = Math.max(1, center - strokeWidth);
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clampedPercent / 100);

  return (
    <div className={cn("flex flex-col items-center", className)}>
      <div
        className="relative inline-flex items-center justify-center"
        style={{ width: safeSize, height: safeSize }}
      >
        <svg
          width={safeSize}
          height={safeSize}
          viewBox={`0 0 ${safeSize} ${safeSize}`}
          role="img"
          aria-label={`${centerLabel}: ${centerValue}`}
          className="block"
        >
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="var(--surface-active)"
            strokeWidth={strokeWidth}
          />
          {clampedPercent > 0 ? (
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke="var(--foreground)"
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${center} ${center})`}
              className="transition-[stroke-dashoffset] duration-500 ease-out"
            />
          ) : null}
        </svg>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center"
        >
          <span className="text-2xl font-bold leading-none tabular-nums text-foreground">
            {centerValue}
          </span>
          <span className="mt-1.5 text-[10px] font-medium uppercase tracking-wider text-text-secondary">
            {centerLabel}
          </span>
        </div>
      </div>

      {footerText ? (
        <p className="mt-3 text-center text-xs text-muted-foreground">
          {footerText}
        </p>
      ) : null}
    </div>
  );
}
