import { createContext, use } from "react";

/** A paper over a view's list on a phone, which a pan down from its page's top pulls off: `hold`
 *  once the pan, touched at `since`, has gone `dy` points down, `follow` as it goes on, and `letGo`
 *  at the finger's speed, each at `time`, in milliseconds. */
export type PaperPull = {
  hold: (dy: number, time: number, since: number) => void;
  follow: (dy: number, time: number) => void;
  letGo: (time: number) => void;
};

/** The pull of the paper the page lies on, given by the layout that laid the paper over a list. */
export const PaperPullContext = createContext<PaperPull | null>(null);

/** The pull of the paper the calling page lies on, or null when it lies on none. */
export function usePaperPull(): PaperPull | null {
  return use(PaperPullContext);
}

/** How far a pan moves before it's taken as a pull or a pan of the page. */
export const pullAfterPoints = 8;
