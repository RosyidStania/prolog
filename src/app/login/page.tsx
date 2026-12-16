"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AuthFrame } from "@/components/auth-frame";
import { AuthLoadingStatus } from "@/components/auth-loading-status";
import { DemoLoginButton } from "@/components/demo-login-button";
import { OAuthLoginButtons } from "@/components/oauth-login-buttons";
import { sanitizeRedirectPath } from "@/lib/redirect";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseAuthConfigured } from "@/lib/supabase/config";

type AuthPhase = "idle" | "submitting" | "redirecting";

function LoginFormSkeleton() {
  return (
    <div className="mt-6 flex flex-col gap-5 animate-pulse" aria-hidden="true">
      <div className="grid gap-2.5">
        <div className="h-11 rounded-md border border-border bg-card" />
        <div className="h-11 rounded-md border border-border bg-card" />
      </div>
      <div className="h-4 rounded bg-surface-active w-1/2 mx-auto" />
      <div className="flex flex-col gap-4">
        <div className="h-11 rounded-md border border-border bg-background" />
        <div className="h-11 rounded-md border border-border bg-background" />
        <div className="h-11 rounded-md bg-surface-active" />
      </div>
    </div>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const explicitNextPath =
    rawNext && rawNext !== "/" && rawNext !== "/drafts/today"
      ? sanitizeRedirectPath(rawNext)
      : undefined;
  const callbackError = searchParams.get("error");
  const callbackDetail = searchParams.get("detail");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [step, setStep] = useState<"email" | "password">("email");
  const [error, setError] = useState<string | null>(
    callbackError
      ? callbackDetail
        ? `Autentikasi gagal: ${callbackDetail}`
        : "Autentikasi tidak dapat diselesaikan. Silakan coba masuk kembali."
      : null
  );
  const [authPhase, setAuthPhase] = useState<AuthPhase>("idle");
  const [oauthStatus, setOauthStatus] = useState<string | null>(null);

  const isBusy = authPhase !== "idle" || Boolean(oauthStatus);
  const statusBannerMessage =
    oauthStatus ??
    (authPhase === "submitting"
      ? "Memeriksa kredensial akun..."
      : authPhase === "redirecting"
        ? "Berhasil masuk, membuka ruang kerja..."
        : null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy) return;
    setError(null);

    const trimmedEmail = email.trim();
    if (step === "email") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        setError("Masukkan alamat email yang valid.");
        return;
      }
      setStep("password");
      return;
    }

    if (!password) {
      setError("Masukkan kata sandi Anda.");
      return;
    }

    setAuthPhase("submitting");

    try {
      if (isSupabaseAuthConfigured()) {
        const supabase = createSupabaseBrowserClient();
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) {
          const msg = signInError.message || "";
          if (/email not confirmed/i.test(msg)) {
            setError(
              "Email Anda belum terverifikasi. Periksa kotak masuk atau folder spam email Anda untuk tautan konfirmasi."
            );
          } else {
            setError("Email atau kata sandi tidak sesuai. Silakan periksa kembali.");
          }
          setAuthPhase("idle");
          return;
        }
        setAuthPhase("redirecting");
        let destination = explicitNextPath ?? "/drafts/today";
        try {
          const syncRes = await fetch("/api/auth/sync-profile", {
            method: "POST",
          });
          if (syncRes.ok) {
            const syncData = (await syncRes.json()) as {
              redirectTo?: string;
            };
            if (!explicitNextPath && syncData.redirectTo === "/onboarding") {
              destination = "/onboarding";
            } else if (!explicitNextPath && syncData.redirectTo) {
              destination = syncData.redirectTo;
            }
          }
        } catch {
          // Fall back to destination
        }

        router.push(destination);
        router.refresh();
        return;
      }

      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        redirectTo?: string;
      };

      if (!response.ok) {
        setError(
          data.error ?? "Gagal masuk. Periksa kembali email dan kata sandi."
        );
        setAuthPhase("idle");
        return;
      }

      const destination =
        !explicitNextPath && data.redirectTo === "/onboarding"
          ? "/onboarding"
          : (explicitNextPath ?? data.redirectTo ?? "/drafts/today");

      setAuthPhase("redirecting");
      router.push(destination);
      router.refresh();
    } catch {
      setError("Koneksi terganggu. Coba lagi beberapa saat.");
      setAuthPhase("idle");
    }
  }

  return (
    <div className="mt-6 flex flex-col gap-5" aria-busy={isBusy}>
      {error && (
        <div
          role="alert"
          className="rounded-md border border-destructive/30 bg-error-container px-4 py-3 text-sm text-on-error-container"
        >
          {error}
        </div>
      )}

      <AuthLoadingStatus message={statusBannerMessage} />

      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {step === "email" ? (
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="login-email"
              className="text-xs font-medium text-foreground"
            >
              Email
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              disabled={isBusy}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@domain.com"
              className="min-h-[44px] rounded-md border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            />
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-subtle px-3.5 py-2.5 text-xs">
              <span className="truncate font-medium text-foreground">
                {email.trim()}
              </span>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setError(null);
                  setPassword("");
                  setStep("email");
                }}
                className="shrink-0 font-medium text-muted-foreground hover:text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm cursor-pointer"
              >
                Ubah
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="text-xs font-medium text-foreground"
                >
                  Kata sandi
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                >
                  Lupa kata sandi?
                </Link>
              </div>
              <input
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                autoFocus
                required
                disabled={isBusy}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                className="min-h-[44px] rounded-md border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              />
            </div>
          </>
        )}

        <button
          type="submit"
          disabled={isBusy}
          className="cta-shimmer mt-1 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 disabled:cursor-not-allowed transition-opacity cursor-pointer"
        >
          <span className="relative z-10 inline-flex items-center gap-2">
            {authPhase !== "idle" && (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
            )}
            <span>
              {step === "email"
                ? "Berikutnya"
                : authPhase === "submitting"
                  ? "Memeriksa akun..."
                  : authPhase === "redirecting"
                    ? "Membuka ruang kerja..."
                    : "Masuk"}
            </span>
          </span>
        </button>
      </form>

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-border" />
        <span className="mx-3 shrink font-mono text-[11px] uppercase tracking-wider text-text-secondary">
          atau lanjutkan dengan
        </span>
        <div className="flex-grow border-t border-border" />
      </div>

      <OAuthLoginButtons
        nextPath={explicitNextPath}
        disabled={authPhase !== "idle"}
        onError={(msg) => setError(msg || null)}
        onPendingChange={setOauthStatus}
      />
    </div>
  );
}

export default function LoginPage() {
  return (
    <AuthFrame
      title="Masuk ke Prolog"
      subtitle="Lanjutkan pencatatan aktivitas harian dan jaga ritme kerjamu."
      footer={
        <p className="text-center text-sm text-muted-foreground">
          Belum punya akun?{" "}
          <Link
            href="/register"
            className="font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
          >
            Daftar sekarang
          </Link>
        </p>
      }
    >
      <Suspense fallback={<LoginFormSkeleton />}>
        <LoginForm />
      </Suspense>

      <div className="mt-6 border-t border-border pt-5">
        <DemoLoginButton
          variant="outline"
          label="Coba Akun Demo"
          className="w-full"
        />
      </div>
    </AuthFrame>
  );
}
