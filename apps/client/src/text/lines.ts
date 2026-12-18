import type { TextBlockKind } from "@foyer/shared";
import { type Selection, wrapSelection } from "./typed-text";

/** What a line is: one of a text block's kinds, a task or a budget item, typed; or a note or an
 *  event, shown among the lines by its title but never typed in. */
export type LineKind = TextBlockKind | "task" | "budget" | "note" | "event";

/** A typed line: its kind, how many steps it's stepped in, and its text as typed, with stars
 *  around words for bold and italic. */
export type Line = {
  readonly id: string;
  readonly kind: LineKind;
  readonly depth: number;
  readonly text: string;
};

/** What a place allows its lines: the kinds they take, how many steps in each kind goes at most,
 *  the kind of a line Return makes after one, whether a line fits, and new lines' ids. */
export type LineRules = {
  readonly kinds: readonly LineKind[];
  deepest(kind: LineKind): number;
  after(kind: LineKind): LineKind;
  fits(line: Line): boolean;
  newId(): string;
  /** Why the place keeps `line` the kind it is, or null where it may turn into another. */
  keeps?(line: Line): string | null;
  /** The only kinds `line` may be where it stands, such as a line under a task in a space's list,
   *  which is a task, or null where it may be any of `kinds`. */
  kindsAt?(line: Line): readonly LineKind[] | null;
  /** Whether `line` may step in under `above`, where the place says. */
  nests?(line: Line, above: Line): boolean;
};

/** Where the caret is: in a line, with a selection of its text. */
export type Caret = { readonly lineId: string; readonly selection: Selection };

/** Whole lines picked with ⇧↑ and ⇧↓, from the line picking started at to the one it reached. */
export type Picked = { readonly from: string; readonly to: string };

/** Lines as someone types them, with the caret, and whole lines picked, if any. */
export type Typing = {
  readonly lines: readonly Line[];
  readonly caret: Caret;
  readonly picked: Picked | null;
};

const headings: readonly LineKind[] = ["heading1", "heading2", "heading3"];

/** Whether a change from `before` to `next` changes or takes away any of the `held` lines, which
 *  someone else is writing in: their text, kind or depth. Moving them among the others doesn't. */
export function changesHeld(before: Typing, next: Typing, held?: ReadonlySet<string>): boolean {
  if (!held || held.size === 0) return false;
  return before.lines.some((was) => {
    if (!held.has(was.id)) return false;
    const now = next.lines.find(({ id }) => id === was.id);
    return !now || now.text !== was.text || now.kind !== was.kind || now.depth !== was.depth;
  });
}

/** Whether a line of this kind is a heading, which steps between sizes rather than in and out. */
export function isHeading(kind: LineKind): boolean {
  return headings.includes(kind);
}

/** Whether bold and italic apply to a line of this kind: text, headings and list items, but not a
 *  task or a budget item, whose titles stay plain, nor a note or an event, which aren't typed. */
export function takesStyles(kind: LineKind): boolean {
  return kind !== "task" && kind !== "budget" && isTyped(kind);
}

/** Whether a line of this kind is typed in: anything but a note or an event. */
export function isTyped(kind: LineKind): boolean {
  return kind !== "note" && kind !== "event";
}

/** Whether a line can turn into `kind`, as the place's rules let it: only a typed line, into a
 *  kind the place takes. A line is always of its own kind. */
export function canTurn(rules: LineRules, line: Line, kind: LineKind): boolean {
  if (line.kind === kind) return true;
  if (!isTyped(line.kind) || !rules.kinds.includes(kind)) return false;
  if (rules.kindsAt?.(line)?.includes(kind) === false) return false;
  return (rules.keeps?.(line) ?? null) === null;
}

const starts: readonly [string, LineKind][] = [
  ["### ", "heading3"],
  ["## ", "heading2"],
  ["# ", "heading1"],
  ["[ ] ", "task"],
  ["- ", "bulleted"],
  ["* ", "bulleted"],
  ["1. ", "numbered"],
];

/** The kind Markdown's start of a line asks for, such as "# " for Heading 1 or "[ ] " for a task,
 *  among the kinds a place takes, with what's typed after it, or null. */
export function lineStart(
  typed: string,
  kinds: readonly LineKind[],
): { kind: LineKind; prefix: string; text: string } | null {
  const found = starts.find(([prefix, kind]) => typed.startsWith(prefix) && kinds.includes(kind));
  return found ? { kind: found[1], prefix: found[0], text: typed.slice(found[0].length) } : null;
}

/** Takes the text typed into the caret's line, as the keyboard leaves it: Return and Tab typed
 *  into it act as those keys, lines pasted become lines, and Markdown's start of a line, just
 *  typed, turns it into that kind. Text that doesn't fit the line changes nothing. */
export function typeText(typing: Typing, rules: LineRules, typed: string): Typing {
  const at = caretLine(typing);
  if (!at) return typing;
  const { line } = at;
  const change = changeOf(line.text, typed, typing.caret.selection);
  const kept = line.text.slice(0, change.start) + line.text.slice(change.end);
  const unpicked = { ...typing, picked: null };
  if (change.inserted === "\n" || change.inserted === "\r\n") {
    const left = withLine(unpicked, { ...line, text: kept }, collapsed(change.start));
    return pressReturn(left, rules);
  }
  if (change.inserted === "\t") return stepIn(unpicked, rules, 1);
  const [first = "", ...more] = change.inserted.split(/\r?\n/);
  const before = line.text.slice(0, change.start);
  const after = line.text.slice(change.end);
  if (more.length === 0) {
    const text = before + first + after;
    const caret = before.length + first.length;
    const started = before.length < 4 ? startOf(line, text, rules) : null;
    if (started) {
      const shift = caret - started.prefix.length;
      const turned = { ...line, ...started.line };
      return rules.fits(turned)
        ? withLine(unpicked, turned, collapsed(Math.max(0, shift)))
        : typing;
    }
    const changed = { ...line, text };
    return rules.fits(changed) ? withLine(unpicked, changed, collapsed(caret)) : typing;
  }
  const kind = rules.after(line.kind);
  const pasted = more.map((part, index): Line => {
    const text = index === more.length - 1 ? part + after : part;
    const fresh: Line = { id: rules.newId(), kind, depth: depthFor(rules, kind, line.depth), text };
    const started = lineStart(text, rules.kinds);
    return started && canTurn(rules, fresh, started.kind)
      ? { ...fresh, ...turnedTo(rules, fresh, started.kind), text: started.text }
      : fresh;
  });
  const lines = [{ ...line, text: before + first }, ...pasted];
  if (!lines.every((each) => rules.fits(each))) return typing;
  const last = pasted[pasted.length - 1];
  const caretAt = (last?.text.length ?? 0) - after.length;
  const all = [...typing.lines];
  all.splice(at.index, 1, ...lines);
  return {
    lines: all,
    caret: { lineId: last?.id ?? line.id, selection: collapsed(Math.max(0, caretAt)) },
    picked: null,
  };
}

/** Return: a new line after the caret's, of the kind that follows it at the same depth, taking the
 *  text after the caret. At a line's start, the new line goes above it. On an empty line, one step
 *  out, or at the left edge it turns into text, so Return twice ends a run of tasks or bullets. */
export function pressReturn(typing: Typing, rules: LineRules): Typing {
  if (typing.picked) return { ...typing, picked: null };
  const at = caretLine(typing);
  if (!at) return typing;
  const { line, index } = at;
  const { start, end } = typing.caret.selection;
  const text = line.text.slice(0, start) + line.text.slice(end);
  const ends = line.depth > 0 || line.kind !== "paragraph";
  if (text === "" && ends && (line.depth > 0 || canTurn(rules, line, "paragraph"))) {
    const emptied = withLine(typing, { ...line, text }, collapsed(0));
    if (line.depth > 0 && !isHeading(line.kind)) {
      const out = stepIn(emptied, rules, -1);
      if (out !== emptied) return out;
    }
    if (canTurn(rules, line, "paragraph")) {
      const turned = { ...line, ...turnedTo(rules, line, "paragraph"), text };
      return withLine(emptied, turned, collapsed(0));
    }
  }
  const kind = rules.after(line.kind);
  const fresh = (text: string): Line => ({
    id: rules.newId(),
    kind,
    depth: depthFor(rules, kind, line.depth),
    text,
  });
  const lines = [...typing.lines];
  if (start === 0 && text !== "") {
    lines.splice(index, 1, fresh(""), { ...line, text });
    return { lines, caret: { lineId: line.id, selection: collapsed(0) }, picked: null };
  }
  const added = fresh(line.text.slice(end));
  lines.splice(index, 1, { ...line, text: line.text.slice(0, start) }, added);
  return { lines, caret: { lineId: added.id, selection: collapsed(0) }, picked: null };
}

/** Tab or ⇧Tab, or a swipe along a line: the line, or the lines picked, step in under the line
 *  above or out a step, with what's under them. A heading turns a size smaller or bigger instead.
 *  Anything that can't step leaves the lines as they were. */
export function stepIn(typing: Typing, rules: LineRules, by: 1 | -1, lineId?: string): Typing {
  const range = acted(typing, lineId);
  if (!range) return typing;
  const lines = [...typing.lines];
  const stepped: number[] = [];
  for (let index = range.first; index <= range.last; index += 1) {
    const line = lines[index];
    if (!line) continue;
    if (!isHeading(line.kind)) {
      stepped.push(index);
      continue;
    }
    const kind = headings[headings.indexOf(line.kind) + by];
    if (kind === undefined || !rules.kinds.includes(kind)) return typing;
    lines[index] = { ...line, kind };
  }
  const first = stepped[0];
  const last = stepped[stepped.length - 1];
  if (first === undefined || last === undefined) return { ...typing, lines };
  const head = typing.lines[first];
  const above = typing.lines[first - 1];
  if (!head || (by === 1 && (!above || head.depth > above.depth))) return typing;
  if (by === 1 && above && rules.nests && !rules.nests(head, above)) return typing;
  const end = underEnd(typing.lines, { first, last });
  for (let index = first; index < end; index += 1) {
    const line = lines[index];
    if (!line || isHeading(line.kind)) continue;
    const depth = line.depth + by;
    if (depth < 0 || depth > rules.deepest(line.kind)) return typing;
    lines[index] = { ...line, depth };
  }
  return { ...typing, lines };
}

/** Whether the line can step in or out a step, as `stepIn` would step it. */
export function canStep(typing: Typing, rules: LineRules, by: 1 | -1, lineId: string): boolean {
  const unpicked = { ...typing, picked: null };
  return stepIn(unpicked, rules, by, lineId) !== unpicked;
}

/** ⌫ at the start of a line: it turns into text, or text joins the line above, the caret between
 *  them. An empty line that can't be text where it stands, such as under a task, goes, the caret
 *  at the end of the line above. With lines picked, they're deleted, leaving at least one line. */
export function backspaceAtStart(typing: Typing, rules: LineRules): Typing {
  if (typing.picked) return deletePicked(typing, rules);
  const at = caretLine(typing);
  if (!at) return typing;
  const { line, index } = at;
  if (line.kind !== "paragraph") {
    if (canTurn(rules, line, "paragraph")) {
      return withLine(typing, { ...line, ...turnedTo(rules, line, "paragraph") }, collapsed(0));
    }
    const stays = rules.kindsAt?.(line)?.includes("paragraph") ?? true;
    if (stays || line.text !== "") return typing;
  }
  const above = typing.lines[index - 1];
  if (!above || !isTyped(above.kind)) return typing;
  const joined = { ...above, text: above.text + line.text };
  if (!rules.fits(joined)) return typing;
  const lines = [...typing.lines];
  lines.splice(index - 1, 2, joined);
  const caret = { lineId: above.id, selection: collapsed(above.text.length) };
  return { lines, caret, picked: null };
}

/** ⌥↑ or ⌥↓: the line, or the lines picked, with what's under them, move past the line above or
 *  the line below with what's under it, stepping out as far as they must to fit where they land. */
export function moveLines(typing: Typing, by: 1 | -1): Typing {
  const range = acted(typing);
  if (!range) return typing;
  const { lines } = typing;
  const end = underEnd(lines, range);
  const block = lines.slice(range.first, end);
  const head = block[0];
  if (!head) return typing;
  const rest = [...lines.slice(0, range.first), ...lines.slice(end)];
  let to: number;
  if (by === -1) {
    if (range.first === 0) return typing;
    let above = range.first - 1;
    while (above > 0 && (lines[above]?.depth ?? 0) > head.depth) above -= 1;
    to = above;
  } else {
    if (end >= lines.length) return typing;
    to = underEnd(lines, { first: end, last: end }) - block.length;
  }
  const ceiling = to === 0 ? 0 : (rest[to - 1]?.depth ?? 0) + 1;
  const out = Math.min(0, ceiling - head.depth);
  const moved = block.map((line) =>
    out === 0 || isHeading(line.kind) ? line : { ...line, depth: line.depth + out },
  );
  rest.splice(to, 0, ...moved);
  return { ...typing, lines: rest };
}

/** The lines that lifting the line `lineId` lifts: it and the lines under it, from `first` to just
 *  before `end`, or null for a line that isn't there. */
export function liftedWith(
  lines: readonly Line[],
  lineId: string,
): { first: number; end: number } | null {
  const first = lines.findIndex(({ id }) => id === lineId);
  return first < 0 ? null : { first, end: underEnd(lines, { first, last: first }) };
}

/** How far in, from `least` to `most` steps, the line `lineId` lifted with what's under it can land
 *  before the `to`th of the other lines: never taking the line below under it, nor past under the
 *  line above or under one the place won't nest it under, nor its lines past their kinds' steps. */
export function landingDepths(
  lines: readonly Line[],
  rules: LineRules,
  lineId: string,
  to: number,
): { least: number; most: number } | null {
  const lifted = liftedWith(lines, lineId);
  const head = lifted && lines[lifted.first];
  if (!lifted || !head) return null;
  const rest = [...lines.slice(0, lifted.first), ...lines.slice(lifted.end)];
  if (to < 0 || to > rest.length) return null;
  const above = rest[to - 1];
  const below = rest[to];
  let least = below?.depth ?? 0;
  let most = above ? above.depth + 1 : 0;
  for (const line of lines.slice(lifted.first, lifted.end)) {
    const fromHead = line.depth - head.depth;
    least = Math.max(least, -fromHead);
    most = Math.min(most, rules.deepest(line.kind) - fromHead);
  }
  while (most > least && most > 0 && !nestsAt(rest.slice(0, to), rules, head, most)) most -= 1;
  return least <= most && (most === 0 || nestsAt(rest.slice(0, to), rules, head, most))
    ? { least, most }
    : null;
}

function nestsAt(lines: readonly Line[], rules: LineRules, head: Line, depth: number): boolean {
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index];
    if (line && line.depth < depth) return rules.nests?.(head, line) ?? true;
  }
  return true;
}

/** The lines once the line `lineId`, lifted with what's under it, lands in the gap before the
 *  `to`th of the other lines, or after them all, `depth` steps in, the lines under it keeping their
 *  steps under it. Null where it can't land so, as `landingDepths` says. */
export function landLines(
  lines: readonly Line[],
  rules: LineRules,
  lineId: string,
  to: number,
  depth: number,
): readonly Line[] | null {
  const depths = landingDepths(lines, rules, lineId, to);
  const lifted = liftedWith(lines, lineId);
  const head = lifted && lines[lifted.first];
  if (!depths || !lifted || !head || depth < depths.least || depth > depths.most) return null;
  const by = depth - head.depth;
  const moved = lines
    .slice(lifted.first, lifted.end)
    .map((line) => (by === 0 ? line : { ...line, depth: line.depth + by }));
  if (!moved.every((line) => rules.fits(line))) return null;
  const rest = [...lines.slice(0, lifted.first), ...lines.slice(lifted.end)];
  rest.splice(to, 0, ...moved);
  return rest;
}

/** The line `lineId` lifted out of the lines, with what's under it, stepped out so that it starts
 *  at the left edge, and the lines left behind, or null for a line that isn't there. */
export function liftOut(
  lines: readonly Line[],
  lineId: string,
): { lifted: readonly Line[]; left: readonly Line[] } | null {
  const range = liftedWith(lines, lineId);
  const head = range && lines[range.first];
  if (!range || !head) return null;
  const lifted = lines
    .slice(range.first, range.end)
    .map((line) => (head.depth === 0 ? line : { ...line, depth: line.depth - head.depth }));
  return { lifted, left: [...lines.slice(0, range.first), ...lines.slice(range.end)] };
}

/** ⇧↑ or ⇧↓: picks the caret's line whole, then each press picks one more line that way. */
export function pickLines(typing: Typing, by: 1 | -1): Typing {
  if (!typing.picked) {
    const { lineId } = typing.caret;
    return { ...typing, picked: { from: lineId, to: lineId } };
  }
  const { lines, picked } = typing;
  const index = lines.findIndex(({ id }) => id === picked.to);
  const next = lines[Math.max(0, Math.min(index + by, lines.length - 1))];
  return next ? { ...typing, picked: { ...picked, to: next.id } } : typing;
}

/** The lines picked, from first to last in their order, or none. */
export function pickedLines(typing: Typing): readonly Line[] {
  const range = typing.picked ? acted(typing) : null;
  return range ? typing.lines.slice(range.first, range.last + 1) : [];
}

/** ⌘B or ⌘I: puts bold or italic around the words selected, or takes it off them if they have it.
 *  Nothing changes on a task, whose title stays plain. */
export function toggleStyle(typing: Typing, rules: LineRules, style: "bold" | "italic"): Typing {
  const at = caretLine(typing);
  if (!at || !takesStyles(at.line.kind)) return typing;
  const { line } = at;
  const { text, selection } = restyled(line.text, typing.caret.selection, style);
  const changed = { ...line, text };
  return rules.fits(changed) ? withLine(typing, changed, selection) : typing;
}

/** Makes the text of the typed line `lineId` `text`, as the Pencil's handwriting leaves it, wherever
 *  the caret is, and puts the caret at its end when it's in that line. Changes nothing when the line
 *  isn't typed or the text doesn't fit. */
export function writeText(typing: Typing, rules: LineRules, lineId: string, text: string): Typing {
  const line = typing.lines.find(({ id }) => id === lineId);
  if (!line || !isTyped(line.kind) || line.text === text) return typing;
  const written = { ...line, text };
  if (!rules.fits(written)) return typing;
  if (typing.caret.lineId === lineId) return withLine(typing, written, collapsed(text.length));
  return { ...typing, lines: typing.lines.map((each) => (each.id === lineId ? written : each)) };
}

/** Turns the caret's line, or the lines picked, or the line `lineId` when it's given, into another
 *  kind, stepping them out as far as the kind must. */
export function turnInto(
  typing: Typing,
  rules: LineRules,
  kind: LineKind,
  lineId?: string,
): Typing {
  const range = acted(typing, lineId);
  if (!range || !rules.kinds.includes(kind)) return typing;
  let turned = false;
  const lines = typing.lines.map((line, index) => {
    if (index < range.first || index > range.last || line.kind === kind) return line;
    if (!canTurn(rules, line, kind)) return line;
    turned = true;
    return { ...line, ...turnedTo(rules, line, kind) };
  });
  return turned ? { ...typing, lines } : typing;
}

/** A new empty line right under the line `lineId`, at its depth, of `kind`, or of the kind Return
 *  makes after it, with the caret in it, as a line's + adds one. */
export function addLineBelow(
  typing: Typing,
  rules: LineRules,
  lineId: string,
  kind?: LineKind,
): Typing {
  const index = typing.lines.findIndex(({ id }) => id === lineId);
  const line = typing.lines[index];
  if (!line) return typing;
  const made = kind !== undefined && rules.kinds.includes(kind) ? kind : rules.after(line.kind);
  const added: Line = {
    id: rules.newId(),
    kind: made,
    depth: depthFor(rules, made, line.depth),
    text: "",
  };
  const lines = [...typing.lines];
  lines.splice(index + 1, 0, added);
  return { lines, caret: { lineId: added.id, selection: collapsed(0) }, picked: null };
}

/** Deletes the line `lineId` with what's under it, as its menu does, the caret going to the end of
 *  the line above, or the start of the one below, and leaving at least one empty line. */
export function deleteLine(typing: Typing, rules: LineRules, lineId: string): Typing {
  const range = acted(typing, lineId);
  if (!range) return typing;
  return deleteRange(typing, rules, {
    first: range.first,
    last: underEnd(typing.lines, range) - 1,
  });
}

/** Empties the line `lineId`, the caret at its start, as choosing from the / menu takes away the /
 *  and what was typed after it. */
export function emptyLine(typing: Typing, lineId: string): Typing {
  const line = typing.lines.find(({ id }) => id === lineId);
  return line ? withLine(typing, { ...line, text: "" }, collapsed(0)) : typing;
}

function deletePicked(typing: Typing, rules: LineRules): Typing {
  const range = acted(typing);
  return range ? deleteRange(typing, rules, range) : typing;
}

function deleteRange(
  typing: Typing,
  rules: LineRules,
  range: { first: number; last: number },
): Typing {
  const lines = [...typing.lines];
  lines.splice(range.first, range.last - range.first + 1);
  const above = lines[range.first - 1];
  if (above) {
    const caret = { lineId: above.id, selection: collapsed(above.text.length) };
    return { lines, caret, picked: null };
  }
  const below = lines[range.first];
  if (below) return { lines, caret: { lineId: below.id, selection: collapsed(0) }, picked: null };
  const first = typing.lines[range.first];
  if (!first) return typing;
  const emptied: Line = canTurn(rules, first, "paragraph")
    ? { ...first, ...turnedTo(rules, first, "paragraph"), text: "" }
    : { id: rules.newId(), kind: "paragraph", depth: 0, text: "" };
  return { lines: [emptied], caret: { lineId: emptied.id, selection: collapsed(0) }, picked: null };
}

function caretLine(typing: Typing): { line: Line; index: number } | null {
  const index = typing.lines.findIndex(({ id }) => id === typing.caret.lineId);
  const line = typing.lines[index];
  return line ? { line, index } : null;
}

function withLine(typing: Typing, line: Line, selection: Selection): Typing {
  const lines = typing.lines.map((each) => (each.id === line.id ? line : each));
  return { ...typing, lines, caret: { lineId: line.id, selection } };
}

function collapsed(at: number): Selection {
  return { start: at, end: at };
}

function depthFor(rules: LineRules, kind: LineKind, depth: number): number {
  return Math.max(0, Math.min(depth, rules.deepest(kind)));
}

function turnedTo(rules: LineRules, line: Line, kind: LineKind): { kind: LineKind; depth: number } {
  return { kind, depth: depthFor(rules, kind, line.depth) };
}

function startOf(line: Line, typed: string, rules: LineRules) {
  const started = lineStart(typed, rules.kinds);
  if (!started || line.text.startsWith(started.prefix)) return null;
  if (!canTurn(rules, line, started.kind)) return null;
  const turned = { ...turnedTo(rules, line, started.kind), text: started.text };
  return { prefix: started.prefix, line: turned };
}

function acted(typing: Typing, lineId?: string): { first: number; last: number } | null {
  const indexOf = (id: string) => typing.lines.findIndex((line) => line.id === id);
  if (lineId === undefined && typing.picked) {
    const from = indexOf(typing.picked.from);
    const to = indexOf(typing.picked.to);
    if (from < 0 || to < 0) return null;
    return { first: Math.min(from, to), last: Math.max(from, to) };
  }
  const index = indexOf(lineId ?? typing.caret.lineId);
  return index < 0 ? null : { first: index, last: index };
}

function underEnd(lines: readonly Line[], range: { first: number; last: number }): number {
  let end = range.last + 1;
  let shallowest = Number.POSITIVE_INFINITY;
  for (let index = range.first; index <= range.last; index += 1) {
    shallowest = Math.min(shallowest, lines[index]?.depth ?? 0);
  }
  while (end < lines.length && (lines[end]?.depth ?? 0) > shallowest) end += 1;
  return end;
}

function changeOf(
  was: string,
  now: string,
  selection: Selection,
): { start: number; end: number; inserted: string } {
  const start = Math.min(selection.start, selection.end, was.length);
  const end = Math.min(Math.max(selection.start, selection.end), was.length);
  const insertedLength = now.length - (was.length - (end - start));
  if (
    insertedLength >= 0 &&
    now.startsWith(was.slice(0, start)) &&
    now.endsWith(was.slice(end)) &&
    start + insertedLength <= now.length
  ) {
    return { start, end, inserted: now.slice(start, start + insertedLength) };
  }
  let same = 0;
  while (same < was.length && same < now.length && was[same] === now[same]) same += 1;
  let tail = 0;
  while (
    tail < was.length - same &&
    tail < now.length - same &&
    was[was.length - 1 - tail] === now[now.length - 1 - tail]
  ) {
    tail += 1;
  }
  return { start: same, end: was.length - tail, inserted: now.slice(same, now.length - tail) };
}

function restyled(
  typed: string,
  selection: Selection,
  style: "bold" | "italic",
): { text: string; selection: Selection } {
  const stars = style === "bold" ? "**" : "*";
  const { start, end } = selection;
  const opens = start >= stars.length && typed.slice(start - stars.length, start) === stars;
  const closes = typed.slice(end, end + stars.length) === stars;
  const runsOn = (at: number) => typed.charAt(at) === "*";
  const lone =
    style === "bold" ||
    (!runsOn(start - 2) && !runsOn(end + 1)) ||
    (runsOn(start - 3) && runsOn(end + 2));
  if (start < end && opens && closes && lone) {
    const text =
      typed.slice(0, start - stars.length) +
      typed.slice(start, end) +
      typed.slice(end + stars.length);
    return { text, selection: { start: start - stars.length, end: end - stars.length } };
  }
  return wrapSelection(typed, selection, style);
}

/** Whether a line is struck through when it's done: a task once ticked, a budget item once a draft
 *  takes it out. */
export function strikes(line: Line): boolean {
  return line.kind === "task" || line.kind === "budget";
}
