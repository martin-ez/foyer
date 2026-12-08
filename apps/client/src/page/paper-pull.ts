import { createContext, use } from "react";

/** A paper lying over a view's list on a phone, which a pan down that starts with its page at its
 *  top pulls off: `move` follows the pan `dy` points down so far, and `letGo` ends it, moving down at
 *  `speed` points a millisecond. */
export type PaperPull = {
  move: (dy: number) => void;
  letGo: (dy: number, speed: number) => void;
};

/** The pull of the paper the page lies on, given by the layout that laid the paper over a list. */
export const PaperPullContext = createContext<PaperPull | null>(null);

/** The pull of the paper the calling page lies on, or null when it lies on none. */
export function usePaperPull(): PaperPull | null {
  return use(PaperPullContext);
}

/** How far a pan moves before it's taken as a pull or a pan of the page. */
export const pullAfterPoints = 8;
