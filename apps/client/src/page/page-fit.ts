import { createContext, useContext } from "react";
import type { Fit } from "./sheet-camera";

/** Where a page lies on its desk as it opens: how wide it is and how far down its top is, in screen
 *  points, and how tall the desk is. */
export type FittedPage = { width: number; top: number; deskHeight: number };

/** How the page of a view opens on its desk, with the room beside it and the part fitted across it
 *  that `Desk` says, and who is told where the page lies then, such as the bar above it, which is
 *  as wide as the page. */
export type PageFitting = {
  fit: Fit;
  aside?: number;
  across?: number;
  onFitted?: (page: FittedPage) => void;
};

/** How the pages inside open on their desk: whole, unless a layout says otherwise. */
export const PageFitContext = createContext<PageFitting>({ fit: "page" });

/** How the page of this view opens on its desk, and who is told where it lies then. */
export function usePageFitting(): PageFitting {
  return useContext(PageFitContext);
}
