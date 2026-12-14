"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import type { ActivityCategory } from "@/types/contracts";

export interface ManualActivityDialogProps {
  open: boolean;
  workDate: string;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (values: {
    title: string;
    durationMinutes: number;
    category: ActivityCategory;
    status: "pending" | "accepted";
    startTime?: string;
    endTime?: string;
    impactNote: string;
    workDate: string;
  }) => Promise<boolean>;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter(
    (el) =>
      !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true"
  );
}

function computeRangeMinutes(startHm: string, endHm: string): number | null {
  if (!startHm || !endHm) return null;
  const [sh, sm] = startHm.split(":").map(Number);
  const [eh, em] = endHm.split(":").map(Number);
  if (
    !Number.isFinite(sh) ||
    !Number.isFinite(sm) ||
    !Number.isFinite(eh) ||
    !Number.isFinite(em)
  ) {
    return null;
  }
  const startTotal = sh * 60 + sm;
  const endTotal = eh * 60 + em;
  return ((endTotal - startTotal + 1440) % 1440) || 1440;
}

/**
 * Quick manual entry modal: defaults to saving directly to Logbook (accepted)
 * with optional category, time range, and draft-first toggle.
 */
export function ManualActivityDialog({
  open,
  workDate,
  submitting,
  onClose,
  onSubmit,
}: ManualActivityDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);
  const submittingRef = useRef(submitting);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ActivityCategory>("manual");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("30");
  const [impactNote, setImpactNote] = useState("");
  const [saveAsDraft, setSaveAsDraft] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    submittingRef.current = submitting;
  }, [submitting]);

  useEffect(() => {
    if (!open) return undefined;

    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const timer = window.setTimeout(() => {
      titleInputRef.current?.focus();
    }, 20);

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (submittingRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key === "Tab") {
        const focusables = getFocusableElements(dialogRef.current);
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (event.shiftKey) {
          if (active === first || !dialogRef.current?.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !dialogRef.current?.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus();
    };
  }, [open]);

  if (!open) return null;

  function handleTimeChange(nextStart: string, nextEnd: string) {
    setStartTime(nextStart);
    setEndTime(nextEnd);
    const calculated = computeRangeMinutes(nextStart, nextEnd);
    if (calculated !== null) {
      setDurationMinutes(String(calculated));
    }
  }

  async function handleFormSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3 || trimmedTitle.length > 140) {
      setErrorMsg("Judul aktivitas harus antara 3 hingga 140 karakter.");
      return;
    }

    if ((startTime && !endTime) || (!startTime && endTime)) {
      setErrorMsg(
        "Isi kedua jam mulai dan selesai, atau kosongkan keduanya jika hanya mengisi durasi."
      );
      return;
    }

    const parsedDuration = Number(durationMinutes);
    if (
      !Number.isInteger(parsedDuration) ||
      parsedDuration < 1 ||
      parsedDuration > 720
    ) {
      setErrorMsg("Durasi harus bilangan bulat antara 1 sampai 720 menit.");
      return;
    }

    if (impactNote.length > 500) {
      setErrorMsg("Catatan dampak maksimal 500 karakter.");
      return;
    }

    const ok = await onSubmit({
      title: trimmedTitle,
      durationMinutes: parsedDuration,
      category,
      status: saveAsDraft ? "pending" : "accepted",
      ...(startTime && endTime ? { startTime, endTime } : {}),
      impactNote: impactNote.trim(),
      workDate,
    });

    if (ok) {
      setTitle("");
      setCategory("manual");
      setStartTime("");
      setEndTime("");
      setDurationMinutes("30");
      setImpactNote("");
      setSaveAsDraft(false);
      onClose();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs px-4 py-6"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="manual-activity-dialog-title"
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-surface-subtle p-6 text-foreground shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <h2
              id="manual-activity-dialog-title"
              className="text-lg font-semibold tracking-tight text-foreground"
            >
              Tambah Aktivitas Manual
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Catat pekerjaan atau rapat langsung ke logbook hari ini.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Tutup dialog"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-border bg-card text-text-secondary transition-colors duration-150 hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="manual-title"
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              Judul aktivitas
            </label>
            <input
              ref={titleInputRef}
              id="manual-title"
              name="title"
              type="text"
              required
              minLength={3}
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Diskusi arsitektur API dengan tim"
              className="min-h-[44px] w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="manual-category"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Kategori
              </label>
              <select
                id="manual-category"
                name="category"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as ActivityCategory)
                }
                className="min-h-[44px] w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="manual">Manual / Umum</option>
                <option value="meeting">Rapat &amp; Diskusi</option>
                <option value="document">Dokumen &amp; Laporan</option>
                <option value="coding">Coding &amp; Teknis</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="manual-duration"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Durasi (menit)
              </label>
              <input
                id="manual-duration"
                name="durationMinutes"
                type="number"
                required
                min={1}
                max={720}
                step={1}
                readOnly={Boolean(startTime && endTime)}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-border bg-background px-3 text-sm tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring read-only:bg-surface-active read-only:opacity-85"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="manual-start-time"
                className="mb-1 block text-xs font-medium text-text-secondary"
              >
                Jam mulai (opsional)
              </label>
              <input
                id="manual-start-time"
                name="startTime"
                type="time"
                value={startTime}
                onChange={(e) => handleTimeChange(e.target.value, endTime)}
                className="min-h-[44px] w-full rounded-lg border border-border bg-background px-3 text-sm tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div>
              <label
                htmlFor="manual-end-time"
                className="mb-1 block text-xs font-medium text-text-secondary"
              >
                Jam selesai (opsional)
              </label>
              <input
                id="manual-end-time"
                name="endTime"
                type="time"
                value={endTime}
                onChange={(e) => handleTimeChange(startTime, e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-border bg-background px-3 text-sm tabular-nums text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="manual-impact"
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              Dampak / hasil{" "}
              <span className="font-normal text-muted-foreground">
                (opsional)
              </span>
            </label>
            <textarea
              id="manual-impact"
              name="impactNote"
              rows={2}
              maxLength={500}
              value={impactNote}
              onChange={(e) => setImpactNote(e.target.value)}
              placeholder="Hasil konkret atau catatan singkat untuk logbook"
              className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2.5 text-xs text-foreground transition-colors hover:bg-surface-hover">
            <input
              type="checkbox"
              checked={saveAsDraft}
              onChange={(e) => setSaveAsDraft(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-primary"
            />
            <span>
              Simpan sebagai draf dulu (tinjau nanti sebelum masuk logbook)
            </span>
          </label>

          {errorMsg ? (
            <p
              role="alert"
              className="rounded-lg border border-[var(--error-fg)]/25 bg-[var(--error-bg)] px-3 py-2 text-xs text-[var(--error-fg)]"
            >
              {errorMsg}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {submitting
                ? "Menyimpan..."
                : saveAsDraft
                  ? "Simpan sebagai Draf"
                  : "Simpan ke Logbook"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
