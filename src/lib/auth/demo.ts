import {
  resolveIsSecureCookieRequest,
  type CookieRequestLike,
} from "@/lib/session-token";

export const DEFAULT_DEMO_EMAIL = "demo.magang@student.uns.ac.id";
export const DEMO_GITHUB_PROVIDER_PREFIX = "demo-gh-";
export const DEMO_GOOGLE_PROVIDER_PREFIX = "demo-google-";

export function resolveDemoEmail(email?: string): string {
  return (email ?? process.env.SEED_DEMO_EMAIL ?? DEFAULT_DEMO_EMAIL)
    .trim()
    .toLowerCase();
}

export function isDemoLinkedAccount(
  providerUserId: string | null | undefined
): boolean {
  if (!providerUserId) return false;
  return (
    providerUserId.startsWith(DEMO_GITHUB_PROVIDER_PREFIX) ||
    providerUserId.startsWith(DEMO_GOOGLE_PROVIDER_PREFIX)
  );
}

type ResponseWithCookies = {
  cookies: {
    set(
      name: string,
      value: string,
      options: {
        path: string;
        maxAge: number;
        sameSite: "lax";
        secure: boolean;
      }
    ): unknown;
  };
};

export function clearSupabaseCookiesOnResponse(
  response: ResponseWithCookies,
  request?: CookieRequestLike
): void {
  const rawCookieHeader = request?.headers.get("cookie");
  if (!rawCookieHeader) return;

  const secure = resolveIsSecureCookieRequest(request);
  const seen = new Set<string>();
  for (const segment of rawCookieHeader.split(";")) {
    const eqIdx = segment.indexOf("=");
    if (eqIdx <= 0) continue;
    const name = segment.slice(0, eqIdx).trim();
    if (!name.startsWith("sb-") || seen.has(name)) continue;
    seen.add(name);
    response.cookies.set(name, "", {
      path: "/",
      maxAge: 0,
      sameSite: "lax",
      secure,
    });
  }
}
