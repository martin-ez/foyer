import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { Place } from "./card-contents";

/** Every card, in the row's order: the Calendar, the Inbox, then the shared spaces, then
 *  the member `memberId`'s own personal spaces, each in the order they were made, so a new space
 *  goes at the end. Archived spaces have no card. */
export function cardPlaces(memberId: string, spaces: readonly Space[]): Place[] {
  const ofTheirOwn = spaces
    .filter(({ archived, kind }) => !archived && kind !== SpaceKind.INBOX)
    .filter(({ kind, ownerId }) => kind === SpaceKind.SHARED || ownerId === memberId)
    .sort(byCardOrder);
  return [
    { kind: "calendar" },
    { kind: "inbox" },
    ...ofTheirOwn.map(({ id }): Place => ({ kind: "space", spaceId: id })),
  ];
}

/** Sorts spaces in the order of their cards: the Inbox, the Budget space, then the shared spaces,
 *  then the personal ones, each in the order they were made. */
export function byCardOrder(a: Pick<Space, "id" | "kind">, b: Pick<Space, "id" | "kind">): number {
  return kindOrder(a.kind) - kindOrder(b.kind) || a.id.localeCompare(b.id);
}

function kindOrder(kind: SpaceKind): number {
  switch (kind) {
    case SpaceKind.INBOX:
      return 0;
    case SpaceKind.BUDGET:
      return 1;
    case SpaceKind.SHARED:
      return 2;
    default:
      return 3;
  }
}

/** A card's name, as the names under the row show it: Calendar, Inbox, or the space's. */
export function placeName(place: Place, spaces: readonly Space[]): string {
  switch (place.kind) {
    case "calendar":
      return "Calendar";
    case "inbox":
      return "Inbox";
    case "space":
      return spaces.find(({ id }) => id === place.spaceId)?.name ?? "";
  }
}

/** Whether `a` and `b` are the same place. */
export function samePlace(a: Place, b: Place): boolean {
  if (a.kind === "space" || b.kind === "space") {
    return a.kind === "space" && b.kind === "space" && a.spaceId === b.spaceId;
  }
  return a.kind === b.kind;
}
