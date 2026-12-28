import { followSight, isInSight } from "./sight";
import { wholePage } from "./whole-page";

/** Calls `back` once each time someone comes back to Foyer from another tab, window or app, until
 *  what it gives is called. */
export function followComingBack(back: () => void): () => void {
  const page = wholePage();
  let isAway = !isInSight();
  const left = () => {
    isAway = true;
  };
  const look = () => {
    if (!isInSight()) return left();
    if (!isAway) return;
    isAway = false;
    back();
  };
  const leaveSight = followSight(look);
  page?.addEventListener("blur", left);
  page?.addEventListener("focus", look);
  return () => {
    leaveSight();
    page?.removeEventListener("blur", left);
    page?.removeEventListener("focus", look);
  };
}
