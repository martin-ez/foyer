import { type RefObject, useLayoutEffect } from "react";
import type { HostInstance } from "react-native";
import { elementOf } from "./moved-view";

/** Puts the focus on `view` while `on`, as something that opens over the page does, and gives it
 *  back to what had it once it closes. */
export function useFocusWhile(view: RefObject<HostInstance | null>, on = true) {
  useLayoutEffect(() => {
    if (!on || !view.current) return;
    const element = elementOf(view.current);
    const before = document.activeElement;
    element.focus({ preventScroll: true });
    return () => {
      const at = document.activeElement;
      if (at && at !== document.body && !element.contains(at)) return;
      if (before instanceof HTMLElement) {
        queueMicrotask(() => before.focus({ preventScroll: true }));
      }
    };
  }, [view, on]);
}
