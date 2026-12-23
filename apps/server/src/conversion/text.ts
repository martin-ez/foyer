import { readBlockMarkdown } from "@foyer/shared";
import { textOf, textProblem, writeText } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";

const kinds = {
  paragraph: LineKind.TEXT,
  heading1: LineKind.HEADING,
  heading2: LineKind.SMALL_HEADING,
  heading3: LineKind.SMALL_HEADING,
  bulleted: LineKind.BULLET,
  numbered: LineKind.NUMBER,
} as const;

/** A line of today's text as the new store has it, and whether it was a list item inside another,
 *  which the new store has no place for. */
export function lineFrom(markdown: string): { kind: LineKind; text: string; nested: boolean } {
  const { kind, indent, runs } = readBlockMarkdown(markdown);
  const text = writeText(runs.map((run) => ({ ...run, marks: [] })));
  return { kind: kinds[kind], text, nested: indent > 0 };
}

/** A line at the top of the Budget as the new store has it, where every line is a heading, and
 *  whether it wasn't one. */
export function budgetHeadingFrom(markdown: string) {
  const { kind, text } = lineFrom(markdown);
  const isHeading = kind === LineKind.HEADING || kind === LineKind.SMALL_HEADING;
  return { kind: isHeading ? kind : LineKind.SMALL_HEADING, text, wasPlain: !isHeading };
}

/** Plain words as lines of text, one for each of theirs that isn't blank, with one too long to
 *  store split in two, and so on. */
export function linesOfWords(words: string): string[] {
  return words
    .split(/\r\n|\r|\n/)
    .filter((line) => line.trim() !== "")
    .flatMap(fitting);
}

function fitting(words: string): string[] {
  const text = textOf(words);
  if (textProblem(text) === null) return [text];
  const characters = Array.from(words);
  const half = Math.ceil(characters.length / 2);
  return [characters.slice(0, half), characters.slice(half)].flatMap((part) =>
    fitting(part.join("")),
  );
}
