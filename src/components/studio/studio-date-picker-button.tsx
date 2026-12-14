"use client";

import { useRef } from "react";
import { CalendarDays, CalendarRange, Loader2 } from "lucide-react";

export interface StudioDatePickerButtonProps {
  value: string;
  label: string;
  ariaLabel: string;
  onSelectDate: (isoDate: string) => void;
  loading?: boolean;
  disabled?: boolean;
  icon?: "days" | "range";
}

/**
 * Clickable calendar pill that opens the native date picker popup directly below
 * the button while preserving accessible button semantics and 44px touch targets.
 */
export function StudioDatePickerButton({
  value,
  label,
  ariaLabel,
  onSelectDate,
  loading = false,
  disabled = false,
  icon = "range",
}: StudioDatePickerButtonProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  function handleOpenPicker() {
    const input = inputRef.current;
    if (!input || disabled) return;
    try {
      const pickerInput = input as HTMLInputElement & {
        showPicker?: () => void;
      };
      if (typeof pickerInput.showPicker === "function") {
        pickerInput.showPicker();
        return;
      }
    } catch {
      // Fallback to focus/click on browsers without showPicker support
    }
    input.focus();
    input.click();
  }

  return (
    <div className="relative inline-flex">
      <button
        type="button"
        disabled={disabled}
        onClick={handleOpenPicker}
        aria-label={ariaLabel}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground tabular-nums transition-colors duration-150 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 cursor-pointer"
      >
        {loading ? (
          <Loader2
            className="h-3.5 w-3.5 animate-spin text-foreground"
            aria-hidden="true"
          />
        ) : icon === "days" ? (
          <CalendarDays
            className="h-3.5 w-3.5 text-text-secondary"
            aria-hidden="true"
          />
        ) : (
          <CalendarRange
            className="h-3.5 w-3.5 text-text-secondary"
            aria-hidden="true"
          />
        )}
        <span>{label}</span>
      </button>

      <input
        ref={inputRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        disabled={disabled}
        value={value}
        onChange={(e) => {
          if (e.target.value) {
            onSelectDate(e.target.value);
          }
        }}
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
      />
    </div>
  );
}
