import type { PageSize } from "@foyer/shared";
import type { PagePart, Point } from "./sheet-camera";

/** What letting go of a sticker off its page does: it `peels` off, it `springs back` to where it
 *  was, as an item's place under the page's item does, or it `stays on`, kept within the page
 *  wherever it's let go, as on a calendar's page. */
export type OffPage = "peels" | "springs back" | "stays on";

/** Whether a finger at `at`, in a page's points, is off the page, where letting go of a sticker
 *  takes it off: off the page's paper, onto the desk around it, or within `edge` points of the edge
 *  of the part of the page the desk shows, `shown`, such as the screen's edge on a phone. */
export function offThePage(
  at: Point,
  page: PageSize,
  shown: PagePart | null,
  edge: number,
): boolean {
  if (at.x < 0 || at.y < 0 || at.x > page.width || at.y > page.height) return true;
  if (!shown) return false;
  return (
    at.x < shown.x + edge ||
    at.y < shown.y + edge ||
    at.x > shown.x + shown.width - edge ||
    at.y > shown.y + shown.height - edge
  );
}
