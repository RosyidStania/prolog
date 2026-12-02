"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

export type OAuthProvider = "github" | "google";

const UNLINK_UNDO_DELAY_MS = 5000;

export function useUnlinkAccount() {
  const [pendingUnlink, setPendingUnlink] = useState<
    Record<OAuthProvider, boolean>
  >({
    github: false,
    google: false,
  });

  const timersRef = useRef<
    Partial<Record<OAuthProvider, ReturnType<typeof setTimeout>>>
  >({});
  const toastIdsRef = useRef<Partial<Record<OAuthProvider, string | number>>>(
    {}
  );
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const timers = timersRef.current;
    const toastIds = toastIdsRef.current;
    return () => {
      mountedRef.current = false;
      for (const timer of Object.values(timers)) {
        if (timer) clearTimeout(timer);
      }
      for (const id of Object.values(toastIds)) {
        if (id !== undefined) toast.dismiss(id);
      }
    };
  }, []);

  const scheduleUnlink = useCallback(
    (
      provider: OAuthProvider,
      callbacks: {
        onCommitted: () => void;
        onError?: (message: string) => void;
      }
    ) => {
      if (timersRef.current[provider]) {
        return;
      }

      const label = provider === "github" ? "GitHub" : "Google";
      setPendingUnlink((prev) => ({ ...prev, [provider]: true }));

      const toastId = toast(
        `Tautan ${label} akan diputuskan dalam 5 detik. Token terenkripsi akan dihapus.`,
        {
          duration: UNLINK_UNDO_DELAY_MS,
          action: {
            label: "Batalkan",
            onClick: () => {
              const existing = timersRef.current[provider];
              if (!existing) return;
              clearTimeout(existing);
              delete timersRef.current[provider];
              delete toastIdsRef.current[provider];
              if (mountedRef.current) {
                setPendingUnlink((prev) => ({ ...prev, [provider]: false }));
              }
              toast.dismiss(toastId);
              toast(`Pemutusan tautan ${label} dibatalkan.`);
            },
          },
        }
      );

      toastIdsRef.current[provider] = toastId;

      timersRef.current[provider] = setTimeout(async () => {
        delete timersRef.current[provider];
        delete toastIdsRef.current[provider];
        toast.dismiss(toastId);
        try {
          const res = await fetch(`/api/linked-accounts/${provider}`, {
            method: "DELETE",
          });
          if (!res.ok) {
            const payload = (await res.json().catch(() => ({}))) as {
              error?: string;
            };
            throw new Error(
              payload.error ?? `Gagal memutuskan tautan ${label}.`
            );
          }

          if (mountedRef.current) {
            setPendingUnlink((prev) => ({ ...prev, [provider]: false }));
            callbacks.onCommitted();
          }
          toast(`Tautan ${label} diputuskan dan token dihapus.`);
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : `Gagal memutuskan tautan ${label}.`;
          if (mountedRef.current) {
            setPendingUnlink((prev) => ({ ...prev, [provider]: false }));
            callbacks.onError?.(msg);
          }
          toast.error(msg);
        }
      }, UNLINK_UNDO_DELAY_MS);
    },
    []
  );

  return { pendingUnlink, scheduleUnlink };
}
