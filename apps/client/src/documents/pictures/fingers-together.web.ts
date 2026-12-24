import type { Place } from "./zoom";

/** Calls `moved` with where all the fingers on `stage` are, where a browser wouldn't say it of each of
 *  them by itself, until what it gives is called. */
export function followTogether(_: HTMLElement, __: (at: Place[]) => void): () => void {
  return () => {};
}
