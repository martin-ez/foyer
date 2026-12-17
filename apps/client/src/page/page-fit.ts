import { createContext, useContext } from "react";
import type { Fit, SpreadWidths } from "./sheet-camera";

/** Where a page lies on its desk as it opens: how wide it is, and how far in its left edge and down
 *  its top are, in screen points, and how tall the desk is. */
export type FittedPage = { width: number; left: number; top: number; deskHeight: number };

/** How a page zooms in steps as two fingers spread it: how wide it is on the screen now, whether
 *  its layout moved it there, as after a button or while it settles, rather than the fingers, and
 *  who is told what the fingers do to it. */
export type PageSpreading = SpreadWidths & {
  width: number;
  /** How wide the page is edge to edge, past which it's zoomed in. */
  edge: number;
  /** How far down the desk the strip over it reaches, as much of it as shows. */
  covered: number;
  byLayout: boolean;
  /** Told how wide the fingers make the page at `time`, in milliseconds on their touches' clock. */
  onWidth: (width: number, time: number) => void;
  /** Told the fingers let go of the page at `time`, for it to settle at a step. */
  onLetGo: (time: number) => void;
  /** Told a touch caught the page, which stops it where it is while it settles. */
  onCatch: () => void;
  /** Told a finger tapped the page twice, which takes it edge to edge and back. */
  onDoubleTap: () => void;
};

/** How the page of a view opens on its desk, as `Desk` says, and who is told where the page lies
 *  then, such as the bar above it, which is as wide as the page. A page that zooms in steps also
 *  says how it spreads, with the desk's `margin`, which shrinks to none edge to edge. */
export type PageFitting = {
  fit: Fit;
  aside?: number;
  across?: number;
  down?: number;
  from?: number;
  margin?: number;
  onFitted?: (page: FittedPage) => void;
  spread?: PageSpreading;
};

/** How the pages inside open on their desk: whole, unless a layout says otherwise. */
export const PageFitContext = createContext<PageFitting>({ fit: "page" });

/** How the page of this view opens on its desk, and who is told where it lies then. */
export function usePageFitting(): PageFitting {
  return useContext(PageFitContext);
}
