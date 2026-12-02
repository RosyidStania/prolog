"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { PrologLogo } from "@/components/prolog-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseAuthConfigured } from "@/lib/supabase/config";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!email.trim()) {
      setError("Masukkan alamat email mahasiswa Anda.");
      return;
    }

    if (!isSupabaseAuthConfigured()) {
      setError(
        "Reset kata sandi otomatis membutuhkan konfigurasi Supabase Auth di environment server."
      );
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const redirectTo = new URL(
        "/auth/callback?next=/settings/internship",
        window.location.origin
      ).toString();

      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo }
      );

      if (resetError) {
        setError("Gagal mengirim tautan reset kata sandi. Periksa email Anda.");
        return;
      }

      setSent(true);
    } catch {
      setError("Koneksi terganggu. Coba lagi beberapa saat.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between mb-6">
          <Link
            href="/login"
            className="inline-flex items-center gap-2.5 text-foreground"
          >
            <PrologLogo className="h-7 w-auto" />
            <span className="text-base font-semibold tracking-tight">
              Prolog
            </span>
          </Link>
          <ThemeToggle compact />
        </div>

        <section className="rounded-[var(--radius-card)] border border-border bg-card p-6 sm:p-8">
          <p className="text-xs font-medium text-muted-foreground">
            Pemulihan Akun
          </p>
          <h1 className="type-expressive-title text-2xl text-foreground mt-1">
            Reset kata sandi
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5 leading-relaxed">
            Masukkan email mahasiswa yang terdaftar untuk menerima tautan
            pengaturan ulang kata sandi.
          </p>

          {sent ? (
            <div
              role="status"
              className="mt-6 rounded-[var(--radius-button)] border border-border bg-muted px-4 py-3 text-sm text-foreground"
            >
              Jika email terdaftar, tautan reset kata sandi telah dikirim.
              Periksa kotak masuk atau folder spam Anda.
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="mt-6 flex flex-col gap-4"
              noValidate
            >
              {error && (
                <div
                  role="alert"
                  className="rounded-[var(--radius-button)] bg-error-container px-4 py-3 text-sm text-on-error-container"
                >
                  {error}
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="forgot-email"
                  className="text-xs font-medium text-foreground"
                >
                  Email mahasiswa
                </label>
                <input
                  id="forgot-email"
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

              <button
                type="submit"
                disabled={submitting}
                className="mt-1 inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-button)] bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
              >
                {submitting ? "Mengirim..." : "Kirim Tautan Reset"}
              </button>
            </form>
          )}

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Ingat kata sandi Anda?{" "}
            <Link
              href="/login"
              className="font-medium text-foreground underline underline-offset-4"
            >
              Kembali ke halaman masuk
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
