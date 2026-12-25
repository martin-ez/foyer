import { type RefObject, useEffect } from "react";
import { AccessibilityInfo, type HostInstance, type TextInputInstance } from "react-native";

/** Has a screen reader go to `view` while `on`, as something that opens over the page does. It goes
 *  back by itself once that closes, whatever `givesBack` says. */
export function useFocusWhile(view: RefObject<HostInstance | null>, on = true, _givesBack = true) {
  useEffect(() => {
    if (on && view.current) AccessibilityInfo.sendAccessibilityEvent(view.current, "focus");
  }, [view, on]);
}

/** Whether what has the focus is `view` or inside it. iPadOS doesn't say where a screen reader is. */
export function hasFocusIn(_: HTMLElement | null): boolean {
  return false;
}

/** Has a screen reader go to `view`. */
export function focusOn(view: HTMLElement | null | undefined): void {
  if (view) AccessibilityInfo.sendAccessibilityEvent(view as unknown as HostInstance, "focus");
}

/** Puts the caret in `field`, with all its words chosen. */
export function typeIn(field: TextInputInstance): void {
  field.focus();
  field.setSelection(0, longest);
}

const longest = 100_000;
