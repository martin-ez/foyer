import type { GestureResponderEvent, ViewProps } from "react-native";
import { staysWithin } from "../frame/finger";

let isKept = false;
let from: { x: number; y: number } | null = null;
const followers = new Set<() => void>();

/** Calls `tapped` after a tap that does nothing with the caret, on anything that isn't among what
 *  `keepsTyping`, until what it gives is called. */
export function followTapsElsewhere(tapped: () => void): () => void {
  followers.add(tapped);
  return () => followers.delete(tapped);
}

/** Keeps someone typing when they tap a view. */
export const keepsTyping: ViewProps = {
  onTouchStart: () => {
    isKept = true;
  },
};

/** Notes that a finger came down on the screen, before what it came down on hears of it. */
export function fingerDown({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) {
  isKept = false;
  from = { x: pageX, y: pageY };
}

/** Notes that a finger left the screen, once what it pressed has done its part. */
export function fingerUp({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) {
  if (!from || isKept) return;
  if (Math.hypot(pageX - from.x, pageY - from.y) > staysWithin) return;
  for (const tapped of [...followers]) tapped();
}
