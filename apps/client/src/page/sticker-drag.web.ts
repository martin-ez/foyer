import { useCallback, useEffect, useRef, useState } from "react";
import type { View, ViewProps } from "react-native";
import { holdToLift } from "../design/tokens";
import { usePageScale } from "./page-scale";
import type { Point } from "./sheet-camera";
import type { FingerLifts, StickerGestures } from "./sticker-drag";
import { giveBackPointer, takePointer, takeTap } from "./taken-taps";

export type { FingerLifts, StickerGestures } from "./sticker-drag";

/** How far a pointer can move, in screen pixels, and still count as a tap. */
export const tapSlop = 4;

/** How far a finger can move, in screen pixels, while it holds a sticker still to lift it. */
export const holdSlop = 6;

/** Lets a pointer drag or tap a sticker on a page drawn on the web. A mouse or a pen takes it as it
 *  presses, a finger as `lifts` says, and the page follows a finger until then, or always where it
 *  lifts it `never`, though the sticker keeps its tap. A second finger leaves it to the page to
 *  pinch. Returns the sticker's props. */
export function useStickerDrag(
  gestures: StickerGestures,
  enabled: boolean,
  lifts: FingerLifts = "at once",
): ViewProps & { ref: (view: View | null) => void } {
  const latest = useRef(gestures);
  latest.current = gestures;
  const scale = usePageScale();
  const [element, setElement] = useState<HTMLElement | null>(null);
  const ref = useCallback((view: View | null) => setElement(view as HTMLElement | null), []);

  useEffect(() => {
    if (!element || !enabled) return;
    let held: {
      pointerId: number;
      x: number;
      y: number;
      corner: Point;
      grab: Point;
      waited: boolean;
      lifted: boolean;
      timer: ReturnType<typeof setTimeout> | null;
    } | null = null;
    const moved = (event: PointerEvent) => {
      const by = { x: event.clientX - (held?.x ?? 0), y: event.clientY - (held?.y ?? 0) };
      return { screen: Math.hypot(by.x, by.y), page: { x: by.x / scale(), y: by.y / scale() } };
    };
    const isHeld = (event: PointerEvent) => held !== null && event.pointerId === held.pointerId;
    const letGo = () => {
      if (!held) return;
      if (held.timer) clearTimeout(held.timer);
      giveBackPointer(held.pointerId);
      if (element.hasPointerCapture(held.pointerId)) element.releasePointerCapture(held.pointerId);
      for (const [type, listener, options] of following) {
        document.removeEventListener(type, listener as EventListener, options);
      }
      held = null;
    };
    const lift = () => {
      if (!held) return;
      held.timer = null;
      held.lifted = true;
      if (held.waited) {
        try {
          element.setPointerCapture(held.pointerId);
        } catch {
          letGo();
          latest.current.cancelled();
          return;
        }
        takePointer(held.pointerId);
      }
      latest.current.lifted?.(held.grab);
    };
    const pinched = (event: PointerEvent) => {
      if (!held || isHeld(event)) return;
      letGo();
      latest.current.cancelled();
    };
    const followed = (event: PointerEvent) => {
      if (!held || !isHeld(event)) return;
      const { screen, page } = moved(event);
      if (held.lifted) latest.current.dragged(page);
      else if (screen > holdSlop) {
        letGo();
        latest.current.cancelled();
      }
    };
    const up = (event: PointerEvent) => {
      if (!held || !isHeld(event)) return;
      const { screen, page } = moved(event);
      const { corner, lifted, waited } = held;
      letGo();
      const still = screen < tapSlop;
      if (!still && lifted) latest.current.dropped(page);
      else if (still && !(lifted && waited)) latest.current.tapped(corner);
      else latest.current.cancelled();
    };
    const cancel = (event: PointerEvent) => {
      if (!isHeld(event)) return;
      letGo();
      latest.current.cancelled();
    };
    const noMenu = (event: Event) => {
      if (held) event.preventDefault();
    };
    const following: [string, (event: PointerEvent) => void, boolean][] = [
      ["pointerdown", pinched, true],
      ["pointermove", followed, false],
      ["pointerup", up, false],
      ["pointercancel", cancel, false],
    ];
    const pressed = (event: PointerEvent) => {
      if (event.button !== 0 || held || !event.isPrimary) return;
      const waits = lifts !== "at once" && event.pointerType === "touch";
      if (waits) takeTap(event);
      else {
        event.stopPropagation();
        element.setPointerCapture(event.pointerId);
      }
      const { left, top } = element.getBoundingClientRect();
      held = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        corner: { x: left, y: top },
        grab: { x: (event.clientX - left) / scale(), y: (event.clientY - top) / scale() },
        waited: waits,
        lifted: false,
        timer: waits && lifts === "once held" ? setTimeout(lift, holdToLift) : null,
      };
      for (const [type, listener, options] of following) {
        document.addEventListener(type, listener as EventListener, options);
      }
      latest.current.pressed?.();
      if (!waits) lift();
    };
    element.addEventListener("pointerdown", pressed);
    element.addEventListener("contextmenu", noMenu);
    return () => {
      letGo();
      element.removeEventListener("pointerdown", pressed);
      element.removeEventListener("contextmenu", noMenu);
    };
  }, [element, enabled, scale, lifts]);

  return { ref };
}
