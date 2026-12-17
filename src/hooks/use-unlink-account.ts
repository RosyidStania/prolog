"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { OAuthProvider } from "@/types/contracts";

export type { OAuthProvider };

const PROVIDER_LABELS: Record<OAuthProvider, string> = {
  github: "GitHub",
  google: "Google",
  vercel: "Vercel",
  supabase: "Supabase",
  jira: "Jira",
  zoom: "Zoom",
};

const UNLINK_UNDO_DELAY_MS = 5000;

export function useUnlinkAccount() {
  const [pendingUnlink, setPendingUnlink] = useState<
    Record<OAuthProvider, boolean>
  >({
    github: false,
    google: false,
    vercel: false,
    supabase: false,
    jira: false,
    zoom: false,
  });
  const [pendingUnlinkById, setPendingUnlinkById] = useState<
    Record<string, boolean>
  >({});

  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const toastIdsRef = useRef<Record<string, string | number>>({});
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
        accountId?: string;
        accountLabel?: string;
        onCommitted: () => void;
        onError?: (message: string) => void;
      }
    ) => {
      const accountId = callbacks.accountId?.trim();
      const key = accountId || provider;
      if (timersRef.current[key]) {
        return;
      }

      const providerLabel = PROVIDER_LABELS[provider] ?? provider;
      const targetLabel = callbacks.accountLabel
        ? `${providerLabel} (${callbacks.accountLabel})`
        : providerLabel;

      if (accountId) {
        setPendingUnlinkById((prev) => ({ ...prev, [accountId]: true }));
      } else {
        setPendingUnlink((prev) => ({ ...prev, [provider]: true }));
      }

      const toastId = toast(
        `Tautan ${targetLabel} akan diputuskan dalam 5 detik.`,
        {
          duration: UNLINK_UNDO_DELAY_MS,
          action: {
            label: "Batalkan",
            onClick: () => {
              const existing = timersRef.current[key];
              if (!existing) return;
              clearTimeout(existing);
              delete timersRef.current[key];
              delete toastIdsRef.current[key];
              if (mountedRef.current) {
                if (accountId) {
                  setPendingUnlinkById((prev) => ({
                    ...prev,
                    [accountId]: false,
                  }));
                } else {
                  setPendingUnlink((prev) => ({ ...prev, [provider]: false }));
                }
              }
              toast.dismiss(toastId);
              toast(`Pemutusan tautan ${targetLabel} dibatalkan.`);
            },
          },
        }
      );

      toastIdsRef.current[key] = toastId;

      timersRef.current[key] = setTimeout(async () => {
        delete timersRef.current[key];
        delete toastIdsRef.current[key];
        toast.dismiss(toastId);
        try {
          const url = accountId
            ? `/api/linked-accounts/${provider}?accountId=${encodeURIComponent(accountId)}`
            : `/api/linked-accounts/${provider}`;
          const res = await fetch(url, {
            method: "DELETE",
          });
          if (!res.ok) {
            const payload = (await res.json().catch(() => ({}))) as {
              error?: string;
            };
            throw new Error(
              payload.error ?? `Gagal memutuskan tautan ${targetLabel}.`
            );
          }

          if (mountedRef.current) {
            if (accountId) {
              setPendingUnlinkById((prev) => ({
                ...prev,
                [accountId]: false,
              }));
            } else {
              setPendingUnlink((prev) => ({ ...prev, [provider]: false }));
            }
            callbacks.onCommitted();
          }
          toast(`Tautan ${targetLabel} berhasil diputuskan.`);
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : `Gagal memutuskan tautan ${targetLabel}.`;
          if (mountedRef.current) {
            if (accountId) {
              setPendingUnlinkById((prev) => ({
                ...prev,
                [accountId]: false,
              }));
            } else {
              setPendingUnlink((prev) => ({ ...prev, [provider]: false }));
            }
            callbacks.onError?.(msg);
          }
          toast.error(msg);
        }
      }, UNLINK_UNDO_DELAY_MS);
    },
    []
  );

  return { pendingUnlink, pendingUnlinkById, scheduleUnlink };
}
