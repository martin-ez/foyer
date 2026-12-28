import type { Track } from "../../design/moved-look";
import { paces } from "../../design/tokens";

/** How far through the end of a blanket a moment is, so many milliseconds after its start. */
export function partOfEnd(after: number): number {
  return Math.min(1, after / paces.blanketEnds.duration);
}

/** A track that goes from 0 to 1 in a part of the end of a blanket. */
export function trackOfEnd({ after, lasts }: { after: number; lasts: number }): Track {
  return { at: [partOfEnd(after), partOfEnd(after + lasts)], is: [0, 1] };
}
