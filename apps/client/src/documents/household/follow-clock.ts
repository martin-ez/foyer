import { followSight } from "../frame/sight";
import { lookAtClock } from "./clock";

/** Keeps the clock right until the function it gives is called. A new day shows once someone comes
 *  back to the app, or touches it, which the app's own root tells the clock of. */
export function followClock(): () => void {
  lookAtClock();
  return followSight(lookAtClock);
}
