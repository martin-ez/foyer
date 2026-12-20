import { createContext } from "react";
import { sizes } from "../design/tokens";

const { handle } = sizes.typing;

/** How wide the handle in a line's margin is where it has the room: its +, its grip and the gap
 *  before the line, in screen points. */
export const handleWidth = handle.add + handle.grip + handle.gap;

/** How many screen points lie before the start of the lines typed in a place, on the screen and
 *  inside what clips them, for the handle in their margin. Unsaid, the handle has its room. */
export const HandleRoom = createContext(Number.POSITIVE_INFINITY);

/** How wide the handle's +, grip and gap before the line are, in screen points. */
export type HandleFit = { add: number; grip: number; gap: number };

/** The handle laid out in `room` screen points before its line: as drawn where it fits, else with
 *  a narrower gap, then none and its + and grip narrowed alike, the + never below its picture. */
export function handleFit(room: number): HandleFit {
  const buttons = handle.add + handle.grip;
  if (room >= buttons) {
    return { add: handle.add, grip: handle.grip, gap: Math.min(handle.gap, room - buttons) };
  }
  const shared = Math.max(0, room);
  const add = Math.min(shared, Math.max(sizes.icon.round, (shared * handle.add) / buttons));
  return { add, grip: shared - add, gap: 0 };
}

/** How far a list whose lines start `margin` points in from its side reaches into the `desk`
 *  beside it, to give the handle its room while the lines stay where they are. */
export function reachForHandle(margin: number, desk: number): number {
  return Math.max(0, Math.min(handleWidth - margin, desk));
}
