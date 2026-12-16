import { describe, expect, it } from "vitest";
import {
  buildThreeMonthHeatmap,
  computeHeatmapLevel,
  getThreeMonthHeatmapRange,
} from "../activity-heatmap";

describe("activity-heatmap helpers", () => {
  it("computes 3-month range ending on current month and handles year rollover", () => {
    expect(getThreeMonthHeatmapRange("2026-12-17")).toEqual({
      startDate: "2026-10-01",
      endDate: "2026-12-31",
      months: [
        { year: 2026, month: 10 },
        { year: 2026, month: 11 },
        { year: 2026, month: 12 },
      ],
    });

    expect(getThreeMonthHeatmapRange("2026-01-10")).toEqual({
      startDate: "2025-11-01",
      endDate: "2026-01-31",
      months: [
        { year: 2025, month: 11 },
        { year: 2025, month: 12 },
        { year: 2026, month: 1 },
      ],
    });
  });

  it("maps daily activity counts onto monochrome levels 0..4", () => {
    expect(computeHeatmapLevel(0)).toBe(0);
    expect(computeHeatmapLevel(1)).toBe(1);
    expect(computeHeatmapLevel(2)).toBe(1);
    expect(computeHeatmapLevel(3)).toBe(2);
    expect(computeHeatmapLevel(5)).toBe(2);
    expect(computeHeatmapLevel(6)).toBe(3);
    expect(computeHeatmapLevel(9)).toBe(3);
    expect(computeHeatmapLevel(10)).toBe(4);
    expect(computeHeatmapLevel(25)).toBe(4);
  });

  it("builds 3-month Monday-Sunday grid, marks today & future dates, and aggregates totals", () => {
    const heatmap = buildThreeMonthHeatmap("2026-12-17", [
      {
        workDate: "2026-10-15",
        activityCount: 4,
        draftCount: 2,
        totalMinutes: 120,
      },
      {
        workDate: "2026-12-14",
        activityCount: 1,
        draftCount: 1,
        totalMinutes: 30,
      },
      {
        workDate: "2026-12-15",
        activityCount: 11,
        draftCount: 3,
        totalMinutes: 240,
      },
      {
        workDate: "2026-12-17",
        activityCount: 6,
        draftCount: 2,
        totalMinutes: 150,
      },
      // Future row should be ignored/forced to level 0
      {
        workDate: "2026-12-20",
        activityCount: 12,
        draftCount: 4,
        totalMinutes: 300,
      },
    ]);

    expect(heatmap.startDate).toBe("2026-10-01");
    expect(heatmap.endDate).toBe("2026-12-31");
    expect(heatmap.todayDate).toBe("2026-12-17");
    expect(heatmap.totalActivities).toBe(22);
    expect(heatmap.activeDays).toBe(4);

    expect(heatmap.months.map((m) => m.label)).toEqual(["OKT", "NOV", "DES"]);
    expect(heatmap.months.map((m) => m.isCurrentMonth)).toEqual([
      false,
      false,
      true,
    ]);

    const dec = heatmap.months[2];
    // 2026-12-01 is Tuesday -> slot index 1, slot index 0 is null
    expect(dec.weeks[0][0]).toBeNull();
    expect(dec.weeks[0][1]?.date).toBe("2026-12-01");
    // 2026-12-06 is Sunday -> slot index 6
    expect(dec.weeks[0][6]?.date).toBe("2026-12-06");
    // 2026-12-07 is Monday -> slot index 0 of second week
    expect(dec.weeks[1][0]?.date).toBe("2026-12-07");

    const allDays = heatmap.months.flatMap((m) =>
      m.weeks.flatMap((w) => w.filter((d): d is NonNullable<typeof d> => d !== null))
    );

    const todayCell = allDays.find((d) => d.date === "2026-12-17");
    expect(todayCell).toMatchObject({
      isToday: true,
      isFuture: false,
      activityCount: 6,
      level: 3,
    });
    expect(allDays.filter((d) => d.isToday)).toHaveLength(1);

    const dec15 = allDays.find((d) => d.date === "2026-12-15");
    expect(dec15?.level).toBe(4);

    const futureCell = allDays.find((d) => d.date === "2026-12-20");
    expect(futureCell).toMatchObject({
      isToday: false,
      isFuture: true,
      activityCount: 0,
      draftCount: 0,
      totalMinutes: 0,
      level: 0,
    });
  });
});
