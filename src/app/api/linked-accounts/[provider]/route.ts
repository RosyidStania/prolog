import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, linkedAccounts, type OAuthProvider } from "@/db";
import { getRequestAuthUser } from "@/lib/auth/guard";

const VALID_PROVIDERS = new Set<OAuthProvider>([
  "github",
  "google",
  "vercel",
  "supabase",
  "jira",
  "zoom",
]);
const uuidSchema = z.string().uuid();

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const user = await getRequestAuthUser(request);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const { provider } = await context.params;
  if (!VALID_PROVIDERS.has(provider as OAuthProvider)) {
    return NextResponse.json(
      { error: "Provider akun tidak dikenali." },
      { status: 400 }
    );
  }

  const accountId = request.nextUrl.searchParams.get("accountId")?.trim();
  if (accountId && !uuidSchema.safeParse(accountId).success) {
    return NextResponse.json(
      { error: "ID akun tidak valid." },
      { status: 400 }
    );
  }

  const db = getDb();
  const deleted = await db
    .delete(linkedAccounts)
    .where(
      accountId
        ? and(
            eq(linkedAccounts.id, accountId),
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, provider as OAuthProvider)
          )
        : and(
            eq(linkedAccounts.userId, user.id),
            eq(linkedAccounts.provider, provider as OAuthProvider)
          )
    )
    .returning({ id: linkedAccounts.id });

  return NextResponse.json(
    {
      ok: true,
      provider,
      removed: deleted.length > 0,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
