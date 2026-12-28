import type { Kept, LeftHalfway } from "../frame/browser";
import { Store } from "../frame/store";
import type { Game } from "./game";

/** Whose puzzle something is about, and of which day. */
export type PuzzleOfDay = { memberId: string; day: string };

/** The boards left halfway, by their game. */
export type BoardsLeft = Readonly<Record<string, LeftHalfway>>;

/** The boards someone left halfway on this device, one for each game, which go on where they were for
 *  as long as their day lasts. Nothing else hears of them. */
export class Halfway {
  /** The boards as this window knows them. */
  readonly boards: Store<BoardsLeft>;
  readonly #kept: Kept<BoardsLeft>;

  constructor(kept: Kept<BoardsLeft>) {
    this.#kept = kept;
    this.boards = new Store(boardsIn(kept.read()));
  }

  /** What a member left of a game's puzzle, or null when that's nothing, or doesn't fit it. */
  leftOf<Puzzle, Left>(
    game: Pick<Game<Puzzle, Left>, "id" | "leftOf">,
    puzzle: Puzzle,
    of: PuzzleOfDay,
  ): Left | null {
    const boards = this.#read();
    return isLeft(boards, game.id, of) ? game.leftOf(puzzle, boards[game.id]?.left) : null;
  }

  /** Keeps what a member left of a game's puzzle, in place of any other of that game, or lets go of it
   *  for null. */
  keep(game: Pick<Game, "id">, { memberId, day }: PuzzleOfDay, left: unknown) {
    const { [game.id]: _, ...others } = this.#read();
    this.#write(left === null ? others : { ...others, [game.id]: { memberId, day, left } });
  }

  /** Lets go of the puzzles of the days before `today`. */
  goOnTo(today: string) {
    const all = Object.entries(this.#read());
    const left = all.filter(([, { day }]) => day === today);
    if (left.length < all.length) this.#write(Object.fromEntries(left));
  }

  /** Forgets them all, as when someone signs out. */
  forget() {
    this.#write({});
  }

  #read(): BoardsLeft {
    return boardsIn(this.#kept.read());
  }

  #write(boards: BoardsLeft) {
    this.boards.set(boards);
    this.#kept.write(boards);
  }
}

/** Whether a member left a game's puzzle halfway. */
export function isLeft(boards: BoardsLeft, id: string, { memberId, day }: PuzzleOfDay): boolean {
  const board = boards[id];
  return board?.day === day && board.memberId === memberId;
}

function boardsIn(kept: unknown): BoardsLeft {
  if (typeof kept !== "object" || kept === null) return {};
  const { slides, ...one } = kept as Partial<Omit<LeftHalfway, "left">> & { slides?: unknown };
  const all = slides === undefined ? kept : { yarn: { ...one, left: slides } };
  return Object.fromEntries(Object.entries(all).filter(([, board]) => isBoard(board)));
}

function isBoard(board: Partial<LeftHalfway> | null): board is LeftHalfway {
  return typeof board?.memberId === "string" && typeof board.day === "string";
}
