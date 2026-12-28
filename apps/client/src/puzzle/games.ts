import { blanket } from "./blanket/blanket";
import type { Game } from "./game";
import { yarn } from "./yarn/yarn";

/** The games of the daily puzzle, in the order they're listed. */
export const games: readonly Game[] = [yarn, blanket];
