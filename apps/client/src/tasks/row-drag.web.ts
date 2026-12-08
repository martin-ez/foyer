import { useCallback, useEffect, useRef, useState } from "react";
import type { View, ViewProps } from "react-native";
import { holdToLift, type RowGestures } from "./row-gestures";

const slop = 6;

/** Lets a mouse drag a row at once unless it first moves sideways, or a finger once it has held
 *  the row still. Until then the pointer scrolls, swipes or taps; after a drag, the click that
 *  follows doesn't open the row, nor does a mouse select its text. Returns the row's props. */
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
      const { left, top, width, height } = element.getBoundingClientRect();
      latest.current.lifted({ x: held.x, y: held.y }, { left, top, width, height });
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
          const at = { x: event.clientX, y: event.clientY };
          if (!held.lifted) {
            const across = at.x - held.x;
            const by = at.y - held.y;
            if (Math.hypot(across, by) <= slop) return;
            if (event.pointerType !== "mouse" || Math.abs(across) > Math.abs(by)) {
              letGo();
              return;
            }
            lift();
          }
          latest.current.dragged(at);
        },
      ],
      [
        "pointerup",
        (event) => {
          if (!held || !isHeld(event)) return;
          const { lifted } = held;
          letGo();
          if (!lifted) return;
          window.addEventListener("click", swallowClick, { capture: true, once: true });
          setTimeout(() => window.removeEventListener("click", swallowClick, { capture: true }));
          latest.current.dropped({ x: event.clientX, y: event.clientY });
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
