import { useCallback, useEffect, useRef, useState } from "react";
import type { View, ViewProps } from "react-native";
import { ignoreTheClickAfterASwipe } from "../shell/click-after-swipe";
import { type LineSwipe, swipeSlop } from "./line-swiping";

/** Lets a finger swipe along a line once it moves more sideways than up or down. A mouse or a pen
 *  selects words as usual. Returns the props for the line's view. */
export function useLineSwipe(
  swipe: LineSwipe,
  enabled: boolean,
): ViewProps & { ref: (view: View | null) => void } {
  const latest = useRef(swipe);
  latest.current = swipe;
  const [element, setElement] = useState<HTMLElement | null>(null);
  const ref = useCallback((view: View | null) => setElement(view as HTMLElement | null), []);

  useEffect(() => {
    if (!element || !enabled) return;
    let held: { pointerId: number; x: number; y: number; swiping: boolean } | null = null;
    const isHeld = (event: PointerEvent) => held !== null && event.pointerId === held.pointerId;
    const letGo = () => {
      if (held && element.hasPointerCapture(held.pointerId)) {
        element.releasePointerCapture(held.pointerId);
      }
      held = null;
    };
    const listeners: [string, (event: PointerEvent) => void][] = [
      [
        "pointerdown",
        (event) => {
          if (event.pointerType !== "touch" || !event.isPrimary) return;
          held = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, swiping: false };
        },
      ],
      [
        "pointermove",
        (event) => {
          if (!held || !isHeld(event)) return;
          const across = event.clientX - held.x;
          if (!held.swiping) {
            const down = event.clientY - held.y;
            if (Math.hypot(across, down) <= swipeSlop) return;
            if (Math.abs(across) <= 2 * Math.abs(down)) {
              letGo();
              return;
            }
            held.swiping = true;
            element.setPointerCapture(event.pointerId);
          }
          latest.current.moved(across);
        },
      ],
      [
        "pointerup",
        (event) => {
          if (!held || !isHeld(event)) return;
          const { swiping } = held;
          letGo();
          if (!swiping) return;
          ignoreTheClickAfterASwipe();
          latest.current.ended();
        },
      ],
      [
        "pointercancel",
        (event) => {
          if (!held || !isHeld(event)) return;
          const { swiping } = held;
          letGo();
          if (swiping) latest.current.ended();
        },
      ],
    ];
    const holdStill = (event: Event) => {
      if (held?.swiping) event.preventDefault();
    };
    for (const [type, listener] of listeners) {
      element.addEventListener(type, listener as EventListener);
    }
    element.addEventListener("touchmove", holdStill, { passive: false });
    return () => {
      letGo();
      for (const [type, listener] of listeners) {
        element.removeEventListener(type, listener as EventListener);
      }
      element.removeEventListener("touchmove", holdStill);
    };
  }, [element, enabled]);

  return { ref };
}
