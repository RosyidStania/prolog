import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb, linkedAccounts } from "@/db";
import { getRequestAuthUser } from "@/lib/auth/guard";
import { redactSensitiveTokens } from "@/lib/crypto";
import {
  buildDemoGitHubRepos,
  fetchGitHubUserRepos,
  hasGitHubPrivateRepoScope,
} from "@/lib/github/repos";
import { isDemoLinkedAccount } from "@/lib/auth/demo";
import {
  getValidGitHubAccessToken,
  GitHubRelinkRequiredError,
} from "@/lib/oauth/github";

export async function GET(request: NextRequest) {
  const user = await getRequestAuthUser(request);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const requestedAccountId =
    request.nextUrl.searchParams.get("accountId")?.trim() || null;

  const db = getDb();
  const [account] = await db
    .select({
      id: linkedAccounts.id,
      providerUserId: linkedAccounts.providerUserId,
      status: linkedAccounts.status,
      scopes: linkedAccounts.scopes,
      allowlistedRepos: linkedAccounts.allowlistedRepos,
    })
    .from(linkedAccounts)
    .where(
      requestedAccountId
        ? and(
            eq(linkedAccounts.id, requestedAccountId),
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, "github")
          )
        : and(
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, "github")
          )
    )
    .limit(1);

  if (!account || account.status === "disconnected") {
    return NextResponse.json(
      { error: "Akun GitHub belum ditautkan." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (account.status === "needs_relink") {
    return NextResponse.json(
      { error: "Tautan GitHub kedaluwarsa. Perlu taut ulang." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const hasPrivateScope = hasGitHubPrivateRepoScope(account.scopes);
  const allowedRepos =
    account.allowlistedRepos?.repos.map((r) => r.full_name) ?? [];

  if (isDemoLinkedAccount(account.providerUserId)) {
    const repos = buildDemoGitHubRepos({
      allowlistedRepos: account.allowlistedRepos?.repos ?? [],
      includePrivate: hasPrivateScope,
    });
    return NextResponse.json(
      {
        accountId: account.id,
        repos,
        hasPrivateScope,
        allowedRepos,
        privateReposOptIn:
          hasPrivateScope ||
          Boolean(account.allowlistedRepos?.has_private_scope),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const accessToken = await getValidGitHubAccessToken(user.id, {
      db,
      linkedAccountId: account.id,
    });
    const repos = await fetchGitHubUserRepos({
      accessToken,
      includePrivate: hasPrivateScope,
    });

    return NextResponse.json(
      {
        accountId: account.id,
        repos,
        hasPrivateScope,
        allowedRepos,
        privateReposOptIn:
          hasPrivateScope ||
          Boolean(account.allowlistedRepos?.has_private_scope),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof GitHubRelinkRequiredError) {
      await db
        .update(linkedAccounts)
        .set({ status: "needs_relink", updatedAt: new Date() })
        .where(eq(linkedAccounts.id, account.id));
      return NextResponse.json(
        { error: err.message },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }
    const safeMsg = redactSensitiveTokens(
      err instanceof Error ? err.message : "Gagal memuat repository GitHub."
    );
    return NextResponse.json(
      { error: safeMsg },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
