import { createContext, use } from "react";
import type { Library } from "./library";
import type { Places } from "./places";
import type { Trail } from "./trail";

/** What the views of the frame share. */
export type FrameParts = {
  /** Every page there is. */
  library: Library;
  /** Where someone is. */
  places: Places;
  /** Draws a page out of sight while the touch that opens it lands, so that it opens at once. */
  prepare: (id: string, way: "row" | "link") => void;
  openMenu: () => void;
  openSearch: () => void;
};

const nothing = null as unknown as FrameParts;

export const FrameContext = createContext<FrameParts>(nothing);

/** What the views of the frame share. */
export function useFrame(): FrameParts {
  return use(FrameContext);
}

/** The way someone came to the page a view is on. */
export const PageTrailContext = createContext<Trail>([{ id: "today", way: "place" }]);
