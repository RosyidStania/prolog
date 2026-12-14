import { Loader2 } from "lucide-react";

interface AuthLoadingStatusProps {
  message: string | null;
}

/**
 * Calm inline status banner displayed while login, OAuth verification,
 * or registration is in progress or transitioning to the workspace.
 */
export function AuthLoadingStatus({ message }: AuthLoadingStatusProps) {
  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2.5 rounded-[var(--radius-button)] border border-border bg-muted/70 px-3.5 py-2.5 text-xs font-medium text-foreground"
    >
      <Loader2
        className="h-4 w-4 animate-spin text-primary shrink-0"
        aria-hidden="true"
      />
      <span>{message}</span>
    </div>
  );
}
