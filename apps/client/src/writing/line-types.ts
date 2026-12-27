import { holdsOf, linkAlone, type RowKind, turnsIntoText } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import type { HouseholdView } from "../household/view";
import type { On } from "./editor";

/** What a row is, which is one thing at a time: a kind of line, a task, a link and nothing else, a
 *  habit, or any other item, which is an event once it has a date. */
export type LineType = RowKind | "link" | "habit" | "page" | "event";

const names: Record<LineType, string> = {
  [LineKind.TEXT]: "Text",
  [LineKind.HEADING]: "Heading",
  [LineKind.SMALL_HEADING]: "Small heading",
  [LineKind.BULLET]: "Bullets",
  [LineKind.NUMBER]: "Numbers",
  task: "Task",
  link: "Link",
  habit: "Habit",
  page: "Page",
  event: "Event",
};

const kindsOfWords = [
  LineKind.TEXT,
  LineKind.HEADING,
  LineKind.SMALL_HEADING,
  LineKind.BULLET,
  LineKind.NUMBER,
] as const;

export function typeName(type: LineType): string {
  return names[type] ?? names[LineKind.TEXT];
}

/** What the row someone is on is, with the words they typed in it so far. */
export function typeOf(view: HouseholdView, { id, text }: Pick<On, "id" | "text">): LineType {
  const item = view.item(id);
  if (item?.habit) return "habit";
  if (item) return item.task ? "task" : item.when ? "event" : "page";
  const kind = view.rows.line.get(id)?.kind ?? LineKind.TEXT;
  const linked = linkAlone({ kind, text });
  return linked !== null && view.item(linked) ? "link" : (kind as RowKind);
}

/** What the row someone is on can be, in the order the panel lists them. A habit is always one. An
 *  item that can't turn into text is a task or not, and so is one in a list of what's on a day, or
 *  on its own page. */
export function typesFor(
  view: HouseholdView,
  { id, isTitle, paper }: Pick<On, "id" | "isTitle" | "paper">,
): LineType[] {
  const item = view.item(id);
  if (item?.habit) return ["habit"];
  const staysItem =
    isTitle ||
    paper.day !== null ||
    (item && !turnsIntoText({ ...item, task: false }, holdsOf(view.rows, id)));
  if (item && staysItem) return ["task", item.when ? "event" : "page"];
  return paper.onlyWords ? [...kindsOfWords, "link"] : [...kindsOfWords, "task", "link"];
}
