import { useRef } from "react";
import type { GestureResponderEvent, ViewProps } from "react-native";
import { holdToLift } from "../design/tokens";
import type { LayerHandle } from "../shell/layers";
import { liftSlop } from "../text/line-lifting";

type Touch = { x: number; y: number; at: number; moved: boolean };

/** Lets a pull down on what a layer holds pull the layer away, as its `handle` does, while it's
 *  scrolled `atTop` and the finger hasn't held still long enough to lift a line instead. */
export function usePullAtTop(handle: LayerHandle, atTop: { current: boolean }): ViewProps {
  const touch = useRef<Touch | null>(null);
  const takes = handle.props.onMoveShouldSetResponderCapture;
  const heldStill = () => {
    const now = touch.current;
    return now !== null && !now.moved && Date.now() - now.at >= holdToLift;
  };
  return {
    ...handle.props,
    onTouchStart: ({ nativeEvent }: GestureResponderEvent) => {
      touch.current = { x: nativeEvent.pageX, y: nativeEvent.pageY, at: Date.now(), moved: false };
    },
    onTouchMove: ({ nativeEvent }: GestureResponderEvent) => {
      const now = touch.current;
      if (!now || now.moved || heldStill()) return;
      now.moved = Math.hypot(nativeEvent.pageX - now.x, nativeEvent.pageY - now.y) > liftSlop;
    },
    onMoveShouldSetResponderCapture: (event: GestureResponderEvent) =>
      atTop.current && !heldStill() && (takes?.(event) ?? false),
  };
}
