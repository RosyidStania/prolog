import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  activities,
  draftEntries,
  getDb,
  internships,
  linkedAccounts,
  reports,
  syncStates,
  users,
  wellbeingSignals,
  type ActivityCategory,
  type ActivitySource,
  type CustomFieldItem,
} from "@/db";
import { loadLocalEnvIfPresent } from "@/db/connection";
import { extractPgErrorMeta } from "@/lib/auth/demo";
import {
  encryptNullableText,
  encryptSensitiveText,
  encryptToken,
} from "@/lib/crypto";
import { materializeDraftsForUser } from "@/lib/sync/draft-materializer";
import { formatLocalWorkDate } from "@/lib/sync/duration-estimator";
import { getMondayOfIsoWeek } from "@/lib/wellbeing/weekly-summary";
import { recomputeDensitySignalsForUser } from "@/lib/wellbeing/service";

type DbInstance = ReturnType<typeof getDb>;

export const DEFAULT_DEMO_EMAIL = "demo.magang@student.uns.ac.id";
const DEMO_TIMEZONE = "Asia/Jakarta";

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function makeWibDate(workDate: string, hm: string): Date {
  return new Date(`${workDate}T${hm}:00+07:00`);
}

interface SeedActivitySpec {
  dayOffset: number; // -13..0 relative to today
  hm: string;
  endHm?: string;
  source: ActivitySource;
  category: ActivityCategory;
  title: string;
  repo?: string;
  kind?: "commit" | "pr";
  durationMinutes?: number;
  targetStatus: "accepted" | "pending";
  impactNote?: string;
  externalSuffix: string;
}

export interface SeedDemoResult {
  userId: string;
  email: string;
  workDatesSeeded: number;
  activitiesCreated: number;
  draftsCreated: number;
  reportsCreated: number;
}

/**
 * Idempotently seeds a realistic 2-week internship scenario (GitHub, Calendar,
 * Manual entries, 2 density signal days, and 1 completed export report) for the
 * 90-second live demo.
 */
const inFlightSeeds = new Map<string, Promise<SeedDemoResult>>();

async function findSupabaseAuthUserIdBySql(
  db: DbInstance,
  email: string
): Promise<string | null> {
  try {
    const res = await db.execute<{ id: string }>(
      sql`SELECT id FROM auth.users WHERE LOWER(TRIM(email)) = ${email} LIMIT 1`
    );
    const id = res.rows?.[0]?.id;
    return typeof id === "string" && id.trim() ? id.trim() : null;
  } catch {
    return null;
  }
}

async function provisionSupabaseAuthUserId(
  db: DbInstance,
  email: string
): Promise<string | null> {
  const existingSqlId = await findSupabaseAuthUserIdBySql(db, email);
  if (existingSqlId) {
    return existingSqlId;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    return null;
  }

  try {
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data, error } = await adminClient.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name: "Raka Pratama" },
    });

    if (!error && data.user?.id) {
      return data.user.id;
    }

    const postSqlId = await findSupabaseAuthUserIdBySql(db, email);
    if (postSqlId) {
      return postSqlId;
    }

    for (let page = 1; page <= 5; page += 1) {
      const { data: listData, error: listErr } =
        await adminClient.auth.admin.listUsers({ page, perPage: 200 });
      if (listErr || !listData?.users?.length) break;
      const match = listData.users.find(
        (u) => u.email?.trim().toLowerCase() === email
      );
      if (match?.id) {
        return match.id;
      }
      if (listData.users.length < 200) break;
    }
  } catch {
    return null;
  }

  return null;
}

export async function ensureDemoPublicUser(opts: {
  db: DbInstance;
  email: string;
  now: Date;
  insertUser?: (explicitId: string) => Promise<typeof users.$inferSelect>;
  provisionAuthUserId?: (email: string) => Promise<string | null>;
}): Promise<typeof users.$inferSelect> {
  const { db, email, now } = opts;

  const updateExisting = async (row: typeof users.$inferSelect) => {
    const [updated] = await db
      .update(users)
      .set({
        timezone: DEMO_TIMEZONE,
        draftGroupingMode: "aggregated",
        updatedAt: now,
      })
      .where(eq(users.id, row.id))
      .returning();
    return updated ?? row;
  };

  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existing) {
    return updateExisting(existing);
  }

  const defaultInsert = async (explicitId: string) => {
    const [inserted] = await db
      .insert(users)
      .values({
        id: explicitId,
        name: "Raka Pratama",
        email,
        timezone: DEMO_TIMEZONE,
        draftGroupingMode: "aggregated",
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    return inserted;
  };
  const doInsert = opts.insertUser ?? defaultInsert;

  try {
    return await doInsert(randomUUID());
  } catch (err) {
    const meta = extractPgErrorMeta(err);
    if (meta.pgCode === "23505") {
      const [raced] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (raced) {
        return updateExisting(raced);
      }
    }

    if (meta.pgCode === "23503") {
      const authUserId = opts.provisionAuthUserId
        ? await opts.provisionAuthUserId(email)
        : await provisionSupabaseAuthUserId(db, email);

      if (!authUserId) {
        throw Object.assign(
          new Error(
            "Akun demo membutuhkan user di Supabase auth.users atau SUPABASE_SERVICE_ROLE_KEY untuk memenuhi FK users_id_fkey."
          ),
          { code: "DEMO_AUTH_USER_FK", cause: err }
        );
      }

      const [triggeredRow] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (triggeredRow) {
        return updateExisting(triggeredRow);
      }

      try {
        return await doInsert(authUserId);
      } catch (retryErr) {
        const retryMeta = extractPgErrorMeta(retryErr);
        if (retryMeta.pgCode === "23505") {
          const [raced] = await db
            .select()
            .from(users)
            .where(eq(users.email, email))
            .limit(1);
          if (raced) {
            return updateExisting(raced);
          }
        }
        throw retryErr;
      }
    }

    throw err;
  }
}

export async function ensureDemoAccountReady(opts?: {
  db?: DbInstance;
  email?: string;
  todayLocal?: string;
}): Promise<{ userId: string; email: string }> {
  const db = opts?.db ?? getDb();
  const email = (
    opts?.email ??
    process.env.SEED_DEMO_EMAIL ??
    DEFAULT_DEMO_EMAIL
  )
    .trim()
    .toLowerCase();
  const todayLocal = opts?.todayLocal ?? formatLocalWorkDate(new Date(), "Asia/Jakarta");

  const [existingUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existingUser) {
    const [profileRow] = await db
      .select({ id: internships.id })
      .from(internships)
      .where(eq(internships.userId, existingUser.id))
      .limit(1);

    const [todayDraft] = await db
      .select({ id: draftEntries.id })
      .from(draftEntries)
      .where(
        and(
          eq(draftEntries.userId, existingUser.id),
          eq(draftEntries.workDate, todayLocal)
        )
      )
      .limit(1);

    const demoAccounts = await db
      .select({
        provider: linkedAccounts.provider,
        status: linkedAccounts.status,
        providerUserId: linkedAccounts.providerUserId,
      })
      .from(linkedAccounts)
      .where(eq(linkedAccounts.userId, existingUser.id));

    const hasConnectedDemoGitHub = demoAccounts.some(
      (acc) =>
        acc.provider === "github" &&
        acc.status === "connected" &&
        Boolean(acc.providerUserId?.startsWith("demo-gh-"))
    );
    const hasConnectedDemoGoogle = demoAccounts.some(
      (acc) =>
        acc.provider === "google" &&
        acc.status === "connected" &&
        Boolean(acc.providerUserId?.startsWith("demo-google-"))
    );
    const hasConnectedDemoVercel = demoAccounts.some(
      (acc) =>
        acc.provider === "vercel" &&
        acc.status === "connected" &&
        Boolean(acc.providerUserId?.startsWith("demo-vercel-"))
    );
    const hasConnectedDemoJira = demoAccounts.some(
      (acc) =>
        acc.provider === "jira" &&
        acc.status === "connected" &&
        Boolean(acc.providerUserId?.startsWith("demo-jira-"))
    );

    if (
      profileRow &&
      todayDraft &&
      hasConnectedDemoGitHub &&
      hasConnectedDemoGoogle &&
      hasConnectedDemoVercel &&
      hasConnectedDemoJira
    ) {
      return { userId: existingUser.id, email };
    }
  }

  const seeded = await seedTwoWeekDemoScenario({ db, email });
  return { userId: seeded.userId, email };
}

export async function seedTwoWeekDemoScenario(opts?: {
  db?: DbInstance;
  email?: string;
  now?: Date;
}): Promise<SeedDemoResult> {
  const rootDb = opts?.db ?? getDb();
  const now = opts?.now ?? new Date();
  const email = (
    opts?.email ??
    process.env.SEED_DEMO_EMAIL ??
    DEFAULT_DEMO_EMAIL
  )
    .trim()
    .toLowerCase();

  if (!opts?.db) {
    const inFlight = inFlightSeeds.get(email);
    if (inFlight) return inFlight;
  }

  const runPromise = (async () => {
    const ensuredUser = await ensureDemoPublicUser({
      db: rootDb,
      email,
      now,
    });

    return rootDb.transaction(async (tx) => {
      await tx
        .transaction(async (lockTx) => {
          await lockTx.execute(
            sql`SELECT pg_advisory_xact_lock(hashtext(${email}))`
          );
        })
        .catch(() => undefined);

      return executeSeedTwoWeekDemoScenario({
        db: tx as unknown as DbInstance,
        userId: ensuredUser.id,
        email,
        now,
      });
    });
  })();

  if (!opts?.db) {
    inFlightSeeds.set(email, runPromise);
  }
  try {
    return await runPromise;
  } finally {
    if (!opts?.db && inFlightSeeds.get(email) === runPromise) {
      inFlightSeeds.delete(email);
    }
  }
}

async function executeSeedTwoWeekDemoScenario(opts: {
  db: DbInstance;
  userId: string;
  email: string;
  now: Date;
}): Promise<SeedDemoResult> {
  const { db, userId, email, now } = opts;

  const todayLocal = formatLocalWorkDate(now, DEMO_TIMEZONE);
  const startDate = shiftIsoDate(todayLocal, -60);
  const endDate = shiftIsoDate(todayLocal, 30);

  // Clean existing activity/draft/signal/report/sync/linked rows for clean idempotency
  await db.delete(activities).where(eq(activities.userId, userId));
  await db.delete(draftEntries).where(eq(draftEntries.userId, userId));
  await db.delete(wellbeingSignals).where(eq(wellbeingSignals.userId, userId));
  await db.delete(reports).where(eq(reports.userId, userId));
  await db.delete(syncStates).where(eq(syncStates.userId, userId));
  await db.delete(linkedAccounts).where(eq(linkedAccounts.userId, userId));

  const customFields: CustomFieldItem[] = [
    { key: "nim", label: "NIM", value: "L0123045" },
    { key: "prodi", label: "Program Studi", value: "Informatika" },
    { key: "fakultas", label: "Fakultas", value: "Teknologi Informasi" },
    { key: "divisi", label: "Divisi / Unit", value: "Platform Engineering" },
  ];

  await db
    .insert(internships)
    .values({
      id: randomUUID(),
      userId,
      companyName: "PT Prolog Teknologi Nusantara",
      position: "Software Engineer Intern",
      supervisorName: "Budi Santoso, S.Kom., M.T.",
      startDate,
      endDate,
      targetHoursPerWeek: 40,
      customFields,
    })
    .onConflictDoUpdate({
      target: [internships.userId],
      set: {
        companyName: "PT Prolog Teknologi Nusantara",
        position: "Software Engineer Intern",
        supervisorName: "Budi Santoso, S.Kom., M.T.",
        startDate,
        endDate,
        targetHoursPerWeek: 40,
        customFields,
        updatedAt: now,
      },
    });

  const [ghAccount] = await db
    .insert(linkedAccounts)
    .values({
      id: randomUUID(),
      userId,
      provider: "github",
      providerUserId: `demo-gh-${userId.slice(0, 8)}`,
      accountLabel: "@raka-dev",
      accessToken: encryptToken(`gho_demoSeedToken_${randomUUID().slice(0, 8)}`),
      scopes: ["read:user", "public_repo"],
      allowlistedRepos: {
        has_private_scope: false,
        repos: [
          {
            id: 9001,
            full_name: "raka-dev/prolog-web",
            is_private: false,
            owner_type: "User",
          },
          {
            id: 9002,
            full_name: "raka-dev/prolog-api",
            is_private: false,
            owner_type: "User",
          },
        ],
      },
      status: "connected",
    })
    .returning();

  const [googleAccount] = await db
    .insert(linkedAccounts)
    .values({
      id: randomUUID(),
      userId,
      provider: "google",
      providerUserId: `demo-google-${userId.slice(0, 8)}`,
      accountLabel: email,
      accessToken: encryptToken(`ya29.demoSeedToken_${randomUUID().slice(0, 8)}`),
      refreshToken: encryptToken(`1//demoSeedRefresh_${randomUUID().slice(0, 8)}`),
      scopes: ["openid", "email", "https://www.googleapis.com/auth/calendar.readonly"],
      sourceConfig: {
        calendar_enabled: true,
        selected_calendar_ids: ["primary"],
        drive_enabled: false,
        selected_drive_folder_ids: [],
      },
      status: "connected",
    })
    .returning();

  const [vercelAccount] = await db
    .insert(linkedAccounts)
    .values({
      id: randomUUID(),
      userId,
      provider: "vercel",
      providerUserId: `demo-vercel-${userId.slice(0, 8)}`,
      accountLabel: "raka-dev-team",
      accessToken: encryptToken(`vcp_demoSeedToken_${randomUUID().slice(0, 8)}`),
      scopes: [],
      sourceConfig: {
        selected_vercel_project_ids: ["prj_prolog_web"],
        team_id: null,
        include_setup_events: true,
      },
      status: "connected",
    })
    .returning();

  const [jiraAccount] = await db
    .insert(linkedAccounts)
    .values({
      id: randomUUID(),
      userId,
      provider: "jira",
      providerUserId: `demo-jira-${userId.slice(0, 8)}`,
      accountLabel: "raka@prolog.atlassian.net",
      accessToken: encryptToken(`ATATT3demoSeedToken_${randomUUID().slice(0, 8)}`),
      scopes: ["read:jira-work", "read:jira-user"],
      sourceConfig: {
        selected_jira_cloud_ids: ["demo-cloud-1"],
        selected_jira_project_keys: ["PRO"],
        include_worklogs: true,
        accessible_resources: [
          {
            cloud_id: "demo-cloud-1",
            name: "Prolog Workspace",
            url: "https://prolog.atlassian.net",
          },
        ],
      },
      status: "connected",
    })
    .returning();

  const fifteenMinAgo = new Date(now.getTime() - 15 * 60_000);
  await db.insert(syncStates).values([
    {
      id: randomUUID(),
      userId,
      linkedAccountId: ghAccount.id,
      source: "github",
      cursorToken: fifteenMinAgo.toISOString(),
      status: "idle",
      lastSyncedAt: fifteenMinAgo,
    },
    {
      id: randomUUID(),
      userId,
      linkedAccountId: googleAccount.id,
      source: "calendar",
      cursorToken: fifteenMinAgo.toISOString(),
      status: "idle",
      lastSyncedAt: fifteenMinAgo,
    },
    {
      id: randomUUID(),
      userId,
      linkedAccountId: vercelAccount.id,
      source: "vercel",
      cursorToken: fifteenMinAgo.toISOString(),
      status: "idle",
      lastSyncedAt: fifteenMinAgo,
    },
    {
      id: randomUUID(),
      userId,
      linkedAccountId: jiraAccount.id,
      source: "jira",
      cursorToken: fifteenMinAgo.toISOString(),
      status: "idle",
      lastSyncedAt: fifteenMinAgo,
    },
  ]);

  const specs: SeedActivitySpec[] = [
    // Week 1 (days -12 .. -7): Accepted logbook history
    {
      dayOffset: -12,
      hm: "09:15",
      source: "github",
      category: "coding",
      title: "feat: inisialisasi struktur route App Router & Drizzle client",
      repo: "raka-dev/prolog-web",
      kind: "commit",
      targetStatus: "accepted",
      impactNote: "Fondasi arsitektur aplikasi siap dipakai tim.",
      externalSuffix: "w1-d12-c1",
    },
    {
      dayOffset: -12,
      hm: "09:40",
      source: "github",
      category: "coding",
      title: "test: tambahkan verifikasi koneksi PostgreSQL pool",
      repo: "raka-dev/prolog-web",
      kind: "commit",
      targetStatus: "accepted",
      impactNote: "Fondasi arsitektur aplikasi siap dipakai tim.",
      externalSuffix: "w1-d12-c2",
    },
    {
      dayOffset: -11,
      hm: "10:00",
      endHm: "11:00",
      source: "calendar",
      category: "meeting",
      title: "Onboarding Teknis & Review ERD Sistem",
      durationMinutes: 60,
      targetStatus: "accepted",
      impactNote: "Skema 8 tabel dan batasan metadata-only disepakati.",
      externalSuffix: "w1-d11-m1",
    },
    {
      dayOffset: -10,
      hm: "13:00",
      source: "github",
      category: "coding",
      title: "feat: implementasi enkripsi AES-256-GCM kolom sensitif",
      repo: "raka-dev/prolog-api",
      kind: "commit",
      targetStatus: "accepted",
      impactNote: "Seluruh token OAuth dan teks draf terenkripsi di database.",
      externalSuffix: "w1-d10-c1",
    },
    {
      dayOffset: -10,
      hm: "13:22",
      source: "github",
      category: "coding",
      title: "feat: integrasi callback GitHub OAuth & validasi state CSRF",
      repo: "raka-dev/prolog-api",
      kind: "pr",
      targetStatus: "accepted",
      impactNote: "Seluruh token OAuth dan teks draf terenkripsi di database.",
      externalSuffix: "w1-d10-p1",
    },
    {
      dayOffset: -9,
      hm: "09:00",
      endHm: "10:00",
      source: "calendar",
      category: "meeting",
      title: "Sprint Planning Pekan Pertama",
      durationMinutes: 60,
      targetStatus: "accepted",
      impactNote: "Target fitur sinkronisasi metadata ditetapkan.",
      externalSuffix: "w1-d9-m1",
    },
    {
      dayOffset: -2,
      hm: "15:10",
      source: "vercel",
      category: "deployment",
      title: "Deploy prolog-web ke production (READY)",
      durationMinutes: 15,
      targetStatus: "accepted",
      impactNote: "Rilis stabil tanpa error build.",
      externalSuffix: "w2-d2-v1",
    },
    {
      dayOffset: -1,
      hm: "11:00",
      endHm: "11:45",
      source: "jira",
      category: "planning",
      title: "PRO-42 Integrasi konektor multi-platform",
      durationMinutes: 45,
      targetStatus: "pending",
      impactNote: "Tiket sprint selesai ditinjau bersama mentor.",
      externalSuffix: "w2-d1-j1",
    },
    {
      dayOffset: -9,
      hm: "10:00",
      endHm: "11:00",
      source: "calendar",
      category: "meeting",
      title: "Sinkronisasi Kontrak API Backend",
      durationMinutes: 60,
      targetStatus: "accepted",
      impactNote: "Kontrak JSON /api/sync disetujui frontend & backend.",
      externalSuffix: "w1-d9-m2",
    },
    {
      dayOffset: -9,
      hm: "11:02",
      endHm: "11:32",
      source: "calendar",
      category: "meeting",
      title: "Review Keamanan RLS Supabase",
      durationMinutes: 30,
      targetStatus: "accepted",
      impactNote: "Kebijakan isolasi auth.uid() terverifikasi.",
      externalSuffix: "w1-d9-m3",
    },
    {
      dayOffset: -8,
      hm: "14:00",
      endHm: "15:15",
      source: "manual",
      category: "manual",
      title: "Penyusunan dokumentasi alur onboarding mahasiswa",
      durationMinutes: 75,
      targetStatus: "accepted",
      impactNote: "Panduan penggunaan internal tim selesai disusun.",
      externalSuffix: "w1-d8-man1",
    },
    {
      dayOffset: -8,
      hm: "22:25",
      source: "github",
      category: "coding",
      title: "fix: perbaikan edge-case refresh token Google invalid_grant",
      repo: "raka-dev/prolog-api",
      kind: "commit",
      targetStatus: "accepted",
      impactNote: "Status needs_relink otomatis mencegah loop refresh gagal.",
      externalSuffix: "w1-d8-late",
    },

    // Week 2 (days -5 .. -1 accepted, today pending + 1 accepted for 90s demo)
    {
      dayOffset: -4,
      hm: "09:30",
      source: "github",
      category: "coding",
      title: "feat: bangun connector metadata GitHub & rate-limit backoff",
      repo: "raka-dev/prolog-api",
      kind: "commit",
      targetStatus: "accepted",
      impactNote: "Penarikan commit & PR aman tanpa field patch/diff.",
      externalSuffix: "w2-d4-c1",
    },
    {
      dayOffset: -4,
      hm: "09:50",
      source: "github",
      category: "coding",
      title: "feat: tambah estimator durasi klaster sesi 30 menit",
      repo: "raka-dev/prolog-api",
      kind: "commit",
      targetStatus: "accepted",
      impactNote: "Estimasi durasi deterministik berjalan otomatis.",
      externalSuffix: "w2-d4-c2",
    },
    {
      dayOffset: -3,
      hm: "13:00",
      endHm: "13:45",
      source: "calendar",
      category: "meeting",
      title: "Demo Mingguan dengan Pembimbing Industri",
      durationMinutes: 45,
      targetStatus: "accepted",
      impactNote: "Umpan balik tampilan Calm Dashboard disetujui.",
      externalSuffix: "w2-d3-m1",
    },
    {
      dayOffset: -2,
      hm: "10:15",
      source: "github",
      category: "coding",
      title: "feat: selesaikan komponen DataTable logbook & filter dekripsi",
      repo: "raka-dev/prolog-web",
      kind: "pr",
      targetStatus: "accepted",
      impactNote: "Mahasiswa bisa mencari logbook terenkripsi dengan cepat.",
      externalSuffix: "w2-d2-p1",
    },
    {
      dayOffset: -1,
      hm: "15:00",
      endHm: "16:00",
      source: "manual",
      category: "manual",
      title: "Uji coba export .xlsx bersama koordinator magang prodi",
      durationMinutes: 60,
      targetStatus: "accepted",
      impactNote: "Format kolom prodi cocok dibuka di Excel dan LibreOffice.",
      externalSuffix: "w2-d1-man1",
    },

    // Today (dayOffset: 0): pending queue for live review on /drafts/today!
    {
      dayOffset: 0,
      hm: "08:30",
      source: "github",
      category: "coding",
      title: "feat: perhalus animasi tactile spring pada kartu terima draf",
      repo: "raka-dev/prolog-web",
      kind: "commit",
      targetStatus: "pending",
      externalSuffix: "w2-today-c1",
    },
    {
      dayOffset: 0,
      hm: "08:48",
      source: "github",
      category: "coding",
      title: "feat: lengkapi pintasan keyboard A/E/X dengan guard input",
      repo: "raka-dev/prolog-web",
      kind: "commit",
      targetStatus: "pending",
      externalSuffix: "w2-today-c2",
    },
    {
      dayOffset: 0,
      hm: "09:10",
      source: "github",
      category: "coding",
      title: "test: tambah unit test keyboard shortcuts & optimistic rollback",
      repo: "raka-dev/prolog-web",
      kind: "commit",
      targetStatus: "pending",
      externalSuffix: "w2-today-c3",
    },
    {
      dayOffset: 0,
      hm: "10:00",
      endHm: "10:45",
      source: "calendar",
      category: "meeting",
      title: "Daily Standup Tim Engineering Prolog",
      durationMinutes: 45,
      targetStatus: "pending",
      externalSuffix: "w2-today-m1",
    },
    {
      dayOffset: 0,
      hm: "13:30",
      endHm: "14:15",
      source: "manual",
      category: "manual",
      title: "Diskusi persiapan demo 90 detik & audit aksesibilitas",
      durationMinutes: 45,
      targetStatus: "pending",
      externalSuffix: "w2-today-man1",
    },
    {
      dayOffset: 0,
      hm: "22:20",
      source: "github",
      category: "coding",
      title: "chore: perbaikan minor responsive mobile navigation padding",
      repo: "raka-dev/prolog-api",
      kind: "commit",
      targetStatus: "pending",
      externalSuffix: "w2-today-late",
    },
  ];

  const touchedWorkDates = new Set<string>();
  const draftTargetMeta = new Map<
    string,
    { status: "accepted" | "pending"; impactNote?: string }
  >();
  const activityValues: Array<typeof activities.$inferInsert> = [];

  for (const spec of specs) {
    const workDate = shiftIsoDate(todayLocal, spec.dayOffset);
    touchedWorkDates.add(workDate);

    const startedAt = makeWibDate(workDate, spec.hm);
    const endedAt = spec.endHm
      ? makeWibDate(workDate, spec.endHm)
      : spec.durationMinutes
        ? new Date(startedAt.getTime() + spec.durationMinutes * 60_000)
        : null;

    const externalId = `seed:${spec.externalSuffix}`;
    const rawMetadata: Record<string, unknown> =
      spec.source === "github"
        ? {
            kind: spec.kind ?? "commit",
            repo: spec.repo,
            unit_key: (spec.repo ?? "").toLowerCase(),
            ref_id: spec.externalSuffix,
            html_url: `https://github.com/${spec.repo}/commit/${spec.externalSuffix}`,
            account_label: "@raka-dev",
          }
        : spec.source === "calendar"
          ? {
              calendar_id: "primary",
              event_id: spec.externalSuffix,
              is_all_day: false,
              html_link: `https://calendar.google.com/calendar/event?eid=${spec.externalSuffix}`,
              account_label: email,
            }
          : spec.source === "vercel"
            ? {
                project_id: "prj_prolog_web",
                project_name: "prolog-web",
                deployment_state: "READY",
                external_url: "https://prolog-web.vercel.app",
                account_label: "raka-dev-team",
              }
            : spec.source === "jira"
              ? {
                  issue_key: "PRO-42",
                  cloud_id: "demo-cloud-1",
                  project_key: "PRO",
                  external_url: "https://prolog.atlassian.net/browse/PRO-42",
                  account_label: "raka@prolog.atlassian.net",
                }
              : { created_via: "quick_modal" };

    activityValues.push({
      id: randomUUID(),
      userId,
      linkedAccountId:
        spec.source === "github"
          ? ghAccount.id
          : spec.source === "calendar"
            ? googleAccount.id
            : spec.source === "vercel"
              ? vercelAccount.id
              : spec.source === "jira"
                ? jiraAccount.id
                : null,
      source: spec.source,
      externalId,
      category: spec.category,
      title: encryptSensitiveText(spec.title),
      startedAt,
      endedAt,
      durationMinutes: spec.durationMinutes ?? 15,
      isDurationEstimated: spec.source === "github",
      rawMetadata,
    });

    const unitKey =
      spec.source === "github"
        ? `${workDate}::github:${(spec.repo ?? "").toLowerCase()}`
        : `${workDate}::${spec.source}:${externalId}`;

    draftTargetMeta.set(unitKey, {
      status: spec.targetStatus,
      impactNote: spec.impactNote,
    });
  }

  if (activityValues.length > 0) {
    await db.insert(activities).values(activityValues);
  }

  const matRes = await materializeDraftsForUser({ db, userId });

  // Apply seeded accepted status & realistic impact notes cleanly
  const allDrafts = await db
    .select()
    .from(draftEntries)
    .where(eq(draftEntries.userId, userId));

  const allActivities = await db
    .select({
      draftEntryId: activities.draftEntryId,
      source: activities.source,
      externalId: activities.externalId,
      startedAt: activities.startedAt,
      rawMetadata: activities.rawMetadata,
    })
    .from(activities)
    .where(eq(activities.userId, userId));

  const metaByDraftId = new Map<
    string,
    { status: "accepted" | "pending"; impactNote?: string }
  >();
  for (const act of allActivities) {
    if (!act.draftEntryId) continue;
    const workDate = formatLocalWorkDate(act.startedAt, DEMO_TIMEZONE);
    const repo =
      typeof act.rawMetadata?.repo === "string"
        ? act.rawMetadata.repo.toLowerCase()
        : "";
    const unitKey =
      act.source === "github"
        ? `${workDate}::github:${repo}`
        : `${workDate}::${act.source}:${act.externalId}`;
    const target = draftTargetMeta.get(unitKey);
    if (target) {
      metaByDraftId.set(act.draftEntryId, target);
    }
  }

  const draftUpdateGroups = new Map<
    string,
    { status: "accepted" | "pending"; impactNote?: string; ids: string[] }
  >();
  for (const draft of allDrafts) {
    const target = metaByDraftId.get(draft.id);
    if (!target) continue;
    if (target.status === "accepted" || target.impactNote) {
      const key = `${target.status}::${target.impactNote ?? ""}`;
      const existingGroup = draftUpdateGroups.get(key);
      if (existingGroup) {
        existingGroup.ids.push(draft.id);
      } else {
        draftUpdateGroups.set(key, {
          status: target.status,
          impactNote: target.impactNote,
          ids: [draft.id],
        });
      }
    }
  }

  for (const group of draftUpdateGroups.values()) {
    await db
      .update(draftEntries)
      .set({
        status: group.status,
        acceptedAt: group.status === "accepted" ? now : null,
        ...(group.impactNote
          ? { impactNote: encryptNullableText(group.impactNote) }
          : {}),
        updatedAt: now,
      })
      .where(
        and(eq(draftEntries.userId, userId), inArray(draftEntries.id, group.ids))
      );
  }

  // Recompute deterministic DensitySignal + Opsi 5a card flags across all seeded dates
  await recomputeDensitySignalsForUser({
    db,
    userId,
    workDates: Array.from(touchedWorkDates),
  });

  // Seed 1 completed Week 1 Excel export report history
  const prevWeekAnchor = shiftIsoDate(todayLocal, -7);
  const w1Start = getMondayOfIsoWeek(prevWeekAnchor);
  const w1End = shiftIsoDate(w1Start, 6);
  const w1Entries = allDrafts.filter(
    (d) =>
      d.workDate >= w1Start &&
      d.workDate <= w1End &&
      metaByDraftId.get(d.id)?.status === "accepted"
  );

  await db.insert(reports).values({
    id: randomUUID(),
    userId,
    title: encryptSensitiveText(`Logbook Magang Pekan 1 (${w1Start} s/d ${w1End})`),
    periodStart: w1Start,
    periodEnd: w1End,
    entryCount: Math.max(1, w1Entries.length),
    filename: `logbook-magang-${w1Start}-sd-${w1End}.xlsx`,
    status: "completed",
  });

  return {
    userId,
    email,
    workDatesSeeded: touchedWorkDates.size,
    activitiesCreated: specs.length,
    draftsCreated: matRes.createdDraftIds.length,
    reportsCreated: 1,
  };
}

async function runCli() {
  loadLocalEnvIfPresent();
  const args = process.argv.slice(2);
  const emailArgIdx = args.indexOf("--email");
  const email =
    emailArgIdx >= 0 && args[emailArgIdx + 1] ? args[emailArgIdx + 1] : undefined;

  const result = await seedTwoWeekDemoScenario({ email });
  console.log(
    `[prolog:seed] Demo 2 minggu berhasil dibuat untuk ${result.email} (${result.activitiesCreated} aktivitas, ${result.draftsCreated} draf di ${result.workDatesSeeded} hari, ${result.reportsCreated} riwayat export).`
  );
  process.exit(0);
}

const invokedScript = process.argv[1] ?? "";
if (invokedScript.endsWith("seed.ts") || invokedScript.endsWith("seed.js")) {
  runCli().catch((err) => {
    console.error("[prolog:seed] Gagal menjalankan seed:", err);
    process.exit(1);
  });
}
