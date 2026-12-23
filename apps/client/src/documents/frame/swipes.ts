import { useMemo, useRef } from "react";
import { type GestureResponderEvent, PanResponder, type PanResponderInstance } from "react-native";

/** How far from the screen's left edge a finger can start to swipe back, in points. */
export const fromEdge = 28;
const takesAfter = 8;
const quick = 0.35;

/** Where a finger that swipes takes something: `pull` follows it, in points from where it touched,
 *  and `letGo` says whether it went far or fast enough to `go` there. */
export type Swiped = { pull: (points: number) => void; letGo: (go: boolean) => void };

/** Follows a finger that swipes to a side. `start` is asked as the finger sets off, with whether it
 *  came in from the screen's left edge and which way it goes, for what it swipes, or null to leave
 *  it. What's swiped goes once the finger passes `farEnough`. */
export function useSwipes(
  start: (from: { edge: boolean; right: boolean }) => Swiped | null,
  farEnough: () => number,
): PanResponderInstance["panHandlers"] {
  const latest = useRef({ start, farEnough });
  latest.current = { start, farEnough };
  return useMemo(() => {
    let touched = { x: 0, y: 0 };
    let swiped: Swiped | null = null;
    let right = true;
    const moved = ({ nativeEvent }: GestureResponderEvent) => nativeEvent.pageX - touched.x;
    const end = (go: boolean) => {
      swiped?.letGo(go);
      swiped = null;
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: ({ nativeEvent }) => {
        touched = { x: nativeEvent.pageX, y: nativeEvent.pageY };
        return false;
      },
      onMoveShouldSetPanResponderCapture: (event) => {
        const across = moved(event);
        const down = event.nativeEvent.pageY - touched.y;
        if (Math.abs(across) < takesAfter || Math.abs(across) < Math.abs(down) * 1.5) return false;
        right = across > 0;
        swiped = latest.current.start({ edge: touched.x < fromEdge, right });
        return swiped !== null;
      },
      onPanResponderMove: (event) => swiped?.pull(moved(event)),
      onPanResponderRelease: (event, { vx }) => {
        const speed = right ? vx : -vx;
        const across = right ? moved(event) : -moved(event);
        end(speed > quick || (across > latest.current.farEnough() && speed > -quick));
      },
      onPanResponderTerminate: () => end(false),
      onPanResponderTerminationRequest: () => false,
    }).panHandlers;
  }, []);
}
