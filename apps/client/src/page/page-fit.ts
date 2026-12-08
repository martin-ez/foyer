import { createContext, useContext } from "react";
import type { Fit, SpreadWidths } from "./sheet-camera";

/** Where a page lies on its desk as it opens: how wide it is and how far down its top is, in screen
 *  points, and how tall the desk is. */
export type FittedPage = { width: number; top: number; deskHeight: number };

/** How a page beside a list spreads to the whole width as two fingers zoom it: how wide it is on
 *  the screen now, which its column follows, whether the layout moved it there on its own, as
 *  after a button, rather than the fingers, and who is told how wide the fingers make it. */
export type PageSpreading = SpreadWidths & {
  width: number;
  byLayout: boolean;
  onWidth: (width: number) => void;
};

/** How the page of a view opens on its desk, with the room beside it, the parts fitted across and
 *  down it and the point across it it opens at that `Desk` says, and who is told where the page
 *  lies then, such as the bar above it, which is as wide as the page. A page beside a list also
 *  says how it spreads. */
export type PageFitting = {
  fit: Fit;
  aside?: number;
  across?: number;
  down?: number;
  from?: number;
  onFitted?: (page: FittedPage) => void;
  spread?: PageSpreading;
};

/** How the pages inside open on their desk: whole, unless a layout says otherwise. */
export const PageFitContext = createContext<PageFitting>({ fit: "page" });

/** How the page of this view opens on its desk, and who is told where it lies then. */
export function usePageFitting(): PageFitting {
  return useContext(PageFitContext);
}
