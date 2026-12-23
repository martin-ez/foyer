import { Motion } from "../design/motion";
import { track } from "../design/moved-look";
import { movesAreInstant } from "../design/reduced-motion";
import { paces } from "../design/tokens";
import { instantStage, type Setting, type Stage, stageOf } from "./stage";

const comesFrom = 24;

/** Sets a page coming up a little over the one below as it fades in, or going back the same way. */
export function openingStage({ above, up }: Setting): Stage {
  const { page, moved } = above;
  const motion = new Motion(up ? 1 : 0);
  if (!page || !moved || movesAreInstant()) return instantStage(motion);
  const { fade } = paces;
  return stageOf(motion, fade, fade, [
    motion.bind(page, { opacity: track(0, 1) }),
    motion.bind(moved, { translateY: track(comesFrom, 0) }),
  ]);
}
