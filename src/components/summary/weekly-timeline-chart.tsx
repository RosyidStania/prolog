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
import type { WeeklyTimelineDay } from "@/lib/wellbeing/weekly-summary";

interface WeeklyTimelineChartProps {
  days: readonly WeeklyTimelineDay[];
  weekStart: string;
  weekEnd: string;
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
  { key: "calendarHours", name: "Rapat (Calendar)", color: "var(--chart-calendar)" },
  { key: "driveHours", name: "Dokumen (Drive)", color: "var(--chart-drive)" },
  { key: "manualHours", name: "Manual", color: "var(--chart-manual)" },
] as const;

export function WeeklyTimelineChart({
  days,
  weekStart,
  weekEnd,
}: WeeklyTimelineChartProps) {
  const isClient = useIsClient();

  return (
    <div className="w-full min-w-0 relative">
      {/* Recharts 7-day stacked bar chart (non-focusable decorative layer; screen readers read sr-only table below) */}
      <div className="h-72 w-full min-w-0 overflow-hidden" aria-hidden="true">
        {isClient ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              accessibilityLayer={false}
              data={[...days]}
              margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--border)"
                vertical={false}
              />
              <XAxis
                dataKey="dayShort"
                tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                axisLine={{ stroke: "var(--border)" }}
                tickLine={false}
              />
              <YAxis
                unit="j"
                allowDecimals
                tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: "var(--muted)", opacity: 0.45 }}
                contentStyle={{
                  backgroundColor: "var(--popover)",
                  borderColor: "var(--border)",
                  borderRadius: "8px",
                  color: "var(--popover-foreground)",
                  fontSize: "12px",
                }}
                formatter={(value, name) => [`${Number(value ?? 0).toFixed(2)} jam`, String(name ?? "")]}
                labelFormatter={(_label, payload) => {
                  const first = payload?.[0]?.payload as WeeklyTimelineDay | undefined;
                  return first ? `${first.dayLabel} (${first.date})` : "";
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }}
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
          <div className="h-full w-full rounded-[var(--radius-button)] bg-muted/40 animate-pulse" />
        )}
      </div>

      {/* Accessible identical HTML table for screen readers (WCAG 2.2 AA / AC-5.2) */}
      <div className="sr-only">
        <table>
          <caption>
            Distribusi jam aktivitas magang 7 hari ({weekStart} sampai {weekEnd})
          </caption>
          <thead>
            <tr>
              <th scope="col">Hari dan Tanggal</th>
              <th scope="col">GitHub (jam)</th>
              <th scope="col">Calendar (jam)</th>
              <th scope="col">Drive (jam)</th>
              <th scope="col">Manual (jam)</th>
              <th scope="col">Total (jam)</th>
              <th scope="col">Skor Kepadatan</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date}>
                <th scope="row">
                  {day.dayLabel} ({day.date})
                </th>
                <td>{day.githubHours.toFixed(2)}</td>
                <td>{day.calendarHours.toFixed(2)}</td>
                <td>{day.driveHours.toFixed(2)}</td>
                <td>{day.manualHours.toFixed(2)}</td>
                <td>{day.totalHours.toFixed(2)}</td>
                <td>{day.densityScore}/3</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
