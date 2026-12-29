import type { Design } from "../design/design";

/** The room a day has above the hours of a week, in points at the usual size of text: beside all of
 *  them, around what one says, and for its name above its number. */
export const besideDays = 46;
export const beforeDay = 8;
export const afterDay = 4;
export const besideNumber = 7;
export const shortestHeading = 74;

const nameTall = 18;
const barsFrom = 36;
const laneTall = 25;

/** How tall a bar over several days is. */
export const barTall = 22;

/** How far down a bar in a lane is, with the names of the days above their numbers or beside them. */
export function topOfLane({ grow }: Pick<Design, "grow">, lane: number, isAbove: boolean): number {
  return grow(barsFrom + (isAbove ? nameTall : 0) + lane * laneTall);
}

/** How tall so many lanes of bars are. */
export function lanesTall({ grow }: Pick<Design, "grow">, lanes: number): number {
  return grow(lanes * laneTall);
}

/** What a day says above its hours: whether its name is above its number, how many lanes of bars are
 *  over it, how many things it names, and whether it says how much there is to do. */
export type HeadingHolds = { isAbove: boolean; lanes: number; names: number; hasToDo: boolean };

/** How tall what a day says above its hours is. */
export function headingTall(
  design: Pick<Design, "grow" | "spacing" | "text">,
  { isAbove, lanes, names, hasToDo }: HeadingHolds,
): number {
  const { grow, spacing, text } = design;
  const line = (kind: "weekDay" | "inWeek" | "inDay") => Number(text[kind].lineHeight);
  const day = line("weekDay") + (isAbove ? line("inWeek") : 0);
  const under = (hasToDo ? line("inWeek") : 0) + names * line("inDay");
  const all = 2 * spacing.close + day + lanesTall(design, lanes) + under;
  return Math.max(grow(shortestHeading), all);
}

/** How wide each of `count` days is, side by side in `width`. */
export function dayWide(
  { grow, spacing }: Pick<Design, "grow" | "spacing">,
  width: number,
  count: number,
): number {
  return (width - spacing.close - spacing.edge - grow(besideDays)) / count;
}
