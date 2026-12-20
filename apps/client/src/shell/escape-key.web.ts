import { useEffect, useRef } from "react";

/** Calls `onEscape` when Escape is pressed while `on`. */
export function useEscapeKey(onEscape: () => void, on: boolean): void {
  const latest = useRef(onEscape);
  latest.current = onEscape;
  useEffect(() => {
    if (!on) return;
    const pressed = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", pressed);
    return () => window.removeEventListener("keydown", pressed);
  }, [on]);
}

/** Calls `onEscape` when Escape is pressed while `on`, wherever the keyboard's focus is, a field
 *  included, unless something else takes it, such as a typed line or an opened picture: it hears
 *  the key before anything else, and acts once everything else has had it. */
export function useUntakenEscape(onEscape: () => void, on: boolean): void {
  const latest = useRef(onEscape);
  latest.current = onEscape;
  useEffect(() => {
    if (!on) return;
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const pressed = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.repeat || event.isComposing) return;
      waiting = setTimeout(() => {
        if (!event.defaultPrevented) latest.current();
      });
    };
    window.addEventListener("keydown", pressed, { capture: true });
    return () => {
      window.removeEventListener("keydown", pressed, { capture: true });
      clearTimeout(waiting);
    };
  }, [on]);
}
