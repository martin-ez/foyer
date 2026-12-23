import { Store } from "./store";

/** Somewhere beside the pages of a wide screen that takes rows someone holds: a `place` of the
 *  menu, such as Today or a space, or the block of a `level` above. `top` is how far down the
 *  window it is. */
export type DropSpot = { kind: "place" | "level"; id: string; top: number };

/** The spot that held rows are over, or null while they're elsewhere. */
export const droppingOn = new Store<DropSpot | null>(null);
