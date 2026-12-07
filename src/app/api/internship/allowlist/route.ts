import { and, eq, isNull, lt, ne, or } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  type AllowlistedRepoItem,
  type AllowlistedReposConfig,
  getDb,
  linkedAccounts,
  syncStates,
  users,
} from "@/db";
import { getRequestAuthUser } from "@/lib/auth/guard";
import {
  hasGitHubPrivateRepoScope,
  isValidRepoFullName,
  normalizeAllowedRepos,
} from "@/lib/github/repos";
import { ensureSyncStatesForUser } from "@/lib/sync/orchestrator";

const repoDetailSchema = z.object({
  id: z.number().int().nonnegative(),
  full_name: z.string().trim().refine(isValidRepoFullName),
  is_private: z.boolean(),
  owner_type: z.enum(["User", "Organization"]),
});

const allowlistSchema = z.object({
  accountId: z.string().uuid().optional(),
  allowedRepos: z
    .array(z.string().trim())
    .max(200, "Maksimal 200 repository dalam allowlist.")
    .refine((list) => list.every((item) => isValidRepoFullName(item)), {
      message: "Format repository harus owner/nama-repo.",
    }),
  repos: z.array(repoDetailSchema).max(200).optional(),
  privateReposOptIn: z.boolean().optional(),
  resyncFullHistory: z.boolean().optional(),
});

export async function PATCH(request: NextRequest) {
  const user = await getRequestAuthUser(request);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = allowlistSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ??
      "Daftar allowlist repository tidak valid.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const normalizedNames = normalizeAllowedRepos(parsed.data.allowedRepos);
  const db = getDb();

  const whereAccount = parsed.data.accountId
    ? and(
        eq(linkedAccounts.id, parsed.data.accountId),
        eq(linkedAccounts.userId, user.id),
        eq(linkedAccounts.provider, "github")
      )
    : and(
        eq(linkedAccounts.userId, user.id),
        eq(linkedAccounts.provider, "github")
      );

  const [account] = await db
    .select({
      id: linkedAccounts.id,
      scopes: linkedAccounts.scopes,
      allowlistedRepos: linkedAccounts.allowlistedRepos,
    })
    .from(linkedAccounts)
    .where(whereAccount)
    .limit(1);

  if (!account) {
    return NextResponse.json(
      {
        error:
          "Akun GitHub belum ditautkan. Tautkan GitHub terlebih dahulu sebelum menyimpan allowlist.",
      },
      { status: 400 }
    );
  }

  const detailByName = new Map<string, AllowlistedRepoItem>();
  for (const item of account.allowlistedRepos?.repos ?? []) {
    detailByName.set(item.full_name.toLowerCase(), item);
  }
  for (const item of parsed.data.repos ?? []) {
    detailByName.set(item.full_name.toLowerCase(), item);
  }

  const repos: AllowlistedRepoItem[] = normalizedNames.map((fullName) => {
    const existing = detailByName.get(fullName.toLowerCase());
    if (existing) {
      return { ...existing, full_name: fullName };
    }
    return {
      id: 0,
      full_name: fullName,
      is_private: false,
      owner_type: "User",
    };
  });

  const hasPrivateScope =
    typeof parsed.data.privateReposOptIn === "boolean"
      ? parsed.data.privateReposOptIn
      : account.allowlistedRepos?.has_private_scope ??
        hasGitHubPrivateRepoScope(account.scopes);

  const nextAllowlistedRepos: AllowlistedReposConfig = {
    has_private_scope: hasPrivateScope,
    repos,
  };

  const prevRepoSet = new Set(
    (account.allowlistedRepos?.repos ?? []).map((r) => r.full_name.toLowerCase())
  );
  const addedRepos = normalizedNames.filter(
    (name) => !prevRepoSet.has(name.toLowerCase())
  );

  const now = new Date();
  const [updated] = await db
    .update(linkedAccounts)
    .set({
      allowlistedRepos: nextAllowlistedRepos,
      updatedAt: now,
    })
    .where(
      and(eq(linkedAccounts.id, account.id), eq(linkedAccounts.userId, user.id))
    )
    .returning({
      allowlistedRepos: linkedAccounts.allowlistedRepos,
    });

  await ensureSyncStatesForUser(db, user.id);

  const shouldResetHistory =
    normalizedNames.length > 0 &&
    (addedRepos.length > 0 || parsed.data.resyncFullHistory === true);

  if (shouldResetHistory) {
    await db
      .update(syncStates)
      .set({
        cursorToken: null,
        errorMessage: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(syncStates.userId, user.id),
          eq(syncStates.linkedAccountId, account.id),
          eq(syncStates.source, "github")
        )
      );

    await db
      .update(syncStates)
      .set({
        status: "idle",
        lockedUntil: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(syncStates.userId, user.id),
          eq(syncStates.linkedAccountId, account.id),
          eq(syncStates.source, "github"),
          or(
            ne(syncStates.status, "running"),
            isNull(syncStates.lockedUntil),
            lt(syncStates.lockedUntil, now)
          )
        )
      );

    await db
      .update(users)
      .set({
        lastManualSyncAt: null,
        updatedAt: now,
      })
      .where(eq(users.id, user.id));
  }

  const savedConfig = updated.allowlistedRepos ?? nextAllowlistedRepos;
  return NextResponse.json(
    {
      allowedRepos: savedConfig.repos.map((r) => r.full_name),
      allowlistedRepos: savedConfig,
      privateReposOptIn: savedConfig.has_private_scope,
      addedRepos,
      historyReset: shouldResetHistory,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
