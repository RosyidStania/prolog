/**
 * Client-safe redirect path sanitizer preventing open redirects via `?next=`.
 * Only allows relative paths beginning with a single `/`.
 */
export function sanitizeRedirectPath(raw: string | null | undefined): string {
  if (!raw) return "/";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return "/";
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return "/";
  return trimmed;
}
