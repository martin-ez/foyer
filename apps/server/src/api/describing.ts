import type { MessageInitShape } from "@bufbuild/protobuf";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  amountDecimal,
  budgetColour,
  comingUp,
  type DatedItem,
  type DocumentRow,
  dayIn,
  descriptionOver,
  type HabitCount,
  habitCount,
  hasTime,
  hidesDone,
  isDoneBy,
  lastDayOf,
  latestStatements,
  linkedItem,
  minutesIntoDay,
  monthlyAmount,
  oftenWords,
  puzzleName,
  readText,
  repeatingOf,
  ruleWords,
  type SeriesRule,
  shownIn,
  type WhenValue,
  wasPaidOffBefore,
  workOutDebt,
  writeText,
} from "@foyer/shared";
import {
  type BudgetItemSchema,
  BudgetKind,
  type DebtSchema,
  type DocumentSchema,
  type HabitSchema,
  HabitUnit,
  type ItemSchema,
  LineKind,
  type LineSchema,
  type PlaceSchema,
  type RowSchema,
  SpaceKind,
  type TickSchema,
} from "@foyer/shared/gen/foyer/api/v1/document_pb";
import { BudgetKind as StoredBudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type { Habit, Item, Tick } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import {
  type Line,
  LineKind as StoredLineKind,
} from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import {
  type Space,
  SpaceKind as StoredSpaceKind,
} from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import type { MemberView } from "../member-view";

/** What a link says when the member can't see what it leads to, or it's gone. */
export const somethingPrivate = "Something private";

/** What a program calls each kind of budget item. */
export const budgetKinds: Record<StoredBudgetKind, BudgetKind> = {
  [StoredBudgetKind.UNSPECIFIED]: BudgetKind.UNSPECIFIED,
  [StoredBudgetKind.INCOME]: BudgetKind.INCOME,
  [StoredBudgetKind.EXPENSE]: BudgetKind.EXPENSE,
  [StoredBudgetKind.DEBT]: BudgetKind.DEBT,
  [StoredBudgetKind.SUBSCRIPTION]: BudgetKind.SUBSCRIPTION,
  [StoredBudgetKind.BUDGET]: BudgetKind.BUDGET,
};

const lineKinds: Record<StoredLineKind, LineKind> = {
  [StoredLineKind.UNSPECIFIED]: LineKind.UNSPECIFIED,
  [StoredLineKind.TEXT]: LineKind.TEXT,
  [StoredLineKind.HEADING]: LineKind.HEADING,
  [StoredLineKind.SMALL_HEADING]: LineKind.SMALL_HEADING,
  [StoredLineKind.BULLET]: LineKind.BULLET,
  [StoredLineKind.NUMBER]: LineKind.NUMBER,
  [StoredLineKind.PICTURE]: LineKind.PICTURE,
};

const spaceKinds: Record<StoredSpaceKind, SpaceKind> = {
  [StoredSpaceKind.UNSPECIFIED]: SpaceKind.UNSPECIFIED,
  [StoredSpaceKind.ORDINARY]: SpaceKind.ORDINARY,
  [StoredSpaceKind.INBOX]: SpaceKind.INBOX,
  [StoredSpaceKind.BUDGET]: SpaceKind.BUDGET,
  [StoredSpaceKind.HABITS]: SpaceKind.HABITS,
};

const habitUnits: Record<HabitCount["unit"], HabitUnit> = {
  days: HabitUnit.DAYS,
  weeks: HabitUnit.WEEKS,
};

/** An item, on the date it's on now. */
export function describeItem(view: MemberView, item: Item): MessageInitShape<typeof ItemSchema> {
  const current = view.currentOf(item);
  return describeOn(view, item, {
    when: current?.when ?? item.when ?? null,
    occurrence: current?.occurrence ?? "",
    tick: view.tickNow(item),
  });
}

/** An item, on one of its dates. */
export function describeDated(
  view: MemberView,
  { item, when, occurrence, tick }: DatedItem,
): MessageInitShape<typeof ItemSchema> {
  return describeOn(view, item, { when, occurrence, tick });
}

/** When something is, as clocks in the connection's time zone show it. */
export function describeWhen(view: MemberView, when: WhenValue) {
  const { starts, ends } = shownIn(when, view.clock.timeZone);
  return { starts, ends, timeZone: hasTime(when) ? when.timeZone : "" };
}

/** An item that something is in. */
export function describePlace(item: Item): MessageInitShape<typeof PlaceSchema> {
  return { id: item.id, title: titleOf(item) };
}

/** A line, with the titles of what it links to. */
export function describeLine(view: MemberView, line: Line): MessageInitShape<typeof LineSchema> {
  const { id, kind, text, picture, words } = line;
  return {
    id,
    kind: lineKinds[kind],
    text: withTitles(view, text),
    ...(picture ? { picture: { width: picture.width, height: picture.height, words } } : {}),
    writer: view.writerOf(id),
  };
}

/** A row of a document. */
export function describeRow(
  view: MemberView,
  row: DocumentRow,
): MessageInitShape<typeof RowSchema> {
  return row.is === "item"
    ? { row: { case: "item", value: describeItem(view, row.item) } }
    : { row: { case: "line", value: describeLine(view, row.line) } };
}

/** An item opened. A space that hides its done tasks leaves them out, unless `withDone`. */
export function describeDocument(
  view: MemberView,
  item: Item,
  { withDone = false } = {},
): MessageInitShape<typeof DocumentSchema> {
  const { clock } = view;
  const rows = view.rowsIn(item.id);
  const isDone = (row: DocumentRow) =>
    row.is === "item" && isDoneBy(view, row.item, clock, Date.now());
  const shown = hidesDone(item) && !withDone ? rows.filter((row) => !isDone(row)) : rows;
  const next = item.space && nextIn(view, item.id);
  return {
    item: describeItem(view, item),
    rows: shown.map((row) => describeRow(view, row)),
    comingUp: next ? [describeDated(view, next)] : [],
    googleDescription: descriptionOver(item.googleDescription, rows),
    mentionedIn: view.mentionsOf(item.id).map((each) => describeItem(view, each)),
    doneLeftOut: rows.length - shown.length,
  };
}

function nextIn(view: MemberView, spaceId: string): DatedItem | null {
  const { today, timeZone } = view.clock;
  const minute = minutesIntoDay(Date.now(), today, timeZone);
  return comingUp(view.datedIn(spaceId), { today, timeZone, minute }, spaceId);
}

/** A habit, with its tick of a day. */
export function describeHabitOn(
  view: MemberView,
  habit: Item,
  day: string,
): MessageInitShape<typeof ItemSchema> {
  const current = view.currentOf(habit);
  return describeOn(view, habit, {
    when: current?.when ?? null,
    occurrence: current?.occurrence ?? "",
    tick: view.ticksOf(habit.id).find(({ occurrence }) => occurrence === day) ?? null,
  });
}

/** What an item goes by. The app names the Inbox, Habits, the Budget and the daily puzzle, which have
 *  no title. */
export function titleOf({ title, space, habit }: Item): string {
  if (space?.kind === StoredSpaceKind.INBOX) return "Inbox";
  if (space?.kind === StoredSpaceKind.BUDGET) return "Budget";
  if (space?.kind === StoredSpaceKind.HABITS) return "Habits";
  if (habit?.puzzle) return puzzleName;
  return title;
}

function describeOn(
  view: MemberView,
  item: Item,
  on: { when: WhenValue | null; occurrence: string; tick: Tick | null },
): MessageInitShape<typeof ItemSchema> {
  const { when, occurrence, tick } = on;
  const { today, timeZone } = view.clock;
  const home = view.item(item.spaceId)?.space;
  const { space } = item;
  return {
    id: item.id,
    title: titleOf(item),
    in: view.wayTo(item).map(describePlace),
    shared: home?.shared ?? false,
    archived: home?.archived ?? false,
    task: item.task,
    ...(tick ? { done: describeTick(view, tick) } : {}),
    late: item.task && !tick && when !== null && lastDayOf(shownIn(when, timeZone)) < today,
    ...(when ? { when: describeWhen(view, when) } : {}),
    ...(item.repeat === "" ? {} : { repeat: describeRepeat(item) }),
    occurrence,
    holdsMore: view.holdsMore(item),
    icon: item.icon,
    ...(space
      ? {
          space: {
            kind: spaceKinds[space.kind],
            colour: colourOf(space),
            hidesDone: hidesDone(item),
          },
        }
      : {}),
    ...(item.budget ? { budget: describeBudgetItem(view, item) } : {}),
    ...(item.habit ? { habit: describeHabit(view, item, item.habit) } : {}),
    writer: view.writerOf(item.id),
  };
}

/** The name of a space's colour, which is always the same for the Budget. */
export function colourOf({ kind, colour }: Space): string {
  return kind === StoredSpaceKind.BUDGET ? budgetColour : colour;
}

function describeTick(
  view: MemberView,
  { doneBy, doneAt }: Tick,
): MessageInitShape<typeof TickSchema> {
  return { by: view.nameOf(doneBy), at: doneAt };
}

function describeHabit(
  view: MemberView,
  { id }: Item,
  { colour, endedAt }: Habit,
): MessageInitShape<typeof HabitSchema> {
  const { today, timeZone } = view.clock;
  const days = view.ticksOf(id).map(({ occurrence }) => occurrence);
  const { number, unit } = habitCount(days, today);
  return {
    colour,
    ...(number > 1 && !endedAt ? { inARow: number, unit: habitUnits[unit] } : {}),
    times: days.length,
    deletedOn: endedAt ? dayIn(timestampMs(endedAt), timeZone) : "",
  };
}

function describeRepeat(item: Item) {
  const repeating = repeatingOf(item);
  const words = item.budget ? oftenWords(item.repeat) : repeating ? ruleWords(repeating) : "";
  return {
    rule: item.repeat,
    words: repeating ? `${words}${endingWords(repeating.rule)}` : words,
    afterTick: repeating?.fromTick ?? false,
  };
}

function endingWords({ until, count }: SeriesRule): string {
  if (until !== undefined) return `, until ${until}`;
  return count === undefined ? "" : `, ${count} ${count === 1 ? "time" : "times"}`;
}

function describeBudgetItem(
  view: MemberView,
  item: Item,
): MessageInitShape<typeof BudgetItemSchema> {
  const { kind = StoredBudgetKind.UNSPECIFIED, amount = 0n } = item.budget ?? {};
  const cash = (each: number | bigint) => amountDecimal(each, view.currency);
  const debt = kind === StoredBudgetKind.DEBT ? workedOut(view, item) : null;
  const isPaidOff = wasPaidOffBefore(debt?.worked ?? null, view.clock.today);
  return {
    kind: budgetKinds[kind],
    amount: amount === 0n ? "" : cash(amount),
    monthly: cash(isPaidOff ? 0 : monthlyAmount(item)),
    byHand: item.task,
    ...(debt?.described ? { debt: debt.described } : {}),
  };
}

function workedOut(view: MemberView, item: Item) {
  const { today } = view.clock;
  const known = view.statementsOf(item.id).filter(({ on }) => on <= today);
  const [first, last = first] = latestStatements(known);
  if (!last) return null;
  const worked = workOutDebt(item, known, today);
  const rate = last.rate ?? first?.rate;
  const cash = (each: number | bigint) => amountDecimal(each, view.currency);
  const payoff = worked?.payoff;
  const described: MessageInitShape<typeof DebtSchema> = {
    owed: cash(worked?.balance ?? last.balance),
    rate: rate === undefined ? "" : ratePercent(rate),
    statementOn: last.on,
    neverPaidOff: payoff?.kind === "never",
    ...(payoff?.kind === "paid-off"
      ? { paidOffIn: payoff.month, interestLeft: cash(payoff.interest) }
      : {}),
  };
  return { worked, described };
}

/** A yearly rate from hundredths of a percent, such as "19.9". */
export function ratePercent(rate: number): string {
  return String(rate / 100);
}

/** What a line says, with the titles of what it links to. */
export function withTitles(view: MemberView, text: string): string {
  if (!text.includes("](item:")) return text;
  return writeText(
    readText(text).map((run) => {
      const id = linkedItem(run.marks.at(-1) ?? "");
      if (id === null) return run;
      const linked = view.item(id);
      if (linked) return { ...run, text: run.text || titleOf(linked) || "No name" };
      const plain = { bold: false, italic: false, marks: run.marks.slice(0, -1) };
      return { ...plain, text: run.text || somethingPrivate };
    }),
  );
}
