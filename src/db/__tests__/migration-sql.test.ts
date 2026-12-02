import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("generated Drizzle SQL migration artifacts", () => {
  const drizzleDir = path.resolve(process.cwd(), "drizzle");

  it("contains generated SQL enabling RLS on all 8 core tables and indexing draft_entries.activity_id", () => {
    expect(existsSync(drizzleDir)).toBe(true);
    const sqlFiles = readdirSync(drizzleDir).filter((f) => f.endsWith(".sql"));
    expect(sqlFiles.length).toBeGreaterThanOrEqual(1);

    const combinedSql = sqlFiles
      .map((f) => readFileSync(path.join(drizzleDir, f), "utf8"))
      .join("\n");

    const expectedTables = [
      "users",
      "internships",
      "linked_accounts",
      "sync_states",
      "activities",
      "draft_entries",
      "reports",
      "wellbeing_signals",
    ];

    for (const table of expectedTables) {
      expect(combinedSql).toMatch(
        new RegExp(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`)
      );
    }
    expect(combinedSql).not.toMatch(/CREATE TABLE "reviews"/i);
    expect(combinedSql).toContain("draft_entries_activity_id_idx");
    expect(combinedSql).toContain("activities_user_source_external_uidx");
    expect(combinedSql).toContain("activities_draft_entry_id_idx");
    expect(combinedSql).toContain("sync_states_cron_idx");
    expect(combinedSql).toContain("draft_grouping_mode");
    expect(combinedSql).toContain("custom_fields");
    expect(combinedSql).toContain("export_template");
    expect(combinedSql).toContain("has_density_flag");
    expect(combinedSql).toContain("density_flag_reasons");
    expect(combinedSql).toContain('"filename"');
  });
});
