import { describe, expect, it } from "vitest";
import {
  isInteractiveInputElement,
  resolveDraftKeyboardCommand,
} from "../keyboard";

describe("Tahap 2C Keyboard Shortcut Guard (TC-S2-14 / AC-4.2)", () => {
  it("resolves Up/Down/A/E/X/Escape outside text inputs", () => {
    const cardTarget = { tagName: "ARTICLE", isContentEditable: false } as unknown as EventTarget;

    expect(resolveDraftKeyboardCommand({ key: "ArrowDown", target: cardTarget })).toBe("focus_next");
    expect(resolveDraftKeyboardCommand({ key: "ArrowUp", target: cardTarget })).toBe("focus_prev");
    expect(resolveDraftKeyboardCommand({ key: "a", target: cardTarget })).toBe("accept");
    expect(resolveDraftKeyboardCommand({ key: "A", target: cardTarget })).toBe("accept");
    expect(resolveDraftKeyboardCommand({ key: "e", target: cardTarget })).toBe("edit");
    expect(resolveDraftKeyboardCommand({ key: "x", target: cardTarget })).toBe("dismiss");
    expect(resolveDraftKeyboardCommand({ key: "Escape", target: cardTarget })).toBe("escape");
  });

  it("completely disables A/E/X/Arrow shortcuts inside input, textarea, select, and contentEditable", () => {
    const inputEl = { tagName: "INPUT", isContentEditable: false } as unknown as EventTarget;
    const textareaEl = { tagName: "TEXTAREA", isContentEditable: false } as unknown as EventTarget;
    const selectEl = { tagName: "SELECT", isContentEditable: false } as unknown as EventTarget;
    const editableEl = { tagName: "DIV", isContentEditable: true } as unknown as EventTarget;

    for (const el of [inputEl, textareaEl, selectEl, editableEl]) {
      expect(isInteractiveInputElement(el)).toBe(true);
      for (const key of ["a", "A", "e", "E", "x", "X", "ArrowUp", "ArrowDown"]) {
        expect(resolveDraftKeyboardCommand({ key, target: el })).toBeNull();
      }
      // Escape still works to cancel editing or close dialog
      expect(resolveDraftKeyboardCommand({ key: "Escape", target: el })).toBe("escape");
    }
  });

  it("ignores modifier combinations and disables non-Escape shortcuts when modal is open", () => {
    const cardTarget = { tagName: "ARTICLE", isContentEditable: false } as unknown as EventTarget;

    expect(
      resolveDraftKeyboardCommand({ key: "a", target: cardTarget, ctrlKey: true })
    ).toBeNull();
    expect(
      resolveDraftKeyboardCommand({ key: "x", target: cardTarget, metaKey: true })
    ).toBeNull();
    expect(
      resolveDraftKeyboardCommand({ key: "a", target: cardTarget, modalOpen: true })
    ).toBeNull();
    expect(
      resolveDraftKeyboardCommand({ key: "Escape", target: cardTarget, modalOpen: true })
    ).toBe("escape");
  });
});
