import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb, internships, linkedAccounts } from "@/db";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/auth";
import { redactSensitiveTokens } from "@/lib/crypto";
import {
  fetchGitHubUserRepos,
  hasGitHubPrivateRepoScope,
} from "@/lib/github/repos";
import {
  getValidGitHubAccessToken,
  GitHubRelinkRequiredError,
} from "@/lib/oauth/github";

export async function GET(request: NextRequest) {
  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
  const user = await getSessionUser(sessionToken);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const db = getDb();
  const [account] = await db
    .select({
      id: linkedAccounts.id,
      status: linkedAccounts.status,
      scopes: linkedAccounts.scopes,
    })
    .from(linkedAccounts)
    .where(
      and(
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

  const [internship] = await db
    .select({
      allowedRepos: internships.allowedRepos,
      privateReposOptIn: internships.privateReposOptIn,
    })
    .from(internships)
    .where(eq(internships.userId, user.id))
    .limit(1);

  try {
    const accessToken = await getValidGitHubAccessToken(user.id, { db });
    const repos = await fetchGitHubUserRepos({
      accessToken,
      includePrivate: hasPrivateScope,
    });

    return NextResponse.json(
      {
        repos,
        hasPrivateScope,
        allowedRepos: internship?.allowedRepos ?? [],
        privateReposOptIn: hasPrivateScope
          ? Boolean(internship?.privateReposOptIn || hasPrivateScope)
          : false,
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
