import { useCallback, useEffect, useRef, useState } from "react";
import type { View, ViewProps } from "react-native";
import { holdToLift, type RowGestures } from "./row-gestures";

/** How far a pointer can move, in screen pixels, and still tap a row, or a finger while it holds
 *  one still to pick it up. */
const slop = 6;

/** Lets a mouse drag a row up or down, or a finger pick it up by holding it still, then drag it.
 *  Until then, the pointer scrolls the list or taps the row as usual, and once it has dragged, the
 *  click that follows doesn't open the row. The mouse never selects the row's text. Returns the
 *  props for the row's view. */
export function useRowDrag(
  gestures: RowGestures,
  enabled: boolean,
): ViewProps & { ref: (view: View | null) => void } {
  const latest = useRef(gestures);
  latest.current = gestures;
  const [element, setElement] = useState<HTMLElement | null>(null);
  const ref = useCallback((view: View | null) => setElement(view as HTMLElement | null), []);

  useEffect(() => {
    if (!element || !enabled) return;
    let held: {
      pointerId: number;
      x: number;
      y: number;
      lifted: boolean;
      timer: ReturnType<typeof setTimeout> | null;
    } | null = null;
    const isHeld = (event: PointerEvent) => held !== null && event.pointerId === held.pointerId;
    const letGo = () => {
      if (held?.timer) clearTimeout(held.timer);
      held = null;
    };
    const lift = () => {
      if (!held) return;
      held.timer = null;
      held.lifted = true;
      element.setPointerCapture(held.pointerId);
      latest.current.lifted();
    };
    const swallowClick = (event: MouseEvent) => {
      event.stopPropagation();
      event.preventDefault();
    };

    const listeners: [string, (event: PointerEvent) => void][] = [
      [
        "pointerdown",
        (event) => {
          if (event.button !== 0 || held) return;
          held = {
            pointerId: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            lifted: false,
            timer: null,
          };
          if (event.pointerType !== "mouse") held.timer = setTimeout(lift, holdToLift);
        },
      ],
      [
        "pointermove",
        (event) => {
          if (!held || !isHeld(event)) return;
          const by = event.clientY - held.y;
          if (!held.lifted) {
            if (Math.hypot(event.clientX - held.x, by) <= slop) return;
            if (event.pointerType !== "mouse") {
              letGo();
              return;
            }
            lift();
          }
          latest.current.dragged(by);
        },
      ],
      [
        "pointerup",
        (event) => {
          if (!held || !isHeld(event)) return;
          const { lifted, y } = held;
          letGo();
          if (!lifted) return;
          window.addEventListener("click", swallowClick, { capture: true, once: true });
          setTimeout(() => window.removeEventListener("click", swallowClick, { capture: true }));
          latest.current.dropped(event.clientY - y);
        },
      ],
      [
        "pointercancel",
        (event) => {
          if (!held || !isHeld(event)) return;
          const { lifted } = held;
          letGo();
          if (lifted) latest.current.cancelled();
        },
      ],
    ];
    const holdStill = (event: Event) => {
      if (held?.lifted) event.preventDefault();
    };
    const selectNothing = (event: Event) => event.preventDefault();
    for (const [type, listener] of listeners) {
      element.addEventListener(type, listener as EventListener);
    }
    element.addEventListener("touchmove", holdStill, { passive: false });
    element.addEventListener("mousedown", selectNothing);
    return () => {
      letGo();
      for (const [type, listener] of listeners) {
        element.removeEventListener(type, listener as EventListener);
      }
      element.removeEventListener("touchmove", holdStill);
      element.removeEventListener("mousedown", selectNothing);
    };
  }, [element, enabled]);

  return { ref };
}
