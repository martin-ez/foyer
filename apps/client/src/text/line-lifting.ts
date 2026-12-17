/** A point in the window, in points from its top-left corner. */
export type WindowPoint = { x: number; y: number };

/** What a line hears as someone lifts it and moves it, with where the finger or the pointer is in
 *  the window. */
export type LineLift = {
  /** The line was lifted, the finger or the pointer `at` this point. */
  lifted(at: WindowPoint): void;
  /** The line is being moved, now `at` this point. */
  dragged(at: WindowPoint): void;
  /** The line was let go `at` this point. */
  dropped(at: WindowPoint): void;
  /** The move stopped without the line being let go, as when the system takes the touch. */
  cancelled(): void;
};

/** What lifts a line: a finger or a mouse holding the line still, or its grip, which a pointer
 *  lifts as soon as it moves, or a finger holding it still. */
export type LiftedBy = "hold" | "grip";

/** How far a finger or a pointer moves, in points, before holding stops counting, or before the
 *  grip lifts its line. */
export const liftSlop = 6;
