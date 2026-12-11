import { useMemo, useRef } from "react";
import {
  type GestureResponderEvent,
  type HostInstance,
  PanResponder,
  type ViewProps,
} from "react-native";
import { holdToLift } from "../design/tokens";
import type { Box } from "../page/beside-list";
import type { Point, RowGestures } from "./row-gestures";

const holdSlop = 6;

type Held = {
  timer: ReturnType<typeof setTimeout> | null;
  at: Point;
  row: Box | null;
  lifted: boolean;
  moving: boolean;
};

/** Lets a finger pick a row up by holding it still, then drag it. Until it's picked up, the touch
 *  scrolls the list or taps the row as usual. Returns the props for its view. */
export function useRowDrag(
  gestures: RowGestures,
  enabled: boolean,
): ViewProps & { ref: (view: HostInstance | null) => void } {
  const latest = useRef({ gestures, enabled });
  latest.current = { gestures, enabled };
  const held = useRef<Held | null>(null);
  const view = useRef<HostInstance | null>(null);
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
      onPanResponderMove: (_, { moveX, moveY }) =>
        latest.current.gestures.dragged({ x: moveX, y: moveY }),
      onPanResponderRelease: (_, { moveX, moveY }) => {
        letGo();
        latest.current.gestures.dropped({ x: moveX, y: moveY });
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
      if (was.lifted) latest.current.gestures.dropped(was.at);
    };
    return {
      ...responder.panHandlers,
      ref: (instance: HostInstance | null) => {
        view.current = instance;
      },
      onTouchStart: (event: GestureResponderEvent) => {
        letGo();
        if (!latest.current.enabled || event.nativeEvent.touches.length > 1) return;
        const { pageX, pageY } = event.nativeEvent;
        const timer = setTimeout(() => {
          const now = held.current;
          if (!now) return;
          now.timer = null;
          now.lifted = true;
          latest.current.gestures.lifted(now.at, now.row ?? atPoint(now.at));
        }, holdToLift);
        const at = { x: pageX, y: pageY };
        const touched: Held = { timer, at, row: null, lifted: false, moving: false };
        held.current = touched;
        view.current?.measureInWindow((left, top, width, height) => {
          touched.row = { left, top, width, height };
        });
      },
      onTouchMove: (event: GestureResponderEvent) => {
        const now = held.current;
        if (!now || now.lifted) return;
        const { pageX, pageY } = event.nativeEvent;
        if (Math.hypot(pageX - now.at.x, pageY - now.at.y) > holdSlop) letGo();
      },
      onTouchEnd: ended,
      onTouchCancel: ended,
    };
  }, []);
}

function atPoint({ x, y }: Point): Box {
  return { left: x, top: y, width: 0, height: 0 };
}
