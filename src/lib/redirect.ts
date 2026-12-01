const DUMMY_ORIGIN = "http://prolog.local";

/**
 * Client-safe redirect path sanitizer preventing open redirects via `?next=`.
 * Rejects control characters, protocol-relative URLs, and external origins.
 */
export function sanitizeRedirectPath(raw: string | null | undefined): string {
  if (!raw) return "/";
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return "/";
  }
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) {
    return "/";
  }
  try {
    const parsed = new URL(trimmed, DUMMY_ORIGIN);
    if (parsed.origin !== DUMMY_ORIGIN) return "/";
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}
