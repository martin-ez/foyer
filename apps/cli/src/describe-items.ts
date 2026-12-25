import type {
  BudgetItemJson,
  DocumentJson,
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

/** An item as Markdown shows it: a box for a task, ticked once it's done, or a mark for anything
 *  else that opens. */
export function itemMark({ task, done, title }: ItemJson): string {
  return `${task ? `- [${done ? "x" : " "}]` : "▸"} ${title || noName}`;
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
export function stateOf({ late, done, repeat, budget, holdsMore }: ItemJson): string[] {
  return [
    late ? "late" : "",
    done ? `done by ${done.by}` : "",
    repeat?.words && !budget ? `repeats ${repeat.words}` : "",
    budget ? costOf(budget, repeat?.words) : "",
    holdsMore ? "holds more" : "",
  ];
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
  return besideId(line.id, lineMark(line, numbered));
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
  const { debt } = budget ?? {};
  const fields: [string, string | false | undefined][] = [
    ["Id", id],
    ["In", wayOf(places)],
    ["Seen by", shared ? "everyone in the household" : "only you"],
    ["Archived", archived && "yes, so nothing in it can change"],
    ["Task", item.task && taskState(item)],
    ["When", when && fixedWhen(item)],
    ["Repeats", repeat && repeatOf(item)],
    ["Costs", budget && costOf(budget, repeat?.words)],
    ["Still owes", debt && debtWords(debt)],
    ["Colour", space?.colour],
    ["Done tasks", space?.hidesDone && "left out some time after they're done"],
  ];
  return titled(
    `# ${title || noName}`,
    fields.flatMap(([name, value]) => (value ? `${name}: ${value}` : [])),
  );
}

/** What a debt owes and until when, such as "816.58, at 19.9% a year, paid off in 2027-05". */
export function debtWords({
  owed = "",
  rate,
  paidOffIn,
  interestLeft,
  neverPaidOff,
}: NonNullable<BudgetItemJson["debt"]>): string {
  const pieces = [
    owed,
    rate && `at ${rate}% a year`,
    paidOffIn && `paid off in ${paidOffIn} with ${interestLeft} more in interest`,
    neverPaidOff && "never paid off, since the payments are less than its interest",
  ];
  return pieces.filter(Boolean).join(", ");
}

/** What stands for an amount that nobody has given yet. */
export function noAmount({ kind }: BudgetItemJson): string {
  return `no ${kind === "BUDGET_KIND_INCOME" ? "amount" : "price"} yet`;
}

function costOf(budget: BudgetItemJson, often = ""): string {
  const { amount, monthly } = budget;
  if (!amount) return noAmount(budget);
  return `${amount} ${often}${monthly === amount ? "" : `, ${monthly} a month`}`;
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

function wayOf(places: readonly PlaceJson[]): string {
  return places.map(({ title }) => title || noName).join(" › ");
}

function lineMark({ kind, text = "", picture }: LineJson, numbered: number): string {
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
      return detailed(`![${text}]`, `picture of ${picture?.width} × ${picture?.height}`);
    default:
      return text ? `${unknownLine} ${text}` : unknownLine;
  }
}
