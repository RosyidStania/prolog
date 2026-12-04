import { describe, expect, it } from "vitest";
import {
  estimateActivitySessions,
  formatLocalWorkDate,
  type DurationEstimableActivity,
} from "../duration-estimator";

function makeGitHubCommit(
  id: string,
  isoTime: string,
  repo = "acme/web"
): DurationEstimableActivity {
  return {
    id,
    source: "github",
    category: "coding",
    externalId: `commit:${repo}:${id}`,
    startedAt: new Date(isoTime),
    endedAt: null,
    durationMinutes: 0,
    isDurationEstimated: true,
    rawMetadata: { repo, unit_key: repo.toLowerCase(), kind: "commit" },
  };
}

describe("Opsi 3b: Duration Estimator (AC-3.1)", () => {
  it("AC-3.1: clusters <=30m GitHub commits into 1 session (span + 15m) and single commit to 15m", () => {
    const items: DurationEstimableActivity[] = [
      makeGitHubCommit("c1", "2026-12-04T09:00:00+07:00"),
      makeGitHubCommit("c2", "2026-12-04T09:18:00+07:00"),
      makeGitHubCommit("c3", "2026-12-04T09:40:00+07:00"),
      makeGitHubCommit("c4", "2026-12-04T14:00:00+07:00"),
    ];

    const { sessions, allocations } = estimateActivitySessions(
      items,
      "Asia/Jakarta"
    );

    expect(sessions).toHaveLength(2);
    expect(sessions[0].durationMinutes).toBe(55);
    expect(sessions[0].itemIds).toEqual(["c1", "c2", "c3"]);
    expect(sessions[0].isDurationEstimated).toBe(true);

    expect(sessions[1].durationMinutes).toBe(15);
    expect(sessions[1].itemIds).toEqual(["c4"]);
    expect(sessions[1].isDurationEstimated).toBe(true);

    const totalAllocated = allocations.reduce(
      (sum, a) => sum + a.durationMinutes,
      0
    );
    expect(totalAllocated).toBe(70);
  });

  it("merges exact 30m gap and splits >30m gap while capping session at 120m", () => {
    const boundaryItems: DurationEstimableActivity[] = [
      makeGitHubCommit("b1", "2026-12-04T10:00:00+07:00"),
      makeGitHubCommit("b2", "2026-12-04T10:30:00+07:00"), // exact 30m -> merge
      makeGitHubCommit("b3", "2026-12-04T11:01:00+07:00"), // 31m -> split
    ];

    const boundaryRes = estimateActivitySessions(boundaryItems, "Asia/Jakarta");
    expect(boundaryRes.sessions).toHaveLength(2);
    expect(boundaryRes.sessions[0].durationMinutes).toBe(45);
    expect(boundaryRes.sessions[1].durationMinutes).toBe(15);

    const longChain: DurationEstimableActivity[] = [
      makeGitHubCommit("l1", "2026-12-04T09:00:00+07:00"),
      makeGitHubCommit("l2", "2026-12-04T09:27:00+07:00"),
      makeGitHubCommit("l3", "2026-12-04T09:54:00+07:00"),
      makeGitHubCommit("l4", "2026-12-04T10:21:00+07:00"),
      makeGitHubCommit("l5", "2026-12-04T10:48:00+07:00"), // span 108m + 15m = 123m -> cap 120m
    ];

    const longRes = estimateActivitySessions(longChain, "Asia/Jakarta");
    expect(longRes.sessions).toHaveLength(1);
    expect(longRes.sessions[0].durationMinutes).toBe(120);
    expect(
      longRes.allocations.reduce((sum, a) => sum + a.durationMinutes, 0)
    ).toBe(120);
  });

  it("keeps different repos/files separate and respects student timezone day boundaries", () => {
    const items: DurationEstimableActivity[] = [
      // 2026-12-03 18:30Z = 2026-12-04 01:30 WIB
      makeGitHubCommit("late", "2026-12-03T18:30:00Z", "acme/web"),
      makeGitHubCommit("morning", "2026-12-04T01:45:00+07:00", "acme/web"),
      makeGitHubCommit("other-repo", "2026-12-04T01:40:00+07:00", "acme/api"),
      {
        id: "drive-1",
        source: "drive",
        category: "document",
        externalId: "drive:f1",
        startedAt: new Date("2026-12-04T08:00:00+07:00"),
        endedAt: null,
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: { file_id: "file-abc" },
      },
      {
        id: "drive-2",
        source: "drive",
        category: "document",
        externalId: "drive:f2",
        startedAt: new Date("2026-12-04T08:20:00+07:00"),
        endedAt: null,
        durationMinutes: 0,
        isDurationEstimated: true,
        rawMetadata: { file_id: "file-abc" },
      },
    ];

    expect(formatLocalWorkDate(new Date("2026-12-03T18:30:00Z"), "Asia/Jakarta")).toBe(
      "2026-12-04"
    );
    expect(formatLocalWorkDate(new Date("2026-12-03T18:30:00Z"), "UTC")).toBe(
      "2026-12-03"
    );

    const { sessions } = estimateActivitySessions(items, "Asia/Jakarta");
    expect(sessions).toHaveLength(3);
    const webSession = sessions.find((s) => s.unitKey === "github:acme/web");
    const apiSession = sessions.find((s) => s.unitKey === "github:acme/api");
    const driveSession = sessions.find((s) => s.unitKey === "drive:file-abc");

    expect(webSession?.durationMinutes).toBe(30); // 01:30..01:45 + 15m
    expect(apiSession?.durationMinutes).toBe(15);
    expect(driveSession?.durationMinutes).toBe(35); // 08:00..08:20 + 15m
  });

  it("uses actual durations for calendar/manual and 0m for all-day calendar events", () => {
    const items: DurationEstimableActivity[] = [
      {
        id: "cal-1",
        source: "calendar",
        category: "meeting",
        externalId: "event:primary:1",
        startedAt: new Date("2026-12-04T10:00:00+07:00"),
        endedAt: new Date("2026-12-04T10:45:00+07:00"),
        durationMinutes: 45,
        isDurationEstimated: false,
        rawMetadata: { is_all_day: false },
      },
      {
        id: "cal-allday",
        source: "calendar",
        category: "meeting",
        externalId: "event:primary:2",
        startedAt: new Date("2026-12-04T00:00:00Z"),
        endedAt: new Date("2026-12-05T00:00:00Z"),
        durationMinutes: 0,
        isDurationEstimated: false,
        rawMetadata: { is_all_day: true },
      },
    ];

    const { sessions } = estimateActivitySessions(items, "Asia/Jakarta");
    expect(sessions).toHaveLength(2);
    expect(sessions[0]).toMatchObject({
      durationMinutes: 45,
      isDurationEstimated: false,
    });
    expect(sessions[1]).toMatchObject({
      durationMinutes: 0,
      isDurationEstimated: false,
    });
  });
});
