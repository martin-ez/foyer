import type { Game } from "./game";

type Named = Pick<Game, "id">;

/** What the page of the daily puzzle goes by. */
export const puzzlePageId = "puzzle";

/** What the page of one of the `games` goes by. The only game there is has the page of the daily
 *  puzzle for itself. */
export function gamePageId(games: readonly Named[], { id }: Named): string {
  return games.length === 1 ? puzzlePageId : id;
}

/** The game that the page `id` is of, or null when it's of none. */
export function gameAt<One extends Named>(games: readonly One[], id: string): One | null {
  return games.find((game) => gamePageId(games, game) === id) ?? null;
}
