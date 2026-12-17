import { describe, expect, it } from "vitest";
import {
  computeMinuteTicks,
  formatAxisMinutes,
  formatDurationLong,
  SOURCE_SERIES,
} from "../weekly-timeline-chart";

describe("WeeklyTimelineChart duration & axis helpers", () => {
  it("formats long durations into jam and menit without decimal hours", () => {
    expect(formatDurationLong(0)).toBe("0 menit");
    expect(formatDurationLong(15)).toBe("15 menit");
    expect(formatDurationLong(60)).toBe("1 jam");
    expect(formatDurationLong(71)).toBe("1 jam 11 menit");
    expect(formatDurationLong(120)).toBe("2 jam");
  });

  it("formats axis tick labels concisely in m and j", () => {
    expect(formatAxisMinutes(0)).toBe("0");
    expect(formatAxisMinutes(30)).toBe("30m");
    expect(formatAxisMinutes(60)).toBe("1j");
    expect(formatAxisMinutes(90)).toBe("1j 30m");
  });

  it("computes clean minute-based y-axis ticks across small and large totals", () => {
    expect(computeMinuteTicks(0)).toEqual([0, 30, 60]);
    expect(computeMinuteTicks(71)).toEqual([0, 30, 60, 90]);
    expect(computeMinuteTicks(300)).toEqual([0, 120, 240, 360]);
    expect(computeMinuteTicks(9600)).toEqual([0, 2400, 4800, 7200, 9600]);
    expect(computeMinuteTicks(10000)).toEqual([0, 3000, 6000, 9000, 12000]);
  });

  it("exposes all 6 core sources plus manual in SOURCE_SERIES", () => {
    expect(SOURCE_SERIES.map((s) => s.key)).toEqual([
      "githubMinutes",
      "calendarMinutes",
      "driveMinutes",
      "vercelMinutes",
      "supabaseMinutes",
      "jiraMinutes",
      "manualMinutes",
    ]);
  });
});
