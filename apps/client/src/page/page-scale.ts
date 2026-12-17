import { createContext, useContext } from "react";
import type { PagePart } from "./sheet-camera";

/** How many screen points one point of the open page takes now, as it's zoomed. `PageSheet` gives
 *  it to the views on its page, as a function so that zooming doesn't redraw them. */
export const PageScale = createContext<() => number>(() => 1);

/** How many screen points one point of the page takes now. */
export function usePageScale(): () => number {
  return useContext(PageScale);
}

/** How many screen points one point of the open page takes as it's shown: as the page lies now on
 *  the web, and on the iPad as it last came to rest. What a view draws around a page at a size on
 *  the screen, such as the hours beside a day, is drawn that much smaller in the page's points. */
export const SheetScale = createContext(1);

/** How many screen points one point of the open page takes as it's shown. */
export function useSheetScale(): number {
  return useContext(SheetScale);
}

/** The room the desk leaves beside the open page's left edge: its width on the screen, and the
 *  point across the page at its right edge, as the page lies now on the web, and on the iPad as it
 *  last came to rest. */
export const SheetRoom = createContext({ width: 0, at: 0 });

/** The room the desk leaves beside the open page's left edge, as it's shown. */
export function useSheetRoom(): { width: number; at: number } {
  return useContext(SheetRoom);
}

/** The part of the open page the desk shows now, in the page's points, which can reach past its
 *  edges, or null before the desk is laid out. `PageSheet` gives it to the views on its page, as a
 *  function so that moving the page doesn't redraw them. */
export const ShownPart = createContext<() => PagePart | null>(() => null);

/** The part of the open page the desk shows now. */
export function useShownPart(): () => PagePart | null {
  return useContext(ShownPart);
}
