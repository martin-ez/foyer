import {
  type Blanket,
  blanketKindOf,
  type LaidCloths,
  laidIfItFits,
  lengthOfStrip,
  readBlanket,
} from "@foyer/shared";

/** The blanket a device kept, or null when it's of another kind than that of its day. */
export function blanketOfDay(written: string, day: string): Blanket | null {
  const blanket = readBlanket(written);
  const { size, cloths, twist } = blanketKindOf(day);
  const parts = blanket.twist?.is === "scissors" && lengthOfStrip(blanket.twist.long) > 1 ? 2 : 0;
  const isWhole =
    blanket.size === size &&
    blanket.numbers.length === size * size &&
    blanket.cloths.length + parts === cloths;
  return isWhole && (blanket.twist?.is ?? null) === twist ? blanket : null;
}

/** Where the cloths of a blanket left halfway lie, as a device kept it, or null when they can't lie
 *  like that on it. */
export function fittingCloths(blanket: Blanket, kept: unknown): LaidCloths | null {
  const { corners, cut } = (kept ?? {}) as Partial<LaidCloths>;
  return Array.isArray(corners) && typeof cut === "number"
    ? laidIfItFits(blanket, { corners, cut })
    : null;
}
