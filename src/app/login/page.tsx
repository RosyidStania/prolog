"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PrologLogo } from "@/components/prolog-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { sanitizeRedirectPath } from "@/lib/redirect";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeRedirectPath(searchParams.get("next"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!response.ok) {
        setError(data.error ?? "Gagal masuk. Periksa kembali email dan kata sandi.");
        return;
      }

      router.push(nextPath);
      router.refresh();
    } catch {
      setError("Koneksi terganggu. Coba lagi beberapa saat.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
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
        <label htmlFor="login-email" className="text-sm font-medium text-on-surface">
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
          className="min-h-[44px] rounded-[var(--radius-card)] border border-border bg-surface px-3.5 text-sm text-on-surface placeholder:text-on-surface-variant/70"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="login-password" className="text-sm font-medium text-on-surface">
          Kata sandi
        </label>
        <input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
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
        {submitting ? "Memproses..." : "Masuk ke Prolog"}
      </button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-surface text-on-surface flex flex-col items-center justify-center px-4 py-12">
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
            Akses Mahasiswa
          </p>
          <h1 className="type-expressive-title text-3xl text-on-surface mt-1">
            Masuk <span className="italic">ke akun Anda</span>
          </h1>
          <p className="text-sm text-on-surface-variant mt-2 leading-relaxed">
            Catat aktivitas magang harian dan pantau kepadatan kerja Anda dengan tenang.
          </p>

          <Suspense
            fallback={
              <p className="mt-6 text-sm text-on-surface-variant">Memuat formulir...</p>
            }
          >
            <LoginForm />
          </Suspense>

          <p className="mt-6 text-center text-sm text-on-surface-variant">
            Belum punya akun?{" "}
            <Link
              href="/register"
              className="font-medium text-primary underline underline-offset-4"
            >
              Daftar sekarang
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
