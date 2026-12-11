import type { GestureResponderEvent } from "react-native";

/** A finger on the screen: where it first touched, in points from the window's top-left corner,
 *  when, in milliseconds as the touch's events tell it, and how far it has moved since. */
export type Finger = { x: number; y: number; since: number; dx: number; dy: number };

/** The finger of a touch, from its event's history, so that a drag measures from where the finger
 *  touched rather than from where it was when the drag took hold of it. */
export function fingerOf(event: GestureResponderEvent): Finger {
  const { touchHistory, nativeEvent } = event;
  const touch =
    touchHistory.touchBank[touchHistory.indexOfSingleActiveTouch] ??
    touchHistory.touchBank.find((record) => record?.touchActive);
  if (!touch) {
    return {
      x: nativeEvent.pageX,
      y: nativeEvent.pageY,
      since: nativeEvent.timestamp,
      dx: 0,
      dy: 0,
    };
  }
  return {
    x: touch.startPageX,
    y: touch.startPageY,
    since: touch.startTimeStamp,
    dx: touch.currentPageX - touch.startPageX,
    dy: touch.currentPageY - touch.startPageY,
  };
}
