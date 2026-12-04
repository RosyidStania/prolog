import { pathToFileURL } from "node:url";
import { eq } from "drizzle-orm";
import {
  activities,
  createDb,
  draftEntries,
  getDb,
  internships,
  linkedAccounts,
  reports,
  users,
  wellbeingSignals,
} from "@/db";
import { normalizeEmail } from "@/lib/auth";
import { encryptSensitiveText, encryptToken } from "@/lib/crypto";
import type { OwnedEntityName } from "@/lib/authorization";

export type SeededStudent = {
  user: { id: string; name: string; email: string };
  entityIds: Record<OwnedEntityName, string>;
};

export type IsolationSeedResult = {
  studentA: SeededStudent;
  studentB: SeededStudent;
};

async function seedSingleStudent(
  db: ReturnType<typeof getDb>,
  params: {
    name: string;
    email: string;
    companyName: string;
    externalSuffix: string;
  }
): Promise<SeededStudent> {
  const normalizedEmail = normalizeEmail(params.email);

  // Idempotent reset for this fixture email
  await db.delete(users).where(eq(users.email, normalizedEmail));

  const [user] = await db
    .insert(users)
    .values({
      name: params.name,
      email: normalizedEmail,
      timezone: "Asia/Jakarta",
    })
    .returning({ id: users.id, name: users.name, email: users.email });

  const [internship] = await db
    .insert(internships)
    .values({
      userId: user.id,
      companyName: params.companyName,
      position: "Software Engineer Intern",
      startDate: "2026-11-01",
      endDate: "2027-02-01",
      targetHoursPerWeek: 40,
    })
    .returning({ id: internships.id });

  const [linked] = await db
    .insert(linkedAccounts)
    .values({
      userId: user.id,
      provider: "github",
      providerUserId: `gh-${params.externalSuffix}`,
      accountLabel: `@intern_${params.externalSuffix}`,
      scopes: ["read:user", "public_repo"],
      allowlistedRepos: {
        has_private_scope: false,
        repos: [
          {
            id: 1001,
            full_name: `org/repo-${params.externalSuffix}`,
            is_private: false,
            owner_type: "Organization",
          },
        ],
      },
      accessToken: encryptToken(`gho_fixture_${params.externalSuffix}`),
      status: "connected",
    })
    .returning({ id: linkedAccounts.id });

  const [draft] = await db
    .insert(draftEntries)
    .values({
      userId: user.id,
      workDate: "2026-12-01",
      source: "github",
      category: "coding",
      title: encryptSensitiveText(`Implement module ${params.externalSuffix}`),
      summary: encryptSensitiveText(
        `1 commit pada org/repo-${params.externalSuffix}`
      ),
      durationMinutes: 60,
      status: "pending",
    })
    .returning({ id: draftEntries.id });

  const [activity] = await db
    .insert(activities)
    .values({
      userId: user.id,
      linkedAccountId: linked.id,
      draftEntryId: draft.id,
      source: "github",
      category: "coding",
      externalId: `commit:${params.externalSuffix}:1`,
      title: encryptSensitiveText(`feat: implement module ${params.externalSuffix}`),
      startedAt: new Date("2026-12-01T08:30:00Z"),
      durationMinutes: 60,
      rawMetadata: {
        kind: "commit",
        repo: `org/repo-${params.externalSuffix}`,
        unit_key: `org/repo-${params.externalSuffix}`,
        ref_id: "1",
        html_url: null,
        account_label: `@intern_${params.externalSuffix}`,
      },
    })
    .returning({ id: activities.id });

  const [report] = await db
    .insert(reports)
    .values({
      userId: user.id,
      title: encryptSensitiveText(`Laporan Mingguan ${params.name}`),
      periodStart: "2026-11-24",
      periodEnd: "2026-11-30",
      filename: "logbook-magang-2026-11-24-sd-2026-11-30.xlsx",
      status: "completed",
      entryCount: 1,
    })
    .returning({ id: reports.id });

  const [signal] = await db
    .insert(wellbeingSignals)
    .values({
      userId: user.id,
      signalDate: "2026-12-01",
      score: 1,
      triggeredRules: [
        {
          code: "daily_duration_exceeded",
          reason:
            "Total durasi tercatat hari ini melampaui batas harian yang Anda tetapkan.",
        },
      ],
      reasons: [
        "Total durasi tercatat hari ini melampaui batas harian yang Anda tetapkan.",
      ],
    })
    .returning({ id: wellbeingSignals.id });

  return {
    user,
    entityIds: {
      internships: internship.id,
      linked_accounts: linked.id,
      activities: activity.id,
      draft_entries: draft.id,
      reports: report.id,
      wellbeing_signals: signal.id,
    },
  };
}

export async function seedIsolationFixtures(
  dbOverride?: ReturnType<typeof getDb>,
  opts?: { emailA?: string; emailB?: string }
): Promise<IsolationSeedResult> {
  const db = dbOverride ?? getDb();

  const studentA = await seedSingleStudent(db, {
    name: "Mahasiswa A",
    email: opts?.emailA ?? "mahasiswa-a@prolog.test",
    companyName: "PT Nusantara Digital",
    externalSuffix: "a",
  });

  const studentB = await seedSingleStudent(db, {
    name: "Mahasiswa B",
    email: opts?.emailB ?? "mahasiswa-b@prolog.test",
    companyName: "CV Karya Mandiri",
    externalSuffix: "b",
  });

  return { studentA, studentB };
}

const isDirectExecution =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  const { db, pool } = createDb();
  seedIsolationFixtures(db)
    .then((res) => {
      console.log(
        `Seeded isolation accounts: ${res.studentA.user.email} & ${res.studentB.user.email}`
      );
    })
    .finally(() => pool.end());
}
