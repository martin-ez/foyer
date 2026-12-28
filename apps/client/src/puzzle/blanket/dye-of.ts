import type { Blanket } from "@foyer/shared";
import type { Dye } from "../../design/cloth";

/** The colour of a cloth: each has its own, but the two parts of the long one, which share theirs. */
export function dyeOf({ cloths, twist }: Blanket, index: number): Dye {
  return twist?.is === "scissors" ? Math.min(index, cloths.length) : index;
}
