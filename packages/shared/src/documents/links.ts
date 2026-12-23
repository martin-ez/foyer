import type { Item } from "../gen/foyer/documents/v1/item_pb";
import { type Line, LineKind } from "../gen/foyer/documents/v1/line_pb";
import { byPosition } from "../order";
import { itemsLinkedIn, linkedItem, readText } from "./text";

/** The id of the item a line of text links to when it says nothing else, or null. */
export function linkAlone({ kind, text }: Pick<Line, "kind" | "text">): string | null {
  if (kind !== LineKind.TEXT) return null;
  const [run, ...rest] = readText(text.trim());
  return run && rest.length === 0 && run.text === "" ? linkedItem(run.marks.at(-1) ?? "") : null;
}

/** The ids of the documents with a line that links to an item, in the order the lines are in, but
 *  for the item's own. */
export function mentionsOf(lines: Iterable<Line>, itemId: string): string[] {
  const linking = [...lines].filter(
    ({ parentId, text }) =>
      parentId !== itemId && text.includes(itemId) && itemsLinkedIn(text).includes(itemId),
  );
  return [...new Set(linking.sort(byPosition).map(({ parentId }) => parentId))];
}

/** The items someone can link to from the document `from`, whose name has the words they typed,
 *  nearest first: what's in the document, then in what it's in, in its space, and anywhere else.
 *  Among those as near, a name with a word that starts that way goes first, and then the newest. */
export function linkChoices(
  items: Iterable<Item>,
  typed: string,
  from: Pick<Item, "id" | "parentId" | "spaceId">,
  most: number,
): Item[] {
  const words = typed.trim().toLowerCase();
  const found = [...items].flatMap((item) => {
    const name = item.title.toLowerCase();
    if (item.space || item.id === from.id || name === "" || !name.includes(words)) return [];
    const near = [from.id, from.parentId || from.id].indexOf(item.parentId);
    const far = near >= 0 ? near : item.spaceId === from.spaceId ? 2 : 3;
    return [{ item, far, startsSo: ` ${name}`.includes(` ${words}`) }];
  });
  return found
    .sort(
      (one, other) =>
        one.far - other.far ||
        Number(other.startsSo) - Number(one.startsSo) ||
        (one.item.id < other.item.id ? 1 : -1),
    )
    .slice(0, most)
    .map(({ item }) => item);
}
