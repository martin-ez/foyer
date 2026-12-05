import { memberColours } from "../design/tokens";

/** A member's colour, by their place among `members` in the order they joined, which their ids
 *  sort in: the first member the first colour, a seventh the first again. A member missing from
 *  `members` takes the colour of the place their id would have. */
export function memberColour(memberId: string, members: readonly { id: string }[]): string {
  const joinedBefore = members.filter(({ id }) => id < memberId).length;
  return memberColours[joinedBefore % memberColours.length] ?? memberColours[0];
}

/** The first letter of a name, in capitals, or "?" for a blank name. */
export function initialOf(name: string): string {
  const [first] = Array.from(name.trim().normalize("NFC"));
  return first === undefined ? "?" : first.toLocaleUpperCase();
}
