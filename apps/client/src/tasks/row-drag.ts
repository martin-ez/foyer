import { useMemo, useRef } from "react";
import { type GestureResponderEvent, PanResponder, type ViewProps } from "react-native";
import { holdToLift, type RowGestures } from "./row-gestures";

/** How far a finger can move, in screen points, while it holds a row, and still pick it up. */
const holdSlop = 6;

type Held = {
  timer: ReturnType<typeof setTimeout> | null;
  x: number;
  y: number;
  lifted: boolean;
  moving: boolean;
};

/** Lets a finger pick a row up by holding it still, then drag it up or down. Until it's picked
 *  up, the touch scrolls the list or taps the row as usual. Returns the props for the row's view. */
export function useRowDrag(gestures: RowGestures, enabled: boolean): ViewProps {
  const latest = useRef({ gestures, enabled });
  latest.current = { gestures, enabled };
  const held = useRef<Held | null>(null);
  return useMemo(() => {
    const letGo = () => {
      if (held.current?.timer) clearTimeout(held.current.timer);
      held.current = null;
    };
    const responder = PanResponder.create({
      onMoveShouldSetPanResponderCapture: () => held.current?.lifted === true,
      onPanResponderGrant: () => {
        if (held.current) held.current.moving = true;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, { dy }) => latest.current.gestures.dragged(dy),
      onPanResponderRelease: (_, { dy }) => {
        letGo();
        latest.current.gestures.dropped(dy);
      },
      onPanResponderTerminate: () => {
        letGo();
        latest.current.gestures.cancelled();
      },
    });
    const ended = () => {
      const was = held.current;
      if (!was || was.moving) return;
      letGo();
      if (was.lifted) latest.current.gestures.dropped(0);
    };
    return {
      ...responder.panHandlers,
      onTouchStart: (event: GestureResponderEvent) => {
        letGo();
        if (!latest.current.enabled || event.nativeEvent.touches.length > 1) return;
        const { pageX, pageY } = event.nativeEvent;
        const timer = setTimeout(() => {
          const now = held.current;
          if (!now) return;
          now.timer = null;
          now.lifted = true;
          latest.current.gestures.lifted();
        }, holdToLift);
        held.current = { timer, x: pageX, y: pageY, lifted: false, moving: false };
      },
      onTouchMove: (event: GestureResponderEvent) => {
        const now = held.current;
        if (!now || now.lifted) return;
        const { pageX, pageY } = event.nativeEvent;
        if (Math.hypot(pageX - now.x, pageY - now.y) > holdSlop) letGo();
      },
      onTouchEnd: ended,
      onTouchCancel: ended,
    };
  }, []);
}
