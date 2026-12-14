"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AuthFrame } from "@/components/auth-frame";
import { AuthLoadingStatus } from "@/components/auth-loading-status";
import { OAuthLoginButtons } from "@/components/oauth-login-buttons";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseAuthConfigured } from "@/lib/supabase/config";

type AuthPhase = "idle" | "submitting" | "redirecting";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [authPhase, setAuthPhase] = useState<AuthPhase>("idle");
  const [oauthStatus, setOauthStatus] = useState<string | null>(null);

  const isBusy = authPhase !== "idle" || Boolean(oauthStatus);
  const statusBannerMessage =
    oauthStatus ??
    (authPhase === "submitting"
      ? "Membuat akun mahasiswa..."
      : authPhase === "redirecting"
        ? "Akun dibuat, menyiapkan onboarding..."
        : null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy) return;
    setError(null);
    setNotice(null);

    if (password.length < 8) {
      setError("Kata sandi minimal 8 karakter.");
      return;
    }

    setAuthPhase("submitting");

    try {
      if (isSupabaseAuthConfigured()) {
        const supabase = createSupabaseBrowserClient();
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: new URL(
              "/auth/callback?next=/onboarding",
              window.location.origin
            ).toString(),
          },
        });

        if (signUpError) {
          const msg = signUpError.message || "";
          if (/rate limit/i.test(msg)) {
            setError(
              "Terlalu banyak permintaan pengiriman email dalam waktu singkat. Tunggu beberapa menit lalu coba kembali, atau masuk langsung menggunakan Google atau GitHub."
            );
          } else if (/already registered|already exists/i.test(msg)) {
            setError("Email ini sudah terdaftar. Silakan masuk di halaman login.");
          } else if (/password/i.test(msg)) {
            setError(
              "Kata sandi belum memenuhi kriteria keamanan (minimal 8 karakter dengan kombinasi huruf dan angka)."
            );
          } else {
            setError("Pendaftaran belum berhasil. Silakan periksa kembali data Anda.");
          }
          setAuthPhase("idle");
          return;
        }

        if (data.session) {
          setAuthPhase("redirecting");
          router.push("/onboarding");
          router.refresh();
          return;
        }

        setNotice(
          "Pendaftaran berhasil. Periksa kotak masuk email Anda untuk konfirmasi sebelum masuk."
        );
        setAuthPhase("idle");
        return;
      }

      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!response.ok) {
        setError(data.error ?? "Pendaftaran gagal. Periksa kembali data Anda.");
        setAuthPhase("idle");
        return;
      }

      setAuthPhase("redirecting");
      router.push("/onboarding");
      router.refresh();
    } catch {
      setError("Koneksi terganggu. Coba lagi beberapa saat.");
      setAuthPhase("idle");
    }
  }

  return (
    <AuthFrame
      eyebrow="Pendaftaran Baru"
      title="Buat akun mahasiswa"
      subtitle="Satu akun pribadi untuk logbook magang otomatis tanpa pelacakan mentor."
      footer={
        <p className="text-center text-sm text-muted-foreground">
          Sudah punya akun?{" "}
          <Link
            href="/login"
            className="font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
          >
            Masuk di sini
          </Link>
        </p>
      }
    >
      <div className="mt-6 flex flex-col gap-5" aria-busy={isBusy}>
            {error && (
              <div
                role="alert"
                className="rounded-md border border-destructive/30 bg-error-container px-4 py-3 text-sm text-on-error-container"
              >
                {error}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="rounded-md border border-border bg-card px-4 py-3 text-sm text-foreground"
              >
                {notice}
              </div>
            )}

            <AuthLoadingStatus message={statusBannerMessage} />

            <OAuthLoginButtons
              nextPath="/onboarding"
              disabled={authPhase !== "idle"}
              onError={(msg) => setError(msg || null)}
              onPendingChange={setOauthStatus}
            />

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-border" />
              <span className="mx-3 shrink font-mono text-[11px] uppercase tracking-wider text-text-secondary">
                atau daftar dengan email
              </span>
              <div className="flex-grow border-t border-border" />
            </div>

            <form
              onSubmit={handleSubmit}
              className="flex flex-col gap-4"
              noValidate
            >
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="register-name"
                  className="text-xs font-medium text-foreground"
                >
                  Nama lengkap
                </label>
                <input
                  id="register-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  disabled={isBusy}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama mahasiswa"
                  className="min-h-[44px] rounded-md border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="register-email"
                  className="text-xs font-medium text-foreground"
                >
                  Email mahasiswa
                </label>
                <input
                  id="register-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  disabled={isBusy}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@kampus.ac.id"
                  className="min-h-[44px] rounded-md border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="register-password"
                  className="text-xs font-medium text-foreground"
                >
                  Kata sandi
                </label>
                <input
                  id="register-password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  disabled={isBusy}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  className="min-h-[44px] rounded-md border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="mt-1 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 disabled:cursor-not-allowed transition-opacity cursor-pointer"
              >
                {authPhase !== "idle" && (
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                )}
                <span>
                  {authPhase === "submitting"
                    ? "Mendaftarkan akun..."
                    : authPhase === "redirecting"
                      ? "Menyiapkan onboarding..."
                      : "Daftar & Mulai Onboarding"}
                </span>
              </button>
            </form>
          </div>
    </AuthFrame>
  );
}
