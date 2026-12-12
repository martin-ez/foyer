import type { Place } from "../cards/card-contents";
import { samePlace } from "../cards/card-order";
import { restAfterLetGo } from "../design/letting-go";
import type { LetGoPoint } from "../design/tokens";

/** Which way along the row of places a swipe goes: on to the next place, `1`, as a finger moving
 *  left brings it in from the right, or back to the one before, `-1`, from the left. */
export type Way = 1 | -1;

/** The place beside `place` in the row of places `places`, the way `way` goes, or null at the
 *  row's end, or when `place` isn't in the row, as an archived space isn't. */
export function placeBeside(places: readonly Place[], place: Place, way: Way): Place | null {
  const at = places.findIndex((each) => samePlace(each, place));
  if (at < 0) return null;
  return places[at + way] ?? null;
}

/** The way a finger that has moved `along` the title row points, as a share of its width, positive
 *  to the right: left, on to the next place, and right, back to the one before. Null while it
 *  hasn't moved. */
export function wayOf(along: number): Way | null {
  if (along < 0) return 1;
  if (along > 0) return -1;
  return null;
}

/** Where a swipe along the title row can come to rest, as shares of the row's width: where it
 *  lay, and a whole width toward each place there is beside it, `before` to the right and
 *  `after` to the left. */
export function swipeRests(before: boolean, after: boolean): number[] {
  return [...(after ? [-1] : []), 0, ...(before ? [1] : [])];
}

/** The way a swipe let go of at `along`, moving `speed` shares of the row's width a millisecond,
 *  goes on to a place, among `rests`: past `letGoAt` of the way, or flicked that way. Null when
 *  it comes back to the place it was on. */
export function wayAfterSwipe(
  rests: readonly number[],
  along: number,
  speed: number,
  letGoAt: LetGoPoint,
): Way | null {
  return wayOf(restAfterLetGo(rests, 0, along, speed, letGoAt));
}
