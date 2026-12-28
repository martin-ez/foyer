import type { ExplainedOnce, GameName, SolvedGame } from "@foyer/shared";
import type { ReactNode, RefObject } from "react";
import type { HostInstance } from "react-native";
import type { Hue } from "../design/colours";
import type { Icon } from "../design/icons";
import type { Store } from "../frame/store";

/** A game of the daily puzzle: everything about it that the others don't share. `Puzzle` is one of
 *  its days, `Left` is what's kept of one left halfway, and `Played` one that someone plays. */
export interface Game<Puzzle = unknown, Left = unknown, Played extends Play = Play> {
  /** What its page, what's kept of it and what's solved of it go by. */
  readonly id: GameName;
  readonly name: string;
  /** What it asks for, in a few words. */
  readonly asks: string;
  readonly hue: Hue;
  /** Its outline, in front of its title. */
  readonly icon: Icon;
  /** Its picture, where it's picked, in a drawing of 24 by 24. */
  Picture(): ReactNode;

  /** Makes the puzzle of a day, a little with each step. */
  makePuzzle(day: string): Generator<void, Puzzle>;
  /** Writes a puzzle down, for the device to keep. */
  writePuzzle(puzzle: Puzzle): string;
  /** Reads what `writePuzzle` wrote, or gives null when that isn't of the day. */
  readPuzzle(written: string, day: string): Puzzle | null;
  /** What sets the puzzle of a day apart from a plain one, or null. */
  twistOn(day: string): string | null;

  /** What to explain before a day's puzzle, each once: how to play first, with everything there is to
   *  say about that day, and then what only some days have. */
  explains(day: string): readonly Explanation[];

  /** Starts a puzzle, or goes on from what was `left` of it. */
  play(puzzle: Puzzle, left: Left | null, told: ToldOfPlay<Left>): Played;
  /** What the device kept of a puzzle left halfway, or null when it doesn't fit the puzzle. */
  leftOf(puzzle: Puzzle, kept: unknown): Left | null;

  /** What the page says once it's solved, such as in how many moves. */
  solvedWords(solved: SolvedGame): string;
  /** The board, as large as there's room for. */
  Board(props: BoardProps<Played>): ReactNode;
  /** The board of a day while its puzzle isn't made yet. */
  EmptyBoard(props: { day: string; room: Room }): ReactNode;
}

/** A puzzle someone plays, until it's solved. */
export interface Play {
  /** Whether it's solved, so that nothing moves any more. */
  readonly isOver: boolean;
  /** Whether there's anything to take back. */
  readonly hasBegun: Store<boolean>;
  /** How long a move takes to settle, in milliseconds. */
  readonly settlesIn: number;
  /** Takes the last move back. */
  undo(): void;
  /** Puts everything back as it was before the first move. */
  startOver(): void;
  /** Ends it if what it went on from had solved the puzzle already. */
  look(): void;
}

/** What a puzzle someone plays tells the page around it. */
export type ToldOfPlay<Left> = {
  /** Told what to keep of it after each move, made or taken back, or null when there's nothing. */
  left: (left: Left | null) => void;
  /** Told as soon as a move solves it, while that's still on its way to its place. */
  solved: (solved: SolvedGame) => void;
  /** Says what happened to screen readers. */
  say: (words: string) => void;
};

/** What a game's board needs of the page it's on. */
export type BoardProps<Played extends Play = Play> = {
  /** What the page goes by. */
  name: string;
  play: Played;
  /** Whether someone plays, or only looks at the board. */
  isPlayed: boolean;
  /** How it was solved, which may be on another device, once the page shows that. */
  solved: SolvedGame | null;
  room: Room;
  /** Whether the focus goes to the board as someone starts to play. */
  takesFocus: boolean;
  /** The part of what someone plays that's all there is once it's solved, for a board that has more. */
  stays: RefObject<HostInstance | null>;
};

/** The most room there is for a board, in points, and how wide all of its page is, for one with
 *  something beside it. */
export type Room = { width: number; height: number; across: number };

/** What's explained once, under its name, and all there is to say about it. */
export type Explanation = { name: ExplainedOnce; says: readonly Explained[] };

/** Something a game explains: what it's called, what it says, and what shows it. */
export type Explained = {
  name: string;
  says: string;
  /** Draws what shows it, `width` points wide, by its place among those beside it. */
  shows: (at: { width: number; index: number }) => ReactNode;
};
