"use client";

import { useSyncExternalStore } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SummaryPeriod } from "@/lib/wellbeing/summary-periods";
import type { SummaryBucket } from "@/lib/wellbeing/weekly-summary";

interface WeeklyTimelineChartProps {
  buckets: readonly SummaryBucket[];
  period: SummaryPeriod;
  periodStart: string;
  periodEnd: string;
}

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

const SOURCE_SERIES = [
  { key: "githubHours", name: "Coding (GitHub)", color: "var(--chart-github)" },
  {
    key: "calendarHours",
    name: "Rapat (Calendar)",
    color: "var(--chart-calendar)",
  },
  { key: "driveHours", name: "Dokumen (Drive)", color: "var(--chart-drive)" },
  { key: "manualHours", name: "Manual", color: "var(--chart-manual)" },
] as const;

function getCaptionText(
  period: SummaryPeriod,
  periodStart: string,
  periodEnd: string
): string {
  if (period === "daily") {
    return `Distribusi jam aktivitas magang harian per sumber (${periodStart})`;
  }
  if (period === "weekly") {
    return `Distribusi jam aktivitas magang 7 hari (${periodStart} sampai ${periodEnd})`;
  }
  if (period === "monthly") {
    return `Distribusi jam aktivitas magang bulanan (${periodStart} sampai ${periodEnd})`;
  }
  return `Distribusi jam aktivitas magang tahunan per bulan (${periodStart.slice(0, 4)})`;
}

function getBucketColumnLabel(period: SummaryPeriod): string {
  if (period === "daily") return "Sumber Aktivitas";
  if (period === "yearly") return "Bulan";
  return "Hari dan Tanggal";
}

export function WeeklyTimelineChart({
  buckets,
  period,
  periodStart,
  periodEnd,
}: WeeklyTimelineChartProps) {
  const isClient = useIsClient();

  return (
    <div className="w-full min-w-0 relative">
      {/* Recharts stacked bar chart (non-focusable decorative layer; screen readers read sr-only table below) */}
      <div className="h-72 w-full min-w-0 overflow-hidden" aria-hidden="true">
        {isClient ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              accessibilityLayer={false}
              data={[...buckets]}
              margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--border)"
                vertical={false}
              />
              <XAxis
                dataKey="shortLabel"
                interval={period === "monthly" ? "preserveStartEnd" : 0}
                minTickGap={period === "monthly" ? 12 : 4}
                tick={{
                  fill: "var(--text-secondary)",
                  fontSize: 12,
                  fontFamily: "var(--font-mono)",
                }}
                axisLine={{ stroke: "var(--border)" }}
                tickLine={false}
              />
              <YAxis
                unit="j"
                allowDecimals
                tick={{
                  fill: "var(--text-secondary)",
                  fontSize: 12,
                  fontFamily: "var(--font-mono)",
                }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: "var(--surface-hover)", opacity: 0.55 }}
                contentStyle={{
                  backgroundColor: "var(--popover)",
                  borderColor: "var(--border)",
                  borderRadius: "8px",
                  color: "var(--popover-foreground)",
                  fontSize: "12px",
                  boxShadow: "0 8px 24px rgba(0, 0, 0, 0.24)",
                }}
                labelStyle={{
                  color: "var(--popover-foreground)",
                  fontWeight: 600,
                  marginBottom: "4px",
                }}
                itemStyle={{
                  color: "var(--popover-foreground)",
                  padding: "1px 0",
                }}
                formatter={(value, name) => [
                  `${Number(value ?? 0).toFixed(2)} jam`,
                  String(name ?? ""),
                ]}
                labelFormatter={(_label, payload) => {
                  const first = payload?.[0]?.payload as
                    | SummaryBucket
                    | undefined;
                  return first ? first.fullLabel : "";
                }}
              />
              <Legend
                wrapperStyle={{
                  fontSize: "12px",
                  paddingTop: "10px",
                  color: "var(--muted-foreground)",
                }}
                formatter={(value) => (
                  <span className="text-xs text-muted-foreground">{value}</span>
                )}
              />
              {SOURCE_SERIES.map((series) => (
                <Bar
                  key={series.key}
                  dataKey={series.key}
                  name={series.name}
                  stackId="hours"
                  fill={series.color}
                  radius={[2, 2, 0, 0]}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full w-full rounded-lg bg-surface-active/60 animate-pulse" />
        )}
      </div>

      {/* Accessible identical HTML table for screen readers (WCAG 2.2 AA / AC-5.2) */}
      <div className="sr-only">
        <table>
          <caption>{getCaptionText(period, periodStart, periodEnd)}</caption>
          <thead>
            <tr>
              <th scope="col">{getBucketColumnLabel(period)}</th>
              <th scope="col">GitHub (jam)</th>
              <th scope="col">Calendar (jam)</th>
              <th scope="col">Drive (jam)</th>
              <th scope="col">Manual (jam)</th>
              <th scope="col">Total (jam)</th>
              <th scope="col">Skor Kepadatan</th>
            </tr>
          </thead>
          <tbody>
            {buckets.map((bucket) => (
              <tr key={bucket.bucketKey}>
                <td>{bucket.fullLabel}</td>
                <td>{bucket.githubHours.toFixed(2)}</td>
                <td>{bucket.calendarHours.toFixed(2)}</td>
                <td>{bucket.driveHours.toFixed(2)}</td>
                <td>{bucket.manualHours.toFixed(2)}</td>
                <td>{bucket.totalHours.toFixed(2)}</td>
                <td>{bucket.densityScore}/3</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
