"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { OAuthLoginButtons } from "@/components/oauth-login-buttons";
import { PrologLogo } from "@/components/prolog-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseAuthConfigured } from "@/lib/supabase/config";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (password.length < 8) {
      setError("Kata sandi minimal 8 karakter.");
      return;
    }

    setSubmitting(true);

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
          return;
        }

        if (data.session) {
          router.push("/onboarding");
          router.refresh();
          return;
        }

        setNotice(
          "Pendaftaran berhasil. Periksa kotak masuk email Anda untuk konfirmasi sebelum masuk."
        );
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
        return;
      }

      router.push("/onboarding");
      router.refresh();
    } catch {
      setError("Koneksi terganggu. Coba lagi beberapa saat.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center px-4 py-10">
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
            Pendaftaran Baru
          </p>
          <h1 className="type-expressive-title text-2xl text-foreground mt-1">
            Buat akun mahasiswa
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">
            Satu akun pribadi untuk logbook magang otomatis tanpa pelacakan
            mentor.
          </p>

          <div className="mt-6 flex flex-col gap-5">
            {error && (
              <div
                role="alert"
                className="rounded-[var(--radius-button)] bg-error-container px-4 py-3 text-sm text-on-error-container"
              >
                {error}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="rounded-[var(--radius-button)] border border-border bg-muted px-4 py-3 text-sm text-foreground"
              >
                {notice}
              </div>
            )}

            <OAuthLoginButtons nextPath="/onboarding" onError={setError} />

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-border" />
              <span className="mx-3 shrink text-xs text-muted-foreground">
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
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama mahasiswa"
                  className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground"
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
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@kampus.ac.id"
                  className="min-h-[44px] rounded-[var(--radius-button)] border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-muted-foreground"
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
                {submitting ? "Mendaftarkan..." : "Daftar & Mulai Onboarding"}
              </button>
            </form>
          </div>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Sudah punya akun?{" "}
            <Link
              href="/login"
              className="font-medium text-foreground underline underline-offset-4"
            >
              Masuk di sini
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
