import items from "../data/items.json" with { type: "json" };
import pictures from "../data/pictures.json" with { type: "json" };
import searches from "../data/searches.json" with { type: "json" };

/** Something in the made-up household. `in` is the item it lives inside, when it's inside one, and a
 *  line that starts with "# " is a heading. */
export type Item = {
  id: string;
  space: string;
  in?: string;
  title: string;
  task?: boolean;
  done?: boolean;
  date?: string;
  lines?: string[];
};

/** A picture on an item's page. `shows` and `words` say what is in it, for whoever judges the
 *  answers, and a search never gets them. A photo without a `source` was made for this. */
export type Picture = {
  id: string;
  on: string;
  file: string;
  kind: "photo" | "document" | "drawing";
  shows: string;
  words?: string;
  source?: { page: string; by: string; licence: string };
};

/** What someone typed, and the moments they did. `wanted` holds the ids of what they were after, any
 *  of which will do, and `related` what is worth showing too. */
export type Search = {
  id: string;
  typed: string;
  moments: { by: string; moment: string; hoping: string }[];
  half: "choosing" | "reporting";
  wanted: string[];
  related: string[];
};

/** A made-up household with searches for it, and what each should find. */
export type Benchmark = { items: Item[]; pictures: Picture[]; searches: Search[] };

export const benchmark = { items, pictures, searches } as Benchmark;
