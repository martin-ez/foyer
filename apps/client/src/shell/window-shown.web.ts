import type { Shown } from "../design/edge-scroll";

/** The part of the window that shows, in its points from its top: the browser's visual viewport,
 *  which ends above a phone's keyboard. */
export function shownOfWindow(): Shown {
  const viewport = window.visualViewport;
  if (!viewport) return { top: 0, bottom: window.innerHeight };
  return { top: viewport.offsetTop, bottom: viewport.offsetTop + viewport.height };
}
