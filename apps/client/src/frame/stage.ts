import { Motion } from "../design/motion";
import { track } from "../design/moved-look";
import { movesAreInstant } from "../design/reduced-motion";
import { type Pace, paces } from "../design/tokens";
import type { PageParts, RowParts } from "./parts";

/** One page coming over another, or going off it again: `motion` is 1 when the page above covers
 *  the one below, and 0 when it's gone. */
export type Stage = {
  motion: Motion;
  /** How the page above comes and goes. */
  coming: Pace;
  going: Pace;
  /** Leaves both pages as they are at rest. */
  finish: () => void;
};

/** What a move is made of: the pages `below` and `above`, the row on the one below that leads to
 *  the one above, and the view that covers both while they move. */
export type Setting = {
  below: PageParts;
  above: PageParts;
  row: RowParts | null;
  cover: HTMLElement;
  edgeColour: string;
  /** The page above is on its way off. */
  up: boolean;
  /** The page above is more than one page away. */
  far: boolean;
};

const { link: sliding, fade: fading } = paces;

/** Sets a page sliding over the one with the link to it from the right, while that one moves a
 *  little to the left, or sliding off it again. */
export function linkStage({ below, above, cover, edgeColour, up }: Setting): Stage {
  const motion = new Motion(up ? 1 : 0);
  const { page } = above;
  if (!page || !below.page || movesAreInstant()) return instantStage(motion);
  const { width } = cover.getBoundingClientRect();
  page.style.boxShadow = `-1px 0 0 ${edgeColour}`;
  return stageOf(motion, sliding, sliding, [
    motion.bind(page, { translateX: track(width + 1, 0) }),
    motion.bind(below.page, { translateX: track(0, -width * 0.24) }),
    () => {
      page.style.boxShadow = "";
    },
  ]);
}

/** A page that's over another at once. */
export function instantStage(motion: Motion): Stage {
  return stageOf(motion, fading, fading, []);
}

/** What `motion` moves until its `releases` let go of it, coming and going at those paces. */
export function stageOf(
  motion: Motion,
  coming: Pace,
  going: Pace,
  releases: (() => void)[],
): Stage {
  const finish = () => {
    motion.set(motion.value);
    for (const release of releases.splice(0)) release();
  };
  return { motion, coming, going, finish };
}
