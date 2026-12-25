import type {
  BudgetJson,
  BudgetNowJson,
  BudgetRowJson,
  BudgetSumsJson,
  DebtStatementJson,
  DraftChangeJson,
  DraftJson,
  DraftMarkJson,
  DueDateJson,
  EarlierPlanJson,
} from "@foyer/shared/gen/foyer/api/v1/budget_pb";
import type {
  BudgetItemJson,
  BudgetKindJson,
  DebtJson,
  ItemJson,
  RowJson,
} from "@foyer/shared/gen/foyer/api/v1/document_pb";
import { dayWords, momentWords, whenWords } from "./describe-dates.ts";
import {
  besideId,
  costOf,
  debtWords,
  detailed,
  itemMark,
  lineMark,
  lineWords,
  noAmount,
  noName,
  payoffWords,
  rowsWords,
  sections,
  stateOf,
  titled,
} from "./describe-items.ts";

const longestTitle = 40;

const kindNames: Record<BudgetKindJson, string> = {
  BUDGET_KIND_UNSPECIFIED: "Other",
  BUDGET_KIND_INCOME: "Income",
  BUDGET_KIND_EXPENSE: "Expenses",
  BUDGET_KIND_DEBT: "Debts",
  BUDGET_KIND_SUBSCRIPTION: "Subscriptions",
  BUDGET_KIND_BUDGET: "Budgets",
};

const markNames: Record<DraftMarkJson, string> = {
  DRAFT_MARK_UNSPECIFIED: "",
  DRAFT_MARK_ADDED: "Adds",
  DRAFT_MARK_CHANGED: "Changes",
  DRAFT_MARK_REMOVED: "Removes",
};

/** What the Budget comes to after a change, and for a draft, how that differs from the plan. */
export function nowWords({ currency, sums = {}, draft, planned }: BudgetNowJson = {}): string {
  const { name, changes = 0 } = draft ?? {};
  const now =
    changes === 0
      ? "changes nothing yet"
      : `now makes ${changes} change${changes === 1 ? "" : "s"}`;
  const what = draft
    ? `What a month comes to with the draft “${name}”, which ${now}.`
    : "What a month comes to.";
  return titled(`${what}${inCurrency(currency)}`, [sumsWords(sums, planned)]);
}

/** A debt's statement, with its id beside it. */
export function statementWords({ id, on = "", balance, rate, setBy }: DebtStatementJson): string {
  return besideId(
    id,
    detailed(
      `${dayWords(on)}: ${balance}`,
      rate ? `${rate}% a year from then on` : "the same rate as before",
      `added by ${setBy}`,
    ),
  );
}

/** The Budget on a day: what it comes to, then its rows. */
export function budgetWords(budget: BudgetJson, planned?: BudgetSumsJson): string {
  const { on = "", currency, sums = {}, sections: all = [] } = budget;
  const full = all.filter(({ rows = [] }) => rows.length > 0);
  return sections(
    `The Budget on ${dayWords(on)}, for a month.${inCurrency(currency)}`,
    sumsWords(sums, planned),
    ...full.map(({ kind = "BUDGET_KIND_UNSPECIFIED", monthly, rows = [] }) =>
      titled(`${kindNames[kind] ?? kind}: ${monthly} a month`, rows.map(rowWords)),
    ),
    full.length === 0 && "Nothing is in it.",
  );
}

/** A row of the Budget, with its id beside it. */
export function rowWords({ item, heading, monthly, mark }: BudgetRowJson): string {
  const change = mark && `the draft ${(markNames[mark] ?? mark).toLowerCase()} it`;
  if (heading) return detailed(lineWords(heading), `${monthly} a month`, change);
  const { id, when, budget } = item ?? {};
  return besideId(
    id,
    detailed(
      itemMark(item ?? {}),
      ...stateOf(item ?? {}),
      when && `next ${whenWords(when)}`,
      budget?.debt && `still owes ${debtWords(budget.debt)}`,
      change,
    ),
  );
}

/** What is due, a date to a line: the day, what it is, its amount and how it's paid. */
export function dueWords(dates: readonly DueDateJson[]): string {
  const rows = dates.map(({ item = {}, paidOff }) => {
    const { title, when, late, done, budget = {} } = item;
    const how = detailed(
      budget.kind !== "BUDGET_KIND_INCOME" && (budget.byHand ? "by hand" : "automatic"),
      late && "late",
      done && `done by ${done.by}`,
      paidOff && "paid off, so not in the sum",
    );
    return [dayWords(when?.starts ?? ""), title || noName, budget.amount || noAmount(budget), how];
  });
  const widthOf = (column: number) => Math.max(...rows.map((row) => row[column]?.length ?? 0));
  const [days, titles, amounts] = [widthOf(0), Math.min(widthOf(1), longestTitle), widthOf(2)];
  return rows
    .map(([day = "", title = "", amount = "", how = ""]) =>
      [day.padEnd(days), title.padEnd(titles), amount.padEnd(amounts), how].join("  ").trimEnd(),
    )
    .join("\n");
}
/** What the Budget comes to in a month, beside what it does as planned where they differ. */
export function sumsWords(sums: BudgetSumsJson, planned?: BudgetSumsJson): string {
  const each = (name: string, sum = "", before = sum) =>
    `${name} ${sum}${before === sum ? "" : ` (${before} as planned)`}`;
  return detailed(
    each("In", sums.income, planned?.income),
    each("Out", sums.out, planned?.out),
    each("Left", sums.left, planned?.left),
  );
}

/** Which currency amounts are in, to go after a sentence. */
export function inCurrency(currency: string | undefined): string {
  return currency ? ` Amounts are in ${currency}.` : " The household has no currency yet.";
}

/** An open draft, with its id beside it. */
export function draftWords({
  id,
  name,
  madeBy,
  madeAt,
  changes = 0,
  dropped = 0,
}: DraftJson): string {
  return besideId(
    id,
    detailed(
      `▸ ${name}`,
      changes === 1 ? "1 change" : `${changes} changes`,
      dropped > 0 && `${dropped} to something that's gone from the plan`,
      `made by ${madeBy}${madeAt ? ` on ${momentWords(madeAt)}` : ""}`,
    ),
  );
}

/** An earlier plan, with its id beside it. */
export function planWords({ id, untilDraft, until, changedBy }: EarlierPlanJson): string {
  return besideId(
    id,
    `▸ The plan until ${until ? momentWords(until) : "a draft"}, when ${changedBy} made “${untilDraft}” the plan`,
  );
}

/** What a draft does: what it adds, changes and removes, each under one title. Of what it changes, it
 *  says only what differs from the plan. */
export function draftedWords(changes: readonly DraftChangeJson[]): string {
  const markOf = ({ mark = "DRAFT_MARK_UNSPECIFIED" }: DraftChangeJson) => mark;
  const marks = new Set([...(Object.keys(markNames) as DraftMarkJson[]), ...changes.map(markOf)]);
  return sections(
    ...[...marks].map((mark) => {
      const rows = changes.filter((change) => markOf(change) === mark).map(draftedRow);
      return rows.length > 0 && titled((markNames[mark] ?? mark) || "Other", rows);
    }),
  );
}

function draftedRow({ now = {}, planned, in: place, lines = [] }: DraftChangeJson): string {
  const row = planned
    ? besideId((now.item ?? now.line)?.id, differencesIn(now, planned))
    : now.item
      ? rowWords({ item: now.item })
      : rowsWords([now]);
  const where = place && `in ${place.title || noName}`;
  return [detailed(row, where), ...lines.map((line) => lineWords(line))].join("\n");
}

function differencesIn({ item, line = {} }: RowJson, planned: RowJson): string {
  const name = item ? itemMark(item) : lineMark(line);
  const [title, titleBefore] = item
    ? [item.title, planned.item?.title]
    : [lineMark(line), lineMark(planned.line ?? {})];
  const isRenamed = title !== titleBefore;
  const facts = item && planned.item ? factsThatDiffer(item, planned.item) : [];
  return detailed(
    isRenamed ? `${name} (“${titleBefore || noName}” as planned)` : name,
    ...facts,
    !isRenamed && facts.length === 0 && "in another place",
  );
}

function factsThatDiffer(now: ItemJson, planned: ItemJson): string[] {
  const [budget, before] = [now.budget ?? {}, planned.budget ?? {}];
  const [often, oftenBefore] = [now.repeat?.words, planned.repeat?.words];
  const [debt, debtBefore] = [budget.debt ?? {}, before.debt ?? {}];
  const isOnlyAmount = often === oftenBefore && budget.amount !== before.amount;
  const next = ({ when }: ItemJson) => (when ? `next ${whenWords(when)}` : "");
  const kindIn = ({ kind = "BUDGET_KIND_UNSPECIFIED" }: BudgetItemJson) => kindNames[kind] ?? kind;
  const owes = ({ owed }: DebtJson) => (owed ? `still owes ${owed}` : "");
  const rate = ({ rate: yearly }: DebtJson) => (yearly ? `at ${yearly}% a year` : "");
  return [
    ...differing(`in ${kindIn(budget)}`, `in ${kindIn(before)}`),
    ...differing(
      costOf(budget, often),
      costOf(before, oftenBefore),
      isOnlyAmount ? before.amount : undefined,
    ),
    ...differing(next(now) || "no date", next(planned) || "no date"),
    ...differing(payingOf(budget), payingOf(before)),
    ...differing(owes(debt), owes(debtBefore), debtBefore.owed),
    ...differing(rate(debt), rate(debtBefore)),
    ...differing(payoffWords(debt), payoffWords(debtBefore), payoffInShort(debtBefore)),
  ];
}

function differing(now: string, planned: string, inShort = planned): string[] {
  if (now === planned || now === "") return [];
  return [planned === "" ? now : `${now} (${inShort || planned} as planned)`];
}

function payoffInShort({ paidOffIn, interestLeft }: DebtJson): string {
  return paidOffIn ? `in ${paidOffIn} with ${interestLeft}` : "never";
}

function payingOf({ kind, byHand }: BudgetItemJson): string {
  if (kind === "BUDGET_KIND_INCOME" || kind === "BUDGET_KIND_BUDGET") return "";
  return byHand ? "paid by hand" : "paid automatically";
}
