"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import type { ActivityCategory } from "@/types/contracts";

interface ManualActivityDialogProps {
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
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ActivityCategory>("manual");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("30");
  const [impactNote, setImpactNote] = useState("");
  const [saveAsDraft, setSaveAsDraft] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => {
      titleInputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 py-6"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="manual-activity-dialog-title"
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-[var(--radius-sheet)] border border-border bg-card p-6 text-card-foreground shadow-lg"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <h2
              id="manual-activity-dialog-title"
              className="text-lg font-semibold text-foreground"
            >
              Tambah Aktivitas Manual
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              Catat pekerjaan atau rapat langsung ke logbook hari ini.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Tutup dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-button)] border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground transition-colors duration-150 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="manual-title"
              className="block text-sm font-medium text-foreground mb-1.5"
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
              className="w-full rounded-[var(--radius-button)] border border-input bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="manual-category"
                className="block text-sm font-medium text-foreground mb-1.5"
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
                className="w-full min-h-[42px] rounded-[var(--radius-button)] border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                className="block text-sm font-medium text-foreground mb-1.5"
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
                className="w-full min-h-[42px] tabular-nums rounded-[var(--radius-button)] border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring read-only:opacity-80"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="manual-start-time"
                className="block text-xs font-medium text-muted-foreground mb-1"
              >
                Jam mulai (opsional)
              </label>
              <input
                id="manual-start-time"
                name="startTime"
                type="time"
                value={startTime}
                onChange={(e) => handleTimeChange(e.target.value, endTime)}
                className="w-full min-h-[40px] tabular-nums rounded-[var(--radius-button)] border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div>
              <label
                htmlFor="manual-end-time"
                className="block text-xs font-medium text-muted-foreground mb-1"
              >
                Jam selesai (opsional)
              </label>
              <input
                id="manual-end-time"
                name="endTime"
                type="time"
                value={endTime}
                onChange={(e) => handleTimeChange(startTime, e.target.value)}
                className="w-full min-h-[40px] tabular-nums rounded-[var(--radius-button)] border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="manual-impact"
              className="block text-sm font-medium text-foreground mb-1.5"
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
              className="w-full rounded-[var(--radius-button)] border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-[var(--radius-button)] border border-border bg-background px-3 py-2.5 text-xs text-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={saveAsDraft}
              onChange={(e) => setSaveAsDraft(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-primary"
            />
            <span>
              Simpan sebagai draf dulu (tinjau nanti sebelum masuk logbook)
            </span>
          </label>

          {errorMsg ? (
            <p
              role="alert"
              className="rounded-[var(--radius-button)] border border-[var(--error-fg)]/20 bg-[var(--error-bg)] px-3 py-2 text-xs text-[var(--error-fg)]"
            >
              {errorMsg}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-button)] border border-border bg-background px-4 text-sm font-medium text-foreground hover:bg-muted transition-colors duration-150 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[var(--radius-button)] bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity duration-150 cursor-pointer"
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
