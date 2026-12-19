import { typingPause } from "./block-drafts";
import type { Line, Typing } from "./lines";

/** How many changes Undo can take back. */
export const undoLimit = 100;

/** What others do to lines: the lines they're writing in, and whether a line, as this device left
 *  it, is behind what's stored, as once another device changed it. */
export type Elsewhere = {
  readonly held?: ReadonlySet<string>;
  behind(line: Line): boolean;
};

type Step = { before: Typing; after: readonly Line[]; typingIn: string | null; at: number };

/** The changes someone made to lines, which Undo takes back one at a time, newest first, leaving
 *  what others changed since. Typing that goes on in one line joins the change before it until it
 *  pauses. */
export class LineUndo {
  #steps: Step[] = [];

  /** Remembers a change, from the lines `before` it to those `after` it: typing in the line
   *  `typingIn`, or any other change when it's null. */
  keep(before: Typing, after: readonly Line[], typingIn: string | null, at: number): void {
    const last = this.#steps[this.#steps.length - 1];
    if (typingIn !== null && last?.typingIn === typingIn && at - last.at < typingPause) {
      const typed = after.find(({ id }) => id === typingIn);
      if (typed) last.after = last.after.map((line) => (line.id === typingIn ? typed : line));
      last.at = at;
      return;
    }
    this.#steps.push({ before, after, typingIn, at });
    if (this.#steps.length > undoLimit) this.#steps.shift();
  }

  /** The lines `now` with the last change taken back, or null when none is left to. Lines others
   *  write in or changed `elsewhere` since stay as they are, as do lines added, deleted or moved
   *  since. Lines the change deleted come back with new ids. */
  undo(now: Typing, newId: () => string, elsewhere: Elsewhere): Typing | null {
    for (let step = this.#steps.pop(); step; step = this.#steps.pop()) {
      const back = takenBack(step, now, newId, elsewhere);
      if (!back) continue;
      if (back.renamed.size > 0) {
        for (const each of this.#steps) {
          each.before = renamedIn(each.before, back.renamed);
          each.after = each.after.map((line) => renamedLine(line, back.renamed));
        }
      }
      return back.typing;
    }
    return null;
  }

  /** Forgets every change, as when typing stops. */
  forget(): void {
    this.#steps = [];
  }
}

function takenBack(
  step: Step,
  now: Typing,
  newId: () => string,
  elsewhere: Elsewhere,
): { typing: Typing; renamed: ReadonlyMap<string, string> } | null {
  const { before } = step;
  const was = byId(before.lines);
  const left = byId(step.after);
  const shown = byId(now.lines);
  const renamed = new Map<string, string>();

  const theirs = (leftAs: Line, shownAs: Line) =>
    elsewhere.held?.has(leftAs.id) === true ||
    (!sameLine(leftAs, shownAs) && elsewhere.behind(leftAs));
  const backOf = (id: string): Line | null => {
    const wasAs = was.get(id);
    const leftAs = left.get(id);
    const shownAs = shown.get(id);
    if (shownAs) {
      if (!leftAs || theirs(leftAs, shownAs)) return shownAs;
      if (!wasAs) return null;
      return sameLine(wasAs, leftAs) ? shownAs : wasAs;
    }
    if (!wasAs || leftAs) return null;
    const made = { ...wasAs, id: newId() };
    renamed.set(id, made.id);
    return made;
  };

  const leftShown = idsOf(step.after.filter(({ id }) => shown.has(id)));
  const movedSince = !sameIds(leftShown, idsOf(now.lines.filter(({ id }) => left.has(id))));
  const order = movedSince
    ? woven(idsOf(now.lines), idsOf(before.lines))
    : woven(idsOf(before.lines), idsOf(now.lines));
  const lines = order.flatMap((id) => backOf(id) ?? []);
  const same =
    lines.length === now.lines.length &&
    lines.every((line, index) => {
      const there = now.lines[index];
      return there !== undefined && line.id === there.id && sameLine(line, there);
    });
  if (same) return null;

  const present = new Set(idsOf(lines));
  const name = (id: string) => renamed.get(id) ?? id;
  const wasCaret = { ...before.caret, lineId: name(before.caret.lineId) };
  const caret = [wasCaret, now.caret].find(({ lineId }) => present.has(lineId));
  const caretLine = lines.find(({ id }) => id === caret?.lineId) ?? lines[0];
  if (!caretLine) return null;
  const { start, end } = caret?.selection ?? { start: 0, end: 0 };
  const length = caretLine.text.length;
  const selection = { start: Math.min(start, length), end: Math.min(end, length) };
  const picked = before.picked && { from: name(before.picked.from), to: name(before.picked.to) };
  return {
    typing: {
      lines,
      caret: { lineId: caretLine.id, selection },
      picked: picked && present.has(picked.from) && present.has(picked.to) ? picked : null,
    },
    renamed,
  };
}

function woven(spine: readonly string[], other: readonly string[]): string[] {
  const inSpine = new Set(spine);
  const after = new Map<string | null, string[]>();
  let anchor: string | null = null;
  for (const id of other) {
    if (inSpine.has(id)) anchor = id;
    else after.set(anchor, [...(after.get(anchor) ?? []), id]);
  }
  return [...(after.get(null) ?? []), ...spine.flatMap((id) => [id, ...(after.get(id) ?? [])])];
}

function byId(lines: readonly Line[]): ReadonlyMap<string, Line> {
  return new Map(lines.map((line) => [line.id, line]));
}

function idsOf(lines: readonly Line[]): string[] {
  return lines.map(({ id }) => id);
}

function sameIds(one: readonly string[], other: readonly string[]): boolean {
  return one.length === other.length && one.every((id, index) => id === other[index]);
}

function sameLine(one: Line, other: Line): boolean {
  return one.kind === other.kind && one.depth === other.depth && one.text === other.text;
}

function renamedLine(line: Line, renamed: ReadonlyMap<string, string>): Line {
  const id = renamed.get(line.id);
  return id === undefined ? line : { ...line, id };
}

function renamedIn(typing: Typing, renamed: ReadonlyMap<string, string>): Typing {
  const name = (id: string) => renamed.get(id) ?? id;
  const lines = typing.lines.map((line) => renamedLine(line, renamed));
  const caret = { ...typing.caret, lineId: name(typing.caret.lineId) };
  const picked = typing.picked && { from: name(typing.picked.from), to: name(typing.picked.to) };
  return { lines, caret, picked };
}
