import type { Game } from "./game";

/** What the page of the daily puzzle goes by, where someone picks a game. Each game's page goes by
 *  the game's own id. */
export const puzzlePageId = "puzzle";

/** The game that the page `id` is of, or null when it's of none. */
export function gameAt<One extends Pick<Game, "id">>(
  games: readonly One[],
  id: string,
): One | null {
  return games.find((game) => game.id === id) ?? null;
}
