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
import { hashPassword, normalizeEmail } from "@/lib/auth";
import { encryptToken } from "@/lib/crypto";
import type { OwnedEntityName } from "@/lib/authorization";

export type SeededStudent = {
  user: { id: string; name: string; email: string };
  password: string;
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
    password: string;
    companyName: string;
    externalSuffix: string;
  }
): Promise<SeededStudent> {
  const normalizedEmail = normalizeEmail(params.email);

  // Idempotent reset for this fixture email
  await db.delete(users).where(eq(users.email, normalizedEmail));

  const passwordHash = await hashPassword(params.password);
  const [user] = await db
    .insert(users)
    .values({
      name: params.name,
      email: normalizedEmail,
      passwordHash,
      timezone: "Asia/Jakarta",
    })
    .returning({ id: users.id, name: users.name, email: users.email });

  const [internship] = await db
    .insert(internships)
    .values({
      userId: user.id,
      companyName: params.companyName,
      roleTitle: "Software Engineer Intern",
      startDate: "2026-11-01",
      weeklyTargetHours: 40,
      allowedRepos: [`org/repo-${params.externalSuffix}`],
    })
    .returning({ id: internships.id });

  const [linked] = await db
    .insert(linkedAccounts)
    .values({
      userId: user.id,
      provider: "github",
      providerAccountId: `gh-${params.externalSuffix}`,
      providerUsername: `intern_${params.externalSuffix}`,
      scopes: ["read:user", "public_repo"],
      accessTokenEncrypted: encryptToken(`gho_fixture_${params.externalSuffix}`),
      status: "connected",
    })
    .returning({ id: linkedAccounts.id });

  const [activity] = await db
    .insert(activities)
    .values({
      userId: user.id,
      source: "github",
      category: "coding",
      externalId: `commit:${params.externalSuffix}:1`,
      title: `feat: implement module ${params.externalSuffix}`,
      occurredAt: new Date("2026-12-01T08:30:00Z"),
      durationMinutes: 60,
    })
    .returning({ id: activities.id });

  const [draft] = await db
    .insert(draftEntries)
    .values({
      userId: user.id,
      activityId: activity.id,
      entryDate: "2026-12-01",
      source: "github",
      category: "coding",
      title: `Implement module ${params.externalSuffix}`,
      durationMinutes: 60,
      status: "pending",
    })
    .returning({ id: draftEntries.id });

  const [report] = await db
    .insert(reports)
    .values({
      userId: user.id,
      title: `Laporan Mingguan ${params.name}`,
      periodStart: "2026-11-24",
      periodEnd: "2026-11-30",
      status: "completed",
      entryCount: 1,
    })
    .returning({ id: reports.id });

  const [signal] = await db
    .insert(wellbeingSignals)
    .values({
      userId: user.id,
      signalDate: "2026-12-01",
      densityScore: 1,
      triggeredRules: [
        {
          code: "high_daily_duration",
          reason: "Durasi tercatat hari ini melebihi rata-rata harian Anda.",
        },
      ],
    })
    .returning({ id: wellbeingSignals.id });

  return {
    user,
    password: params.password,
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
    password: "PasswordMahasiswaA2026!",
    companyName: "PT Nusantara Digital",
    externalSuffix: "a",
  });

  const studentB = await seedSingleStudent(db, {
    name: "Mahasiswa B",
    email: opts?.emailB ?? "mahasiswa-b@prolog.test",
    password: "PasswordMahasiswaB2026!",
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
