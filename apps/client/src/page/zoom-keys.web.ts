import { useEffect, useRef } from "react";
import type { ZoomKeys } from "./zoom-keys";

export type { ZoomKeys } from "./zoom-keys";

/** Zooms the page with ⌘+ and ⌘−, a step closer or back, and ⌘0, which fits it in its place, while
 *  `on`, in place of the browser's own zoom. Ctrl does the same where there's no ⌘. */
export function useZoomKeys(zoom: ZoomKeys, on: boolean): void {
  const latest = useRef(zoom);
  latest.current = zoom;
  useEffect(() => {
    if (!on) return;
    const pressed = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.defaultPrevented) return;
      const keys = latest.current;
      if (event.key === "=" || event.key === "+") keys.stepOn();
      else if (event.key === "-" || event.key === "_") keys.stepBack();
      else if (event.key === "0") keys.moveTo("fitted");
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", pressed);
    return () => window.removeEventListener("keydown", pressed);
  }, [on]);
}
