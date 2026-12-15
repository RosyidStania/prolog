import type { User as SupabaseUser } from "@supabase/supabase-js";
import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { cache } from "react";
import { getDb, users } from "@/db";
import {
  getSessionUser,
  normalizeEmail,
  SESSION_COOKIE_NAME,
  type SafeUser,
  UnauthorizedError,
} from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export { UnauthorizedError, type SafeUser };

const USER_PUBLIC_COLUMNS = {
  id: users.id,
  name: users.name,
  email: users.email,
  timezone: users.timezone,
  draftGroupingMode: users.draftGroupingMode,
};

async function findUserById(
  userId: string,
  dbOverride?: ReturnType<typeof getDb>
): Promise<SafeUser | null> {
  const db = dbOverride ?? getDb();
  const [found] = await db
    .select(USER_PUBLIC_COLUMNS)
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return found ?? null;
}

function deriveDisplayName(supabaseUser: SupabaseUser): string {
  const meta = supabaseUser.user_metadata as Record<string, unknown> | undefined;
  const candidate =
    (typeof meta?.full_name === "string" && meta.full_name.trim()) ||
    (typeof meta?.name === "string" && meta.name.trim()) ||
    (typeof meta?.user_name === "string" && meta.user_name.trim()) ||
    (supabaseUser.email ? supabaseUser.email.split("@")[0] : "");

  return candidate || "Mahasiswa";
}

export async function syncPublicUserFromSupabase(
  supabaseUser: SupabaseUser,
  dbOverride?: ReturnType<typeof getDb>
): Promise<SafeUser | null> {
  if (!supabaseUser.email) {
    return null;
  }

  const existingById = await findUserById(supabaseUser.id, dbOverride);
  if (existingById) {
    return existingById;
  }

  const db = dbOverride ?? getDb();
  const normalizedEmail = normalizeEmail(supabaseUser.email);
  const name = deriveDisplayName(supabaseUser);

  await db
    .insert(users)
    .values({
      id: supabaseUser.id,
      name,
      email: normalizedEmail,
    })
    .onConflictDoNothing();

  const foundById = await findUserById(supabaseUser.id, db);
  if (foundById) {
    return foundById;
  }

  const [foundByEmail] = await db
    .select(USER_PUBLIC_COLUMNS)
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  return foundByEmail ?? null;
}

async function resolveAuthenticatedUser(options?: {
  tokenOverride?: string;
  dbOverride?: ReturnType<typeof getDb>;
}): Promise<SafeUser | null> {
  if (options?.tokenOverride) {
    return getSessionUser(options.tokenOverride, options?.dbOverride);
  }

  const localUser = await getSessionUser(undefined, options?.dbOverride);
  if (localUser) {
    return localUser;
  }

  const supabase = await createSupabaseServerClient();
  if (supabase) {
    const { data: claimsData, error: claimsError } =
      await supabase.auth.getClaims();
    const sub =
      !claimsError && typeof claimsData?.claims?.sub === "string"
        ? claimsData.claims.sub
        : null;

    if (sub) {
      const existingUser = await findUserById(sub, options?.dbOverride);
      if (existingUser) {
        return existingUser;
      }
    }

    // Fallback to getUser() only if claims did not resolve a synced public.users row.
    const { data, error } = await supabase.auth.getUser();
    if (!error && data.user) {
      return syncPublicUserFromSupabase(data.user, options?.dbOverride);
    }
  }

  return null;
}

const getCachedAuthenticatedUser = cache(async () =>
  resolveAuthenticatedUser()
);

export async function getAuthenticatedUser(
  options?: {
    tokenOverride?: string;
    dbOverride?: ReturnType<typeof getDb>;
  }
): Promise<SafeUser | null> {
  if (!options?.tokenOverride && !options?.dbOverride) {
    return getCachedAuthenticatedUser();
  }
  return resolveAuthenticatedUser(options);
}

export async function requireAuthUser(
  options?: {
    tokenOverride?: string;
    dbOverride?: ReturnType<typeof getDb>;
  }
): Promise<SafeUser> {
  const user = await getAuthenticatedUser(options);
  if (!user) {
    throw new UnauthorizedError();
  }
  return user;
}

/**
 * Resolves the authenticated student for Next.js Route Handlers.
 * Supports both local signed session cookies (tests/dev) and Supabase Auth (Opsi A).
 */
export async function getRequestAuthUser(
  request: NextRequest,
  dbOverride?: ReturnType<typeof getDb>
): Promise<SafeUser | null> {
  const localCookieToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (localCookieToken) {
    const localUser = await getSessionUser(localCookieToken, dbOverride);
    if (localUser) {
      return localUser;
    }
  }

  return getAuthenticatedUser({ dbOverride });
}
