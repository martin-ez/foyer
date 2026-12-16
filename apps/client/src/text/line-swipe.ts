import { useMemo, useRef } from "react";
import { PanResponder, type ViewProps } from "react-native";
import { type LineSwipe, swipeSlop } from "./line-swiping";

/** Lets a finger swipe along a line once it moves more sideways than up or down, taking the touch
 *  from the line's field. Returns the props for the line's view. */
export function useLineSwipe(swipe: LineSwipe, enabled: boolean): ViewProps {
  const latest = useRef({ swipe, enabled });
  latest.current = { swipe, enabled };
  return useMemo(() => {
    const responder = PanResponder.create({
      onMoveShouldSetPanResponderCapture: (event, { dx, dy }) =>
        latest.current.enabled &&
        event.nativeEvent.touches.length <= 1 &&
        Math.abs(dx) > swipeSlop &&
        Math.abs(dx) > 2 * Math.abs(dy),
      onPanResponderMove: (_, { dx }) => latest.current.swipe.moved(dx),
      onPanResponderRelease: () => latest.current.swipe.ended(),
      onPanResponderTerminate: () => latest.current.swipe.ended(),
      onPanResponderTerminationRequest: () => false,
    });
    return responder.panHandlers;
  }, []);
}
