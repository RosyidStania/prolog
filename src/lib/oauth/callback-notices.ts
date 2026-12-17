export type CallbackProvider =
  | "github"
  | "google"
  | "vercel"
  | "supabase"
  | "jira"
  | "zoom";

export type CallbackNoticeStatus = "connected" | "denied" | "error";

export interface OAuthCallbackNotice {
  provider: CallbackProvider;
  status: CallbackNoticeStatus;
  role: "status" | "alert";
  message: string;
}

export interface SearchParamsLike {
  get(name: string): string | null;
}

const PROVIDER_LABELS: Record<CallbackProvider, string> = {
  github: "GitHub",
  google: "Google",
  vercel: "Vercel",
  supabase: "Supabase",
  jira: "Jira Cloud",
  zoom: "Zoom",
};

const CONNECTED_DETAIL: Record<CallbackProvider, string> = {
  github:
    "Akun GitHub berhasil ditautkan (hanya membaca judul commit & PR, tanpa isi kode).",
  google:
    "Akun Google berhasil ditautkan untuk Calendar & Drive (tanpa mengunduh isi dokumen dan nol akses Gmail).",
  vercel:
    "Akun Vercel berhasil ditautkan. Anda dapat memilih project dan pengaturan event di bawah.",
  supabase:
    "Akun Supabase berhasil ditautkan. Anda dapat memilih project di bawah.",
  zoom: "Akun Zoom terhubung. Rapat yang Anda selenggarakan akan dicatat melalui webhook.",
  jira: "Akun Jira Cloud berhasil ditautkan. Anda dapat memilih workspace dan project di bawah.",
};

function parseNoticeStatus(raw: string | null): CallbackNoticeStatus | null {
  if (raw === "connected" || raw === "denied" || raw === "error") {
    return raw;
  }
  return null;
}

/**
 * Resolves onboarding wizard step, settings tab, and accessible feedback banners
 * from OAuth callback query parameters across all supported v2 providers.
 */
export function resolveOAuthCallbackState(searchParams: SearchParamsLike): {
  initialOnboardingStep: 1 | 2 | 3;
  initialSettingsTab: "profile" | "integrations";
  signalKey: string;
  notices: OAuthCallbackNotice[];
} {
  const providers: CallbackProvider[] = [
    "github",
    "google",
    "vercel",
    "supabase",
    "jira",
    "zoom",
  ];
  const rawFlags = new Map<CallbackProvider, string | null>();
  const notices: OAuthCallbackNotice[] = [];

  for (const provider of providers) {
    const raw = searchParams.get(provider);
    rawFlags.set(provider, raw);
    const status = parseNoticeStatus(raw);
    if (!status) continue;

    const label = PROVIDER_LABELS[provider];
    if (status === "connected") {
      notices.push({
        provider,
        status,
        role: "status",
        message: CONNECTED_DETAIL[provider],
      });
    } else if (status === "denied") {
      notices.push({
        provider,
        status,
        role: "alert",
        message: `Otorisasi ${label} dibatalkan. Anda dapat mencoba menautkan kembali kapan saja.`,
      });
    } else {
      notices.push({
        provider,
        status,
        role: "alert",
        message: `Penautan ${label} gagal diproses. Silakan coba menautkan kembali.`,
      });
    }
  }

  const requestedTab = searchParams.get("tab");
  const hasAnyProviderNotice = providers.some((p) =>
    Boolean(rawFlags.get(p))
  );

  let initialOnboardingStep: 1 | 2 | 3 = 1;
  if (
    rawFlags.get("google") ||
    rawFlags.get("vercel") ||
    rawFlags.get("supabase") ||
    rawFlags.get("jira")
  ) {
    initialOnboardingStep = 3;
  } else if (rawFlags.get("github")) {
    initialOnboardingStep = 2;
  }

  const initialSettingsTab: "profile" | "integrations" =
    requestedTab === "integrations" || hasAnyProviderNotice
      ? "integrations"
      : "profile";

  const signalKey = [
    requestedTab ?? "",
    ...providers.map((p) => rawFlags.get(p) ?? ""),
  ].join("|");

  return {
    initialOnboardingStep,
    initialSettingsTab,
    signalKey,
    notices,
  };
}
