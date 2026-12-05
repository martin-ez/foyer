import { isSpaceColour, spaceColours as palette, type SpaceColour } from "@foyer/shared";
import { neutralSpaceColour, spaceColours } from "../design/tokens";

/** The colour a space's tab is drawn in, from the name of its colour: neutral grey for the Inbox,
 *  which has none, and for a name the app doesn't know. */
export function spaceTabColour(colour: string): string {
  return isSpaceColour(colour) ? spaceColours[colour] : neutralSpaceColour;
}

/** The colours a space can take, in the palette's order, each with the name people read for it,
 *  such as "Terracotta". */
export const colourChoices: readonly { colour: SpaceColour; name: string }[] = palette.map(
  (colour) => ({ colour, name: `${colour.charAt(0).toUpperCase()}${colour.slice(1)}` }),
);
