"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Calendar,
  ChevronRight,
  FileText,
  Folder,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { GoogleSourceConfig } from "@/db/schema";

interface GooglePickerDoc {
  id?: string;
  name?: string;
}

interface GooglePickerCallbackData {
  action?: string;
  docs?: GooglePickerDoc[];
}

interface GooglePickerBuilderInstance {
  enableFeature(feature: string): GooglePickerBuilderInstance;
  setOAuthToken(token: string): GooglePickerBuilderInstance;
  setDeveloperKey(key: string): GooglePickerBuilderInstance;
  setAppId(appId: string): GooglePickerBuilderInstance;
  addView(view: unknown): GooglePickerBuilderInstance;
  setCallback(
    cb: (data: GooglePickerCallbackData) => void
  ): GooglePickerBuilderInstance;
  build(): { setVisible(visible: boolean): void };
}

interface GoogleWindowGlobals {
  gapi?: {
    load(
      api: string,
      opts: { callback: () => void; onerror?: () => void }
    ): void;
  };
  google?: {
    picker?: {
      Action: { PICKED: string; CANCEL: string };
      Feature: { MULTISELECT_ENABLED: string };
      ViewId: { DOCUMENTS: string; SPREADSHEETS: string };
      DocsView: new (viewId?: string) => unknown;
      PickerBuilder: new () => GooglePickerBuilderInstance;
    };
  };
}

let googlePickerLoadPromise: Promise<NonNullable<NonNullable<GoogleWindowGlobals["google"]>["picker"]>> | null =
  null;

function resolvePublicPickerAppId(serverAppId: string | null | undefined): string | null {
  if (serverAppId && /^\d+$/.test(serverAppId.trim())) {
    return serverAppId.trim();
  }
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? "";
  const match = clientId.match(/^(\d+)-/);
  return match ? match[1] : null;
}

function loadGooglePickerApi(): Promise<
  NonNullable<NonNullable<GoogleWindowGlobals["google"]>["picker"]>
> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Google Picker hanya tersedia di browser."));
  }

  const win = window as unknown as GoogleWindowGlobals;
  if (win.google?.picker) {
    return Promise.resolve(win.google.picker);
  }
  if (googlePickerLoadPromise) {
    return googlePickerLoadPromise;
  }

  googlePickerLoadPromise = new Promise((resolve, reject) => {
    const loadPickerModule = () => {
      const gapi = (window as unknown as GoogleWindowGlobals).gapi;
      if (!gapi) {
        googlePickerLoadPromise = null;
        reject(new Error("Library Google API (gapi) gagal dimuat."));
        return;
      }
      gapi.load("picker", {
        callback: () => {
          const picker = (window as unknown as GoogleWindowGlobals).google?.picker;
          if (!picker) {
            googlePickerLoadPromise = null;
            reject(new Error("Modul Google Picker tidak tersedia."));
            return;
          }
          resolve(picker);
        },
        onerror: () => {
          googlePickerLoadPromise = null;
          reject(new Error("Gagal memuat modul Google Picker."));
        },
      });
    };

    if (win.gapi) {
      loadPickerModule();
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://apis.google.com/js/api.js"]'
    );
    if (existingScript) {
      existingScript.addEventListener("load", loadPickerModule, { once: true });
      existingScript.addEventListener(
        "error",
        () => {
          googlePickerLoadPromise = null;
          reject(new Error("Gagal mengunduh script Google API."));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = "https://apis.google.com/js/api.js";
    script.async = true;
    script.defer = true;
    script.onload = loadPickerModule;
    script.onerror = () => {
      googlePickerLoadPromise = null;
      reject(new Error("Gagal mengunduh script Google API."));
    };
    document.head.appendChild(script);
  });

  return googlePickerLoadPromise;
}

export interface GoogleCalendarChoice {
  id: string;
  summary: string;
  primary: boolean;
  accessRole: string;
}

export interface GoogleFolderChoice {
  id: string;
  name: string;
}

export interface GoogleSourceRoutingPanelProps {
  accountId: string;
  accountLabel: string;
  sourceConfig: GoogleSourceConfig | null | undefined;
  onSaved: (nextConfig: GoogleSourceConfig) => void;
  compact?: boolean;
}

function parseCsvIds(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

function normalizeConfig(
  config: GoogleSourceConfig | null | undefined
): GoogleSourceConfig {
  return {
    calendar_enabled: config?.calendar_enabled ?? true,
    selected_calendar_ids:
      config?.selected_calendar_ids && config.selected_calendar_ids.length > 0
        ? config.selected_calendar_ids
        : ["primary"],
    drive_enabled: config?.drive_enabled ?? false,
    selected_drive_folder_ids: config?.selected_drive_folder_ids ?? [],
    selected_drive_file_ids: config?.selected_drive_file_ids ?? [],
  };
}

interface GoogleSourcesApiPayload {
  folderAccess?: boolean;
  calendars?: GoogleCalendarChoice[];
  folders?: GoogleFolderChoice[];
  calendarError?: string | null;
  folderError?: string | null;
  error?: string;
}

async function fetchGoogleSourcesPayload(accountId: string): Promise<{
  ok: boolean;
  data: GoogleSourcesApiPayload;
}> {
  const res = await fetch(
    `/api/google/sources?accountId=${encodeURIComponent(accountId)}`,
    { cache: "no-store" }
  );
  const data = (await res.json().catch(() => ({}))) as GoogleSourcesApiPayload;
  return { ok: res.ok, data };
}

/**
 * Per-account Google Calendar and Google Drive source routing selector
 * with live source discovery and manual ID fallback.
 */
export function GoogleSourceRoutingPanel({
  accountId,
  accountLabel,
  sourceConfig,
  onSaved,
  compact = false,
}: GoogleSourceRoutingPanelProps) {
  const initial = useMemo(() => normalizeConfig(sourceConfig), [sourceConfig]);

  const [calendarEnabled, setCalendarEnabled] = useState(
    initial.calendar_enabled
  );
  const [selectedCalendarIds, setSelectedCalendarIds] = useState<string[]>(
    initial.selected_calendar_ids
  );
  const [calendarIdsInput, setCalendarIdsInput] = useState(
    initial.selected_calendar_ids.join(", ")
  );
  const [driveEnabled, setDriveEnabled] = useState(initial.drive_enabled);
  const [selectedFolderIds, setSelectedFolderIds] = useState<string[]>(
    initial.selected_drive_folder_ids
  );
  const [folderIdsInput, setFolderIdsInput] = useState(
    initial.selected_drive_folder_ids.join(", ")
  );
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>(
    initial.selected_drive_file_ids ?? []
  );
  const [pickedFileLabels, setPickedFileLabels] = useState<Record<string, string>>({});
  const [openingPicker, setOpeningPicker] = useState(false);

  const [prevConfig, setPrevConfig] = useState(sourceConfig);
  if (prevConfig !== sourceConfig) {
    setPrevConfig(sourceConfig);
    const next = normalizeConfig(sourceConfig);
    setCalendarEnabled(next.calendar_enabled);
    setSelectedCalendarIds(next.selected_calendar_ids);
    setCalendarIdsInput(next.selected_calendar_ids.join(", "));
    setDriveEnabled(next.drive_enabled);
    setSelectedFolderIds(next.selected_drive_folder_ids);
    setFolderIdsInput(next.selected_drive_folder_ids.join(", "));
    setSelectedFileIds(next.selected_drive_file_ids ?? []);
  }

  const [calendars, setCalendars] = useState<GoogleCalendarChoice[]>([]);
  const pickerEnabled = !!process.env.NEXT_PUBLIC_GOOGLE_API_KEY?.trim();
  const [folderAccess, setFolderAccess] = useState(false);
  const [folders, setFolders] = useState<GoogleFolderChoice[]>([]);
  const [loadingSources, setLoadingSources] = useState(false);
  const [sourcesLoaded, setSourcesLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [folderQuery, setFolderQuery] = useState("");
  const [saving, setSaving] = useState(false);

  const applySourcesResult = useCallback(
    (ok: boolean, data: GoogleSourcesApiPayload) => {
      if (!ok) {
        setLoadError(data.error ?? "Gagal memuat daftar kalender dan folder.");
        return;
      }
      setFolderAccess(data.folderAccess === true);
      setCalendars(data.calendars ?? []);
      setFolders(data.folders ?? []);
      setCalendarError(data.calendarError ?? null);
      setFolderError(data.folderError ?? null);
      setSourcesLoaded(true);
    },
    []
  );

  const loadSources = useCallback(async () => {
    setLoadingSources(true);
    setLoadError(null);
    try {
      const { ok, data } = await fetchGoogleSourcesPayload(accountId);
      applySourcesResult(ok, data);
    } catch {
      setLoadError("Tidak dapat terhubung ke server.");
    } finally {
      setLoadingSources(false);
    }
  }, [accountId, applySourcesResult]);

  useEffect(() => {
    if (!calendarEnabled && !driveEnabled) return undefined;
    if (sourcesLoaded) return undefined;

    let cancelled = false;

    async function loadInitialSources() {
      await Promise.resolve();
      if (cancelled) return;
      setLoadingSources(true);
      setLoadError(null);
      try {
        const { ok, data } = await fetchGoogleSourcesPayload(accountId);
        if (!cancelled) {
          applySourcesResult(ok, data);
        }
      } catch {
        if (!cancelled) {
          setLoadError("Tidak dapat terhubung ke server.");
        }
      } finally {
        if (!cancelled) {
          setLoadingSources(false);
        }
      }
    }

    void loadInitialSources();
    return () => {
      cancelled = true;
    };
  }, [accountId, applySourcesResult, calendarEnabled, driveEnabled, sourcesLoaded]);

  function updateSelectedCalendarIds(next: string[]) {
    setSelectedCalendarIds(next);
    setCalendarIdsInput(next.join(", "));
  }

  function updateSelectedFolderIds(next: string[]) {
    setSelectedFolderIds(next);
    setFolderIdsInput(next.join(", "));
  }

  function commitCalendarIdsInput(): string[] {
    const parsed = parseCsvIds(calendarIdsInput);
    const next = parsed.length > 0 ? parsed : ["primary"];
    updateSelectedCalendarIds(next);
    return next;
  }

  function commitFolderIdsInput(): string[] {
    const next = parseCsvIds(folderIdsInput);
    updateSelectedFolderIds(next);
    return next;
  }

  function isCalendarChecked(cal: GoogleCalendarChoice): boolean {
    return (
      selectedCalendarIds.includes(cal.id) ||
      (cal.primary && selectedCalendarIds.includes("primary"))
    );
  }

  function toggleCalendar(cal: GoogleCalendarChoice) {
    const currentlyChecked =
      selectedCalendarIds.includes(cal.id) ||
      (cal.primary && selectedCalendarIds.includes("primary"));
    if (currentlyChecked) {
      const next = selectedCalendarIds.filter(
        (id) => id !== cal.id && !(cal.primary && id === "primary")
      );
      updateSelectedCalendarIds(next.length > 0 ? next : ["primary"]);
      return;
    }
    const cleaned = cal.primary
      ? selectedCalendarIds.filter((id) => id !== "primary")
      : [...selectedCalendarIds];
    updateSelectedCalendarIds(Array.from(new Set([...cleaned, cal.id])));
  }

  function toggleFolder(folderId: string) {
    const next = selectedFolderIds.includes(folderId)
      ? selectedFolderIds.filter((id) => id !== folderId)
      : [...selectedFolderIds, folderId];
    updateSelectedFolderIds(next);
  }

  const filteredFolders = useMemo(() => {
    const q = folderQuery.trim().toLowerCase();
    if (!q) return folders;
    return folders.filter((f) => f.name.toLowerCase().includes(q));
  }, [folders, folderQuery]);

  const knownCalendarIds = useMemo(() => {
    const set = new Set<string>();
    for (const cal of calendars) {
      set.add(cal.id);
      if (cal.primary) set.add("primary");
    }
    return set;
  }, [calendars]);

  const extraCalendarIds = useMemo(
    () =>
      selectedCalendarIds.filter(
        (id) => id !== "primary" && !knownCalendarIds.has(id)
      ),
    [selectedCalendarIds, knownCalendarIds]
  );

  const knownFolderIds = useMemo(
    () => new Set(folders.map((f) => f.id)),
    [folders]
  );

  const extraFolderIds = useMemo(
    () => selectedFolderIds.filter((id) => !knownFolderIds.has(id)),
    [selectedFolderIds, knownFolderIds]
  );

  async function saveGoogleConfig(opts?: {
    selectedDriveFileIds?: string[];
    successMessage?: string;
  }) {
    setSaving(true);
    try {
      const normalizedCalendars = commitCalendarIdsInput();
      const normalizedFolders = commitFolderIdsInput();
      const nextFileIds = opts?.selectedDriveFileIds ?? selectedFileIds;
      if (driveEnabled && !nextFileIds.length && !folderAccess) {
        toast.error("Pilih berkas Drive atau nonaktifkan Drive untuk menyimpan kalender.");
        return;
      }
      const res = await fetch("/api/linked-accounts", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: "google",
          accountId,
          sourceConfig: {
            calendar_enabled: calendarEnabled,
            selected_calendar_ids: normalizedCalendars,
            drive_enabled: driveEnabled,
            selected_drive_folder_ids: normalizedFolders,
            selected_drive_file_ids: nextFileIds,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        account?: { sourceConfig?: GoogleSourceConfig | null };
        error?: string;
      };
      if (!res.ok || !data.account) {
        toast.error(data.error ?? "Gagal menyimpan pengaturan sumber Google.");
        return;
      }

      const savedConfig = normalizeConfig(data.account.sourceConfig);
      onSaved(savedConfig);
      toast.success(
        opts?.successMessage ??
          `Pengaturan Calendar & Drive untuk ${accountLabel} tersimpan.`
      );
    } catch {
      toast.error("Tidak dapat terhubung ke server.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSave() {
    await saveGoogleConfig();
  }

  async function handleOpenGooglePicker() {
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_API_KEY?.trim() ?? "";
    if (!apiKey) {
      toast.error(
        "Google Picker API key (NEXT_PUBLIC_GOOGLE_API_KEY) belum dikonfigurasi."
      );
      return;
    }

    setOpeningPicker(true);
    try {
      const [picker, tokenRes] = await Promise.all([
        loadGooglePickerApi(),
        fetch(`/api/google/picker-token?accountId=${encodeURIComponent(accountId)}`, {
          cache: "no-store",
        }),
      ]);

      const tokenPayload = (await tokenRes.json().catch(() => ({}))) as {
        accessToken?: string;
        appId?: string | null;
        error?: string;
      };
      if (!tokenRes.ok || !tokenPayload.accessToken) {
        toast.error(
          tokenPayload.error ??
            "Gagal menyiapkan sesi Google Picker. Periksa status tautan akun Google."
        );
        return;
      }

      const docsView = new picker.DocsView(picker.ViewId.DOCUMENTS);
      const sheetsView = new picker.DocsView(picker.ViewId.SPREADSHEETS);
      const builder = new picker.PickerBuilder()
        .enableFeature(picker.Feature.MULTISELECT_ENABLED)
        .setOAuthToken(tokenPayload.accessToken)
        .setDeveloperKey(apiKey)
        .addView(docsView)
        .addView(sheetsView)
        .setCallback((data) => {
          if (data.action !== picker.Action.PICKED) {
            return;
          }
          const picked = (data.docs ?? []).filter(
            (doc): doc is { id: string; name?: string } =>
              typeof doc.id === "string" && doc.id.trim().length > 0
          );
          if (picked.length === 0) {
            return;
          }
          const mergedIds = Array.from(
            new Set([...selectedFileIds, ...picked.map((doc) => doc.id.trim())])
          );
          if (mergedIds.length > 100) {
            toast.error("Pilih maksimal 100 berkas per akun.");
            return;
          }
          setPickedFileLabels((prev) => {
            const next = { ...prev };
            for (const doc of picked) {
              if (doc.name?.trim()) {
                next[doc.id.trim()] = doc.name.trim();
              }
            }
            return next;
          });
          setSelectedFileIds(mergedIds);
          void saveGoogleConfig({
            selectedDriveFileIds: mergedIds,
            successMessage: `${picked.length} berkas Google Drive dipilih dan disimpan.`,
          });
        });

      const resolvedAppId = resolvePublicPickerAppId(tokenPayload.appId);
      if (resolvedAppId) {
        builder.setAppId(resolvedAppId);
      }
      builder.build().setVisible(true);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal membuka Google Picker."
      );
    } finally {
      setOpeningPicker(false);
    }
  }

  return (
    <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
      {/* Calendar Picker */}
      <div className="space-y-3 rounded-lg border border-border bg-card p-4">
        <label className="flex min-h-[44px] items-start gap-3 rounded-md p-1.5 -m-1.5 cursor-pointer transition-colors hover:bg-surface-hover">
          <input
            type="checkbox"
            checked={calendarEnabled}
            onChange={(e) => setCalendarEnabled(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Calendar className="h-3.5 w-3.5 text-text-secondary" aria-hidden="true" />
              <span>Google Calendar (Jadwal Rapat)</span>
            </span>
            <span className="block text-xs text-muted-foreground mt-0.5 leading-relaxed">
              Durasi Google Meet dan Zoom mengikuti jadwal kalender. Prolog
              memeriksa tautan rapat tanpa menyimpan deskripsi atau lokasi.
            </span>
          </div>
        </label>

        {calendarEnabled && (
          <div className="space-y-2.5 border-t border-border pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-text-secondary">
                Pilih kalender yang dicatat
              </span>
              <button
                type="button"
                onClick={() => void loadSources()}
                disabled={loadingSources}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
              >
                {loadingSources ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Muat ulang</span>
              </button>
            </div>

            {loadingSources && !sourcesLoaded ? (
              <p className="text-xs text-muted-foreground">
                Memuat daftar kalender...
              </p>
            ) : calendarError ? (
              <p
                role="alert"
                className="rounded-md border border-border bg-error-container px-3 py-2 text-xs text-on-error-container"
              >
                {calendarError}
              </p>
            ) : calendars.length > 0 ? (
              <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-md border border-border bg-background">
                {calendars.map((cal) => (
                  <li key={cal.id}>
                    <label className="flex min-h-[44px] items-center gap-2.5 px-3 py-2 text-xs transition-colors hover:bg-surface-hover cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isCalendarChecked(cal)}
                        onChange={() => toggleCalendar(cal)}
                        className="h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <span className="min-w-0 flex-1 truncate text-foreground">
                        {cal.summary}
                      </span>
                      {cal.primary && (
                        <span className="inline-flex shrink-0 items-center rounded border border-[var(--badge-sky-border)] bg-[var(--badge-sky-bg)] px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none text-[var(--badge-sky-fg)]">
                          Utama
                        </span>
                      )}
                    </label>
                  </li>
                ))}
                {extraCalendarIds.map((id) => (
                  <li key={id}>
                    <label className="flex min-h-[44px] items-center gap-2.5 px-3 py-2 text-xs transition-colors hover:bg-surface-hover cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedCalendarIds.includes(id)}
                        onChange={() => {
                          const next = selectedCalendarIds.filter(
                            (item) => item !== id
                          );
                          updateSelectedCalendarIds(
                            next.length > 0 ? next : ["primary"]
                          );
                        }}
                        className="h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">
                        {id}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">
                Bawaan: kalender utama (primary).
              </p>
            )}

            {!compact && (
              <details className="group pt-1">
                <summary className="inline-flex min-h-[44px] items-center gap-1 rounded-md px-1 text-xs font-medium text-text-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer">
                  <ChevronRight
                    className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-90"
                    aria-hidden="true"
                  />
                  <span>Atau masukkan ID kalender manual</span>
                </summary>
                <input
                  id={`gcal-ids-${accountId}`}
                  type="text"
                  aria-label="ID Kalender manual"
                  value={calendarIdsInput}
                  onChange={(e) => setCalendarIdsInput(e.target.value)}
                  onBlur={() => {
                    commitCalendarIdsInput();
                  }}
                  placeholder="primary"
                  className="mt-1.5 min-h-[44px] w-full rounded-md border border-border bg-background px-3.5 font-mono text-xs text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </details>
            )}
          </div>
        )}
      </div>

      {/* Drive Folder Picker */}
      <div className="space-y-3 rounded-lg border border-border bg-card p-4">
        <label className="flex min-h-[44px] items-start gap-3 rounded-md p-1.5 -m-1.5 cursor-pointer transition-colors hover:bg-surface-hover">
          <input
            type="checkbox"
            checked={driveEnabled}
            onChange={(e) => setDriveEnabled(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Folder className="h-3.5 w-3.5 text-text-secondary" aria-hidden="true" />
              <span>Google Drive (Dokumen Kerja)</span>
            </span>
            <span className="block text-xs text-muted-foreground mt-0.5 leading-relaxed">
              Hanya mencatat nama file &amp; waktu perubahan (tanpa mengunduh
              isi dokumen).
            </span>
          </div>
        </label>

        {driveEnabled && (
          <div className="space-y-3 border-t border-border pt-3">
            {!pickerEnabled && !folderAccess && (
              <div className="space-y-2 text-xs text-muted-foreground">
                <p>Google Picker belum dikonfigurasi. Kalender tetap dapat digunakan.</p>
                {process.env.NODE_ENV === "development" && (
                  <>
                    <p>Untuk uji lokal, Google dapat memberi Prolog izin membaca metadata semua berkas Drive. Pilih akun yang sama, lalu atur folder setelah kembali.</p>
                    <a className="inline-flex min-h-11 items-center underline"
                      href={`/api/oauth/google/connect?scope=drive-metadata&next=${compact ? "/onboarding" : "/settings/internship?tab=integrations"}`}>
                      Taut ulang dengan izin metadata Drive
                    </a>
                  </>
                )}
              </div>
            )}
            {(pickerEnabled || selectedFileIds.length > 0) && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-text-secondary">
                    File Google Docs / Sheets terpilih
                  </span>
                  <button
                    type="button"
                    disabled={!pickerEnabled || openingPicker || saving}
                    onClick={() => void handleOpenGooglePicker()}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
                  >
                    {openingPicker ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {openingPicker
                        ? "Membuka Picker..."
                        : "Pilih Dokumen via Google Picker"}
                    </span>
                  </button>
                </div>

                {selectedFileIds.length > 0 ? (
                  <div className="space-y-2">
                    <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-md border border-border bg-background">
                      {selectedFileIds.map((fileId) => (
                        <li
                          key={fileId}
                          className="flex min-h-[44px] items-center justify-between gap-2 px-3 py-1.5 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            {pickedFileLabels[fileId] ? (
                              <p className="truncate font-medium text-foreground">
                                {pickedFileLabels[fileId]}
                              </p>
                            ) : null}
                            <p className="truncate font-mono text-[11px] text-muted-foreground">
                              {fileId}
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`Hapus file ${pickedFileLabels[fileId] ?? fileId}`}
                            onClick={() =>
                              setSelectedFileIds((prev) =>
                                prev.filter((id) => id !== fileId)
                              )
                            }
                            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-hover hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground">
                        Hanya {selectedFileIds.length} dokumen terpilih yang dipantau revisinya (scope{" "}
                        <span className="font-mono">drive.file</span>).
                      </p>
                      <button
                        type="button"
                        onClick={() => setSelectedFileIds([])}
                        className="inline-flex min-h-[44px] shrink-0 items-center rounded-md px-2 text-xs font-medium text-text-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        Kosongkan
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Gunakan tombol Google Picker di atas untuk memilih Google Docs
                    atau Google Sheets agar Prolog mendapat izin akses metadata
                    per-berkas secara aman.
                  </p>
                )}
              </div>
            )}
            {folderAccess && selectedFileIds.length === 0 && (
              <details
                open={folders.length > 0 || selectedFolderIds.length > 0}
                className="group border-t border-border pt-2.5"
              >
                <summary className="inline-flex min-h-[44px] items-center gap-1 rounded-md px-1 text-xs font-medium text-text-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer">
                  <ChevronRight
                    className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-90"
                    aria-hidden="true"
                  />
                  <span>
                    Folder Drive ({selectedFolderIds.length} dipilih)
                  </span>
                </summary>
                <div className="mt-2 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-text-secondary">
                      Filter folder Drive
                    </span>
                    {selectedFolderIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => updateSelectedFolderIds([])}
                        className="inline-flex min-h-[44px] items-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        Hapus filter
                      </button>
                    )}
                  </div>

                  <p className="text-xs text-muted-foreground">
                    Tanpa filter, semua folder dipantau. Sinkronisasi pertama
                    menetapkan waktu awal. Perubahan berikutnya masuk ke draf.
                  </p>
                  {folders.length > 5 && (
                    <input
                      type="search"
                      value={folderQuery}
                      onChange={(e) => setFolderQuery(e.target.value)}
                      placeholder="Cari folder Drive..."
                      aria-label="Cari folder Google Drive"
                      className="min-h-[44px] w-full rounded-md border border-border bg-background px-3.5 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  )}

                  {loadingSources && !sourcesLoaded ? (
                    <p className="text-xs text-muted-foreground">
                      Memuat daftar folder Drive...
                    </p>
                  ) : folderError ? (
                    <p
                      role="alert"
                      className="rounded-md border border-border bg-error-container px-3 py-2 text-xs text-on-error-container"
                    >
                      {folderError}
                    </p>
                  ) : folders.length > 0 ? (
                    <>
                      {folders.length > 5 &&
                      filteredFolders.length === 0 &&
                      extraFolderIds.length === 0 ? (
                        <div className="rounded-md border border-border bg-background px-3 py-4 text-center">
                          <p className="text-xs text-muted-foreground">
                            Tidak ada folder yang cocok dengan pencarian Anda.
                          </p>
                        </div>
                      ) : (
                        <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-md border border-border bg-background">
                          {filteredFolders.map((folder) => (
                            <li key={folder.id}>
                              <label className="flex min-h-[44px] items-center gap-2.5 px-3 py-2 text-xs transition-colors hover:bg-surface-hover cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={selectedFolderIds.includes(folder.id)}
                                  onChange={() => toggleFolder(folder.id)}
                                  className="h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                />
                                <span className="min-w-0 flex-1 truncate text-foreground">
                                  {folder.name}
                                </span>
                              </label>
                            </li>
                          ))}
                          {extraFolderIds.map((id) => (
                            <li key={id}>
                              <label className="flex min-h-[44px] items-center gap-2.5 px-3 py-2 text-xs transition-colors hover:bg-surface-hover cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={selectedFolderIds.includes(id)}
                                  onChange={() => toggleFolder(id)}
                                  className="h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                />
                                <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">
                                  {id}
                                </span>
                              </label>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  ) : null}

                  {!compact && (
                    <input
                      id={`gdrive-ids-${accountId}`}
                      type="text"
                      aria-label="ID Folder Drive manual"
                      value={folderIdsInput}
                      onChange={(e) => setFolderIdsInput(e.target.value)}
                      onBlur={() => {
                        commitFolderIdsInput();
                      }}
                      placeholder="Kosongkan jika memakai Google Picker"
                      className="min-h-[44px] w-full rounded-md border border-border bg-background px-3.5 font-mono text-xs text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  )}
                </div>
              </details>
            )}
          </div>
        )}
      </div>

      {loadError ? (
        <p
          role="alert"
          className="sm:col-span-2 rounded-md border border-border bg-error-container px-3 py-2 text-xs text-on-error-container"
        >
          {loadError}
        </p>
      ) : null}

      <div className="sm:col-span-2 flex justify-end pt-1">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary px-4 text-xs sm:text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
        >
          {saving ? "Menyimpan..." : "Simpan Pengaturan Google"}
        </button>
      </div>
    </div>
  );
}
