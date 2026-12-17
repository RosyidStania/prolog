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

export const SOURCE_SERIES = [
  {
    key: "githubMinutes",
    name: "Coding (GitHub)",
    color: "var(--chart-github)",
  },
  {
    key: "calendarMinutes",
    name: "Rapat (Calendar)",
    color: "var(--chart-calendar)",
  },
  {
    key: "driveMinutes",
    name: "Dokumen (Drive)",
    color: "var(--chart-drive)",
  },
  {
    key: "vercelMinutes",
    name: "Deployment (Vercel)",
    color: "var(--chart-vercel)",
  },
  {
    key: "supabaseMinutes",
    name: "Backend (Supabase)",
    color: "var(--chart-supabase)",
  },
  {
    key: "jiraMinutes",
    name: "Perencanaan (Jira)",
    color: "var(--chart-jira)",
  },
  { key: "manualMinutes", name: "Manual", color: "var(--chart-manual)" },
] as const;

const NICE_HOUR_STEPS = [
  2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 100, 200, 250, 500,
] as const;

export function formatDurationLong(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  if (safe === 0) return "0 menit";
  if (safe < 60) return `${safe} menit`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m === 0 ? `${h} jam` : `${h} jam ${m} menit`;
}

export function formatAxisMinutes(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  if (safe === 0) return "0";
  if (safe < 60) return `${safe}m`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m === 0 ? `${h}j` : `${h}j ${m}m`;
}

export function computeMinuteTicks(maxTotalMinutes: number): number[] {
  if (maxTotalMinutes <= 0) return [0, 30, 60];
  const rawStep = maxTotalMinutes / 4;
  let step: number;
  if (rawStep <= 15) {
    step = 15;
  } else if (rawStep <= 30) {
    step = 30;
  } else if (rawStep <= 60) {
    step = 60;
  } else {
    const rawHours = rawStep / 60;
    const stepHours =
      NICE_HOUR_STEPS.find((h) => h >= rawHours) ??
      Math.ceil(rawHours / 100) * 100;
    step = stepHours * 60;
  }
  const top = Math.ceil(maxTotalMinutes / step) * step;
  const ticks: number[] = [];
  for (let t = 0; t <= top; t += step) {
    ticks.push(t);
  }
  return ticks;
}

function getCaptionText(
  period: SummaryPeriod,
  periodStart: string,
  periodEnd: string
): string {
  if (period === "daily") {
    return `Distribusi jam aktivitas harian per sumber (${periodStart})`;
  }
  if (period === "weekly") {
    return `Distribusi jam aktivitas 7 hari (${periodStart} sampai ${periodEnd})`;
  }
  if (period === "monthly") {
    return `Distribusi jam aktivitas bulanan (${periodStart} sampai ${periodEnd})`;
  }
  return `Distribusi jam aktivitas tahunan per bulan (${periodStart.slice(0, 4)})`;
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
  const maxTotalMinutes = buckets.reduce(
    (max, b) => Math.max(max, b.totalMinutes),
    0
  );
  const yTicks = computeMinuteTicks(maxTotalMinutes);
  const yMax = yTicks[yTicks.length - 1];

  return (
    <div className="w-full min-w-0 relative">
      {/* Recharts stacked bar chart (non-focusable decorative layer; screen readers read sr-only table below) */}
      <div className="h-72 w-full min-w-0 overflow-hidden" aria-hidden="true">
        {isClient ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              accessibilityLayer={false}
              data={[...buckets]}
              margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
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
                domain={[0, yMax]}
                ticks={yTicks}
                width={52}
                tickFormatter={(val: number) => formatAxisMinutes(val)}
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
                  formatDurationLong(Number(value ?? 0)),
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
                  stackId="minutes"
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
              <th scope="col">GitHub</th>
              <th scope="col">Calendar</th>
              <th scope="col">Drive</th>
              <th scope="col">Vercel</th>
              <th scope="col">Supabase</th>
              <th scope="col">Jira</th>
              <th scope="col">Manual</th>
              <th scope="col">Total</th>
              <th scope="col">Skor Kepadatan</th>
            </tr>
          </thead>
          <tbody>
            {buckets.map((bucket) => (
              <tr key={bucket.bucketKey}>
                <td>{bucket.fullLabel}</td>
                <td>{formatDurationLong(bucket.githubMinutes)}</td>
                <td>{formatDurationLong(bucket.calendarMinutes)}</td>
                <td>{formatDurationLong(bucket.driveMinutes)}</td>
                <td>{formatDurationLong(bucket.vercelMinutes)}</td>
                <td>{formatDurationLong(bucket.supabaseMinutes)}</td>
                <td>{formatDurationLong(bucket.jiraMinutes)}</td>
                <td>{formatDurationLong(bucket.manualMinutes)}</td>
                <td>{formatDurationLong(bucket.totalMinutes)}</td>
                <td>{bucket.densityScore}/3</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
