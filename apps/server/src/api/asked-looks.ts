import { Code } from "@connectrpc/connect";
import { iconProblem, isSpaceColour, spaceColours } from "@foyer/shared";
import { CallRefusal } from "./answering";

/** Refuses a colour that isn't in the palette, and names those that are. */
export function checkColour(colour: string): void {
  if (isSpaceColour(colour)) return;
  const all = `${spaceColours.slice(0, -1).join(", ")} and ${spaceColours.at(-1)}`;
  throw new CallRefusal(
    Code.InvalidArgument,
    `“${colour}” isn't one of Foyer's colours, which are ${all}.`,
  );
}

/** Refuses an icon that Foyer doesn't have. */
export function checkIcon(icon: string): void {
  const problem = iconProblem(icon);
  if (problem) throw new CallRefusal(Code.InvalidArgument, problem);
}
