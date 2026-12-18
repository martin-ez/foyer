import { useCallback, useEffect, useRef, useState } from "react";
import type { View, ViewProps } from "react-native";
import { holdToLift } from "../design/tokens";
import { ignoreTheClickAfterASwipe } from "../shell/click-after-swipe";
import { type LiftedBy, type LineLift, liftSlop } from "./line-lifting";

/** Lets a finger or a mouse lift a line by holding it still, or a pointer by its grip as soon as it
 *  moves, even off the grip. Until then, a touch scrolls or swipes, a mouse selects, and the grip
 *  is tapped as usual; once a line is let go, the click that follows does nothing, and a finger
 *  that lifted it doesn't put the caret in it, which would bring up the keyboard. */
export function useLineLift(
  lift: LineLift,
  enabled: boolean,
  by: LiftedBy,
): ViewProps & { ref: (view: View | null) => void } {
  const latest = useRef(lift);
  latest.current = lift;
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
    let fingerLetGo = false;
    const isHeld = (event: PointerEvent) => held !== null && event.pointerId === held.pointerId;
    const moved = (event: PointerEvent) => {
      if (!held || !isHeld(event)) return;
      const at = { x: event.clientX, y: event.clientY };
      if (!held.lifted) {
        if (Math.hypot(at.x - held.x, at.y - held.y) <= liftSlop) return;
        if (by === "hold") {
          letGo();
          return;
        }
        liftNow();
      }
      latest.current.dragged(at);
    };
    const up = (event: PointerEvent) => {
      if (!held || !isHeld(event)) return;
      const { lifted } = held;
      letGo();
      if (!lifted) return;
      fingerLetGo = event.pointerType === "touch";
      ignoreTheClickAfterASwipe();
      latest.current.dropped({ x: event.clientX, y: event.clientY });
    };
    const cancel = (event: PointerEvent) => {
      if (!held || !isHeld(event)) return;
      const { lifted } = held;
      letGo();
      if (lifted) latest.current.cancelled();
    };
    const following: [string, (event: PointerEvent) => void][] = [
      ["pointermove", moved],
      ["pointerup", up],
      ["pointercancel", cancel],
    ];
    const letGo = () => {
      if (held?.timer) clearTimeout(held.timer);
      if (held && element.hasPointerCapture(held.pointerId)) {
        element.releasePointerCapture(held.pointerId);
      }
      if (held) {
        for (const [type, listener] of following) {
          document.removeEventListener(type, listener as EventListener);
        }
      }
      held = null;
    };
    const liftNow = () => {
      if (!held || held.lifted) return;
      if (held.timer) clearTimeout(held.timer);
      held.timer = null;
      held.lifted = true;
      element.setPointerCapture(held.pointerId);
      window.getSelection()?.removeAllRanges();
      latest.current.lifted({ x: held.x, y: held.y });
    };
    const pressed = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary || held) return;
      fingerLetGo = false;
      const holds =
        event.pointerType === "touch" || (by === "hold" && event.pointerType === "mouse");
      if (by === "hold" && !holds) return;
      held = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        lifted: false,
        timer: holds ? setTimeout(liftNow, holdToLift) : null,
      };
      for (const [type, listener] of following) {
        document.addEventListener(type, listener as EventListener);
      }
    };
    const holdStill = (event: Event) => {
      if (held?.lifted || (held && by === "grip")) event.preventDefault();
    };
    const noMenu = (event: Event) => {
      if (held) event.preventDefault();
    };
    const noTap = (event: Event) => {
      if (!fingerLetGo) return;
      fingerLetGo = false;
      event.preventDefault();
    };
    element.addEventListener("pointerdown", pressed);
    element.addEventListener("touchmove", holdStill, { passive: false });
    element.addEventListener("touchend", noTap, { passive: false });
    element.addEventListener("contextmenu", noMenu);
    return () => {
      const wasLifted = held?.lifted === true;
      letGo();
      if (wasLifted) latest.current.cancelled();
      element.removeEventListener("pointerdown", pressed);
      element.removeEventListener("touchmove", holdStill);
      element.removeEventListener("touchend", noTap);
      element.removeEventListener("contextmenu", noMenu);
    };
  }, [element, enabled, by]);

  return { ref };
}
