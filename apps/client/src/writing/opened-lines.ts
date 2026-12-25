import { type ChangeValue, type Things, takesBack } from "@foyer/shared";
import type { Line } from "@foyer/shared/gen/foyer/documents/v1/line_pb";

type Opened = { line: Line; changes: ChangeValue[]; isAsOpened: (now: Things) => boolean };

/** The lines someone opened as pages, as each was before that. Once nothing keeps one an item, it can
 *  be the line it was again. */
export class OpenedLines {
  readonly #opened: Opened[] = [];

  /** Notes a line that was opened with `changes`, from what there was before and after them. */
  note(
    line: Line,
    { before, after }: { before: Things; after: Things },
    changes: readonly ChangeValue[],
  ) {
    const { changes: back, isAsLeft } = takesBack(before, after, changes, "");
    const known = this.#opened.findIndex((opened) => isSame(opened.line, line));
    if (known >= 0) this.#opened.splice(known, 1);
    this.#opened.push({ line, changes: back, isAsOpened: (now) => isAsLeft(now) });
  }

  /** The ids of all of them. */
  get ids(): string[] {
    return [...new Set(this.#opened.map(({ line }) => line.id))];
  }

  /** The line an item was, and the changes that make it that again, when the item is as it was right
   *  after someone opened it. Null for any other. */
  lineOf(id: string, now: Things): Pick<Opened, "line" | "changes"> | null {
    if (!now.item.has(id)) return null;
    return (
      this.#opened.findLast(({ line, isAsOpened }) => line.id === id && isAsOpened(now)) ?? null
    );
  }
}

function isSame(one: Line, other: Line): boolean {
  return one.id === other.id && one.text === other.text && one.kind === other.kind;
}
