import type { RowKind } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";

/** What the line someone is on can become, or have in its place, with its name. */
export type SlashChoice = { kind: RowKind | LineKind.PICTURE; name: string };

/** Every kind of line, in the order the panel lists them. */
export const lineKinds: readonly { kind: RowKind; name: string }[] = [
  { kind: LineKind.TEXT, name: "Text" },
  { kind: LineKind.HEADING, name: "Heading" },
  { kind: LineKind.SMALL_HEADING, name: "Small heading" },
  { kind: LineKind.BULLET, name: "Bullets" },
  { kind: LineKind.NUMBER, name: "Numbers" },
  { kind: "task", name: "Task" },
];

/** What's typed after a "/" that starts a line, or null when the line says anything else. */
export function slashWord(text: string): string | null {
  return /^\/([a-z ]{0,14})$/i.exec(text)?.[1] ?? null;
}

const picture: SlashChoice = { kind: LineKind.PICTURE, name: "Picture" };

/** What a line can become, or have in its place, of what has a word that starts with `typed`. What
 *  it is already is left out: `isTask` says that it's a task, and text otherwise. `onlyWords` leaves
 *  out a task and a picture too. */
export function slashChoices(typed: string, isTask = false, onlyWords = false): SlashChoice[] {
  const [task, others] = [lineKinds.slice(-1), lineKinds.slice(0, -1)];
  const [text, ...rest] = others;
  const first = onlyWords ? [] : [...(isTask && text ? [text] : task), picture];
  const all = [...first, ...rest];
  const word = typed.trim().toLowerCase();
  return all.filter(({ name }) => ` ${name.toLowerCase()}`.includes(` ${word}`));
}

/** The name of a kind of line. */
export function kindName(kind: RowKind): string {
  return lineKinds.find((each) => each.kind === kind)?.name ?? "Text";
}
