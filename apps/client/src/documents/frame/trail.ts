import { isIsoDate } from "@foyer/shared/documents";

/** One page of the way someone came: the page, and how they opened it, as a place of the menu,
 *  from its row on the page before, or by following a link there. `row` is that row, where the
 *  same page has more than one on the page before. */
export type Step = { id: string; way: "place" | "row" | "link"; row?: string };

/** The way someone came to the page they're on, from a place of the menu to the page itself. */
export type Trail = readonly [Step, ...Step[]];

/** Where one trail leads from another: `deeper` is the page that comes or goes over the page
 *  `shallower` ends on, and `up` whether it goes. */
export type Move = { shallower: Trail; deeper: Trail; up: boolean };

/** The page a trail ends on. */
export function lastOf(trail: Trail): Step {
  return trail.at(-1) ?? trail[0];
}

/** `trail` after opening `step` from its last page. What's already open is gone back to, instead
 *  of being opened twice. */
export function withOpened(trail: Trail, step: Step): Trail {
  const open = trail.findIndex(({ id }) => id === step.id);
  return open < 0 ? [...trail, step] : upTo(trail, open);
}

/** The first pages of `trail`, up to the one at `index`. */
export function upTo(trail: Trail, index: number): Trail {
  const [first, ...rest] = trail;
  return [first, ...rest.slice(0, index)];
}

/** The trail back from the last page, or null on a place of the menu. */
export function backFrom(trail: Trail): Trail | null {
  return trail.length > 1 ? upTo(trail, trail.length - 2) : null;
}

/** The pages above the last one that its bar names, each with its place in the trail. A link leads
 *  somewhere else, so past one only the page with the link is named. */
export function namedAbove(trail: Trail): { id: string; index: number }[] {
  const above = trail.slice(0, -1).map(({ id }, index) => ({ id, index }));
  const link = trail.findLastIndex(({ way }) => way === "link");
  return link < 0 ? above : above.slice(link === trail.length - 1 ? -1 : link);
}

/** A text that's the same for two trails only when they are. */
export function keyOf(trail: Trail): string {
  return trail.map(({ id }) => id).join("/");
}

/** A text that's the same for two trails whose pages take each other's place without a move between
 *  them, as a day of the calendar turns into the next. */
export function sheetOf(trail: Trail): string {
  return trail.map(({ id }) => (isIsoDate(id) ? "day" : id)).join("/");
}

/** `trail` with another page in place of its last one. */
export function withTurned(trail: Trail, id: string): Trail {
  const last = { ...lastOf(trail), id };
  const above = backFrom(trail);
  return above ? [...above, last] : [last];
}

/** How the page changes from one trail to another, when one page comes or goes over the other, or
 *  null when they lead to different places. */
export function moveBetween(from: Trail, to: Trail): Move | null {
  const before = keyOf(from);
  const after = keyOf(to);
  if (before.startsWith(`${after}/`)) return { shallower: to, deeper: from, up: true };
  if (after.startsWith(`${before}/`)) return { shallower: from, deeper: to, up: false };
  return null;
}
