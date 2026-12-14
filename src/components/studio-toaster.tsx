"use client";

import { useCallback, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Toaster } from "sonner";
import {
  readResolvedTheme,
  subscribeToTheme,
  type ResolvedTheme,
} from "@/lib/theme-transition";

/**
 * Theme-synchronized Sonner toaster that mirrors `.studio-theme` on app routes
 * and Warm Stone tokens on the landing page.
 */
export function StudioToaster() {
  const pathname = usePathname();
  const isLanding = pathname === "/";

  const getSnapshot = useCallback(() => readResolvedTheme(true), []);
  const getServerSnapshot = useCallback((): ResolvedTheme => "dark", []);

  const theme = useSyncExternalStore(
    subscribeToTheme,
    getSnapshot,
    getServerSnapshot
  );

  return (
    <Toaster
      position="bottom-right"
      richColors={false}
      theme={isLanding ? "dark" : theme}
      className={isLanding ? "loki-landing" : "studio-theme"}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-xl !border !border-border !bg-popover !text-popover-foreground !shadow-xl !font-sans",
          title: "!text-xs sm:!text-sm !font-medium !text-foreground",
          description: "!text-xs !text-muted-foreground",
          actionButton:
            "!bg-primary !text-primary-foreground !rounded-md !text-xs !font-medium",
          cancelButton:
            "!bg-card !text-foreground !border !border-border !rounded-md !text-xs",
        },
      }}
    />
  );
}
