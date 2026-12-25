import { type ChangeValue, change } from "./actions";

/** The household's mix of paint. Each part is from 0 to 1, but for `shuffle`, which is which way
 *  everything is painted. */
export type PaintValue = {
  /** How strong the colours are. */
  strength: number;
  /** How far the edges bleed. */
  edges: number;
  /** How many colours it holds. */
  colours: number;
  /** How much one thing's paint differs from another's. */
  variety: number;
  /** How much of it settles in the paper. */
  grain: number;
  /** How dark its edges dry. */
  rims: number;
  /** How often water pushes it back into a pale patch. */
  blooms: number;
  shuffle: number;
};

type AddedLater = "grain" | "rims" | "blooms";

/** A mix of paint as it's sent and stored, which may be from before some of its parts. */
export type SomePaint = Omit<PaintValue, AddedLater> & {
  [Part in AddedLater]?: number | undefined;
};

/** The mix a household starts with. */
export const defaultPaint: PaintValue = {
  strength: 0.35,
  edges: 0.4,
  colours: 0.4,
  variety: 1,
  grain: 0.5,
  rims: 0.5,
  blooms: 0.5,
  shuffle: 0,
};

/** All the parts of `paint`, where those it's from before are as in `before`, the mix it replaces,
 *  or else as a household starts with. */
export function wholePaint(paint: SomePaint, before: SomePaint = defaultPaint): PaintValue {
  const { strength, edges, colours, variety, shuffle } = paint;
  const later = (part: AddedLater) => paint[part] ?? before[part] ?? defaultPaint[part];
  const added = { grain: later("grain"), rims: later("rims"), blooms: later("blooms") };
  return { strength, edges, colours, variety, ...added, shuffle };
}

/** Why paint can't be mixed like this, as a sentence, or null if it can. */
export function paintProblem({ shuffle: _, ...parts }: PaintValue): string | null {
  const within = Object.values(parts).every((value) => value >= 0 && value <= 1);
  return within ? null : "Each part of the paint is from 0 to 1.";
}

/** Mixes the household's paint another way, for everyone. */
export function mixPaint(paint: PaintValue): ChangeValue {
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
