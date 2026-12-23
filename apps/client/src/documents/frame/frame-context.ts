import { createContext, use } from "react";
import type { Library } from "./library";
import type { Places } from "./places";
import type { Step, Trail } from "./trail";

/** What the views of the frame share. */
export type FrameParts = {
  /** Every page there is. */
  library: Library;
  /** Where someone is. */
  places: Places;
  /** Opens a page from the one a view is on, from its `row` there or by a link. On a wide screen it
   *  opens beside that one, which someone who `stays` goes on with. */
  open: (id: string, way: Exclude<Step["way"], "place">, row?: string, stays?: boolean) => void;
  /** Draws a page out of sight while the touch that opens it lands, so that it opens at once. Views
   *  leave out `from`, which is the page they're on. */
  prepare: (id: string, way: Exclude<Step["way"], "place">, from?: string) => void;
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
