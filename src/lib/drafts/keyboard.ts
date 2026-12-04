export type DraftKeyboardCommand =
  | "focus_prev"
  | "focus_next"
  | "accept"
  | "edit"
  | "dismiss"
  | "escape";

/**
 * Checks whether keyboard focus currently lives in a text-entry or form control
 * where letter/arrow shortcuts MUST stay disabled (PRD AC-4.2 / TC-S2-14).
 */
export function isInteractiveInputElement(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as {
    tagName?: unknown;
    isContentEditable?: unknown;
    getAttribute?: (name: string) => string | null;
  };

  if (el.isContentEditable === true) return true;
  if (typeof el.getAttribute === "function") {
    const editableAttr = el.getAttribute("contenteditable");
    if (editableAttr !== null && editableAttr !== "false") return true;
  }

  const tag = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function resolveDraftKeyboardCommand(event: {
  key: string;
  target: EventTarget | null;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  modalOpen?: boolean;
}): DraftKeyboardCommand | null {
  if (event.key === "Escape") {
    return "escape";
  }

  if (event.modalOpen) {
    return null;
  }

  if (event.ctrlKey || event.metaKey || event.altKey) {
    return null;
  }

  if (isInteractiveInputElement(event.target)) {
    return null;
  }

  switch (event.key) {
    case "ArrowUp":
      return "focus_prev";
    case "ArrowDown":
      return "focus_next";
    case "a":
    case "A":
      return "accept";
    case "e":
    case "E":
      return "edit";
    case "x":
    case "X":
      return "dismiss";
    default:
      return null;
  }
}
