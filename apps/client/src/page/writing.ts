import { createContext, useContext } from "react";

import type { Point } from "./sheet-camera";

/** Whether the Pencil is writing on the page a layout holds: `wrote` hears each stroke it writes,
 *  with the point on the page where it lifted, or erases, and `writing` says whether it wrote
 *  within `pageZoom.writing`, while only a swipe from the page's edge turns it. */
export type Writing = { wrote: (lifted?: Point) => void; writing: () => boolean };

/** How the page inside hears that the Pencil writes on it, where its layout listens. */
export const WritingContext = createContext<Writing | null>(null);

/** Who hears that the Pencil writes on this view's page, if anyone does. */
export function useWriting(): Writing | null {
  return useContext(WritingContext);
}
