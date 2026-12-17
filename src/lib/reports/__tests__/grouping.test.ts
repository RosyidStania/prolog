import { describe, expect, it } from "vitest";
import {
  buildReportsSearchParams,
  filterLogbookEntriesByKeyword,
  getSanitizedEvidenceLinks,
  isMultiEntryWrappedRow,
  sortLogbookEntries,
  unwrapLogbookEntries,
  wrapLogbookEntriesByDate,
} from "../grouping";
import {
  DEFAULT_EXPORT_TEMPLATE,
  resolveTemplateCellValue,
  sanitizeHttpUrl,
  type LogbookEntryRow,
} from "../template";

function makeEntry(overrides: Partial<LogbookEntryRow> = {}): LogbookEntryRow {
  return {
    id: "entry-1",
    workDate: "2026-11-09",
    startTime: "09:15",
    endTime: "09:30",
    durationMinutes: 15,
    category: "coding",
    source: "github",
    title: "feat: Modul Impor Penjualan Masal",
    summary: "Pull Request #119 di ptajs1030/ayam",
    impactNote: null,
    evidenceUrl: "https://github.com/ptajs1030/ayam/pull/119",
    accountLabels: ["@dev"],
    linkedAccountIds: ["acc-1"],
    ...overrides,
  };
}

describe("DEFAULT_EXPORT_TEMPLATE & wrapped template resolution", () => {
  it("shows Jam Mulai and Jam Selesai columns by default right after Tanggal", () => {
    const visibleVars = DEFAULT_EXPORT_TEMPLATE.sheet_columns
      .slice()
      .sort((a, b) => a.order - b.order)
      .filter((col) => col.visible)
      .map((col) => col.variable);

    expect(visibleVars.slice(0, 3)).toEqual([
      "{{tanggal}}",
      "{{jam_mulai}}",
      "{{jam_selesai}}",
    ]);
  });

  it("renders comma-joined display labels when wrapped entry spans multiple categories and sources", () => {
    const wrapped = makeEntry({
      isWrapped: true,
      categories: ["coding", "meeting", "document"],
      sources: ["github", "calendar", "drive"],
    });
    const customMap = new Map<string, string>();

    expect(resolveTemplateCellValue("{{kategori}}", wrapped, customMap)).toBe(
      "Coding, Rapat, Dokumen"
    );
    expect(resolveTemplateCellValue("{{sumber}}", wrapped, customMap)).toBe(
      "GitHub, Calendar, Google Drive"
    );
  });
});

describe("wrapLogbookEntriesByDate & unwrapLogbookEntries", () => {
  it("keeps single-entry dates unwrapped and wraps multi-entry dates chronologically", () => {
    const entryLater = makeEntry({
      id: "e-later",
      workDate: "2026-11-09",
      startTime: "14:10",
      endTime: "15:06",
      durationMinutes: 56,
      title: "amrudzr/laravel-cms",
      summary: "3 commit, 2 PR pada amrudzr/laravel-cms",
      impactNote: "Video showcase siap",
      evidenceUrl: "https://github.com/amrudzr/laravel-cms/commit/abc",
      itemTitles: ["feat(video): add Google Drive video showcase"],
    });

    const entryEarlier = makeEntry({
      id: "e-earlier",
      workDate: "2026-11-09",
      startTime: "09:15",
      endTime: "09:30",
      durationMinutes: 15,
      title: "feat: Modul Impor Penjualan Masal",
      summary: "Pull Request #119 di ptajs1030/ayam",
      impactNote: "Import penjualan berjalan",
      evidenceUrl: "https://github.com/ptajs1030/ayam/pull/119",
    });

    const singleOtherDay = makeEntry({
      id: "e-other",
      workDate: "2026-11-07",
      startTime: "11:00",
      endTime: "11:15",
      durationMinutes: 15,
      title: "fix: Sinkronisasi Skema",
      summary: "Pull Request #118 di ptajs1030/ayam",
      evidenceUrl: "https://github.com/ptajs1030/ayam/pull/118",
    });

    const wrapped = wrapLogbookEntriesByDate([
      entryLater,
      entryEarlier,
      singleOtherDay,
    ]);

    expect(wrapped).toHaveLength(2);

    const nov9 = wrapped.find((e) => e.workDate === "2026-11-09");
    expect(nov9).toBeDefined();
    expect(nov9?.id).toBe("wrap:2026-11-09");
    expect(nov9?.isWrapped).toBe(true);
    expect(nov9?.startTime).toBe("09:15");
    expect(nov9?.endTime).toBe("15:06");
    expect(nov9?.durationMinutes).toBe(71);
    expect(nov9?.wrappedEntries?.map((e) => e.id)).toEqual([
      "e-earlier",
      "e-later",
    ]);
    expect(nov9?.evidenceUrls).toEqual([
      {
        label: "feat: Modul Impor Penjualan Masal",
        url: "https://github.com/ptajs1030/ayam/pull/119",
      },
      {
        label: "amrudzr/laravel-cms",
        url: "https://github.com/amrudzr/laravel-cms/commit/abc",
      },
    ]);
    expect(nov9?.summary).toContain("[09:15]");
    expect(nov9?.summary).toContain("[14:10]");
    expect(nov9?.impactNote).toBe(
      "Import penjualan berjalan\nVideo showcase siap"
    );

    const nov7 = wrapped.find((e) => e.workDate === "2026-11-07");
    expect(nov7?.id).toBe("e-other");
    expect(nov7?.isWrapped).toBeUndefined();

    const unwrapped = unwrapLogbookEntries(wrapped);
    expect(unwrapped.map((e) => e.id)).toEqual([
      "e-earlier",
      "e-later",
      "e-other",
    ]);
  });

  it("handles mixed categories/sources and all-day/missing times gracefully when wrapping", () => {
    const allDay = makeEntry({
      id: "e-allday",
      workDate: "2026-11-10",
      startTime: "Sepanjang hari",
      endTime: "Sepanjang hari",
      durationMinutes: 0,
      category: "meeting",
      source: "calendar",
      title: "Hackathon Internal",
      summary: "Agenda sepanjang hari",
      evidenceUrl: null,
    });
    const timed = makeEntry({
      id: "e-timed",
      workDate: "2026-11-10",
      startTime: "10:00",
      endTime: "10:45",
      durationMinutes: 45,
      category: "coding",
      source: "github",
      title: "org/repo",
      summary: "2 commit pada org/repo",
    });

    const [row] = wrapLogbookEntriesByDate([allDay, timed]);
    expect(row.startTime).toBe("10:00");
    expect(row.endTime).toBe("10:45");
    expect(row.categories).toEqual(["coding", "meeting"]);
    expect(row.sources).toEqual(["github", "calendar"]);

    const wrappedMixed = wrapLogbookEntriesByDate([
      allDay,
      makeEntry({
        id: "e-allday-2",
        workDate: "2026-11-11",
        startTime: "Sepanjang hari",
        endTime: "Sepanjang hari",
        category: "meeting",
        source: "calendar",
        evidenceUrl: null,
      }),
      makeEntry({
        id: "e-empty-time",
        workDate: "2026-11-11",
        startTime: "",
        endTime: "",
        category: "manual",
        source: "manual",
        evidenceUrl: null,
      }),
    ]);
    const nov11 = wrappedMixed.find((e) => e.workDate === "2026-11-11");
    expect(nov11?.startTime).toBe("Sepanjang hari");
    expect(nov11?.endTime).toBe("Sepanjang hari");
  });
});

describe("filterLogbookEntriesByKeyword & sortLogbookEntries", () => {
  it("filters matching sub-entries accurately before re-wrapping by date", () => {
    const ayam = makeEntry({
      id: "e-1",
      workDate: "2026-11-09",
      durationMinutes: 15,
      title: "feat: Modul Impor Penjualan Masal",
      summary: "Pull Request #119 di ptajs1030/ayam",
    });
    const cms = makeEntry({
      id: "e-2",
      workDate: "2026-11-09",
      startTime: "14:10",
      endTime: "15:06",
      durationMinutes: 56,
      title: "amrudzr/laravel-cms",
      summary: "3 commit, 2 PR pada amrudzr/laravel-cms",
    });

    const wrapped = wrapLogbookEntriesByDate([ayam, cms]);
    const matched = wrapLogbookEntriesByDate(
      filterLogbookEntriesByKeyword(unwrapLogbookEntries(wrapped), "ayam")
    );

    expect(matched).toHaveLength(1);
    expect(matched[0].id).toBe("e-1");
    expect(matched[0].durationMinutes).toBe(15);
  });

  it("sorts by clock time asc/desc while keeping all-day and missing times at the end", () => {
    const morning = makeEntry({
      id: "m",
      workDate: "2026-11-08",
      startTime: "08:30",
      endTime: "09:00",
    });
    const afternoon = makeEntry({
      id: "a",
      workDate: "2026-11-07",
      startTime: "14:15",
      endTime: "15:00",
    });
    const noon = makeEntry({
      id: "n",
      workDate: "2026-11-09",
      startTime: "12:00",
      endTime: "12:30",
    });
    const allDay = makeEntry({
      id: "ad",
      workDate: "2026-11-10",
      startTime: "Sepanjang hari",
      endTime: "Sepanjang hari",
    });
    const missing = makeEntry({
      id: "ms",
      workDate: "2026-11-11",
      startTime: "",
      endTime: "",
    });

    const asc = sortLogbookEntries(
      [afternoon, missing, morning, allDay, noon],
      "time",
      "asc"
    );
    expect(asc.map((e) => e.id)).toEqual(["m", "n", "a", "ad", "ms"]);

    const desc = sortLogbookEntries(
      [afternoon, missing, morning, allDay, noon],
      "time",
      "desc"
    );
    expect(desc.map((e) => e.id)).toEqual(["a", "n", "m", "ad", "ms"]);
  });
});

describe("URL sanitization, multi-evidence extraction, and URL query state helpers", () => {
  it("sanitizeHttpUrl only allows valid http/https URLs", () => {
    expect(sanitizeHttpUrl("https://github.com/org/repo/pull/1")).toBe(
      "https://github.com/org/repo/pull/1"
    );
    expect(sanitizeHttpUrl("http://localhost:3000/test")).toBe(
      "http://localhost:3000/test"
    );
    expect(sanitizeHttpUrl("http:javascript:alert(1)")).toBeNull();
    expect(sanitizeHttpUrl("httpx://evil.example")).toBeNull();
    expect(sanitizeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeHttpUrl("data:text/html,hi")).toBeNull();
    expect(sanitizeHttpUrl("")).toBeNull();
    expect(sanitizeHttpUrl(null)).toBeNull();
  });

  it("getSanitizedEvidenceLinks returns all valid http/https links from evidenceUrls or falls back to evidenceUrl", () => {
    const multiEntry = makeEntry({
      evidenceUrl: "https://github.com/org/a/1",
      evidenceUrls: [
        { label: "PR 1", url: "https://github.com/org/a/1" },
        { label: "Bad", url: "javascript:alert(1)" },
        { label: "Commit 2", url: "https://github.com/org/a/2" },
      ],
    });
    expect(getSanitizedEvidenceLinks(multiEntry)).toEqual([
      { label: "PR 1", url: "https://github.com/org/a/1" },
      { label: "Commit 2", url: "https://github.com/org/a/2" },
    ]);

    const unsafeFallback = makeEntry({
      evidenceUrl: "http:javascript:alert(1)",
      evidenceUrls: undefined,
    });
    expect(getSanitizedEvidenceLinks(unsafeFallback)).toEqual([]);
  });

  it("isMultiEntryWrappedRow identifies wrapped multi-entry rows consistently", () => {
    const single = makeEntry();
    const wrapped = wrapLogbookEntriesByDate([
      makeEntry({ id: "1", workDate: "2026-11-09" }),
      makeEntry({ id: "2", workDate: "2026-11-09", startTime: "10:00" }),
    ])[0];

    expect(isMultiEntryWrappedRow(single)).toBe(false);
    expect(isMultiEntryWrappedRow(wrapped)).toBe(true);
  });

  it("buildReportsSearchParams preserves keyword query alongside grouping and sort parameters", () => {
    const params = buildReportsSearchParams({
      start: "2026-11-01",
      end: "2026-11-30",
      category: "coding",
      source: "github",
      accountId: "all",
      query: "ayam",
      groupingMode: "grouped",
      sortBy: "time",
      sortDir: "asc",
    });

    expect(params.get("start")).toBe("2026-11-01");
    expect(params.get("end")).toBe("2026-11-30");
    expect(params.get("category")).toBe("coding");
    expect(params.get("source")).toBe("github");
    expect(params.get("accountId")).toBeNull();
    expect(params.get("q")).toBe("ayam");
    expect(params.get("group")).toBe("grouped");
    expect(params.get("sortBy")).toBe("time");
    expect(params.get("sortDir")).toBe("asc");
  });
});
