"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { GitHubIcon, GoogleIcon } from "@/components/provider-icons";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseAuthConfigured } from "@/lib/supabase/config";
import { cn } from "@/lib/utils";

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    nonce?: string;
    ux_mode?: "popup" | "redirect";
    use_fedcm_for_prompt?: boolean;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type?: "standard" | "icon";
      theme?: "outline" | "filled_blue" | "filled_black";
      size?: "large" | "medium" | "small";
      text?: "signin_with" | "signup_with" | "continue_with" | "signin";
      shape?: "rectangular" | "pill" | "circle" | "square";
      logo_alignment?: "left" | "center";
      width?: number;
      locale?: string;
    }
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

async function generateNoncePair(): Promise<{
  rawNonce: string;
  hashedNonce: string;
}> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const rawNonce = btoa(String.fromCharCode(...bytes));
  const encoded = new TextEncoder().encode(rawNonce);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  const hashedNonce = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return { rawNonce, hashedNonce };
}

interface OAuthLoginButtonsProps {
  nextPath?: string;
  disabled?: boolean;
  onError?: (message: string) => void;
  onPendingChange?: (statusMessage: string | null) => void;
}

export function OAuthLoginButtons({
  nextPath,
  disabled = false,
  onError,
  onPendingChange,
}: OAuthLoginButtonsProps) {
  const router = useRouter();
  const googleButtonRef = useRef<HTMLDivElement | null>(null);
  const nonceRef = useRef<string | null>(null);
  const hasExplicitNext = Boolean(
    nextPath && nextPath !== "/" && nextPath !== "/drafts/today"
  );

  const [loadingProvider, setLoadingProvider] = useState<
    "google" | "github" | null
  >(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [gsiReady, setGsiReady] = useState(false);

  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? "";
  const useGoogleIdToken =
    isSupabaseAuthConfigured() && Boolean(googleClientId);

  const updatePendingState = useCallback(
    (provider: "google" | "github" | null, message: string | null) => {
      setLoadingProvider(provider);
      setStatusMessage(message);
      onPendingChange?.(message);
    },
    [onPendingChange]
  );

  const handleGoogleCredential = useCallback(
    async (response: GoogleCredentialResponse) => {
      if (!response.credential) {
        onError?.("Autentikasi Google dibatalkan atau gagal.");
        return;
      }

      onError?.("");
      updatePendingState("google", "Memverifikasi akun Google...");
      try {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.auth.signInWithIdToken({
          provider: "google",
          token: response.credential,
          nonce: nonceRef.current ?? undefined,
        });

        if (error) {
          onError?.(`Gagal masuk dengan Google: ${error.message}`);
          updatePendingState(null, null);
          return;
        }

        updatePendingState("google", "Menyiapkan ruang kerja...");

        // Sync public.users & determine /onboarding vs /drafts/today
        let destination = hasExplicitNext && nextPath ? nextPath : "/drafts/today";
        try {
          const syncRes = await fetch("/api/auth/sync-profile", {
            method: "POST",
          });
          if (syncRes.ok) {
            const syncData = (await syncRes.json()) as {
              redirectTo?: string;
            };
            if (syncData.redirectTo === "/onboarding" && !hasExplicitNext) {
              destination = "/onboarding";
            } else if (!hasExplicitNext && syncData.redirectTo) {
              destination = syncData.redirectTo;
            }
          }
        } catch {
          // Fall back to default destination
        }

        router.push(destination);
        router.refresh();
      } catch {
        onError?.("Koneksi terganggu. Coba lagi beberapa saat.");
        updatePendingState(null, null);
      }
    },
    [hasExplicitNext, nextPath, onError, router, updatePendingState]
  );

  useEffect(() => {
    if (!useGoogleIdToken) return;

    let cancelled = false;

    async function initGsi() {
      const gsi = window.google?.accounts?.id;
      const container = googleButtonRef.current;
      if (!gsi || !container || cancelled) return;

      const { rawNonce, hashedNonce } = await generateNoncePair();
      if (cancelled) return;
      nonceRef.current = rawNonce;

      gsi.initialize({
        client_id: googleClientId,
        callback: (res) => {
          void handleGoogleCredential(res);
        },
        nonce: hashedNonce,
        ux_mode: "popup",
        use_fedcm_for_prompt: true,
      });

      container.innerHTML = "";
      const width = Math.max(240, Math.min(400, container.offsetWidth || 360));
      gsi.renderButton(container, {
        type: "standard",
        theme: "outline",
        size: "large",
        text: "continue_with",
        shape: "rectangular",
        logo_alignment: "center",
        width,
        locale: "id",
      });

      if (!cancelled) setGsiReady(true);
    }

    if (window.google?.accounts?.id) {
      void initGsi();
      return () => {
        cancelled = true;
      };
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    const script = existingScript ?? document.createElement("script");

    const onLoad = () => {
      void initGsi();
    };

    if (!existingScript) {
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.addEventListener("load", onLoad);
      document.head.appendChild(script);
    } else {
      existingScript.addEventListener("load", onLoad);
    }

    return () => {
      cancelled = true;
      script.removeEventListener("load", onLoad);
    };
  }, [googleClientId, handleGoogleCredential, useGoogleIdToken]);

  async function handleOAuthSignIn(provider: "google" | "github") {
    if (disabled || loadingProvider !== null) return;
    if (!isSupabaseAuthConfigured()) {
      onError?.(
        "Login 1-klik Google/GitHub menunggu konfigurasi Supabase Auth. Silakan masuk dengan email dan kata sandi."
      );
      return;
    }

    updatePendingState(
      provider,
      provider === "google"
        ? "Mengarahkan ke Google..."
        : "Mengarahkan ke GitHub..."
    );
    try {
      const supabase = createSupabaseBrowserClient();
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      if (hasExplicitNext && nextPath) {
        callbackUrl.searchParams.set("next", nextPath);
      }

      // Opsi A: strictly identity-only scopes (never requests repo/calendar/drive/gmail here).
      const scopes =
        provider === "google"
          ? "openid email profile"
          : "read:user user:email";

      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: callbackUrl.toString(),
          scopes,
        },
      });

      if (error) {
        onError?.("Gagal memulai autentikasi. Coba lagi beberapa saat.");
        updatePendingState(null, null);
      }
    } catch {
      onError?.("Koneksi terganggu. Coba lagi beberapa saat.");
      updatePendingState(null, null);
    }
  }

  const isLocked = disabled || loadingProvider !== null;

  return (
    <div className="grid gap-2.5" aria-busy={loadingProvider !== null}>
      {useGoogleIdToken ? (
        <div className="w-full min-h-[44px] flex flex-col items-center justify-center">
          <div
            ref={googleButtonRef}
            className={cn(
              "w-full flex justify-center transition-opacity duration-150",
              isLocked && "opacity-50 pointer-events-none"
            )}
          />
          {!gsiReady && loadingProvider !== "google" && (
            <button
              type="button"
              disabled={isLocked}
              onClick={() => handleOAuthSignIn("google")}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 disabled:cursor-not-allowed transition-colors duration-150 cursor-pointer"
            >
              <GoogleIcon className="h-4 w-4 shrink-0" />
              <span>Lanjutkan dengan Google</span>
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={isLocked}
          onClick={() => handleOAuthSignIn("google")}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 disabled:cursor-not-allowed transition-colors duration-150 cursor-pointer"
        >
          {loadingProvider === "google" ? (
            <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <GoogleIcon className="h-4 w-4 shrink-0" />
          )}
          <span>
            {loadingProvider === "google"
              ? statusMessage ?? "Mengarahkan ke Google..."
              : "Lanjutkan dengan Google"}
          </span>
        </button>
      )}

      <button
        type="button"
        disabled={isLocked}
        onClick={() => handleOAuthSignIn("github")}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 disabled:cursor-not-allowed transition-colors duration-150 cursor-pointer"
      >
        {loadingProvider === "github" ? (
          <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
        ) : (
          <GitHubIcon className="h-4 w-4 shrink-0 text-foreground" />
        )}
        <span>
          {loadingProvider === "github"
            ? statusMessage ?? "Mengarahkan ke GitHub..."
            : "Lanjutkan dengan GitHub"}
        </span>
      </button>

      <p className="text-[11px] text-text-secondary text-center leading-relaxed">
        Login 1-klik hanya meminta identitas dasar (email &amp; profil) dan
        terpisah dari tautan sumber aktivitas.
      </p>
    </div>
  );
}
