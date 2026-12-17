import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("generated Drizzle SQL migration artifacts", () => {
  const drizzleDir = path.resolve(process.cwd(), "drizzle");

  it("enables RLS on all 8 core tables and aligns columns with Supabase ARCHITECTURE.md", () => {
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
    expect(combinedSql).toContain("activities_user_source_external_uidx");
    expect(combinedSql).toContain("activities_draft_entry_id_idx");
    expect(combinedSql).toContain("sync_states_account_source_uidx");
    expect(combinedSql).toContain("linked_accounts_user_provider_uid_uidx");
    expect(combinedSql).toContain("target_hours_per_week");
    expect(combinedSql).toContain("raw_metadata");
    expect(combinedSql).toContain("work_date");
    expect(combinedSql).toContain("impact_note");
    expect(combinedSql).toContain("has_density_flag");
    expect(combinedSql).toContain("density_flag_reasons");
    expect(combinedSql).toContain('"filename"');
  });

  it("expands v2 CHECK constraints in migration 0003 without adding or dropping tables", () => {
    const sqlFiles = readdirSync(drizzleDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    const migration0003 = sqlFiles.find((f) => f.startsWith("0003_"));
    expect(migration0003).toBeDefined();

    const sql0003 = readFileSync(path.join(drizzleDir, migration0003!), "utf8");
    expect(sql0003).not.toMatch(/CREATE TABLE|DROP TABLE/i);

    const expectedConstraints = [
      "linked_accounts_provider_check",
      "sync_states_source_check",
      "activities_source_check",
      "activities_category_check",
      "draft_entries_source_check",
      "draft_entries_category_check",
    ];
    for (const name of expectedConstraints) {
      expect(sql0003).toContain(`DROP CONSTRAINT "${name}"`);
      expect(sql0003).toContain(`ADD CONSTRAINT "${name}" CHECK`);
    }

    expect(sql0003).toContain("'vercel', 'supabase', 'jira', 'zoom'");
    expect(sql0003).toContain("'vercel', 'supabase', 'jira', 'zoom', 'extension', 'manual'");
    expect(sql0003).toContain("'deployment', 'planning', 'manual'");
  });
});
