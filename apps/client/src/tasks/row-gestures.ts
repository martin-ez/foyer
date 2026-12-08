import type { Box } from "../page/beside-list";

/** A point in the window, in points from its top-left corner. */
export type Point = { x: number; y: number };

/** What a row in a list hears as someone holds it and drags it, with where the finger or the
 *  pointer is in the window. */
export type RowGestures = {
  /** The row, lying at `row` in the window, was held long enough to pick it up, `at` this point. */
  lifted(at: Point, row: Box): void;
  /** The row is being dragged, now `at` this point. */
  dragged(at: Point): void;
  /** The row was let go `at` this point. */
  dropped(at: Point): void;
  /** The drag stopped without the row being let go, as when the system takes the touch. */
  cancelled(): void;
};

/** How long a finger holds a row still, in milliseconds, before it picks the row up. */
export const holdToLift = 400;
