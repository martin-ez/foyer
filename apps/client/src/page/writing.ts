import { createContext, useContext } from "react";

/** Whether the Pencil is writing on the page a layout holds: `wrote` hears each stroke it writes
 *  or erases, and `writing` says whether it wrote within `pageZoom.writing`, while only a swipe
 *  from the page's edge turns it. */
export type Writing = { wrote: () => void; writing: () => boolean };

/** How the page inside hears that the Pencil writes on it, where its layout listens. */
export const WritingContext = createContext<Writing | null>(null);

/** Who hears that the Pencil writes on this view's page, if anyone does. */
export function useWriting(): Writing | null {
  return useContext(WritingContext);
}
