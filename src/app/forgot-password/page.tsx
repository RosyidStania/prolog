"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { AuthFrame } from "@/components/auth-frame";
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
    <AuthFrame
      eyebrow="Pemulihan Akun"
      title="Reset kata sandi"
      subtitle="Masukkan email mahasiswa yang terdaftar untuk menerima tautan pengaturan ulang kata sandi."
      footer={
        <p className="text-center text-sm text-muted-foreground">
          Ingat kata sandi Anda?{" "}
          <Link
            href="/login"
            className="font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
          >
            Kembali ke halaman masuk
          </Link>
        </p>
      }
    >
      {sent ? (
        <div
          role="status"
          className="mt-6 rounded-md border border-border bg-card px-4 py-3 text-sm text-foreground"
        >
          Jika email terdaftar, tautan reset kata sandi telah dikirim. Periksa
          kotak masuk atau folder spam Anda.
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
              className="rounded-md border border-destructive/30 bg-error-container px-4 py-3 text-sm text-on-error-container"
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
              disabled={submitting}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@kampus.ac.id"
              className="min-h-[44px] rounded-md border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            aria-busy={submitting}
            className="mt-1 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 disabled:cursor-not-allowed transition-opacity cursor-pointer"
          >
            {submitting && (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
            )}
            <span>{submitting ? "Mengirim tautan..." : "Kirim Tautan Reset"}</span>
          </button>
        </form>
      )}
    </AuthFrame>
  );
}
