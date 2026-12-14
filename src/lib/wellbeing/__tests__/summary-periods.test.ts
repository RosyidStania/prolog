import { describe, expect, it } from "vitest";
import {
  computePeriodTargetHours,
  countWeekdaysInRange,
  formatPeriodHeading,
  getPeriodBounds,
  parseSummaryPeriod,
  shiftPeriodStart,
} from "../summary-periods";

describe("summary-periods helpers", () => {
  it("parses valid summary periods and defaults invalid values to weekly", () => {
    expect(parseSummaryPeriod("daily")).toBe("daily");
    expect(parseSummaryPeriod("weekly")).toBe("weekly");
    expect(parseSummaryPeriod("monthly")).toBe("monthly");
    expect(parseSummaryPeriod("yearly")).toBe("yearly");
    expect(parseSummaryPeriod(undefined)).toBe("weekly");
    expect(parseSummaryPeriod("quarterly")).toBe("weekly");
  });

  it("computes exact start/end/day-count bounds for daily, weekly, monthly, and yearly", () => {
    expect(getPeriodBounds("daily", "2026-12-14")).toEqual({
      start: "2026-12-14",
      end: "2026-12-14",
      totalDays: 1,
    });

    expect(getPeriodBounds("weekly", "2026-12-16")).toEqual({
      start: "2026-12-14",
      end: "2026-12-20",
      totalDays: 7,
    });

    // Leap year February (2024) vs non-leap February (2026) vs 31-day December
    expect(getPeriodBounds("monthly", "2024-02-15")).toEqual({
      start: "2024-02-01",
      end: "2024-02-29",
      totalDays: 29,
    });
    expect(getPeriodBounds("monthly", "2026-02-10")).toEqual({
      start: "2026-02-01",
      end: "2026-02-28",
      totalDays: 28,
    });
    expect(getPeriodBounds("monthly", "2026-12-14")).toEqual({
      start: "2026-12-01",
      end: "2026-12-31",
      totalDays: 31,
    });

    expect(getPeriodBounds("yearly", "2026-07-04")).toEqual({
      start: "2026-01-01",
      end: "2026-12-31",
      totalDays: 365,
    });
    expect(getPeriodBounds("yearly", "2024-07-04")).toEqual({
      start: "2024-01-01",
      end: "2024-12-31",
      totalDays: 366,
    });
  });

  it("shifts period start cleanly across month and year boundaries", () => {
    expect(shiftPeriodStart("daily", "2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftPeriodStart("daily", "2026-12-31", 1)).toBe("2027-01-01");

    expect(shiftPeriodStart("weekly", "2026-12-14", -1)).toBe("2026-12-07");
    expect(shiftPeriodStart("weekly", "2026-12-28", 1)).toBe("2027-01-04");

    expect(shiftPeriodStart("monthly", "2026-01-01", -1)).toBe("2025-12-01");
    expect(shiftPeriodStart("monthly", "2026-12-01", 1)).toBe("2027-01-01");

    expect(shiftPeriodStart("yearly", "2026-01-01", -1)).toBe("2025-01-01");
    expect(shiftPeriodStart("yearly", "2026-01-01", 1)).toBe("2027-01-01");
  });

  it("computes weekday counts and period target hours accurately", () => {
    // 2026-12-14 (Mon) to 2026-12-20 (Sun) = 5 weekdays
    expect(countWeekdaysInRange("2026-12-14", "2026-12-20")).toBe(5);
    expect(computePeriodTargetHours("daily", 40, "2026-12-14", "2026-12-14")).toBe(
      8
    );
    expect(computePeriodTargetHours("weekly", 35, "2026-12-14", "2026-12-20")).toBe(
      35
    );
    // Dec 2026 has 23 weekdays * 8h = 184h
    expect(
      computePeriodTargetHours("monthly", 40, "2026-12-01", "2026-12-31")
    ).toBe(184);
  });

  it("formats readable headings for each period", () => {
    expect(formatPeriodHeading("daily", "2026-12-14", "2026-12-14")).toContain(
      "2026"
    );
    expect(formatPeriodHeading("weekly", "2026-12-14", "2026-12-20")).toContain(
      "–"
    );
    expect(
      formatPeriodHeading("monthly", "2026-12-01", "2026-12-31")
    ).toContain("2026");
    expect(formatPeriodHeading("yearly", "2026-01-01", "2026-12-31")).toBe(
      "Tahun 2026"
    );
  });
});
