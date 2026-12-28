import type { Hue } from "./colours";
import type { Icon } from "./icons";
import type { ItemIcon } from "./item-icons";

/** What stands in front of an item: a task's ring, a document's page, a leaf with the day of
 *  something that has one, the picture someone chose, a habit's check until it has one, for what's
 *  in the Budget, a square of the colour of its kind, or the outline of a game. */
export type Mark =
  | { kind: "ring" }
  | { kind: "page" }
  | { kind: "day"; day: number }
  | { kind: "icon"; icon: ItemIcon }
  | { kind: "habit" }
  | { kind: "square"; hue: Hue }
  | { kind: "game"; icon: Icon };
