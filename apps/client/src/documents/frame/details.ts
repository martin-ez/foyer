import type { Hue } from "../design/colours";

/** What stands under an item's name: when it is, in red when that's `late`, and the space it's in,
 *  in a list that mixes spaces. */
export type Details = { when?: string; late?: boolean; space?: { name: string; hue: Hue } };
