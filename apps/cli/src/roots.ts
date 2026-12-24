import { auth } from "./auth.ts";
import type { Command, Root } from "./command.ts";

/** Every kind of thing the command works with. */
export const roots: readonly Root[] = [auth];

/** A command with the root it's in, and how it's called, such as "auth login". */
export type Found = { root: Root; command: Command; path: string };

/** Every command, in the order that help lists them. */
export function everyCommand(): Found[] {
  return roots.flatMap((root) =>
    root.commands.map((command) => ({ root, command, path: `${root.name} ${command.name}` })),
  );
}
