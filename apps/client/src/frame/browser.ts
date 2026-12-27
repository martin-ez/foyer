import type { Slide } from "@foyer/shared";
import type { Entry } from "./browser-history";
import type { LastPlace } from "./opening";

/** What the places in Foyer need of the browser: its address, its history, and what it keeps for
 *  this tab and for this device. */
export type Browser = {
  /** The path of the address the browser is at. */
  pathname(): string;
  /** Where the entry the browser is at is in Foyer's entries, or null when it's not one yet. */
  at(): number | null;
  push(at: number, address: string): void;
  replace(at: number, address: string): void;
  go(by: number): void;
  /** Calls `popped` when the browser has gone to another entry, with whether it already showed the
   *  move itself, as some do for a swipe. */
  whenPopped(popped: (shownAlready: boolean) => void): void;
  /** Calls `left` as the page goes out of sight, and `back` as it comes into sight again. */
  whenSeen(seen: { left: () => void; back: () => void }): void;
  /** Foyer's entries in this tab, as it kept them. */
  entries: Kept<Entry[]>;
  /** Where someone last was on this device. */
  lastPlace: Kept<LastPlace>;
  /** The pages someone opened lately on this device. */
  openedLately: Kept<string[]>;
  /** The puzzles this device has made, as `writePuzzle` writes them, by the day each is of. */
  madePuzzles: Kept<Record<string, string>>;
  /** The puzzle someone left halfway on this device. */
  halfwayPuzzle: Kept<HalfwayPuzzle>;
  now(): number;
};

/** The slides a member has made of the puzzle of a day. */
export type HalfwayPuzzle = { memberId: string; day: string; slides: readonly Slide[] } | null;

/** Something the browser keeps, which it may refuse to, or lose. */
export type Kept<Value> = { read(): Value | null; write(value: Value): void };
