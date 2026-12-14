export type StudioCommandGroup = "NAVIGASI" | "AKSI CEPAT";

export type StudioCommandAction = "sync" | "toggle-theme";

interface StudioCommandBase {
  id: string;
  group: StudioCommandGroup;
  label: string;
  description: string;
  keywords: string[];
  shortcut?: string;
}

export type StudioCommand =
  | (StudioCommandBase & {
      href: string;
      action?: never;
    })
  | (StudioCommandBase & {
      action: StudioCommandAction;
      href?: never;
    });

export const STUDIO_COMMANDS: readonly StudioCommand[] = [
  {
    id: "nav-drafts-today",
    group: "NAVIGASI",
    label: "Draf Hari Ini",
    description: "Tinjau dan terima draf aktivitas hari ini",
    keywords: ["draf", "draft", "hari ini", "today", "aktivitas", "tinjau"],
    href: "/drafts/today",
  },
  {
    id: "nav-drafts-all",
    group: "NAVIGASI",
    label: "Semua Tanggal Draf",
    description: "Lihat seluruh riwayat draf dari semua tanggal",
    keywords: ["semua", "all", "tanggal", "riwayat", "draf", "history"],
    href: "/drafts/today?date=all",
  },
  {
    id: "nav-summary-weekly",
    group: "NAVIGASI",
    label: "Ringkasan",
    description: "Pantau durasi kerja, target jam, dan sinyal ritme kerja",
    keywords: [
      "ringkasan",
      "summary",
      "harian",
      "mingguan",
      "bulanan",
      "tahunan",
      "weekly",
      "wellbeing",
      "grafik",
      "ritme",
    ],
    href: "/summary/weekly",
  },
  {
    id: "nav-reports",
    group: "NAVIGASI",
    label: "Log Aktivitas & Export",
    description: "Kelola catatan diterima dan export Excel (.xlsx)",
    keywords: ["laporan", "reports", "logbook", "log", "export", "excel", "xlsx"],
    href: "/reports",
  },
  {
    id: "nav-settings-profile",
    group: "NAVIGASI",
    label: "Profil Kerja",
    description: "Atur nama organisasi, periode, dan target jam mingguan",
    keywords: ["pengaturan", "settings", "profil", "organisasi", "target"],
    href: "/settings/internship",
  },
  {
    id: "nav-settings-integrations",
    group: "NAVIGASI",
    label: "Integrasi & Repo",
    description: "Kelola tautan GitHub, Google, dan repositori aktif",
    keywords: ["integrasi", "integrations", "github", "google", "repo", "repositori", "tautan"],
    href: "/settings/internship?tab=integrations",
  },
  {
    id: "nav-onboarding",
    group: "NAVIGASI",
    label: "Setup Awal",
    description: "Panduan pengaturan awal profil dan akun tertaut",
    keywords: ["onboarding", "setup", "awal", "mulai", "panduan"],
    href: "/onboarding",
  },
  {
    id: "nav-privacy",
    group: "NAVIGASI",
    label: "Kebijakan Privasi",
    description: "Lihat data yang disimpan dan batasan akses OAuth",
    keywords: ["privasi", "privacy", "keamanan", "oauth", "kebijakan", "data"],
    href: "/privacy",
  },
  {
    id: "action-sync",
    group: "AKSI CEPAT",
    label: "Sync Aktivitas Sekarang",
    description: "Ambil aktivitas terbaru dari GitHub dan Google",
    keywords: ["sync", "sinkron", "refresh", "ambil", "github", "google", "update"],
    action: "sync",
  },
  {
    id: "action-toggle-theme",
    group: "AKSI CEPAT",
    label: "Ganti Tema Light / Dark",
    description: "Ubah tampilan studio antara mode gelap dan terang",
    keywords: ["tema", "theme", "light", "dark", "gelap", "terang", "mode"],
    action: "toggle-theme",
  },
] as const;

/**
 * Filter STUDIO_COMMANDS by whitespace-separated tokens across label,
 * description, route, group, and keywords.
 */
export function filterStudioCommands(query: string): StudioCommand[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return [...STUDIO_COMMANDS];
  }

  const tokens = normalized.split(/\s+/).filter(Boolean);
  return STUDIO_COMMANDS.filter((command) => {
    const haystack = [
      command.label,
      command.description,
      command.group,
      command.href ?? "",
      command.action ?? "",
      ...command.keywords,
    ]
      .join(" ")
      .toLowerCase();

    return tokens.every((token) => haystack.includes(token));
  });
}
