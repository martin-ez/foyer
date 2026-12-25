/** The colours a space can take, by the names they're stored under, in the order new spaces take
 *  them. The Inbox has none. */
export const spaceColours = [
  "terracotta",
  "sage",
  "berry",
  "slate",
  "ochre",
  "plum",
  "teal",
  "moss",
] as const;

/** The name of a colour in the palette. */
export type SpaceColour = (typeof spaceColours)[number];

/** The colour the Budget always has, whatever is stored for it. */
export const budgetColour: SpaceColour = "ochre";

/** Whether `name` is the name of a colour in the palette. */
export function isSpaceColour(name: string): name is SpaceColour {
  return (spaceColours as readonly string[]).includes(name);
}

/** The colour a new space takes, given the colours of the spaces its creator sees, archived ones
 *  left out: the first in the palette none of them uses, or else the one fewest of them use, the
 *  earliest on a tie. Names not in the palette, such as the Inbox's empty one, don't count. */
export function defaultSpaceColour(used: Iterable<string>): SpaceColour {
  const uses = new Map<string, number>();
  for (const colour of used) uses.set(colour, (uses.get(colour) ?? 0) + 1);
  let chosen: SpaceColour = spaceColours[0];
  for (const colour of spaceColours) {
    if ((uses.get(colour) ?? 0) < (uses.get(chosen) ?? 0)) chosen = colour;
  }
  return chosen;
}
