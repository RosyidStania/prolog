import { StudioPageHeader } from "@/components/studio/studio-page-header";
import { StudioPublicHeader } from "@/components/studio/studio-public-header";

const STUDIO_LIVE_TOKENS = [
  {
    name: "Canvas (--background / --foreground)",
    usage: "Latar utama workspace non-landing (.studio-theme)",
    bgClass: "bg-background text-foreground border border-border",
    contrast: "Dark 14.63:1 (#161616/#e7e7e7) · Light 19.90:1 (#ffffff/#09090b)",
  },
  {
    name: "Surface Subtle (--surface-subtle / --foreground)",
    usage: "Panel utama, header strip, dan kartu kontainer",
    bgClass: "bg-surface-subtle text-foreground border border-border",
    contrast: "Dark 14.07:1 (#1a1a1a/#e7e7e7) · Light 19.04:1 (#f9fafb/#09090b)",
  },
  {
    name: "Card (--card / --card-foreground)",
    usage: "Kartu item, kontrol segmen aktif, dan sel metrik",
    bgClass: "bg-card text-card-foreground border border-border",
    contrast: "Dark 13.18:1 (#202020/#e7e7e7) · Light 19.90:1 (#ffffff/#09090b)",
  },
  {
    name: "Primary (--primary / --primary-foreground)",
    usage: "CTA utama, tombol submit, dan aksi ekspor",
    bgClass: "bg-primary text-primary-foreground border border-border",
    contrast: "Dark 18.10:1 (#ffffff/#161616) · Light 16.97:1 (#18181b/#fafafa)",
  },
  {
    name: "UN SDG 3 Signal (--signal-bg / --signal-fg)",
    usage: "Penanda kepadatan kerja amber hangat (bukan merah)",
    bgClass: "bg-signal-bg text-signal-fg border border-signal-border/60",
    contrast: "Dark 11.29:1 (#3b2808/#fde68a) · Light 8.15:1 (#fef3c7/#78350f)",
  },
  {
    name: "Sync Error (--error-container / --on-error-container)",
    usage: "Khusus gagal sync atau status Perlu taut ulang",
    bgClass:
      "bg-error-container text-on-error-container border border-destructive/30",
    contrast: "Dark 11.16:1 (#450a0a/#fecaca) · Light 8.20:1 (#fee2e2/#7f1d1d)",
  },
] as const;

const STUDIO_SURFACE_LADDER = [
  {
    token: "--background",
    role: "Base canvas",
    darkHex: "#161616",
    lightHex: "#ffffff",
  },
  {
    token: "--surface-subtle",
    role: "Panel & container",
    darkHex: "#1a1a1a",
    lightHex: "#f9fafb",
  },
  {
    token: "--card",
    role: "Elevated card",
    darkHex: "#202020",
    lightHex: "#ffffff",
  },
  {
    token: "--surface-active",
    role: "Active control / pill",
    darkHex: "#242424",
    lightHex: "#e5e7eb",
  },
  {
    token: "--border",
    role: "1px hairline border",
    darkHex: "#333333",
    lightHex: "#e4e4e7",
  },
  {
    token: "--text-secondary",
    role: "Mono micro-labels",
    darkHex: "#949494",
    lightHex: "#52525b",
  },
] as const;

const LANDING_PRESERVED_TOKENS = [
  {
    name: "Landing Light: Warm Stone & Ink",
    tokenPair: "--background (#fafaf8) / --foreground (#18181b)",
    contrast: "16.95:1",
    swatchBg: "#fafaf8",
    swatchFg: "#18181b",
  },
  {
    name: "Landing Light: Deep Pine Sage",
    tokenPair: "--primary (#164e3b) / --primary-foreground (#fafaf8)",
    contrast: "9.19:1",
    swatchBg: "#164e3b",
    swatchFg: "#fafaf8",
  },
  {
    name: "Landing Dark: Obsidian Pine & Cream",
    tokenPair: "--background (#0b0d0c) / --foreground (#f4f4f1)",
    contrast: "17.69:1",
    swatchBg: "#0b0d0c",
    swatchFg: "#f4f4f1",
  },
  {
    name: "Landing Dark: Soft Sage Accent",
    tokenPair: "--primary (#86efac) / --primary-foreground (#052e16)",
    contrast: "10.62:1",
    swatchBg: "#86efac",
    swatchFg: "#052e16",
  },
] as const;

export default function DevTokensPage() {
  return (
    <div className="studio-theme min-h-screen bg-background text-foreground flex flex-col">
      <StudioPublicHeader
        maxWidthClass="max-w-5xl"
        backHref="/drafts/today"
        backLabel="Ke Draf Hari Ini"
      />

      <main className="flex-1 mx-auto w-full max-w-5xl px-4 sm:px-8 py-8 sm:py-10 space-y-10">
        <StudioPageHeader
          title="Design System Tokens"
          subtitle="Referensi token .studio-theme dan landing page."
          className="border-b border-border pb-6"
        />

        <section className="space-y-4" aria-labelledby="studio-roles-heading">
          <div>
            <h2
              id="studio-roles-heading"
              className="text-base font-semibold tracking-tight text-foreground"
            >
              1. Token Semantik .studio-theme &amp; Rasio Kontras Terverifikasi
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              Menggunakan stepping monokrom presisi tinggi; setiap pasangan
              foreground/background diuji minimal 4.5:1 (WCAG 2.2 AA).
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {STUDIO_LIVE_TOKENS.map((token) => (
              <div
                key={token.name}
                className={`rounded-xl p-4 ${token.bgClass}`}
              >
                <p className="font-semibold text-sm">{token.name}</p>
                <p className="text-xs opacity-90 mt-1">{token.usage}</p>
                <p className="font-mono text-[11px] tabular-nums mt-2.5">
                  {token.contrast}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-4" aria-labelledby="surface-ladder-heading">
          <div>
            <h2
              id="surface-ladder-heading"
              className="text-base font-semibold tracking-tight text-foreground"
            >
              2. Geiger Studio Surface Ladder (Dark Default &amp; Light Parity)
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              Urutan tonal permukaan dari canvas dasar hingga kontrol aktif.
            </p>
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-surface-subtle">
            <div
              className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              tabIndex={0}
              role="region"
              aria-label="Tabel token permukaan Geiger Studio"
            >
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-card text-[11px] font-medium uppercase tracking-wider text-text-secondary">
                  <tr>
                    <th className="px-4 py-3">Token</th>
                    <th className="px-4 py-3">Peran</th>
                    <th className="px-4 py-3">Dark (.studio-theme)</th>
                    <th className="px-4 py-3">Light (data-theme=light)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {STUDIO_SURFACE_LADDER.map((row) => (
                    <tr key={row.token} className="hover:bg-card/60">
                      <td className="px-4 py-3 font-mono font-medium text-foreground">
                        {row.token}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {row.role}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-foreground">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="h-3.5 w-3.5 rounded-sm border border-border-strong shrink-0"
                            style={{ backgroundColor: row.darkHex }}
                            aria-hidden="true"
                          />
                          {row.darkHex}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-foreground">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="h-3.5 w-3.5 rounded-sm border border-border-strong shrink-0"
                            style={{ backgroundColor: row.lightHex }}
                            aria-hidden="true"
                          />
                          {row.lightHex}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="space-y-4" aria-labelledby="landing-tokens-heading">
          <div>
            <h2
              id="landing-tokens-heading"
              className="text-base font-semibold tracking-tight text-foreground"
            >
              3. Token Landing Page Dipertahankan (:root Warm Stone / Pine Sage)
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              Rute publik beranda (/) tetap mempertahankan palet Warm Stone dan
              Deep Pine Sage beserta font Inter.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {LANDING_PRESERVED_TOKENS.map((item) => (
              <div
                key={item.name}
                className="rounded-xl border border-border bg-surface-subtle p-4 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">
                    {item.name}
                  </p>
                  <p className="font-mono text-[11px] text-text-secondary mt-1 break-all">
                    {item.tokenPair}
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground tabular-nums mt-1">
                    Verified contrast: {item.contrast}
                  </p>
                </div>
                <div
                  className="flex h-11 w-16 shrink-0 items-center justify-center rounded-md border border-border font-mono text-xs font-semibold"
                  style={{
                    backgroundColor: item.swatchBg,
                    color: item.swatchFg,
                  }}
                >
                  Aa
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-4" aria-labelledby="radius-scale-heading">
          <div>
            <h2
              id="radius-scale-heading"
              className="text-base font-semibold tracking-tight text-foreground"
            >
              4. Geometri, Badge Semantik &amp; Tipografi Tabular
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-surface-subtle p-4">
              <p className="text-sm font-semibold text-foreground">
                Panel (12px / xl)
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Kontainer strip metrik, tabel laporan, dan kartu form studio.
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-sm font-semibold text-foreground">
                Sub-card (8px / lg)
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Daftar akun tertaut, allowlist repo, dan panel rute sumber.
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface-subtle p-4 flex flex-col justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">
                Touch Target (&gt;= 44px)
              </p>
              <span className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground">
                Sync sekarang
              </span>
            </div>
            <div className="rounded-xl border border-border bg-surface-subtle p-4 flex flex-col justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">
                Semantic Pills &amp; Mono
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center rounded border border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--badge-emerald-fg)]">
                  Terhubung
                </span>
                <span className="inline-flex items-center rounded border border-[var(--badge-sky-border)] bg-[var(--badge-sky-bg)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--badge-sky-fg)]">
                  Auto
                </span>
                <span className="inline-flex items-center rounded border border-[var(--badge-violet-border)] bg-[var(--badge-violet-bg)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--badge-violet-fg)]">
                  Deployment
                </span>
                <span className="inline-flex items-center rounded border border-[var(--badge-amber-border)] bg-[var(--badge-amber-bg)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--badge-amber-fg)]">
                  Perencanaan
                </span>
                <span className="inline-flex items-center rounded border border-signal-border/50 bg-signal-bg px-2 py-0.5 font-mono text-[11px] font-medium text-signal-fg">
                  Lewat 22:00
                </span>
                <span className="font-mono text-[11px] tabular-nums text-text-secondary">
                  09:00-10:15 · 75m
                </span>
              </div>
            </div>
          </div>
        </section>
        <section className="space-y-4" aria-labelledby="platform-badges">
          <h2 id="platform-badges" className="text-lg font-semibold">Kategori dan sumber aktivitas</h2>
          <dl className="divide-y divide-border rounded-xl border border-border bg-card text-card-foreground">
            {Object.entries({
              Coding: ["GitHub"],
              Rapat: ["Google Meet", "Zoom", "Calendar"],
              Dokumen: ["Google Docs", "Google Sheets", "Google Drive"],
              Deployment: ["Vercel", "Supabase", "GitHub Deploy"],
              Perencanaan: ["Jira"],
              Manual: ["Manual"],
            }).map(([category, sources]) => (
              <div key={category} className="flex flex-wrap items-center gap-3 p-4">
                <dt className="w-32 text-sm font-medium">{category}</dt>
                <dd className="flex flex-wrap gap-2">
                  {sources.map(source => (
                    <span key={source} className="rounded border border-border bg-surface-subtle px-2 py-1 text-xs text-foreground">
                      {source}
                    </span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </main>
    </div>
  );
}
