import type { Hue } from "../design/colours";

/** What stands under an item's name: when it is and how `often` it comes, in red when that's `late`,
 *  and the space it's in, in a list that mixes spaces, which comes first when it's `spaceFirst`. */
export type Details = {
  when?: string;
  often?: string;
  late?: boolean;
  space?: { name: string; hue: Hue };
  spaceFirst?: boolean;
};
