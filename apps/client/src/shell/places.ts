import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { Place } from "../cards/card-contents";

/** The address of a place's view: `/today`, `/calendar`, `/inbox`, or `/spaces/<id>` for a space. */
export function placeHref(place: Place): string {
  switch (place.kind) {
    case "today":
      return "/today";
    case "calendar":
      return "/calendar";
    case "inbox":
      return "/inbox";
    case "space":
      return `/spaces/${encodeURIComponent(place.spaceId)}`;
  }
}

/** The place whose view the address `pathname` shows, or null when it shows none. */
export function placeAt(pathname: string): Place | null {
  const [first, second, ...rest] = pathname.split("/").filter(Boolean);
  if (first === "spaces") {
    return second && rest.length === 0
      ? { kind: "space", spaceId: decodeURIComponent(second) }
      : null;
  }
  if (second !== undefined) return null;
  switch (first) {
    case "today":
    case "calendar":
    case "inbox":
      return { kind: first };
    default:
      return null;
  }
}

/** The place of the space `spaceId` among `spaces`: the Inbox's own, or the space's. */
export function placeOfSpace(spaceId: string, spaces: readonly Space[]): Place {
  const space = spaces.find(({ id }) => id === spaceId);
  return space?.kind === SpaceKind.INBOX ? { kind: "inbox" } : { kind: "space", spaceId };
}
