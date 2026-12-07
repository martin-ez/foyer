/** What a row in a list hears as someone holds it and drags it up or down, in points. */
export type RowGestures = {
  /** The row was held long enough to pick it up. */
  lifted(): void;
  /** The row is being dragged, `by` this far down from where it was picked up. */
  dragged(by: number): void;
  /** The row was let go `by` this far down from where it was picked up. */
  dropped(by: number): void;
  /** The drag stopped without the row being let go, as when the system takes the touch. */
  cancelled(): void;
};

/** How long a finger holds a row still, in milliseconds, before it picks the row up. */
export const holdToLift = 400;
