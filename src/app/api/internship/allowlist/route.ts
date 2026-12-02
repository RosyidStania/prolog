import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, internships } from "@/db";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/auth";
import { isValidRepoFullName, normalizeAllowedRepos } from "@/lib/github/repos";

const allowlistSchema = z.object({
  allowedRepos: z
    .array(z.string().trim())
    .max(200, "Maksimal 200 repository dalam allowlist.")
    .refine((list) => list.every((item) => isValidRepoFullName(item)), {
      message: "Format repository harus owner/nama-repo.",
    }),
  privateReposOptIn: z.boolean().optional(),
});

export async function PATCH(request: NextRequest) {
  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
  const user = await getSessionUser(sessionToken);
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
      parsed.error.issues[0]?.message ?? "Daftar allowlist repository tidak valid.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const normalized = normalizeAllowedRepos(parsed.data.allowedRepos);
  const db = getDb();

  const [existing] = await db
    .select({ id: internships.id })
    .from(internships)
    .where(eq(internships.userId, user.id))
    .limit(1);

  if (!existing) {
    return NextResponse.json(
      {
        error:
          "Profil magang belum dibuat. Lengkapi profil magang terlebih dahulu sebelum menyimpan allowlist.",
      },
      { status: 400 }
    );
  }

  const updateFields: {
    allowedRepos: string[];
    privateReposOptIn?: boolean;
    updatedAt: Date;
  } = {
    allowedRepos: normalized,
    updatedAt: new Date(),
  };

  if (typeof parsed.data.privateReposOptIn === "boolean") {
    updateFields.privateReposOptIn = parsed.data.privateReposOptIn;
  }

  const [updated] = await db
    .update(internships)
    .set(updateFields)
    .where(and(eq(internships.id, existing.id), eq(internships.userId, user.id)))
    .returning({
      allowedRepos: internships.allowedRepos,
      privateReposOptIn: internships.privateReposOptIn,
    });

  return NextResponse.json(
    {
      allowedRepos: updated.allowedRepos,
      privateReposOptIn: updated.privateReposOptIn,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
