import { useCallback, useEffect, useState } from "react";
import type { View } from "react-native";

/** Keeps presses on a typing tool, such as Bold over the keyboard, from taking the keyboard's focus
 *  from the line being typed, which would put a phone's keyboard away, and from reaching the page
 *  under it. */
export function useKeepFocus(): { ref: (view: View | null) => void } {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const ref = useCallback((view: View | null) => setElement(view as HTMLElement | null), []);
  useEffect(() => {
    if (!element) return;
    const keepFocus = (event: Event) => event.preventDefault();
    const keepFromPage = (event: Event) => event.stopPropagation();
    element.addEventListener("mousedown", keepFocus);
    element.addEventListener("pointerdown", keepFromPage);
    return () => {
      element.removeEventListener("mousedown", keepFocus);
      element.removeEventListener("pointerdown", keepFromPage);
    };
  }, [element]);
  return { ref };
}
