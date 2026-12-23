import { itemMark, linkedItem, readText, type TextRun, writeText } from "@foyer/shared/documents";

/** Finds the name of an item that words link to. */
export type NameOf = (itemId: string) => string;

/** A stretch of words in one style, as someone sees it. A link to an item is `whole`: it shows the
 *  item's name, and goes away all at once. */
export type Piece = TextRun & { shown: string; whole: boolean };

/** Words after someone typed in them: as they're stored, and where the caret is in what's shown. */
export type Edited = { text: string; caret: number };

/** A stored text as the pieces someone sees. */
export function piecesOf(text: string, nameOf: NameOf): Piece[] {
  return readText(text).map((run) => {
    const item = run.text === "" ? linkedItem(run.marks.at(-1) ?? "") : null;
    return { ...run, shown: item === null ? run.text : nameOf(item), whole: item !== null };
  });
}

/** The words someone sees, which is what they edit. */
export function shownIn(pieces: readonly Piece[]): string {
  return pieces.map(({ shown }) => shown).join("");
}

/** Takes in what someone typed: `after` is what the words say now, with the caret at `caret`. What
 *  they typed takes the style of the words before it, and a link they typed over goes away. */
export function editedTo(pieces: readonly Piece[], after: string, caret: number): Edited {
  const before = shownIn(pieces);
  const { from, to, typed } = changeBetween(before, after, caret);
  const kept: Piece[] = [];
  let at = 0;
  let place = 0;
  let goesTo = 0;
  let style: Pick<TextRun, "bold" | "italic" | "marks"> = { bold: false, italic: false, marks: [] };
  for (const piece of pieces) {
    const [start, end] = [at, at + piece.shown.length];
    at = end;
    if (end <= from) {
      kept.push(piece);
      place = kept.length;
      goesTo = end;
      style = { ...piece, marks: piece.whole || typed === " " ? [] : piece.marks };
      continue;
    }
    if (start >= to && !(piece.whole && start < from)) {
      kept.push(piece);
      continue;
    }
    if (piece.whole) {
      if (from === to) {
        kept.push(piece);
        place = kept.length;
        goesTo = end;
      }
      continue;
    }
    const [head, tail] = [piece.text.slice(0, from - start), piece.text.slice(to - start)];
    if (from >= start) {
      if (head !== "") kept.push(part(piece, head));
      place = kept.length;
      goesTo = from;
      style = piece;
    }
    if (tail !== "" && to > start) kept.push(part(piece, tail));
  }
  const { bold, italic, marks } = style;
  if (typed !== "") {
    const added = { text: typed, bold, italic, marks };
    kept.splice(place, 0, { ...added, shown: typed, whole: false });
  }
  return { text: writeText(kept), caret: goesTo + typed.length };
}

/** What someone typed after an `@` right before the caret, to link something, and where the `@` is
 *  in the shown words. Null when there's none that starts a word, or it's too long for a name. */
export function linkTyped(
  pieces: readonly Piece[],
  caret: number,
): { typed: string; from: number } | null {
  const words = pieces.map(({ shown, whole }) => (whole ? linkPlace.repeat(shown.length) : shown));
  const before = words.join("").slice(0, caret);
  const typed = /(?:^|\s)@((?!\s)[^@\uFFFC]{0,24})$/.exec(before)?.[1];
  return typed === undefined ? null : { typed, from: caret - typed.length - 1 };
}

/** Puts a link to an item in place of the words between two places, with a space after it. */
export function withLink(
  pieces: readonly Piece[],
  { from, to }: { from: number; to: number },
  itemId: string,
  nameOf: NameOf,
): Edited {
  const [before, , after] = cut(pieces, from, to);
  const link = { ...plain, text: "", marks: [itemMark(itemId)] };
  const gap = /^\s/.test(shownIn(after)) ? [] : [{ ...plain, text: " " }];
  const text = writeText([...before, link, ...gap, ...after]);
  return { text, caret: from + nameOf(itemId).length + 1 };
}

/** Whether all the words between two places are bold, or italic. */
export function hasStyle(
  pieces: readonly Piece[],
  from: number,
  to: number,
  style: "bold" | "italic",
): boolean {
  const chosen = cut(pieces, from, to)[1].filter(({ whole }) => !whole);
  return chosen.length > 0 && chosen.every((piece) => piece[style]);
}

/** The words between two places in bold or italic, or without it when they all have it. */
export function withStyle(
  pieces: readonly Piece[],
  from: number,
  to: number,
  style: "bold" | "italic",
): string {
  const on = !hasStyle(pieces, from, to, style);
  const [before, chosen, after] = cut(pieces, from, to);
  return writeText([...before, ...chosen.map((piece) => ({ ...piece, [style]: on })), ...after]);
}

/** The stored text before one place in the shown words, and after another. */
export function partedAt(
  pieces: readonly Piece[],
  from: number,
  to: number,
): { before: string; after: string } {
  const [before, , after] = cut(pieces, from, to);
  return { before: writeText(before), after: writeText(after) };
}

const linkPlace = "\uFFFC";
const caretMark = "\uE000";

/** Where a place in the shown words is in the stored text, in Unicode code points. */
export function storedCaret(pieces: readonly Piece[], at: number): number {
  const [before, , after] = cut(pieces, at, at);
  const last = before.at(-1);
  const marked: TextRun[] =
    last && !last.whole
      ? [...before.slice(0, -1), part(last, last.text + caretMark), ...after]
      : [...before, { ...plain, text: caretMark }, ...after];
  const text = writeText(marked);
  return Array.from(text.slice(0, text.indexOf(caretMark))).length;
}

/** Where a place in a stored text, in Unicode code points, is in the words it shows. */
export function shownCaret(text: string, caret: number, nameOf: NameOf): number {
  const letters = Array.from(text);
  const marked = [...letters.slice(0, caret), caretMark, ...letters.slice(caret)].join("");
  const shown = shownIn(piecesOf(marked, nameOf));
  const at = shown.indexOf(caretMark);
  const whole = shownIn(piecesOf(text, nameOf));
  return at >= 0 && shown.replace(caretMark, "") === whole ? at : whole.length;
}

/** Where the caret goes when the words around it became others, as when someone else changed them. */
export function movedCaret(before: string, after: string, caret: number): number {
  const { from, to, typed } = changeBetween(before, after, null);
  if (caret <= from) return caret;
  if (caret >= to) return caret + typed.length - (to - from);
  return from + typed.length;
}

const plain = { bold: false, italic: false, marks: [] };

function part(piece: Piece, text: string): Piece {
  return { ...piece, text, shown: text };
}

function cut(pieces: readonly Piece[], from: number, to: number): [Piece[], Piece[], Piece[]] {
  const parts: [Piece[], Piece[], Piece[]] = [[], [], []];
  let at = 0;
  for (const piece of pieces) {
    const [start, end] = [at, at + piece.shown.length];
    at = end;
    if (piece.whole) {
      parts[end <= from ? 0 : start >= to ? 2 : 1].push(piece);
      continue;
    }
    const cuts = [from - start, to - start].map((place) => Math.max(0, place));
    const [first = 0, second = 0] = cuts;
    const words = [
      piece.text.slice(0, first),
      piece.text.slice(first, second),
      piece.text.slice(second),
    ] as const;
    words.forEach((text, index) => {
      if (text !== "") parts[index]?.push(part(piece, text));
    });
  }
  return parts;
}

function changeBetween(before: string, after: string, caret: number | null) {
  const rest = caret === null ? null : after.slice(caret);
  const isTyped = rest !== null && before.endsWith(rest);
  let same = isTyped ? rest.length : 0;
  let from = 0;
  const longest = Math.min(before.length, after.length) - same;
  while (from < longest && before[from] === after[from]) from += 1;
  const left = Math.min(before.length, after.length) - from;
  while (!isTyped && same < left && before.at(-1 - same) === after.at(-1 - same)) same += 1;
  return { from, to: before.length - same, typed: after.slice(from, after.length - same) };
}
