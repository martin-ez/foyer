import { type RefObject, useLayoutEffect } from "react";
import type { HostInstance } from "react-native";
import { elementOf } from "./moved-view";

/** Puts the focus on `view` while `on`, as something that opens over the page does, and gives it
 *  back to what had it once it closes, unless something else has taken it by then. */
export function useFocusWhile(view: RefObject<HostInstance | null>, on = true) {
  useLayoutEffect(() => {
    if (!on || !view.current) return;
    const element = elementOf(view.current);
    const before = document.activeElement;
    element.focus({ preventScroll: true });
    const isLeft = () => {
      const at = document.activeElement;
      return !at || at === document.body || element.contains(at);
    };
    return () => {
      if (!isLeft() || !(before instanceof HTMLElement)) return;
      queueMicrotask(() => isLeft() && before.focus({ preventScroll: true }));
    };
  }, [view, on]);
}
