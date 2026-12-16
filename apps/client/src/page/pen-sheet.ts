import { createContext, useContext } from "react";
import type { Camera } from "./sheet-camera";

/** Where a pen was on a page, in the page's points, and what it told there. */
export type PenPoint = {
  x: number;
  y: number;
  /** When, in milliseconds by the page's clock. */
  time: number;
  /** How hard it pressed, from 0 to 1. */
  pressure: number;
  /** How far it leans from flat, in radians, when it can tell. */
  altitude?: number;
  /** Which way it points from its tip, in radians from the page's right towards its bottom, when
   *  it can tell. */
  azimuth?: number;
};

/** A pen touching down on a page, moving or lifting, with the points it passed through since it
 *  last moved, whether it's erasing with its own eraser, and how many screen points one of the
 *  page's points takes. A pen whose touch is cancelled has no points. */
export type PenTouch = {
  phase: "down" | "move" | "up" | "cancel";
  points: readonly PenPoint[];
  erasing: boolean;
  zoom: number;
};

/** Hears a pen on the page, and says as it touches down whether it writes, which keeps its touch
 *  from moving the page or reaching what's on it. */
export type PenListener = (touch: PenTouch) => boolean;

/** The page a pen writes on, on the web: where the page lies on the screen, and a way to hear a pen
 *  on it, until the returned function is called. */
export type PenSheet = { camera: Camera; listen: (listener: PenListener) => () => void };

/** How a page on the web lets the views over it hear a pen. */
export const PenSheetContext = createContext<PenSheet | null>(null);

/** The page a pen writes on, if this is over one on the web. */
export function usePenSheet(): PenSheet | null {
  return useContext(PenSheetContext);
}
