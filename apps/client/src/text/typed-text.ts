import { mergeRuns, type TextRun } from "@foyer/shared";

/** The runs of what someone typed. Stars that open and close a stretch, touching its first and
 *  last characters, style it; any other stars are kept as typed. */
export function readTypedText(typed: string): TextRun[] {
  const tokens = tokensOf(typed);
  const { pairs, closing } = pairsOf(typed, tokens);
  const runs: TextRun[] = [];
  let bold = 0;
  let italic = 0;
  tokens.forEach((token, index) => {
    const marker = pairs.has(index) ? 1 : closing.has(index) ? -1 : 0;
    if (marker === 0) {
      const text = token.stars > 0 ? "*".repeat(token.stars) : token.text;
      runs.push({ text, bold: bold > 0, italic: italic > 0 });
      return;
    }
    if (token.stars >= 2) bold += marker;
    if (token.stars !== 2) italic += marker;
  });
  return mergeRuns(runs);
}

/** Where `index` in typed text falls in the words it reads as, without the stars that style them,
 *  as `readTypedText` reads them. */
export function wordsIndexOf(typed: string, index: number): number {
  const tokens = tokensOf(typed);
  const { pairs, closing } = pairsOf(typed, tokens);
  let words = 0;
  tokens.forEach((token, at) => {
    const length = token.stars > 0 ? token.stars : token.text.length;
    const styles = pairs.has(at) || closing.has(at);
    if (!styles) words += Math.max(0, Math.min(length, index - token.from));
  });
  return words;
}

/** How many Unicode code points come before `index` in a text, counted in UTF-16 code units. */
export function codePointsBefore(text: string, index: number): number {
  return [...text.slice(0, Math.max(0, index))].length;
}

/** Where, in UTF-16 code units, a text's first `codePoints` Unicode code points end, or its end. */
export function indexAfterCodePoints(text: string, codePoints: number): number {
  let index = 0;
  let counted = 0;
  for (const character of text) {
    if (counted >= codePoints) break;
    index += character.length;
    counted += 1;
  }
  return index;
}

function pairsOf(
  typed: string,
  tokens: readonly Token[],
): { pairs: Map<number, number>; closing: Set<number> } {
  const opened: number[] = [];
  const pairs = new Map<number, number>();
  tokens.forEach((token, index) => {
    if (token.stars === 0 || token.stars > 3) return;
    const before = typed.charAt(token.from - 1);
    const after = typed.charAt(token.from + token.stars);
    const canClose = before !== "" && !/\s/.test(before);
    const canOpen = after !== "" && !/\s/.test(after);
    if (canClose) {
      const match = opened.findLastIndex((open) => tokens[open]?.stars === token.stars);
      if (match >= 0) {
        pairs.set(opened[match] ?? -1, index);
        opened.splice(match);
        return;
      }
    }
    if (canOpen) opened.push(index);
  });
  return { pairs, closing: new Set(pairs.values()) };
}

/** How runs read as typed, with each style's stars around it. */
export function typedTextOf(runs: readonly TextRun[]): string {
  return mergeRuns(runs)
    .map(({ text, bold, italic }) => {
      const stars = "*".repeat((bold ? 2 : 0) + (italic ? 1 : 0));
      return stars + text + stars;
    })
    .join("");
}

/** A selection in typed text, from its start to its end. */
export type Selection = { start: number; end: number };

/** Where a selection in the text `was` lies once it reads `now`, beside the same words: each end
 *  after what changed keeps its distance from the end, one before it or right at it its distance
 *  from the start, and one among the words replaced goes to the end of the new ones. */
export function selectionKeptIn(was: string, now: string, selection: Selection): Selection {
  const { from, wasTo, nowTo } = changedStretch(was, now);
  const kept = (at: number) => {
    if (at <= from) return at;
    if (at < wasTo) return nowTo;
    return now.length - Math.max(0, was.length - at);
  };
  return { start: kept(selection.start), end: kept(selection.end) };
}

/** The stretch of `was` that changed to read `now`, from `from` to `wasTo`, and the stretch of
 *  `now` that replaced it, from `from` to `nowTo`, both whole characters. */
function changedStretch(was: string, now: string): { from: number; wasTo: number; nowTo: number } {
  const shortest = Math.min(was.length, now.length);
  let from = 0;
  while (from < shortest && was.charCodeAt(from) === now.charCodeAt(from)) from += 1;
  if (splitsCharacter(was, from)) from -= 1;
  let after = 0;
  while (
    after < shortest - from &&
    was.charCodeAt(was.length - 1 - after) === now.charCodeAt(now.length - 1 - after)
  ) {
    after += 1;
  }
  if (splitsCharacter(was, was.length - after)) after -= 1;
  return { from, wasTo: was.length - after, nowTo: now.length - after };
}

function splitsCharacter(text: string, at: number): boolean {
  const before = text.charCodeAt(at - 1);
  const next = text.charCodeAt(at);
  return before >= 0xd800 && before <= 0xdbff && next >= 0xdc00 && next <= 0xdfff;
}

/** Typed text with a style's stars around the selection, leaving out spaces at its ends, and the
 *  selection inside them. With nothing selected, the stars go at the cursor, with it between. */
export function wrapSelection(
  typed: string,
  selection: Selection,
  style: "bold" | "italic",
): { text: string; selection: Selection } {
  const stars = style === "bold" ? "**" : "*";
  let { start, end } = selection;
  while (start < end && /\s/.test(typed.charAt(start))) start += 1;
  while (end > start && /\s/.test(typed.charAt(end - 1))) end -= 1;
  const text = typed.slice(0, start) + stars + typed.slice(start, end) + stars + typed.slice(end);
  return { text, selection: { start: start + stars.length, end: end + stars.length } };
}

type Token = { from: number; stars: number; text: string };

function tokensOf(typed: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  while (at < typed.length) {
    const from = at;
    if (typed.charAt(at) === "*") {
      while (typed.charAt(at) === "*") at += 1;
      tokens.push({ from, stars: at - from, text: "" });
    } else {
      while (at < typed.length && typed.charAt(at) !== "*") at += 1;
      tokens.push({ from, stars: 0, text: typed.slice(from, at) });
    }
  }
  return tokens;
}
