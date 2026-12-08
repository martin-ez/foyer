import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { Layout } from "../design/tokens";
import type { Box } from "../page/beside-list";
import type { Size } from "../page/sheet-camera";
import type { Point } from "../tasks/row-gestures";
import { whyItStays } from "../tasks/task-lists";
import type { Place } from "./card-contents";
import { cardPlaces } from "./card-order";

/** A card in the tray of spaces: the place it stands for, the space an item dropped on it goes to,
 *  its name in a sentence, such as Home or the Inbox, and why it won't take the item carried, or
 *  null when it will. */
export type TrayCard = { place: Place; spaceId: string; name: string; refusal: string | null };

/** The cards in the tray while `item` is carried, for the member `memberId`: the Inbox's and each
 *  space's, in the row's order, but for the space the item is in, each saying whether it takes the
 *  item with everything under it. */
export function trayCards(
  item: Item,
  memberId: string,
  spaces: readonly Space[],
  items: ReadonlyMap<string, Item>,
): TrayCard[] {
  return cardPlaces(memberId, spaces).flatMap((place): TrayCard[] => {
    const space =
      place.kind === "inbox"
        ? spaces.find(({ kind }) => kind === SpaceKind.INBOX)
        : place.kind === "space"
          ? spaces.find(({ id }) => id === place.spaceId)
          : undefined;
    if (!space || space.id === item.spaceId) return [];
    const name = space.kind === SpaceKind.INBOX ? "the Inbox" : space.name;
    return [{ place, spaceId: space.id, name, refusal: whyItStays(item, space.id, items, spaces) }];
  });
}

/** Where the tray lies across the foot of `layer`: its left edge and width. On a phone, across the
 *  whole width; on a wide screen, under the view's `list`, a box in the layer's points, never under
 *  the page beside it, or across the whole width without one. */
export function trayPlace({
  layer,
  layout,
  list,
}: {
  layer: Size;
  layout: Layout;
  list: Box | null;
}): { left: number; width: number } {
  if (layout.wide && list) return { left: list.left, width: list.width };
  return { left: 0, width: layer.width };
}

/** Where the cards lie in the tray's row: how far the row starts in from the tray's left edge,
 *  how far it's scrolled, each card's left edge and width along the row, and the gap between them. */
export type TrayRow = {
  inset: number;
  scrolled: number;
  cards: readonly { x: number; width: number }[];
  gap: number;
};

/** The index of the card under `at`, a point of the same layer as `tray`, or null when it's over
 *  none of them or outside the tray. Anywhere in the tray above or below a card is over it, and so
 *  is half the gap on each side. */
export function cardUnder(at: Point, tray: Box, row: TrayRow): number | null {
  if (!inside(at, tray)) return null;
  const along = at.x - tray.left - row.inset + row.scrolled;
  const index = row.cards.findIndex(
    ({ x, width }) => along >= x - row.gap / 2 && along < x + width + row.gap / 2,
  );
  return index < 0 ? null : index;
}

/** Whether `at` is inside `box`. */
export function inside(at: Point, box: Box): boolean {
  return (
    at.x >= box.left &&
    at.x < box.left + box.width &&
    at.y >= box.top &&
    at.y < box.top + box.height
  );
}

/** How far the tray's row, `scrolled` so far over cards `content` wide in all, is scrolled after
 *  `elapsed` milliseconds with a row carried `at` this point: towards either end of `tray` while
 *  the point is within `edge` of it, faster the nearer it is, stopping at the ends. */
export function trayScrolled({
  at,
  tray,
  scrolled,
  content,
  edge,
  elapsed,
}: {
  at: Point;
  tray: Box;
  scrolled: number;
  content: number;
  edge: number;
  elapsed: number;
}): number {
  const most = Math.max(0, content - tray.width);
  if (!inside(at, tray) || most === 0) return Math.min(scrolled, most);
  const fromLeft = at.x - tray.left;
  const fromRight = tray.left + tray.width - at.x;
  const towards =
    fromLeft < edge ? -(edge - fromLeft) / edge : fromRight < edge ? (edge - fromRight) / edge : 0;
  return Math.min(most, Math.max(0, scrolled + towards * fastestPointsPerMillisecond * elapsed));
}

const fastestPointsPerMillisecond = 0.8;
