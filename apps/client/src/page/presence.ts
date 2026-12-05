import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { sizes, spacing } from "../design/tokens";
import { initialOf, memberColour } from "../people/members";
import type { OnPage } from "../sync/live-lane";
import type { Point } from "./sheet-camera";

/** The space between the page's top-left corner and the first marker waiting at its edge, and
 *  between markers there, in points of the page. */
export const edgeSpacing = spacing.small;

/** Someone else on the page, as a marker: their first-name initial, in their colour, with its
 *  top-left corner at `at`, in points from the page's top-left corner. */
export type Marker = {
  memberId: string;
  name: string;
  initial: string;
  colour: string;
  at: Point;
  /** Whether `at` is where they last pointed, rather than a spot at the page's edge. */
  pointing: boolean;
};

/** The markers of the others on a page, in the order of their member ids. Those who haven't
 *  pointed yet, or whose positions the day's limit holds back, wait in a row along the page's top
 *  edge. */
export function markersOn(here: readonly OnPage[], members: readonly Member[]): Marker[] {
  const names = new Map(members.map(({ id, name }) => [id, name]));
  const waitingWidth = sizes.person.waiting.width;
  let waiting = 0;
  return [...here]
    .sort((a, b) => (a.memberId < b.memberId ? -1 : a.memberId > b.memberId ? 1 : 0))
    .map(({ memberId, position }) => {
      const name = names.get(memberId) ?? "";
      const at = position ?? {
        x: edgeSpacing + waiting++ * (waitingWidth + edgeSpacing),
        y: edgeSpacing,
      };
      return {
        memberId,
        name,
        initial: initialOf(name),
        colour: memberColour(memberId, members),
        at: { x: at.x, y: at.y },
        pointing: position !== null,
      };
    });
}
