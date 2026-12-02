import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb, linkedAccounts } from "@/db";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/auth";

const VALID_PROVIDERS = new Set(["github", "google"] as const);
type Provider = "github" | "google";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
  const user = await getSessionUser(sessionToken);
  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  const { provider } = await context.params;
  if (!VALID_PROVIDERS.has(provider as Provider)) {
    return NextResponse.json(
      { error: "Provider akun tidak dikenali." },
      { status: 400 }
    );
  }

  const db = getDb();
  const deleted = await db
    .delete(linkedAccounts)
    .where(
      and(
        eq(linkedAccounts.userId, user.id),
        eq(linkedAccounts.provider, provider as Provider)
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
