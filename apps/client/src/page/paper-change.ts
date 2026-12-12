import { createContext, use } from "react";
import { restAfterLetGo } from "../design/letting-go";
import { letGoPoints, pageZoom } from "../design/tokens";
import type { Point } from "./sheet-camera";

/** A box on the screen, in points from the window's top-left corner. */
export type ScreenBox = { x: number; y: number; width: number; height: number };

/** Which way two fingers take a page from its fitted size between papers: pinching, it gathers
 *  into the paper around it; spreading, it opens the paper under them. */
export type PaperWay = "gather" | "open";

/** What two fingers do to a page that lies at its fitted size, where they move between papers
 *  rather than zoom, as the Calendar's day, week and month do. Each change gives whether it moved
 *  to another paper. */
export type PaperChange = {
  /** Whether a pinch gathers the page into the paper around it, such as a day into its week. */
  gathers: boolean;
  /** Whether a spread opens the paper under the fingers, such as a day of a week. */
  opens: boolean;
  /** Gathers the page, which lies at `shown` on the screen as the fingers let go. */
  gather: (shown: ScreenBox) => boolean;
  /** Opens the paper at `at`, in the page's points, which lies at `shown` on the screen as the
   *  fingers let go. */
  open: (at: Point, shown: ScreenBox) => boolean;
};

/** What two fingers do to the pages inside from their fitted size, given by a view whose papers
 *  they move between. */
export const PaperChangeContext = createContext<PaperChange | null>(null);

/** What two fingers do to the calling page from its fitted size, or null when they only zoom it. */
export function usePaperChange(): PaperChange | null {
  return use(PaperChangeContext);
}

/** Which way two fingers that started on a page at its fitted size take it, as they first move it
 *  `factor` times its size: between papers where `change` lets them that way, `zoom` where it
 *  doesn't, or null until they've moved it at all. */
export function paperWayOf(change: PaperChange, factor: number): PaperWay | "zoom" | null {
  if (factor === 1) return null;
  if (factor < 1) return change.gathers ? "gather" : "zoom";
  return change.opens ? "open" : "zoom";
}

/** How wide a page `fitted` wide can be while two fingers take it `way` between papers: from its
 *  fitted width to as far as it gathers or opens. */
export function widthsBetweenPapers(
  way: PaperWay,
  fitted: number,
): { smallest: number; largest: number } {
  return way === "gather"
    ? { smallest: fitted * pageZoom.gathered, largest: fitted }
    : { smallest: fitted, largest: fitted * pageZoom.opened };
}

/** Whether a page `fitted` wide, let go of `width` wide as two fingers took it `way`, moves to the
 *  other paper: once past half the way to where it has gathered or opened. */
export function changesPaper(way: PaperWay, fitted: number, width: number): boolean {
  const { smallest, largest } = widthsBetweenPapers(way, fitted);
  const to = way === "gather" ? smallest : largest;
  return restAfterLetGo([smallest, largest], fitted, width, 0, letGoPoints.paper) === to;
}
