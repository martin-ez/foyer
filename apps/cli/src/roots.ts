import { auth } from "./auth.ts";
import { budget } from "./budget.ts";
import { calendar } from "./calendar.ts";
import type { Command, Root } from "./command.ts";
import { habit } from "./habit.ts";
import { history } from "./history.ts";
import { household } from "./household.ts";
import { item } from "./item.ts";
import { line } from "./line.ts";
import { space } from "./space.ts";

/** Every kind of thing the command works with. */
export const roots: readonly Root[] = [
  auth,
  item,
  line,
  space,
  calendar,
  budget,
  habit,
  household,
  history,
];

/** A command with the root it's in, and how it's called, such as "auth login". */
export type Found = { root: Root; command: Command; path: string };

/** Every command, in the order that help lists them. */
export function everyCommand(): Found[] {
  return roots.flatMap((root) =>
    root.commands.map((command) => ({ root, command, path: `${root.name} ${command.name}` })),
  );
}
