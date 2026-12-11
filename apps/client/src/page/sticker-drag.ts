import { useMemo, useRef } from "react";
import { PanResponder, type ViewProps } from "react-native";
import { usePageScale } from "./page-scale";
import type { Point } from "./sheet-camera";

/** What a sticker hears as someone drags or taps it, in points of the page. */
export type StickerGestures = {
  /** A finger went down on the sticker, before anyone knows whether it's a tap or a drag. */
  pressed?(): void;
  /** The sticker is being dragged, `by` this far from where it started. */
  dragged(by: Point): void;
  /** The sticker was let go `by` this far from where it started. */
  dropped(by: Point): void;
  /** The sticker was tapped without being dragged, its top-left corner lying at `corner` in the
   *  window's points. */
  tapped(corner: Point): void;
  /** The drag stopped without the sticker being let go, as when the system takes the touch. */
  cancelled(): void;
};

/** How far a touch can move, in screen points, and still count as a tap. */
export const tapSlop = 4;

/** Lets a finger drag or tap a sticker on a page iOS zooms. While the finger is down, the page
 *  doesn't scroll. Returns the props for the sticker's view. */
export function useStickerDrag(gestures: StickerGestures, enabled: boolean): ViewProps {
  const latest = useRef({ gestures, enabled });
  latest.current = { gestures, enabled };
  const scale = usePageScale();
  const responder = useMemo(() => {
    const onPage = (dx: number, dy: number) => ({ x: dx / scale(), y: dy / scale() });
    let corner: Point = { x: 0, y: 0 };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.enabled,
      onPanResponderGrant: ({ nativeEvent }) => {
        const { pageX, pageY, locationX, locationY } = nativeEvent;
        corner = { x: pageX - locationX * scale(), y: pageY - locationY * scale() };
        latest.current.gestures.pressed?.();
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, { dx, dy }) => latest.current.gestures.dragged(onPage(dx, dy)),
      onPanResponderRelease: (_, { dx, dy }) => {
        if (Math.hypot(dx, dy) < tapSlop) latest.current.gestures.tapped(corner);
        else latest.current.gestures.dropped(onPage(dx, dy));
      },
      onPanResponderTerminate: () => latest.current.gestures.cancelled(),
    });
  }, [scale]);
  return responder.panHandlers;
}
