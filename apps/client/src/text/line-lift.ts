import { useMemo, useRef } from "react";
import { type GestureResponderEvent, PanResponder, type ViewProps } from "react-native";
import { holdToLift } from "../design/tokens";
import { type LiftedBy, type LineLift, liftSlop, type WindowPoint } from "./line-lifting";

type Held = {
  timer: ReturnType<typeof setTimeout> | null;
  at: WindowPoint;
  lifted: boolean;
  moving: boolean;
};

/** Lets a finger lift a line by holding it still, or lift it by its grip, which also lifts as soon
 *  as the finger moves on it. Until then, the touch scrolls, swipes or puts the caret in the line,
 *  and the grip is tapped as usual. Returns the props for the line's view, or its grip's. */
export function useLineLift(lift: LineLift, enabled: boolean, by: LiftedBy): ViewProps {
  const latest = useRef({ lift, enabled, by });
  latest.current = { lift, enabled, by };
  const held = useRef<Held | null>(null);
  return useMemo(() => {
    const letGo = () => {
      if (held.current?.timer) clearTimeout(held.current.timer);
      held.current = null;
    };
    const liftNow = (now: Held) => {
      if (now.lifted) return;
      if (now.timer) clearTimeout(now.timer);
      now.timer = null;
      now.lifted = true;
      latest.current.lift.lifted(now.at);
    };
    const moved = (dx: number, dy: number) => Math.hypot(dx, dy) > liftSlop;
    const responder = PanResponder.create({
      onMoveShouldSetPanResponderCapture: (event, { dx, dy }) => {
        const now = held.current;
        if (!now || event.nativeEvent.touches.length > 1) return false;
        return now.lifted || (latest.current.by === "grip" && moved(dx, dy));
      },
      onPanResponderGrant: () => {
        const now = held.current;
        if (!now) return;
        now.moving = true;
        liftNow(now);
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, { moveX, moveY }) =>
        latest.current.lift.dragged({ x: moveX, y: moveY }),
      onPanResponderRelease: (_, { moveX, moveY }) => {
        letGo();
        latest.current.lift.dropped({ x: moveX, y: moveY });
      },
      onPanResponderTerminate: () => {
        letGo();
        latest.current.lift.cancelled();
      },
    });
    const ended = () => {
      const was = held.current;
      if (!was || was.moving) return;
      letGo();
      if (was.lifted) latest.current.lift.dropped(was.at);
    };
    return {
      ...responder.panHandlers,
      onTouchStart: (event: GestureResponderEvent) => {
        letGo();
        if (!latest.current.enabled || event.nativeEvent.touches.length > 1) return;
        const { pageX, pageY } = event.nativeEvent;
        const at = { x: pageX, y: pageY };
        const touched: Held = { timer: null, at, lifted: false, moving: false };
        touched.timer = setTimeout(() => {
          if (held.current === touched) liftNow(touched);
        }, holdToLift);
        held.current = touched;
      },
      onTouchMove: (event: GestureResponderEvent) => {
        const now = held.current;
        if (!now || now.lifted) return;
        const { pageX, pageY } = event.nativeEvent;
        if (latest.current.by === "hold" && moved(pageX - now.at.x, pageY - now.at.y)) {
          letGo();
        }
      },
      onTouchEnd: ended,
      onTouchCancel: ended,
    };
  }, []);
}
