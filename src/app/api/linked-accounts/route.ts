import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb, linkedAccounts } from "@/db";
import { getRequestAuthUser } from "@/lib/auth/guard";

export async function GET(request: NextRequest) {
  const user = await getRequestAuthUser(request);

  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const db = getDb();
  const rows = await db
    .select({
      id: linkedAccounts.id,
      provider: linkedAccounts.provider,
      providerUserId: linkedAccounts.providerUserId,
      accountLabel: linkedAccounts.accountLabel,
      status: linkedAccounts.status,
      scopes: linkedAccounts.scopes,
      allowlistedRepos: linkedAccounts.allowlistedRepos,
      sourceConfig: linkedAccounts.sourceConfig,
      updatedAt: linkedAccounts.updatedAt,
    })
    .from(linkedAccounts)
    .where(eq(linkedAccounts.userId, user.id));

  return NextResponse.json(
    { accounts: rows },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
