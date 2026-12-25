import { LineKind } from "./gen/foyer/documents/v1/line_pb";
import { linkedItem, readText, type TextRun, textProblem, webMark, writeText } from "./text";
import type { NewRow } from "./writing";

/** A row that a line of Markdown writes, and whether it's a task that's done already. */
export type MarkdownRow = NewRow & { done: boolean };

const starts: readonly [RegExp, Omit<MarkdownRow, "text">][] = [
  [/^\s*[-*+] \[ ?\](\s+|$)/, { kind: "task", done: false }],
  [/^\s*[-*+] \[[xX]\](\s+|$)/, { kind: "task", done: true }],
  [/^\s*##?(\s+|$)/, { kind: LineKind.HEADING, done: false }],
  [/^\s*#{3,6}(\s+|$)/, { kind: LineKind.SMALL_HEADING, done: false }],
  [/^\s*[-*+](\s+|$)/, { kind: LineKind.BULLET, done: false }],
  [/^\s*\d{1,9}[.)](\s+|$)/, { kind: LineKind.NUMBER, done: false }],
];

const ruler = /^\s*([-*_])(\s*\1){2,}\s*$/;

/** The rows that Markdown writes, one for each of its lines: a heading, a bullet, a number, a task,
 *  or text. Lines with nothing in them and rulers are left out, and so is how far one is
 *  indented. */
export function rowsFromMarkdown(markdown: string): MarkdownRow[] {
  return markdown.split(/\r\n|\r|\n/).flatMap((line) => {
    if (ruler.test(line)) return [];
    const [start, kind] = starts.find(([pattern]) => pattern.test(line)) ?? [];
    const words = start ? line.replace(start, "") : line;
    const text = textFromMarkdown(words.trim());
    return text === "" ? [] : [{ kind: LineKind.TEXT, done: false, ...kind, text }];
  });
}

/** One line of Markdown as a line stores it: bold, italic and links to the web and to items, whose
 *  titles are left out. Links to anything else are left as their words, and stars that mark nothing
 *  as stars. */
export function textFromMarkdown(words: string): string {
  const runs: TextRun[] = [];
  const isStored = textProblem(words) === null;
  for (const run of readText(isStored ? words : withLooseStarsEscaped(words))) {
    const marks = run.marks.flatMap((mark) => {
      return linkedItem(mark) === null ? (webMark(mark) ?? []) : [mark];
    });
    const item = marks.find((mark) => linkedItem(mark) !== null);
    if (item === undefined) runs.push({ ...run, marks });
    else if (runs.at(-1)?.marks.at(-1) !== item) {
      runs.push({ text: "", bold: false, italic: false, marks: [item] });
    }
  }
  return writeText(runs);
}

type Stars = { at: number; count: number };

function withLooseStarsEscaped(words: string): string {
  const loose: Stars[] = [];
  const open: Stars[] = [];
  for (const { 0: found, index } of words.matchAll(/\\.|\*+/g)) {
    if (!found.startsWith("*")) continue;
    const stars = { at: index, count: found.length };
    const [before, after] = [words[index - 1] ?? " ", words[index + found.length] ?? " "];
    const opener = open.findLastIndex(({ count }) => count === stars.count);
    if (/\S/.test(before) && opener >= 0) loose.push(...open.splice(opener).slice(1));
    else if (/\S/.test(after)) open.push(stars);
    else loose.push(stars);
  }
  let escaped = words;
  for (const { at, count } of [...loose, ...open].sort((one, other) => other.at - one.at)) {
    escaped = escaped.slice(0, at) + "\\*".repeat(count) + escaped.slice(at + count);
  }
  return escaped;
}
