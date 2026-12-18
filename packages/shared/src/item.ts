import { orderBetween, textOrderProblem } from "./text";

/** The most characters an item's title can have, counted as Unicode code points. */
export const itemTitleLimit = 500;

/** Why an item can't have this title, as a sentence, or null if it can. Expects the title trimmed:
 *  titles are stored without spaces at their start and end. */
export function itemTitleProblem(title: string): string | null {
  if (title === "") return "A title can't be blank.";
  if (Array.from(title).length > itemTitleLimit) {
    return `A title can't be longer than ${itemTitleLimit} characters.`;
  }
  return null;
}

/** Why a note can't have this title, as a sentence, or null if it can: as for any item, but it can
 *  be empty, which leaves the note untitled. Expects the title trimmed. */
export function noteTitleProblem(title: string): string | null {
  return title === "" ? null : itemTitleProblem(title);
}

/** The start of `title`, cut to at most `itemTitleLimit` characters, counted as code points. */
export function limitItemTitle(title: string): string {
  return limitText(title, itemTitleLimit);
}

/** The most characters an item's description can have, counted as Unicode code points. */
export const itemDescriptionLimit = 10_000;

/** Why an item can't have this description, as a sentence, or null if it can. */
export function itemDescriptionProblem(description: string): string | null {
  if (Array.from(description).length <= itemDescriptionLimit) return null;
  return "A description can't be longer than 10,000 characters.";
}

/** The start of `description`, cut to at most `itemDescriptionLimit` characters, counted as code
 *  points. */
export function limitItemDescription(description: string): string {
  return limitText(description, itemDescriptionLimit);
}

/** The start of `text`, cut to at most `limit` characters, counted as code points. */
export function limitText(text: string, limit: number): string {
  const points = Array.from(text);
  return points.length > limit ? points.slice(0, limit).join("") : text;
}

/** Why this can't be an item's position, as a sentence, or null if it can: like a text block's
 *  order, made of 0-9, A-Z and a-z, never ending in 0, and at most 1,000 characters. */
export function itemPositionProblem(position: string): string | null {
  if (textOrderProblem(position) === null) return null;
  return "An item's position must be made of 0-9, A-Z and a-z, not end in 0, and be at most 1,000 characters.";
}

/** Sorts items beside each other in a list: by position, then by id when two are equal. */
export function byPosition(
  a: { id: string; position: string },
  b: { id: string; position: string },
): number {
  if (a.position !== b.position) return a.position < b.position ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The position of an item put at the end of a list whose items have these positions. Positions
 *  that aren't positions, such as an empty one, are left out. */
export function positionAtEnd(positions: Iterable<string>): string {
  let last: string | null = null;
  for (const position of positions) {
    if (itemPositionProblem(position) === null && (last === null || position > last)) {
      last = position;
    }
  }
  return orderBetween(last, null);
}

/** The new positions that put a list's items in the order given, each with its id and position,
 *  giving `moved` a new one between its neighbours, and changing as few others as it can: only
 *  those that wouldn't sort after the item before them, as when two have the same position. */
export function positionsInOrder(
  ordered: readonly { id: string; position: string }[],
  moved: string,
): Map<string, string> {
  const fits = (position: string, after: string | null) =>
    itemPositionProblem(position) === null && (after === null || position > after);
  const changed = new Map<string, string>();
  let previous: string | null = null;
  ordered.forEach((item, index) => {
    if (item.id !== moved && fits(item.position, previous)) {
      previous = item.position;
      return;
    }
    const after = previous;
    const next = ordered
      .slice(index + 1)
      .find(({ id, position }) => id !== moved && fits(position, after));
    previous = orderBetween(after, next?.position ?? null);
    changed.set(item.id, previous);
  });
  return changed;
}
