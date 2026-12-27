import type {
  BudgetItemJson,
  DocumentJson,
  HabitJson,
  ItemJson,
  LineJson,
  PlaceJson,
  RowJson,
} from "@foyer/shared/gen/foyer/api/v1/document_pb";
import { whenWords } from "./describe-dates.ts";

const idWidth = 36;

/** What stands for a title that's empty. */
export const noName = "No name";

/** A line with an id at its start, where every id lines up, or another name for what has none. */
export function besideId(id: string | undefined, text: string): string {
  return `${(id ?? "").padEnd(idWidth)}  ${text}`;
}

/** Details one after another, without the empty ones. */
export function detailed(...details: (string | false | undefined)[]): string {
  return details.filter(Boolean).join(" · ");
}

/** An item as Markdown shows it: a box for a task or a habit, ticked once it's done, or a mark for
 *  anything else that opens, as a deleted habit does. */
export function itemMark({ task, habit, done, title }: ItemJson): string {
  const isTicked = task || (habit && !habit.deletedOn);
  return `${isTicked ? `- [${done ? "x" : " "}]` : "▸"} ${title || noName}`;
}

/** An item where it's away from what it's in: also with where that is, and whether only the member
 *  sees it. */
export function itemElsewhere(item: ItemJson): string {
  return besideId(
    item.id,
    detailed(
      itemMark(item),
      item.when && whenWords(item.when),
      ...stateOf(item),
      placeOf(item),
      !item.shared && "only you see it",
      item.archived && "archived",
    ),
  );
}

/** Where an item is, such as "in Home › Party", or empty for a space. */
export function placeOf({ in: places = [] }: ItemJson): string {
  return places.length === 0 ? "" : `in ${wayOf(places)}`;
}

/** What to know about an item besides when it is and where. */
export function stateOf(item: ItemJson): string[] {
  const { late, done, repeat, budget, habit, holdsMore, writer } = item;
  return [
    late ? "late" : "",
    done && !habit ? `done by ${done.by}` : "",
    habit ? inARowWords(habit) : "",
    habit?.deletedOn ? `deleted on ${habit.deletedOn}` : "",
    repeat?.words && !budget ? `repeats ${repeat.words}` : "",
    budget ? costOf(budget, repeat?.words) : "",
    holdsMore ? "holds more" : "",
    writingWords(writer),
  ];
}

/** A habit in a list of them: how long it's kept up, how many times it was done, and its colour. */
export function habitWords(item: ItemJson): string {
  const { times, colour } = item.habit ?? {};
  const when = item.when && whenWords(item.when);
  return besideId(
    item.id,
    detailed(itemMark(item), when, ...stateOf(item), timesWords(times), colour),
  );
}

/** An item where it's away from what it's in, once it was added or changed: also with its icon. */
export function itemChanged(item: ItemJson): string {
  return detailed(itemElsewhere(item), item.icon && `icon ${item.icon}`);
}

/** An opened item: what it is, then each of its rows with its id beside it. */
export function documentWords(document: DocumentJson): string {
  const { item = {}, rows = [], comingUp = [], mentionedIn = [], doneLeftOut = 0 } = document;
  return sections(
    headOf(item),
    rowsWords(rows) || "Nothing in it.",
    doneLeftOut > 0 &&
      `${doneLeftOut} done ${doneLeftOut === 1 ? "task is" : "tasks are"} left out. Add --done to see ${doneLeftOut === 1 ? "it" : "them"}.`,
    document.googleDescription &&
      titled("In Google Calendar it says", [document.googleDescription]),
    comingUp.length > 0 &&
      titled(
        "Coming up",
        comingUp.map((each) => itemElsewhere({ ...each, in: [] })),
      ),
    mentionedIn.length > 0 && titled("Mentioned in", mentionedIn.map(itemElsewhere)),
  );
}

/** Rows of a document as Markdown, each with its id beside it. */
export function rowsWords(rows: readonly RowJson[]): string {
  let numbered = 0;
  return rows
    .map(({ item, line }) => {
      numbered = line?.kind === "LINE_KIND_NUMBER" ? numbered + 1 : 0;
      if (item) {
        const when = item.when && whenWords(item.when);
        return besideId(item.id, detailed(itemMark(item), when, ...stateOf(item)));
      }
      return line ? lineWords(line, numbered) : besideId("", unknownLine);
    })
    .join("\n");
}

/** A line as Markdown with its id beside it, and its place among the numbered lines around it. */
export function lineWords(line: LineJson, numbered = 1): string {
  return besideId(line.id, detailed(lineMark(line, numbered), writingWords(line.writer)));
}

/** Parts one below another with a blank line between, without the empty ones. */
export function sections(...parts: (string | false | undefined)[]): string {
  return parts.filter(Boolean).join("\n\n");
}

/** Lines under a title. */
export function titled(title: string, lines: readonly string[]): string {
  return [title, ...lines].join("\n");
}

const unknownLine =
  "[A kind of line this command is too old to show. Install it again to see it: foyer help documents]";

function headOf(item: ItemJson): string {
  const { id, title, in: places = [], shared, archived, when, repeat, budget, space } = item;
  const { icon, writer, habit } = item;
  const { debt } = budget ?? {};
  const fields: [string, string | false | undefined][] = [
    ["Id", id],
    ["In", wayOf(places)],
    ["Seen by", shared ? "everyone in the household" : "only you"],
    ["Archived", archived && "yes, so nothing in it can change"],
    ["Writing now", writer && `${writer}, in its title`],
    ["Icon", icon],
    ["Task", item.task && taskState(item)],
    ["When", when && fixedWhen(item)],
    ["Repeats", repeat && repeatOf(item)],
    ["Costs", budget && costOf(budget, repeat?.words)],
    ["Still owes", debt && debtWords(debt)],
    ["Colour", space?.colour ?? habit?.colour],
    ["Deleted", habit?.deletedOn && `on ${habit.deletedOn}. The days it was done are kept`],
    ["Done today", habit && !habit.deletedOn && (item.done ? "yes" : "not yet")],
    ["In a row", inARowWords(habit).replace(" in a row", "")],
    ["Done", timesWords(habit?.times)],
    ["Done tasks", space?.hidesDone && "left out some time after they're done"],
  ];
  return titled(
    `# ${title || noName}`,
    fields.flatMap(([name, value]) => (value ? `${name}: ${value}` : [])),
  );
}

/** What a debt owes and until when, such as "816.58, at 19.9% a year, paid off in 2027-05". */
export function debtWords(debt: NonNullable<BudgetItemJson["debt"]>): string {
  const { owed, rate } = debt;
  return [owed, rate && `at ${rate}% a year`, payoffWords(debt)].filter(Boolean).join(", ");
}

/** Until when a debt is paid, or empty when that can't be told. */
export function payoffWords({
  paidOffIn,
  interestLeft,
  neverPaidOff,
}: NonNullable<BudgetItemJson["debt"]>): string {
  if (neverPaidOff) return "never paid off, since the payments are less than its interest";
  return paidOffIn ? `paid off in ${paidOffIn} with ${interestLeft} more in interest` : "";
}

/** What stands for an amount that nobody has given yet. */
export function noAmount({ kind }: BudgetItemJson): string {
  return `no ${kind === "BUDGET_KIND_INCOME" ? "amount" : "price"} yet`;
}

/** What something in the Budget comes to each time, how often, and in a month. */
export function costOf(budget: BudgetItemJson, often = ""): string {
  const { amount, monthly } = budget;
  if (!amount) return noAmount(budget);
  return `${amount} ${often}${monthly === amount ? "" : `, ${monthly} a month`}`;
}

function inARowWords({ inARow = 0, unit }: HabitJson = {}): string {
  return inARow > 0 ? `${inARow} ${unit === "HABIT_UNIT_WEEKS" ? "weeks" : "days"} in a row` : "";
}

function timesWords(times = 0): string {
  if (times === 0) return "";
  return times === 1 ? "once" : `${times} times in all`;
}

function taskState({ late, done }: ItemJson): string {
  if (done) return `done by ${done.by}`;
  return late ? "late" : "to do";
}

function fixedWhen({ when = {}, occurrence }: ItemJson): string {
  const moved = occurrence && !when.starts?.startsWith(occurrence);
  return [
    whenWords(when),
    when.timeZone && ` (fixed in ${when.timeZone})`,
    moved && ` (moved from ${occurrence})`,
  ]
    .filter(Boolean)
    .join("");
}

function repeatOf({ repeat: { words = "", rule = "" } = {} }: ItemJson): string {
  return words || rule;
}

function writingWords(writer: string | undefined): string {
  return writer ? `${writer} is writing here now` : "";
}

function wayOf(places: readonly PlaceJson[]): string {
  return places.map(({ title }) => title || noName).join(" › ");
}

/** A line as Markdown, with its place among the numbered lines around it. */
export function lineMark({ kind, text = "", picture }: LineJson, numbered = 1): string {
  switch (kind) {
    case "LINE_KIND_TEXT":
      return text;
    case "LINE_KIND_HEADING":
      return `## ${text}`;
    case "LINE_KIND_SMALL_HEADING":
      return `### ${text}`;
    case "LINE_KIND_BULLET":
      return `- ${text}`;
    case "LINE_KIND_NUMBER":
      return `${numbered}. ${text}`;
    case "LINE_KIND_PICTURE":
      return detailed(
        `![${text}]`,
        `picture of ${picture?.width} × ${picture?.height}`,
        picture?.words && `words in the picture: “${picture.words.split("\n").join(" / ")}”`,
      );
    default:
      return text ? `${unknownLine} ${text}` : unknownLine;
  }
}
