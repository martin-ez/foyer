import { type ChangeValue, change } from "./actions";

/** The household's mix of paint: how strong its watercolours are, how far their edges bleed, how
 *  many colours they hold and how much they differ, each from 0 to 1, and which way everything is
 *  painted. */
export type PaintValue = {
  strength: number;
  edges: number;
  colours: number;
  variety: number;
  shuffle: number;
};

/** The mix a household starts with. */
export const defaultPaint: PaintValue = {
  strength: 0.35,
  edges: 0.4,
  colours: 0.4,
  variety: 1,
  shuffle: 0,
};

/** Why paint can't be mixed like this, as a sentence, or null if it can. */
export function paintProblem({ strength, edges, colours, variety }: PaintValue): string | null {
  const within = [strength, edges, colours, variety].every((value) => value >= 0 && value <= 1);
  return within ? null : "Each part of the paint is from 0 to 1.";
}

/** Mixes the household's paint another way, for everyone. */
export function mixPaint({ strength, edges, colours, variety, shuffle }: PaintValue): ChangeValue {
  const paint = { strength, edges, colours, variety, shuffle };
  return change({ case: "paintSet", value: { paint } });
}

/** The colours people's ticks and carets take, by the names they're stored under, in the order new
 *  members take them. */
export const memberColours = ["blue", "orange", "green"] as const;

/** The name of a member's colour. */
export type MemberColour = (typeof memberColours)[number];

/** The colour a new member takes, given the others': the first the fewest of them have. */
export function defaultMemberColour(used: Iterable<string>): MemberColour {
  const taken = [...used];
  const uses = (colour: string) => taken.filter((each) => each === colour).length;
  return memberColours.reduce((chosen, colour) => (uses(colour) < uses(chosen) ? colour : chosen));
}
