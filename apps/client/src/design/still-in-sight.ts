import { followSight, isInSight } from "../frame/sight";
import { whenStill } from "./stillness";

/** Runs `work` that draws, once nothing has moved for a moment and Foyer is in sight, since the iPad
 *  draws nothing out of sight. Gives a function that drops the work if it hasn't run. */
export function whenStillInSight(work: () => void): () => void {
  let unfollow = () => {};
  const drop = whenStill(() => {
    if (isInSight()) return work();
    unfollow = followSight(() => {
      unfollow();
      work();
    });
  });
  return () => {
    drop();
    unfollow();
  };
}
