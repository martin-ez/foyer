import type { ItemIcon } from "./icons";

/** What stands in front of an item: a task's ring, a document's page, a leaf with the day of
 *  something that has one, or the picture someone chose. */
export type Mark =
  | { kind: "ring" }
  | { kind: "page" }
  | { kind: "day"; day: number }
  | { kind: "icon"; icon: ItemIcon };
