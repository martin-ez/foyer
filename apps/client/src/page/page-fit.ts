import { createContext, useContext } from "react";
import type { Fit } from "./sheet-camera";

/** Where a page lies on its desk as it opens: how wide it is and how far down its top is, in screen
 *  points, and how tall the desk is. */
export type FittedPage = { width: number; top: number; deskHeight: number };

/** How the page of a view opens on its desk, the room the desk leaves at the page's left for what
 *  the view prints beside it, such as a day's hours, how much of the page's width a fit by its
 *  width fits across the desk, such as a day page's left column, and who is told where the page
 *  lies then, such as the bar above it, which is as wide as the page. */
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
