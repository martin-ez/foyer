/** The longest a position can be. Adding things one after another at the end or the start of a
 *  document lengthens their positions by a character about every 30. */
export const positionLimit = 1_000;

const digits = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Whether this can be a position: made of 0-9, A-Z and a-z, not ending in 0, and at most
 *  `positionLimit` characters. */
export function isPosition(value: string): boolean {
  return (
    value !== "" &&
    value.length <= positionLimit &&
    !value.endsWith("0") &&
    [...value].every((character) => digits.includes(character))
  );
}

/** A position that sorts after `before` and before `after`, compared character by character, where
 *  null means the start or the end. Throws when `before` doesn't sort before `after`, or either
 *  isn't a position. */
export function orderBetween(before: string | null, after: string | null): string {
  for (const order of [before, after]) {
    if (order !== null && !isPosition(order)) throw new Error(`“${order}” isn't an order.`);
  }
  if (before !== null && after !== null && before >= after) {
    throw new Error(`“${before}” doesn't sort before “${after}”.`);
  }
  return midpoint(before ?? "", after);
}

function midpoint(low: string, high: string | null): string {
  const last = digits.length - 1;
  if (high === null && low !== "") {
    const from = digits.indexOf(low.charAt(0));
    if (from < last) return digits.charAt(from + 1);
    return digits.charAt(last) + midpoint(low.slice(1), null);
  }
  if (low === "" && high !== null) {
    const to = digits.indexOf(high.charAt(0));
    if (to > 1) return digits.charAt(to - 1);
  }
  if (high !== null) {
    let shared = 0;
    while (shared < high.length && (low[shared] ?? "0") === high[shared]) shared += 1;
    if (shared > 0) return high.slice(0, shared) + midpoint(low.slice(shared), high.slice(shared));
  }
  const from = low === "" ? 0 : digits.indexOf(low.charAt(0));
  const to = high === null ? digits.length : digits.indexOf(high.charAt(0));
  if (to - from > 1) return digits.charAt(Math.round((from + to) / 2));
  if (high !== null && high.length > 1) return high.charAt(0);
  return digits.charAt(from) + midpoint(low.slice(1), null);
}

/** Sorts what is beside each other in a list: by position, then by id when two are equal. */
export function byPosition(
  a: { id: string; position: string },
  b: { id: string; position: string },
): number {
  if (a.position !== b.position) return a.position < b.position ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The position of something put at the end of a list where these are taken. Any that aren't
 *  positions, such as an empty one, are left out. */
export function positionAtEnd(positions: Iterable<string>): string {
  let last: string | null = null;
  for (const position of positions) {
    if (isPosition(position) && (last === null || position > last)) {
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
    isPosition(position) && (after === null || position > after);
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
