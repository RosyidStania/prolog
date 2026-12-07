"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { DemoLoginButton } from "@/components/demo-login-button";
import { OAuthLoginButtons } from "@/components/oauth-login-buttons";
import { PrologLogo } from "@/components/prolog-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { sanitizeRedirectPath } from "@/lib/redirect";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseAuthConfigured } from "@/lib/supabase/config";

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
  const [error, setError] = useState<string | null>(
    callbackError
      ? callbackDetail
        ? `Autentikasi gagal: ${callbackDetail}`
        : "Autentikasi tidak dapat diselesaikan. Silakan coba masuk kembali."
      : null
  );
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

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
          return;
        }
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
        return;
      }

      const destination =
        !explicitNextPath && data.redirectTo === "/onboarding"
          ? "/onboarding"
          : (explicitNextPath ?? data.redirectTo ?? "/drafts/today");

      router.push(destination);
      router.refresh();
    } catch {
      setError("Koneksi terganggu. Coba lagi beberapa saat.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-6 flex flex-col gap-5">
      {error && (
        <div
          role="alert"
          className="rounded-[var(--radius-button)] bg-error-container px-4 py-3 text-sm text-on-error-container"
        >
          {error}
        </div>
      )}

      <OAuthLoginButtons nextPath={explicitNextPath} onError={setError} />

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-border" />
        <span className="mx-3 shrink text-xs text-muted-foreground">
          atau masuk dengan email
        </span>
        <div className="flex-grow border-t border-border" />
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="login-email"
            className="text-xs font-medium text-foreground"
          >
            Email mahasiswa
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nama@kampus.ac.id"
            className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground"
          />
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
              className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-4"
            >
              Lupa kata sandi?
            </Link>
          </div>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimal 8 karakter"
            className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="mt-1 inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-button)] bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
        >
          {submitting ? "Memproses..." : "Masuk ke Prolog"}
        </button>
      </form>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between mb-6">
          <div className="inline-flex items-center gap-2.5 text-foreground">
            <PrologLogo className="h-7 w-auto" />
            <span className="text-base font-semibold tracking-tight">
              Prolog
            </span>
          </div>
          <ThemeToggle compact />
        </div>

        <section className="rounded-[var(--radius-card)] border border-border bg-card p-6 sm:p-8">
          <p className="text-xs font-medium text-muted-foreground">
            Akses Mahasiswa
          </p>
          <h1 className="type-expressive-title text-2xl text-foreground mt-1">
            Masuk ke akun Anda
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">
            Catat aktivitas magang harian dan pantau kepadatan kerja Anda dengan
            tenang.
          </p>

          <Suspense
            fallback={
              <p className="mt-6 text-sm text-muted-foreground">
                Memuat formulir...
              </p>
            }
          >
            <LoginForm />
          </Suspense>

          <div className="mt-6 rounded-[var(--radius-button)] border border-border bg-background p-4 space-y-2.5">
            <p className="text-xs font-medium text-foreground">
              Ingin mencoba fitur tanpa mendaftar?
            </p>
            <DemoLoginButton
              variant="outline"
              label="Coba Akun Demo (Data 2 Minggu)"
              className="w-full"
            />
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Memuat contoh aktivitas GitHub, Calendar, sinyal kepadatan SDG 3,
              dan laporan Excel Prodi.
            </p>
          </div>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Belum punya akun?{" "}
            <Link
              href="/register"
              className="font-medium text-foreground underline underline-offset-4"
            >
              Daftar sekarang
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
