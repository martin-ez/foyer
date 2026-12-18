import { useMemo, useRef } from "react";
import { PanResponder, type ViewProps } from "react-native";
import { holdToLift } from "../design/tokens";
import { usePageScale } from "./page-scale";
import type { Point } from "./sheet-camera";

/** What a sticker hears as someone drags or taps it, in points of the page. */
export type StickerGestures = {
  /** A finger went down on the sticker, before anyone knows whether it's a tap or a drag. */
  pressed?(): void;
  /** The sticker was taken to be moved: by a mouse as it presses, or by a finger as it presses or
   *  once it has held the sticker still, as `FingerLifts` says. `grab` is where it was taken, in
   *  points of the page from the sticker's top-left corner. */
  lifted?(grab: Point): void;
  /** The sticker is being dragged, `by` this far from where it started. */
  dragged(by: Point): void;
  /** The sticker was let go `by` this far from where it started. */
  dropped(by: Point): void;
  /** The sticker was tapped without being dragged, its top-left corner lying at `corner` in the
   *  window's points. */
  tapped(corner: Point): void;
  /** The drag stopped without the sticker being moved: the system or the page took the touch, or a
   *  sticker held up was let go where it was. */
  cancelled(): void;
};

/** When a finger takes a sticker to move it: as it presses it, only once it has held it still for
 *  `holdToLift`, so that a finger that moves first moves the page, or never, for one that only
 *  taps, however long it's held, and leaves every move to the page. A mouse takes it at once. */
export type FingerLifts = "at once" | "once held" | "never";

/** How far a touch can move, in screen points, and still count as a tap. */
export const tapSlop = 4;

/** How far a finger can move, in screen points, while it holds a sticker still to lift it. */
export const holdSlop = 6;

/** Lets a finger drag or tap a sticker on a page iOS zooms. Until a finger that lifts it `once
 *  held` has held it, or ever where it lifts it `never`, the page can take the touch to turn or
 *  pull, and a pinch or a pan of a zoomed page takes it whenever iOS starts one. Returns the props
 *  for the sticker's view. */
export function useStickerDrag(
  gestures: StickerGestures,
  enabled: boolean,
  lifts: FingerLifts = "at once",
): ViewProps {
  const latest = useRef({ gestures, enabled, lifts });
  latest.current = { gestures, enabled, lifts };
  const scale = usePageScale();
  const responder = useMemo(() => {
    const onPage = (dx: number, dy: number) => ({ x: dx / scale(), y: dy / scale() });
    let corner: Point = { x: 0, y: 0 };
    let grab: Point = { x: 0, y: 0 };
    let held: { waited: boolean; lifted: boolean; moved: boolean } | null = null;
    let waiting: ReturnType<typeof setTimeout> | null = null;
    const stopWaiting = () => {
      if (waiting) clearTimeout(waiting);
      waiting = null;
    };
    const lift = () => {
      waiting = null;
      if (!held || held.moved) return;
      held.lifted = true;
      latest.current.gestures.lifted?.(grab);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.enabled,
      onPanResponderGrant: ({ nativeEvent }) => {
        const { pageX, pageY, locationX, locationY } = nativeEvent;
        corner = { x: pageX - locationX * scale(), y: pageY - locationY * scale() };
        grab = { x: locationX, y: locationY };
        const { lifts } = latest.current;
        held = { waited: lifts !== "at once", lifted: false, moved: false };
        stopWaiting();
        latest.current.gestures.pressed?.();
        if (lifts === "once held") waiting = setTimeout(lift, holdToLift);
        else if (lifts === "at once") lift();
      },
      onPanResponderTerminationRequest: () => held?.lifted !== true,
      onPanResponderMove: (_, { dx, dy, numberActiveTouches }) => {
        if (!held) return;
        if (!held.lifted) {
          if (numberActiveTouches > 1 || Math.hypot(dx, dy) > holdSlop) {
            held.moved = true;
            stopWaiting();
          }
          return;
        }
        latest.current.gestures.dragged(onPage(dx, dy));
      },
      onPanResponderRelease: (_, { dx, dy }) => {
        const was = held;
        held = null;
        stopWaiting();
        if (!was) return;
        const still = Math.hypot(dx, dy) < tapSlop;
        const { gestures } = latest.current;
        if (!was.lifted) {
          if (still && !was.moved) gestures.tapped(corner);
          else gestures.cancelled();
        } else if (!still) gestures.dropped(onPage(dx, dy));
        else if (was.waited) gestures.cancelled();
        else gestures.tapped(corner);
      },
      onPanResponderTerminate: () => {
        held = null;
        stopWaiting();
        latest.current.gestures.cancelled();
      },
    });
  }, [scale]);
  return responder.panHandlers;
}
