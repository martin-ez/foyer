/** A stretch of a line's text in one style, with what it's marked with, from the outside in: the
 *  address of a link, or a mark this code doesn't know. One with no words stands for what its last
 *  mark says, such as an item whose title is looked up when it's shown. */
export type TextRun = {
  text: string;
  bold: boolean;
  italic: boolean;
  marks: readonly string[];
};

/** The most characters a line's text can have, as it's stored, counted as Unicode code points. */
export const textLimit = 10_000;

/** Why a line can't say this, as a sentence, or null if it can: one line of at most `textLimit`
 *  characters, written as `writeText` writes it. Marks this code doesn't know are fine. */
export function textProblem(text: string): string | null {
  if (Array.from(text).length > textLimit) return "A line can't be longer than 10,000 characters.";
  if (/[\n\r]/.test(text)) return "A line can't hold line breaks.";
  if (writeText(readText(text)) !== text) {
    return "A line can only hold bold, italic and marks, with anything else escaped.";
  }
  return null;
}

/** What a line says, as runs. Reads anything, but only text that `textProblem` takes is written
 *  back as it was. */
export function readText(text: string): TextRun[] {
  return joinRuns(readBetween(text, 0, text.length, marksIn(text)));
}

/** Runs as a line stores them: `**bold**`, `*italic*` and `[words](mark)`, with marks outside
 *  styles, and anything else Markdown would read escaped. Leaves out marks that can't be ones. */
export function writeText(runs: readonly TextRun[]): string {
  return writeRuns(
    joinRuns(runs.map((run) => ({ ...run, marks: run.marks.filter((mark) => isMark(mark)) }))),
  );
}

/** A text's words, without styles or marks. A link to an item has none. */
export function plainText(text: string): string {
  return readText(text)
    .map((run) => run.text)
    .join("");
}

/** Plain words as a line stores them. */
export function textOf(words: string): string {
  return writeText([{ text: words, bold: false, italic: false, marks: [] }]);
}

/** Two texts as one, the words of `text` right after those of `before`. */
export function joinTexts(before: string, text: string): string {
  return writeText([...readText(before), ...readText(text)]);
}

/** What a text says from its word character `at` on, with its styles and marks. */
export function textFrom(text: string, at: number): string {
  return writeText(splitRuns(readText(text), at)[1]);
}

/** Runs cut in two at the word character `at`. */
export function splitRuns(runs: readonly TextRun[], at: number): [TextRun[], TextRun[]] {
  const first: TextRun[] = [];
  const rest: TextRun[] = [];
  const length = runs.reduce((sum, { text }) => sum + text.length, 0);
  let start = 0;
  for (const run of runs) {
    const cut = at - start;
    start += run.text.length;
    if (cut >= run.text.length && (cut > 0 || at === length)) {
      first.push(run);
    } else if (cut > 0) {
      first.push({ ...run, text: run.text.slice(0, cut) });
      rest.push({ ...run, text: run.text.slice(cut) });
    } else {
      rest.push(run);
    }
  }
  return [first, rest];
}

/** The mark of a link to a web address, or null when it isn't one Foyer links to: `https`, `http`
 *  or `mailto`. */
export function webMark(address: string): string | null {
  const mark = address
    .trim()
    .replace(/[()<>[\]\\\s]/g, (character) => `%${character.charCodeAt(0).toString(16)}`)
    .replace(/^[A-Za-z]+:/, (scheme) => scheme.toLowerCase());
  return webAddress(mark) === null ? null : mark;
}

/** The web address a mark links to, or null when it's another kind of mark. */
export function webAddress(mark: string): string | null {
  return isMark(mark) && /^(https?:\/\/|mailto:)[^/]/.test(mark) ? mark : null;
}

/** The mark of a link to an item. */
export function itemMark(itemId: string): string {
  return `item:${itemId}`;
}

/** The id of the item a mark links to, or null when it's another kind of mark. */
export function linkedItem(mark: string): string | null {
  return mark.startsWith("item:") && mark.length > 5 ? mark.slice(5) : null;
}

/** The ids of the items a line's text links to, each once. */
export function itemsLinkedIn(text: string): string[] {
  const ids = readText(text).flatMap(({ marks }) => marks.map(linkedItem));
  return [...new Set(ids.filter((id) => id !== null))];
}

const markPattern = /[a-z][a-z0-9+.-]*:[^\s()<>[\]\\]*/y;

function isMark(value: string): boolean {
  markPattern.lastIndex = 0;
  return markPattern.exec(value)?.[0].length === value.length;
}

type Marked = { end: number; mark: string; after: number };

function marksIn(text: string): Map<number, Marked> {
  const marked = new Map<number, Marked>();
  const open: number[] = [];
  for (let at = 0; at < text.length; at += 1) {
    const character = text.charAt(at);
    if (character === "\\") at += 1;
    else if (character === "[") open.push(at);
    else if (character === "]" && text.charAt(at + 1) === "(") {
      markPattern.lastIndex = at + 2;
      const mark = markPattern.exec(text)?.[0];
      const after = at + 3 + (mark?.length ?? 0);
      if (mark === undefined || text.charAt(after - 1) !== ")") continue;
      const start = open.pop();
      if (start === undefined) continue;
      marked.set(start, { end: at, mark, after });
      at = after - 1;
    }
  }
  return marked;
}

function readBetween(
  text: string,
  from: number,
  to: number,
  marked: ReadonlyMap<number, Marked>,
): TextRun[] {
  const runs: TextRun[] = [];
  let open = 0;
  let words = "";
  const style = () => ({ bold: open >= 2, italic: open % 2 === 1 });
  const flush = () => {
    if (words !== "") runs.push({ text: words, ...style(), marks: [] });
    words = "";
  };
  let at = from;
  while (at < to) {
    const character = text.charAt(at);
    const found = character === "[" ? marked.get(at) : undefined;
    if (found) {
      flush();
      const { bold, italic } = style();
      const inside = readBetween(text, at + 1, found.end, marked);
      if (inside.length === 0) inside.push({ text: "", bold: false, italic: false, marks: [] });
      for (const run of inside) {
        runs.push({
          text: run.text,
          bold: run.bold || bold,
          italic: run.italic || italic,
          marks: [found.mark, ...run.marks],
        });
      }
      at = found.after;
    } else if (character === "\\" && at + 1 < to && isPunctuation(text.charAt(at + 1))) {
      words += text.charAt(at + 1);
      at += 2;
    } else if (character === "*") {
      let stars = 0;
      while (at + stars < to && text.charAt(at + stars) === "*") stars += 1;
      at += stars;
      if (stars < open || stars - open > 3) {
        words += "*".repeat(stars);
      } else {
        flush();
        open = stars - open;
      }
    } else {
      words += character;
      at += 1;
    }
  }
  flush();
  return runs;
}

function joinRuns(runs: readonly TextRun[]): TextRun[] {
  const joined: TextRun[] = [];
  for (const run of runs) {
    if (run.text === "") {
      if (run.marks.length > 0) joined.push({ ...run, bold: false, italic: false });
      continue;
    }
    const last = joined[joined.length - 1];
    if (last && last.text !== "" && isSameStyle(last, run)) {
      joined[joined.length - 1] = { ...last, text: last.text + run.text };
    } else {
      joined.push({ ...run });
    }
  }
  return joined;
}

function isSameStyle(a: TextRun, b: TextRun): boolean {
  return (
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.marks.length === b.marks.length &&
    a.marks.every((mark, index) => mark === b.marks[index])
  );
}

function writeRuns(runs: readonly TextRun[]): string {
  let written = "";
  let at = 0;
  while (at < runs.length) {
    const run = runs[at] as TextRun;
    const [mark] = run.marks;
    let end = at + 1;
    if (mark === undefined) {
      written += writeWords(run);
    } else {
      if (!standsAlone(run)) {
        for (let next = runs[end]; next?.marks[0] === mark && !standsAlone(next); ) {
          end += 1;
          next = runs[end];
        }
      }
      const inside = runs.slice(at, end).map((each) => ({ ...each, marks: each.marks.slice(1) }));
      written += `[${writeRuns(inside)}](${mark})`;
    }
    at = end;
  }
  return written;
}

function standsAlone({ text, marks }: TextRun): boolean {
  return text === "" && marks.length === 1;
}

function writeWords({ text, bold, italic }: TextRun): string {
  const marker = text === "" ? "" : "*".repeat((bold ? 2 : 0) + (italic ? 1 : 0));
  return marker + escapeWords(text) + marker;
}

const entity = /^&(?:#\d+|#[xX][0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);/;

function escapeWords(words: string): string {
  let escaped = "";
  for (let at = 0; at < words.length; at += 1) {
    const character = words.charAt(at);
    const special =
      "\\`*_[]<~".includes(character) ||
      (character === "&" && entity.test(words.slice(at, at + 40)));
    escaped += special ? `\\${character}` : character;
  }
  return escaped;
}

function isPunctuation(character: string): boolean {
  return "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~".includes(character);
}
