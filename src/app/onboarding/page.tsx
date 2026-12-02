"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { GitHubIcon, GoogleIcon } from "@/components/provider-icons";

type LinkedAccountSummary = {
  id: string;
  provider: "github" | "google";
  providerUsername: string | null;
  status: "connected" | "needs_relink" | "disconnected";
  scopes: string[];
};

function OnboardingContent() {
  const searchParams = useSearchParams();
  const githubNotice = searchParams.get("github");
  const googleNotice = searchParams.get("google");

  const [accounts, setAccounts] = useState<LinkedAccountSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/linked-accounts", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("Gagal memuat status tautan akun.");
        const data = (await res.json()) as { accounts?: LinkedAccountSummary[] };
        if (!cancelled) {
          setAccounts(data.accounts ?? []);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Gagal memuat status tautan."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const githubAccount = accounts.find((a) => a.provider === "github");
  const githubConnected = githubAccount?.status === "connected";
  const githubNeedsRelink = githubAccount?.status === "needs_relink";

  const googleAccount = accounts.find((a) => a.provider === "google");
  const googleConnected = googleAccount?.status === "connected";
  const googleNeedsRelink = googleAccount?.status === "needs_relink";

  return (
    <section className="mt-8 grid gap-5">
      {githubNotice === "connected" && (
        <div
          role="status"
          className="rounded-[var(--radius-card)] border border-border bg-surface-low px-5 py-4 text-sm text-on-surface"
        >
          Akun GitHub berhasil ditautkan dengan izin metadata-only (
          <code className="bg-surface-container px-1.5 py-0.5 text-xs">
            read:user public_repo
          </code>
          ).
        </div>
      )}

      {githubNotice === "denied" && (
        <div
          role="alert"
          className="rounded-[var(--radius-card)] bg-error-container px-5 py-4 text-sm text-on-error-container"
        >
          Otorisasi GitHub dibatalkan. Anda dapat mencoba menautkan kembali
          kapan saja.
        </div>
      )}

      {googleNotice === "connected" && (
        <div
          role="status"
          className="rounded-[var(--radius-card)] border border-border bg-surface-low px-5 py-4 text-sm text-on-surface"
        >
          Akun Google berhasil ditautkan dengan izin metadata Calendar &amp;
          Drive (tanpa akses Gmail).
        </div>
      )}

      {googleNotice === "denied" && (
        <div
          role="alert"
          className="rounded-[var(--radius-card)] bg-error-container px-5 py-4 text-sm text-on-error-container"
        >
          Otorisasi Google dibatalkan. Anda dapat mencoba menautkan kembali
          kapan saja.
        </div>
      )}

      {googleNotice === "error" && (
        <div
          role="alert"
          className="rounded-[var(--radius-card)] bg-error-container px-5 py-4 text-sm text-on-error-container"
        >
          Penautan Google gagal diproses. Silakan coba menautkan kembali.
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="rounded-[var(--radius-card)] bg-error-container px-5 py-4 text-sm text-on-error-container"
        >
          {loadError}
        </div>
      )}

      <div className="rounded-[var(--radius-card)] border border-border bg-surface-low p-6">
        <p className="text-[11px] uppercase tracking-[0.16em] text-on-surface-variant">
          Langkah 1
        </p>
        <h2 className="font-serif text-xl text-on-surface mt-1">
          Profil Magang
        </h2>
        <p className="text-sm text-on-surface-variant mt-1.5 leading-relaxed">
          Form profil magang dan target jam mingguan akan dilengkapi di Tahap
          1D.
        </p>
      </div>

      <div className="rounded-[var(--radius-card)] border border-border bg-surface-low p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-[0.16em] text-on-surface-variant">
              Langkah 2
            </p>
            <h2 className="font-serif text-xl text-on-surface mt-1 flex items-center gap-2.5">
              <GitHubIcon className="h-5 w-5 shrink-0 text-on-surface" />
              <span>Tautan GitHub</span>
            </h2>
            <p className="text-sm text-on-surface-variant mt-1.5 max-w-lg leading-relaxed">
              Hanya membaca metadata commit, pull request, dan issue pada
              repository publik (tanpa diff kode).
            </p>
            <div className="mt-3 text-xs font-medium">
              {loading ? (
                <span className="text-on-surface-variant">
                  Memeriksa status...
                </span>
              ) : githubConnected ? (
                <span className="inline-flex items-center border border-border bg-surface px-2.5 py-1 text-on-surface">
                  Terhubung: @{githubAccount.providerUsername ?? "github"}
                </span>
              ) : githubNeedsRelink ? (
                <span className="inline-flex items-center bg-error-container px-2.5 py-1 text-on-error-container">
                  Perlu taut ulang
                </span>
              ) : (
                <span className="text-on-surface-variant">Belum ditaut</span>
              )}
            </div>
          </div>

          <a
            href="/api/oauth/github/start?next=/onboarding"
            className="inline-flex shrink-0 items-center justify-center gap-2.5 rounded-none bg-primary px-6 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-primary-foreground hover:opacity-85 transition-opacity"
          >
            <GitHubIcon className="h-4 w-4 shrink-0" />
            <span>
              {githubConnected
                ? "Taut Ulang GitHub"
                : githubNeedsRelink
                  ? "Taut Ulang Sekarang"
                  : "Tautkan GitHub"}
            </span>
          </a>
        </div>
      </div>

      <div className="rounded-[var(--radius-card)] border border-border bg-surface-low p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-[0.16em] text-on-surface-variant">
              Langkah 3
            </p>
            <h2 className="font-serif text-xl text-on-surface mt-1 flex items-center gap-2.5">
              <GoogleIcon className="h-5 w-5 shrink-0 text-on-surface" />
              <span>Tautan Google Calendar &amp; Drive</span>
            </h2>
            <p className="text-sm text-on-surface-variant mt-1.5 max-w-lg leading-relaxed">
              Hanya membaca jadwal Calendar dan metadata file Drive (tanpa isi
              file dan nol akses Gmail).
            </p>
            <div className="mt-3 text-xs font-medium">
              {loading ? (
                <span className="text-on-surface-variant">
                  Memeriksa status...
                </span>
              ) : googleConnected ? (
                <span className="inline-flex items-center border border-border bg-surface px-2.5 py-1 text-on-surface">
                  Terhubung: {googleAccount.providerUsername ?? "google"}
                </span>
              ) : googleNeedsRelink ? (
                <span className="inline-flex items-center bg-error-container px-2.5 py-1 text-on-error-container">
                  Perlu taut ulang
                </span>
              ) : (
                <span className="text-on-surface-variant">Belum ditaut</span>
              )}
            </div>
          </div>

          <a
            href="/api/oauth/google/start?next=/onboarding"
            className="inline-flex shrink-0 items-center justify-center gap-2.5 rounded-none bg-primary px-6 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-primary-foreground hover:opacity-85 transition-opacity"
          >
            <GoogleIcon className="h-4 w-4 shrink-0" />
            <span>
              {googleConnected
                ? "Taut Ulang Google"
                : googleNeedsRelink
                  ? "Taut Ulang Sekarang"
                  : "Tautkan Google"}
            </span>
          </a>
        </div>
      </div>

      <div className="pt-2">
        <Link
          href="/"
          className="inline-flex items-center justify-center rounded-none border border-border bg-surface px-5 min-h-[44px] text-xs uppercase tracking-[0.12em] font-medium text-on-surface hover:bg-surface-low transition-colors"
        >
          Ke Draf Hari Ini
        </Link>
      </div>
    </section>
  );
}

export default function OnboardingPage() {
  return (
    <AppShell>
      <header className="border-b border-border pb-6">
        <p className="text-[11px] uppercase tracking-[0.16em] text-on-surface-variant">
          Pengaturan Awal
        </p>
        <h1 className="type-expressive-title text-3xl sm:text-4xl text-on-surface mt-1">
          Onboarding &amp; <span className="italic">Tautan Akun</span>
        </h1>
        <p className="text-sm text-on-surface-variant mt-2">
          Lengkapi profil magang dan tautkan GitHub serta Google (Calendar dan
          metadata Drive, tanpa Gmail).
        </p>
      </header>

      <Suspense
        fallback={
          <p className="mt-8 text-sm text-on-surface-variant">
            Memuat status tautan...
          </p>
        }
      >
        <OnboardingContent />
      </Suspense>
    </AppShell>
  );
}
