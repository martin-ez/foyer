import {
  newId,
  orderBetween,
  readBlockMarkdown,
  type TextBlockKind,
  textBlockProblem,
  writeBlockMarkdown,
} from "@foyer/shared";
import type { TextBlock } from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { isHeading, type Line, type LineKind, type LineRules } from "./lines";
import { readTypedText, typedTextOf } from "./typed-text";

/** How many steps a list item on a page can be stepped in. */
export const indentLimit = 5;

const blockKinds: readonly TextBlockKind[] = [
  "paragraph",
  "heading1",
  "heading2",
  "heading3",
  "bulleted",
  "numbered",
];

/** What a page's typed lines can be: any kind of text block. Only list items step in, and Return
 *  after a heading makes text. */
export const pageLineRules: LineRules = {
  kinds: blockKinds,
  deepest: (kind) => (kind === "bulleted" || kind === "numbered" ? indentLimit : 0),
  after: (kind) => (isHeading(kind) ? "paragraph" : kind),
  fits: (line) => textBlockProblem(markdownOf(line)) === null,
  newId,
};

/** A text block as a typed line. */
export function lineOf(block: Pick<TextBlock, "id" | "markdown">): Line {
  const { kind, indent, runs } = readBlockMarkdown(block.markdown);
  return { id: block.id, kind, depth: indent, text: typedTextOf(runs) };
}

/** What a notebook page's typed lines can be: a page's, and a task, which a page's text can't hold,
 *  so that a line turned into one leaves the text to become a sticker. */
export const notebookLineRules: LineRules = {
  ...pageLineRules,
  kinds: [...blockKinds, "task"],
  after: (kind) => (isHeading(kind) || kind === "task" ? "paragraph" : kind),
};

/** A typed line as a text block's Markdown. A task, a note or an event, which a page's text can't
 *  hold, is text. */
export function markdownOf(line: Line): string {
  const kind = blockKindOf(line.kind);
  const indent = kind === "bulleted" || kind === "numbered" ? line.depth : 0;
  return writeBlockMarkdown({ kind, indent, runs: readTypedText(line.text) });
}

/** A change to a group's blocks that makes them the lines typed. */
export type BlockChange =
  | { kind: "create"; blockId: string; order: string; markdown: string }
  | { kind: "edit"; blockId: string; markdown: string }
  | { kind: "move"; blockId: string; order: string }
  | { kind: "delete"; blockId: string };

/** The changes that make a group's blocks, in their order, into these lines: new lines made,
 *  changed ones edited, gone ones deleted, and those out of their order given new orders, keeping
 *  as many as can stay as they are. */
export function blockChanges(
  blocks: readonly Pick<TextBlock, "id" | "order" | "markdown">[],
  lines: readonly Line[],
): BlockChange[] {
  const stored = new Map(blocks.map((block) => [block.id, block]));
  const staying = new Set(
    longestRising(
      lines.flatMap(({ id }) => stored.get(id) ?? []),
      ({ order }) => order,
    ),
  );
  const changes: BlockChange[] = [];
  const orders = lines.map((line) => {
    const block = stored.get(line.id);
    return block && staying.has(block) ? block.order : null;
  });
  let before: string | null = null;
  lines.forEach((line, index) => {
    const block = stored.get(line.id);
    const markdown = markdownOf(line);
    let order = orders[index] ?? null;
    if (order === null) {
      const next = orders.slice(index + 1).find((each) => each !== null) ?? null;
      order = orderBetween(before, next);
      orders[index] = order;
      if (block) changes.push({ kind: "move", blockId: line.id, order });
      else changes.push({ kind: "create", blockId: line.id, order, markdown });
    }
    if (block && block.markdown !== markdown) {
      changes.push({ kind: "edit", blockId: line.id, markdown });
    }
    before = order;
  });
  const kept = new Set(lines.map(({ id }) => id));
  for (const { id } of blocks) if (!kept.has(id)) changes.push({ kind: "delete", blockId: id });
  return changes;
}

/** The kind of text block a line of `kind` is written as: its own, or text for a task, a note or an
 *  event, which a text block can't be. */
export function blockKindOf(kind: LineKind): TextBlockKind {
  return kind === "task" || kind === "budget" || kind === "note" || kind === "event"
    ? "paragraph"
    : kind;
}

/** The most of `blocks` that already stand in a rising order, as `orderOf` gives each, keeping
 *  their order: those that can stay where they are while the others move between them. */
export function longestRising<T>(blocks: readonly T[], orderOf: (block: T) => string): T[] {
  const ends: number[] = [];
  const previous: number[] = [];
  blocks.forEach((block, index) => {
    let low = 0;
    let high = ends.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      const end = blocks[ends[middle] ?? 0];
      if (end !== undefined && orderOf(end) < orderOf(block)) low = middle + 1;
      else high = middle;
    }
    previous[index] = low > 0 ? (ends[low - 1] ?? -1) : -1;
    ends[low] = index;
  });
  const rising: T[] = [];
  for (let at = ends[ends.length - 1] ?? -1; at >= 0; at = previous[at] ?? -1) {
    const block = blocks[at];
    if (block !== undefined) rising.unshift(block);
  }
  return rising;
}
