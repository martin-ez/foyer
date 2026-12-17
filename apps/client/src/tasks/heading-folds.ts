import { timestampMs } from "@bufbuild/protobuf/wkt";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { Completion } from "@foyer/shared/gen/foyer/task/v1/task_pb";
import { localToday } from "../page/calendar-date";
import { isHeading, type Line, type LineKind } from "../text/lines";
import { currentOccurrence } from "./repeats";

/** What's left to do under a heading: its tasks not ticked yet, of all the tasks it owns, those
 *  under the headings inside it included. */
export type LeftToDo = { readonly open: number; readonly all: number };

/** A list with its folded headings' sections taken out: the lines shown, and each folded
 *  heading's lines, tucked away under it, by the heading's id. */
export type FoldedList = {
  readonly shown: readonly Line[];
  readonly tucked: ReadonlyMap<string, readonly Line[]>;
};

/** Where the section of the heading at `index` ends: just before the next heading of its size or
 *  bigger, or at the end of the lines. A line that isn't a heading has no section. */
export function sectionEnd(lines: readonly Line[], index: number): number {
  const heading = lines[index];
  if (!heading || !isHeading(heading.kind)) return index + 1;
  let end = index + 1;
  while (end < lines.length) {
    const line = lines[end];
    if (line && isHeading(line.kind) && sizeOf(line.kind) >= sizeOf(heading.kind)) break;
    end += 1;
  }
  return end;
}

/** What's left to do under each heading that owns a task, by the heading's id, `done` saying
 *  whether a task is ticked. */
export function leftToDo(
  lines: readonly Line[],
  done: (lineId: string) => boolean,
): Map<string, LeftToDo> {
  const left = new Map<string, LeftToDo>();
  lines.forEach((heading, index) => {
    if (!isHeading(heading.kind)) return;
    let open = 0;
    let all = 0;
    for (const line of lines.slice(index + 1, sectionEnd(lines, index))) {
      if (line.kind !== "task") continue;
      all += 1;
      if (!done(line.id)) open += 1;
    }
    if (all > 0) left.set(heading.id, { open, all });
  });
  return left;
}

/** The lines with the sections of the `folded` headings tucked away under them. A folded heading
 *  with nothing under it shows as it is, and one inside a folded section goes with that section. */
export function foldLines(lines: readonly Line[], folded: ReadonlySet<string>): FoldedList {
  const shown: Line[] = [];
  const tucked = new Map<string, readonly Line[]>();
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] as Line;
    shown.push(line);
    const end = folded.has(line.id) ? sectionEnd(lines, index) : index + 1;
    if (end > index + 1) tucked.set(line.id, lines.slice(index + 1, end));
    index = end;
  }
  return { shown, tucked };
}

/** The whole list once the lines shown were changed from `was` to `shown`: each folded section
 *  back under its heading, after any lines just added right after it, such as a task Return made
 *  on it. Where the heading has gone, its section stays where it was, after the line before it. */
export function unfoldLines(
  shown: readonly Line[],
  was: FoldedList,
  wasShown: readonly Line[] = was.shown,
): Line[] {
  const present = new Set(shown.map(({ id }) => id));
  const before = new Set(wasShown.map(({ id }) => id));
  const blocks = new Map<string | null, Line[]>();
  wasShown.forEach((line, index) => {
    const section = was.tucked.get(line.id);
    if (!section) return;
    let anchor: string | null = null;
    for (let back = index; back >= 0 && anchor === null; back -= 1) {
      const id = wasShown[back]?.id;
      if (id !== undefined && present.has(id)) anchor = id;
    }
    const kept = section.filter(({ id }) => !present.has(id));
    blocks.set(anchor, [...(blocks.get(anchor) ?? []), ...kept]);
  });
  const lines: Line[] = [...(blocks.get(null) ?? [])];
  let waiting: Line[] = [];
  for (const line of shown) {
    if (waiting.length > 0 && before.has(line.id)) {
      lines.push(...waiting);
      waiting = [];
    }
    lines.push(line);
    waiting.push(...(blocks.get(line.id) ?? []));
  }
  lines.push(...waiting);
  return lines;
}

/** The folded headings whose sections, in `lines`, hold a line that wasn't tucked away under one,
 *  such as a task just added or moved there: they unfold, so that the line shows. */
export function unfoldedBy(
  lines: readonly Line[],
  folded: ReadonlySet<string>,
  was: FoldedList,
): string[] {
  const tucked = new Set(
    [...was.tucked.values()].flatMap((section) => section.map(({ id }) => id)),
  );
  return lines.flatMap((line, index) => {
    if (!folded.has(line.id) || !isHeading(line.kind)) return [];
    const section = lines.slice(index + 1, sectionEnd(lines, index));
    return section.some(({ id }) => !tucked.has(id)) ? [line.id] : [];
  });
}

/** The headings whose tasks were all ticked before `today`, each with the day its last task was
 *  ticked, `tickedOn` giving the day each ticked task was ticked, or null for one still open. */
export function doneBefore(
  lines: readonly Line[],
  tickedOn: (lineId: string) => string | null,
  today: string,
): Map<string, string> {
  const done = new Map<string, string>();
  lines.forEach((heading, index) => {
    if (!isHeading(heading.kind)) return;
    let last: string | null = null;
    for (const line of lines.slice(index + 1, sectionEnd(lines, index))) {
      if (line.kind !== "task") continue;
      const day = tickedOn(line.id);
      if (day === null) return;
      if (last === null || day > last) last = day;
    }
    if (last !== null && last < today) done.set(heading.id, last);
  });
  return done;
}

/** The day, by the device's clock, each task was ticked on for its current occurrence, by the
 *  task's id. Tasks still open have none. */
export function daysTicked(
  items: ReadonlyMap<string, Item>,
  completions: Iterable<Completion>,
): Map<string, string> {
  const days = new Map<string, string>();
  for (const { itemId, occurrence, doneAt } of completions) {
    const item = items.get(itemId);
    if (item?.kind !== ItemKind.TASK || occurrence !== currentOccurrence(item)) continue;
    days.set(itemId, localToday(new Date(doneAt ? timestampMs(doneAt) : 0)));
  }
  return days;
}

function sizeOf(heading: LineKind): number {
  return heading === "heading1" ? 3 : heading === "heading2" ? 2 : 1;
}
