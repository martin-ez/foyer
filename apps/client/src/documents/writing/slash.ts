import type { RowKind } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { typeName } from "./line-types";

/** What the line someone is on can become, or have in its place, with its name. */
export type SlashChoice = { kind: RowKind | "link" | LineKind.PICTURE; name: string };

/** What's typed after a "/" that starts a line, or null when the line says anything else. */
export function slashWord(text: string): string | null {
  return /^\/([a-z ]{0,14})$/i.exec(text)?.[1] ?? null;
}

/** What a line can become, or have in its place, of what has a word that starts with `typed`. What
 *  it is already is left out: `isTask` says that it's a task, and text otherwise. `onlyWords` leaves
 *  out a task and a picture too. */
export function slashChoices(typed: string, isTask = false, onlyWords = false): SlashChoice[] {
  const kinds: SlashChoice["kind"][] = [
    ...(onlyWords ? [] : ([isTask ? LineKind.TEXT : "task", LineKind.PICTURE] as const)),
    ...([LineKind.HEADING, LineKind.SMALL_HEADING, LineKind.BULLET, LineKind.NUMBER] as const),
    "link",
  ];
  const word = typed.trim().toLowerCase();
  return kinds
    .map((kind) => ({ kind, name: kind === LineKind.PICTURE ? "Picture" : typeName(kind) }))
    .filter(({ name }) => ` ${name.toLowerCase()}`.includes(` ${word}`));
}
