"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PrologLogo } from "@/components/prolog-logo";
import { ThemeToggle } from "@/components/theme-toggle";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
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
    <main className="min-h-screen bg-surface text-on-surface flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between mb-8">
          <div className="inline-flex items-center gap-3 text-on-surface">
            <PrologLogo className="h-8 w-auto" />
            <span className="font-serif text-xl tracking-[0.16em] uppercase">
              Prolog
            </span>
          </div>
          <ThemeToggle compact />
        </div>

        <section className="rounded-[var(--radius-card)] border border-border bg-surface-low p-7 sm:p-9">
          <p className="text-[11px] uppercase tracking-[0.16em] text-on-surface-variant">
            Pendaftaran Baru
          </p>
          <h1 className="type-expressive-title text-3xl text-on-surface mt-1">
            Buat <span className="italic">akun mahasiswa</span>
          </h1>
          <p className="text-sm text-on-surface-variant mt-2 leading-relaxed">
            Satu akun pribadi untuk logbook magang otomatis tanpa pelacakan mentor.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-4" noValidate>
            {error && (
              <div
                role="alert"
                className="rounded-[var(--radius-card)] bg-error-container px-4 py-3 text-sm text-on-error-container"
              >
                {error}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="register-name" className="text-sm font-medium text-on-surface">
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
                className="min-h-[44px] rounded-[var(--radius-card)] border border-border bg-surface px-3.5 text-sm text-on-surface placeholder:text-on-surface-variant/70"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="register-email" className="text-sm font-medium text-on-surface">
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
                className="min-h-[44px] rounded-[var(--radius-card)] border border-border bg-surface px-3.5 text-sm text-on-surface placeholder:text-on-surface-variant/70"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="register-password" className="text-sm font-medium text-on-surface">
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
                className="min-h-[44px] rounded-[var(--radius-card)] border border-border bg-surface px-3.5 text-sm text-on-surface placeholder:text-on-surface-variant/70"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex min-h-[44px] items-center justify-center rounded-none bg-primary px-6 text-xs uppercase tracking-[0.12em] font-medium text-primary-foreground hover:opacity-85 disabled:opacity-60 transition-opacity cursor-pointer"
            >
              {submitting ? "Mendaftarkan..." : "Daftar & Mulai Onboarding"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-on-surface-variant">
            Sudah punya akun?{" "}
            <Link
              href="/login"
              className="font-medium text-primary underline underline-offset-4"
            >
              Masuk di sini
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
