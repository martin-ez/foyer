import type { MessageInitShape } from "@bufbuild/protobuf";
import { Code } from "@connectrpc/connect";
import {
  atStart,
  type BudgetOften,
  type BudgetReading,
  type ChangeValue,
  change,
  changeAmount,
  changeDue,
  changeOften,
  changeOwed,
  changePaidByHand,
  type DocumentRow,
  draftNameProblem,
  inDraft,
  type KindRows,
  movesAlong,
  moveToKind,
  newBudgetHeading,
  newBudgetItem,
  newId,
  readAmount,
  textFromMarkdown,
  textProblem,
  undoInDraft,
} from "@foyer/shared";
import {
  BudgetOften as AskedOften,
  type BudgetRowSchema,
  type BudgetService,
} from "@foyer/shared/gen/foyer/api/v1/budget_pb";
import type { BudgetKind } from "@foyer/shared/gen/foyer/api/v1/document_pb";
import { BudgetKind as StoredBudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Did, Doing } from "../connection-actions";
import type { MemberView } from "../member-view";
import { actionIdOf, describeAction } from "./action-answers";
import { type Answers, CallRefusal } from "./answering";
import { checkDay } from "./asked-dates";
import { idsAsked } from "./asked-place";
import { budgetKinds, describeLine, titleOf } from "./describing";
import {
  debtWith,
  describeBudgetRow,
  describeDraft,
  describeNow,
  describePlan,
  describeStatement,
  type Marks,
  openWith,
  readPlan,
} from "./describing-budget";
import { titleAsked } from "./item-writing";
import { isWhatItSays, refuseLinksToNothing } from "./line-writing";
import { counted, nameOf, quoted } from "./naming";

type Writing = Omit<
  Answers<typeof BudgetService>,
  "get" | "listDue" | "listStatements" | "listDrafts" | "getDraft" | "listPlans" | "getPlan"
>;

/** How the household answers the calls of `BudgetService` that change something. */
export const budgetWriting: Writing = {
  add(asked, { actions }) {
    const { heading, amount, due, draftId } = asked;
    const often = oftenAsked(asked.often);
    const name = heading ? headingAsked(asked.name) : titleAsked(asked.name);
    if (heading && (amount !== "" || often || due !== "" || asked.byHand)) throw onlyAName();
    if (due !== "") checkDay(due);
    const { action, about, view } = actions.do(actionIdOf(asked.actionId), (doing) => {
      const budget = new Changing(doing, draftId);
      const { section, after } = placeIn(budget, storedKind(asked.kind), asked.beside);
      const { today } = budget.view.clock;
      if (heading) refuseLinksToNothing(budget.view, name);
      const { id, changes } = heading
        ? newBudgetHeading(section, after, name)
        : newBudgetItem(section, after, today, name);
      budget.make(changes);
      if (!heading) setValues(budget, id, { amount, often, due, byHand: asked.byHand });
      return { what: `Added ${quoted(name)} to ${budget.name}`, about: [id] };
    });
    return { ...describeAction(action), ...rowAndBudget(view, draftId, about) };
  },

  set(asked, { actions }) {
    const { id, name, was, amount, due, byHand, draftId } = asked;
    const often = oftenAsked(asked.often);
    const kind = storedKind(asked.kind);
    const setsMore = Boolean(kind || often) || amount !== undefined || due !== "";
    if (name === undefined && byHand === undefined && !setsMore) {
      throw new CallRefusal(Code.InvalidArgument, "Say what to change.");
    }
    if (name !== undefined && was === undefined) {
      throw new CallRefusal(Code.InvalidArgument, "Say the name it had when you read it too.");
    }
    if (due !== "") checkDay(due);
    const { action, view } = actions.do(actionIdOf(asked.actionId), (doing) => {
      const budget = new Changing(doing, draftId);
      const { row } = budget.rowWith(id);
      const before = budget.nameOf(row);
      const isRenamed = name !== undefined && rename(budget, row, name, was ?? "");
      if (row.is === "line") {
        if (setsMore || byHand !== undefined) throw onlyAName();
        return { what: whatWasSet(budget, before, isRenamed ? id : null), about: [id] };
      }
      if (kind && row.item.budget?.kind !== kind) {
        budget.make(moveToKind([row], budget.sectionOf(kind), null, budget.view.clock.today));
      }
      setValues(budget, id, { amount, often, due, byHand });
      const onlyName = isRenamed && !setsMore && byHand === undefined;
      return { what: whatWasSet(budget, before, onlyName ? id : null), about: [id] };
    });
    return { ...describeAction(action), ...rowAndBudget(view, draftId, [id]) };
  },

  move(asked, { actions }) {
    const { draftId, beside } = asked;
    const ids = idsAsked(asked.ids, "items");
    const kind = storedKind(asked.kind);
    if (!kind && beside.case === undefined) {
      throw new CallRefusal(Code.InvalidArgument, "Say where to move it.");
    }
    const { action, about, view } = actions.do(actionIdOf(asked.actionId), (doing) => {
      const budget = new Changing(doing, draftId);
      const along = ids.flatMap((id) => movesAlong(budget.rowWith(id).section.rows, id));
      const moved = [...new Set(along)].map((id) => budget.rowWith(id));
      const { section, after } = placeIn(budget, kind, beside, along);
      const rows = moved.map(({ row }) => row);
      const what = `Moved ${named(budget, rows)}`;
      const { today } = budget.view.clock;
      const changes = moveToKind(rows, section, after, today);
      budget.make(changes);
      const madeAgain = changes.flatMap((each) =>
        each.case === "lineCreate" ? [each.value.lineId] : [],
      );
      const about = moved.map(({ row, section: from }) => {
        const isMadeAgain = row.is === "line" && from.kind !== section.kind;
        return (isMadeAgain && madeAgain.shift()) || row.id;
      });
      return { what: `${what} in ${budget.name}`, about };
    });
    const { rows, budget } = rowsAndBudget(view, draftId, about);
    return { ...describeAction(action), rows, budget };
  },

  delete({ actionId, ids: asked, draftId }, { actions }) {
    const ids = idsAsked(asked, "items");
    const { action, view } = actions.do(actionIdOf(actionId), (doing) => {
      const budget = new Changing(doing, draftId);
      const rows = ids.map((id) => budget.rowWith(id, { orTakenOut: true }).row);
      const what = `Deleted ${named(budget, rows)} from ${budget.name}`;
      budget.make(ids.map((id) => change({ case: "delete", value: { id } })));
      return { what, about: [] };
    });
    return { ...describeAction(action), ...rowAndBudget(view, draftId, []) };
  },

  addStatement(asked, { actions, member }) {
    const { itemId, draftId } = asked;
    if (asked.balance === "" && asked.rate === "") {
      throw new CallRefusal(Code.InvalidArgument, "Say what it owes, or its rate.");
    }
    if (asked.on !== "") checkDay(asked.on);
    const rate = rateAsked(asked.rate);
    const { action, about, view } = actions.do(actionIdOf(asked.actionId), (doing) => {
      const budget = new Changing(doing, draftId);
      const { today } = budget.view.clock;
      const on = asked.on || today;
      if (on > today) {
        throw new CallRefusal(Code.InvalidArgument, "A statement is of a day that has come.");
      }
      const debt = debtIn(budget, itemId);
      const known = budget.view.statementsOf(itemId);
      const balance = asked.balance === "" ? undefined : amountIn(budget.view, asked.balance);
      if (balance === undefined && known.length === 0) {
        throw new CallRefusal(
          Code.FailedPrecondition,
          `${nameOf(budget.view, debt)} has no statement yet, so say what it owes too.`,
        );
      }
      const owed = {
        ...(balance === undefined ? {} : { balance }),
        ...(rate === undefined ? {} : { rate }),
      };
      const { statementId, changes } = changeOwed(debt, known, owed, on);
      budget.make(changes);
      const what = `Added a statement to ${nameOf(budget.view, debt)} in ${budget.name}`;
      return { what, about: draftId === "" ? [itemId, statementId] : [itemId] };
    });
    const { row: debt, budget } = rowAndBudget(view, draftId, [itemId]);
    const [, statementId = ""] = about;
    const statement = statementIn(view, draftId, itemId, statementId);
    return {
      ...describeAction(action),
      ...(debt ? { debt } : {}),
      ...(statement
        ? {
            statement:
              draftId === ""
                ? describeStatement(view, statement)
                : { ...describeStatement(view, statement), id: "", setBy: view.nameOf(member.id) },
          }
        : {}),
      budget,
    };
  },

  deleteStatement({ actionId, id }, { actions }) {
    const { action, about, view } = actions.do(actionIdOf(actionId), (doing) => {
      const [statement] = doing.view.read("debtStatement", "debt_statements.id = ?2", id);
      if (!statement) {
        throw new CallRefusal(Code.NotFound, `There's no statement with the id “${id}”.`);
      }
      const debt = debtWith(doing.view, statement.itemId);
      doing.make([change({ case: "debtDeleteStatement", value: { statementId: id } })]);
      const what = `Deleted a statement of ${nameOf(doing.view, debt)}`;
      return { what, about: [debt.id] };
    });
    const { row: debt, budget } = rowAndBudget(view, "", about);
    return { ...describeAction(action), ...(debt ? { debt } : {}), budget };
  },

  createDraft({ actionId, name: asked, planId }, { actions }) {
    const name = draftNameAsked(asked);
    const { action, about, view } = actions.do(actionIdOf(actionId), (doing) => {
      const draftId = newId();
      const { today } = doing.view.clock;
      if (planId === "") {
        doing.make([change({ case: "draftCreate", value: { draftId, name } })]);
      } else {
        const [version] = doing.view.read("budgetVersion", "budget_versions.id = ?2", planId);
        if (!version) {
          throw new CallRefusal(Code.NotFound, `There's no earlier plan with the id “${planId}”.`);
        }
        const value = { draftId, versionId: planId, name, today };
        doing.make([change({ case: "draftFromVersion", value })]);
      }
      return { what: `Started the draft ${quoted(name)}`, about: [draftId] };
    });
    const [draftId = ""] = about;
    return { ...describeAction(action), ...rowAndBudget(view, draftId, []) };
  },

  renameDraft({ actionId, id, name: asked }, { actions }) {
    const name = draftNameAsked(asked);
    const { action, view } = actions.do(actionIdOf(actionId), (doing) => {
      const { draft } = openWith(doing.view, id);
      if (draft.name !== name) {
        doing.make([change({ case: "draftRename", value: { draftId: id, name } })]);
      }
      return { what: `Renamed the draft ${quoted(draft.name)} to ${quoted(name)}`, about: [id] };
    });
    const { draft, laid } = openWith(view, id);
    return { ...describeAction(action), draft: describeDraft(view, draft, laid) };
  },

  revertDraftChange({ actionId, id: draftId, targetId, onlyStatement }, { actions }) {
    const { action, view } = actions.do(actionIdOf(actionId), (doing) => {
      const { view } = doing;
      const { draft } = openWith(view, draftId);
      const drafted = view
        .read("budgetDraftChange", "budget_draft_changes.draft_id = ?2", draftId)
        .find((each) => each.targetId === targetId);
      if (!drafted) {
        const why = `${quoted(draft.name)} does nothing to anything with the id “${targetId}”.`;
        throw new CallRefusal(Code.NotFound, why);
      }
      const { target } = drafted;
      const name = nameInDraft(view, draftId, targetId);
      if (onlyStatement && !(target.case === "item" && target.value.statement)) {
        const why = `${quoted(draft.name)} adds no statement to ${name}.`;
        throw new CallRefusal(Code.NotFound, why);
      }
      doing.make(
        onlyStatement
          ? [change({ case: "draftUndoStatement", value: { draftId, itemId: targetId } })]
          : undoInDraft(draftId, targetId),
      );
      const took = onlyStatement ? `the statement of ${name}` : `the change to ${name}`;
      return { what: `Took ${took} out of the draft ${quoted(draft.name)}`, about: [draftId] };
    });
    return { ...describeAction(action), ...rowAndBudget(view, draftId, [targetId]) };
  },

  applyDraft({ actionId, id: draftId }, { actions }) {
    const { action, view } = actions.do(actionIdOf(actionId), (doing) => {
      const { draft, laid } = openWith(doing.view, draftId);
      if (laid.changes === 0) {
        throw new CallRefusal(
          Code.FailedPrecondition,
          `${quoted(draft.name)} changes nothing, so the plan would stay as it is.`,
        );
      }
      const { today } = doing.view.clock;
      doing.make([change({ case: "draftApply", value: { draftId, today } })]);
      return { what: `Made the draft ${quoted(draft.name)} the plan`, about: [draftId] };
    });
    const [before] = view.read("budgetVersion", "budget_versions.draft_id = ?2", draftId);
    return {
      ...describeAction(action),
      ...rowAndBudget(view, "", []),
      ...(before ? { before: describePlan(view, before) } : {}),
    };
  },

  discardDraft({ actionId, id: draftId }, { actions }) {
    const { action } = actions.do(actionIdOf(actionId), (doing) => {
      const { draft } = openWith(doing.view, draftId);
      doing.make([change({ case: "draftDiscard", value: { draftId } })]);
      return { what: `Threw away the draft ${quoted(draft.name)}`, about: [draftId] };
    });
    return describeAction(action);
  },
};

type Row = MessageInitShape<typeof BudgetRowSchema>;

type Read = { view: MemberView; reading: BudgetReading; marks: Marks };

type Found = { row: DocumentRow; section: KindRows };

type Beside = { case: "after" | "before"; value: string } | { case: undefined; value?: undefined };

type Values = {
  amount: string | undefined;
  often: BudgetOften | undefined;
  due: string;
  byHand: boolean | undefined;
};

class Changing {
  readonly name: string;
  readonly #doing: Doing;
  readonly #draftId: string;
  #read: Read | null = null;

  constructor(doing: Doing, draftId: string) {
    this.#doing = doing;
    this.#draftId = draftId;
    this.name =
      draftId === ""
        ? "the Budget"
        : `the draft ${quoted(openWith(doing.view, draftId).draft.name)}`;
  }

  get view(): MemberView {
    return this.#now.view;
  }

  make(changes: readonly ChangeValue[]): void {
    const { view } = this;
    const isItem = (id: string) => view.item(id) !== undefined;
    this.#doing.make(
      this.#draftId === "" ? changes : inDraft(view.budget.id, this.#draftId, changes, isItem),
    );
    this.#read = null;
  }

  sectionOf(kind: StoredBudgetKind): KindRows {
    const found = this.#now.reading.sections.find((section) => section.kind === kind);
    return { budgetId: this.view.budget.id, kind, rows: found?.rows ?? [] };
  }

  rowWith(id: string, { orTakenOut = false } = {}): Found {
    const { view, reading, marks } = this.#now;
    for (const { kind, rows } of reading.sections) {
      const row = rows.find((each) => each.id === id);
      if (!row) continue;
      if (marks.get(id) === "removed" && !orTakenOut) {
        throw new CallRefusal(
          Code.FailedPrecondition,
          `This draft takes ${this.nameOf(row)} out. Take that change out of the draft first.`,
        );
      }
      return { row, section: this.sectionOf(kind) };
    }
    const elsewhere = view.item(id) ?? view.line(id);
    throw elsewhere
      ? new CallRefusal(
          Code.FailedPrecondition,
          `${nameOf(view, elsewhere)} isn't an item or a heading of the Budget.`,
        )
      : new CallRefusal(Code.NotFound, `Nothing in the Budget has the id “${id}”.`);
  }

  itemWith(id: string): Item {
    const { row } = this.rowWith(id);
    if (row.is === "item") return row.item;
    throw onlyAName();
  }

  nameOf(row: DocumentRow): string {
    return nameOf(this.view, row.is === "item" ? row.item : row.line);
  }

  get #now(): Read {
    this.#read ??= readNow(this.#doing.view, this.#draftId);
    return this.#read;
  }
}

function readNow(view: MemberView, draftId: string): Read {
  if (draftId === "") return { view, reading: readPlan(view), marks: new Map() };
  const { drafted, reading, laid } = openWith(view, draftId);
  return { view: drafted, reading, marks: laid.marks };
}

function placeIn(
  budget: Changing,
  kind: StoredBudgetKind | undefined,
  beside: Beside,
  moved: readonly string[] = [],
): { section: KindRows; after: string | null } {
  if (beside.case === undefined) {
    if (kind) return { section: budget.sectionOf(kind), after: null };
    throw new CallRefusal(Code.InvalidArgument, "Say which kind it is.");
  }
  const { row, section } = budget.rowWith(beside.value);
  if (moved.includes(row.id)) {
    throw new CallRefusal(Code.InvalidArgument, `${budget.nameOf(row)} can't go beside itself.`);
  }
  if (kind && section.kind !== kind) {
    throw new CallRefusal(
      Code.InvalidArgument,
      `${budget.nameOf(row)} is in ${sectionNames[section.kind]}, not in ${sectionNames[kind]}.`,
    );
  }
  if (beside.case === "after") return { section, after: row.id };
  const others = section.rows.filter(({ id }) => !moved.includes(id));
  const above = others[others.findIndex(({ id }) => id === row.id) - 1];
  return { section, after: above?.id ?? atStart };
}

function setValues(budget: Changing, id: string, { amount, often, due, byHand }: Values): void {
  const itemNow = () => budget.itemWith(id);
  const { today } = budget.view.clock;
  if (amount !== undefined) {
    const cents = amount.trim() === "" ? 0 : amountIn(budget.view, amount);
    if (Number(itemNow().budget?.amount ?? 0n) !== cents) budget.make(changeAmount(id, cents));
  }
  if (due !== "" && itemNow().budget?.kind === StoredBudgetKind.BUDGET) {
    throw new CallRefusal(
      Code.FailedPrecondition,
      `${budget.nameOf(budget.rowWith(id).row)} is a Budget, which has no due date: it counts for each whole month.`,
    );
  }
  if (often) budget.make(changeOften(itemNow(), often, today, due || undefined));
  else if (due !== "") budget.make(changeDue(itemNow(), due, today));
  if (byHand !== undefined) budget.make(changePaidByHand(itemNow(), byHand, today));
}

function rename(budget: Changing, row: DocumentRow, asked: string, was: string): boolean {
  if (row.is === "line") {
    const text = headingAsked(asked);
    if (text === row.line.text) return false;
    refuseLinksToNothing(budget.view, text);
    budget.make([change({ case: "lineSetText", value: { lineId: row.id, text } })]);
    const is = describeLine(budget.view, row.line).text ?? "";
    if (!isWhatItSays(budget.view, row.line, was)) throw renamedSince(is);
    return true;
  }
  const title = titleAsked(asked);
  const is = titleOf(row.item);
  if (title === is) return false;
  budget.make([change({ case: "itemSetTitle", value: { itemId: row.id, title } })]);
  if (is !== was.trim()) throw renamedSince(is);
  return true;
}

function renamedSince(is: string): CallRefusal {
  const now = is === "" ? "Now it has none." : `Now it's “${is}”.`;
  return new CallRefusal(Code.FailedPrecondition, `Its name has changed since you read it. ${now}`);
}

function whatWasSet(budget: Changing, before: string, renamed: string | null): string {
  if (renamed === null) return `Changed ${before} in ${budget.name}`;
  return `Renamed ${before} to ${budget.nameOf(budget.rowWith(renamed).row)} in ${budget.name}`;
}

function named(budget: Changing, rows: readonly DocumentRow[]): string {
  const [first] = rows;
  if (!first) return "nothing";
  if (rows.length === 1) return budget.nameOf(first);
  if (first.is === "item") return counted(rows.length, "item");
  return `${budget.nameOf(first)} and ${counted(rows.length - 1, "item")}`;
}

function debtIn(budget: Changing, id: string): Item {
  const { row } = budget.rowWith(id);
  if (row.is === "item" && row.item.budget?.kind === StoredBudgetKind.DEBT) return row.item;
  throw new CallRefusal(
    Code.FailedPrecondition,
    `${budget.nameOf(row)} isn't a debt, so it has no statements.`,
  );
}

function statementIn(view: MemberView, draftId: string, itemId: string, statementId: string) {
  if (draftId === "") return view.statementsOf(itemId).find(({ id }) => id === statementId);
  const planned = new Set(view.statementsOf(itemId).map(({ id }) => id));
  const { drafted } = openWith(view, draftId);
  return drafted.statementsOf(itemId).find(({ id }) => !planned.has(id));
}

function nameInDraft(view: MemberView, draftId: string, id: string): string {
  const { laid, drafted } = openWith(view, draftId);
  const held = [...laid.items, ...laid.lines].find((each) => each.id === id);
  return held ? nameOf(drafted, held) : "something that's gone from the plan";
}

function rowsAndBudget(view: MemberView, draftId: string, ids: Did["about"]) {
  const { view: seen, reading, marks } = readNow(view, draftId);
  const rows = reading.sections.flatMap((section) => section.rows);
  const found = ids.flatMap((id) => rows.find((row) => row.id === id) ?? []);
  return {
    rows: found.map((row): Row => describeBudgetRow(seen, reading, row, marks)),
    budget: describeNow(view, draftId),
  };
}

function rowAndBudget(view: MemberView, draftId: string, ids: Did["about"]) {
  const { rows, budget } = rowsAndBudget(view, draftId, ids);
  const [row] = rows;
  return { ...(row ? { row } : {}), budget };
}

const sectionNames: Record<StoredBudgetKind, string> = {
  [StoredBudgetKind.UNSPECIFIED]: "the Budget",
  [StoredBudgetKind.INCOME]: "Income",
  [StoredBudgetKind.EXPENSE]: "Expenses",
  [StoredBudgetKind.DEBT]: "Debts",
  [StoredBudgetKind.SUBSCRIPTION]: "Subscriptions",
  [StoredBudgetKind.BUDGET]: "Budgets",
};

const oftens: Record<AskedOften, BudgetOften | undefined> = {
  [AskedOften.UNSPECIFIED]: undefined,
  [AskedOften.WEEKLY]: "weekly",
  [AskedOften.FORTNIGHTLY]: "fortnightly",
  [AskedOften.TWICE_MONTHLY]: "twiceMonthly",
  [AskedOften.MONTHLY]: "monthly",
  [AskedOften.QUARTERLY]: "quarterly",
  [AskedOften.YEARLY]: "yearly",
};

function oftenAsked(asked: AskedOften): BudgetOften | undefined {
  if (asked === AskedOften.UNSPECIFIED || oftens[asked]) return oftens[asked];
  throw new CallRefusal(Code.InvalidArgument, "Nothing in the Budget comes that often.");
}

function storedKind(asked: BudgetKind): StoredBudgetKind | undefined {
  const stored = Object.entries(budgetKinds).find(([, kind]) => kind === asked);
  if (!stored) throw new CallRefusal(Code.InvalidArgument, "The Budget has no such kind.");
  return (Number(stored[0]) as StoredBudgetKind) || undefined;
}

function headingAsked(asked: string): string {
  const text = textFromMarkdown(asked.trim());
  const problem =
    text === ""
      ? "A heading needs a name."
      : /[\n\r]/.test(text)
        ? "A heading is one line."
        : textProblem(text);
  if (problem) throw new CallRefusal(Code.InvalidArgument, problem);
  return text;
}

function draftNameAsked(asked: string): string {
  const name = asked.trim();
  const problem = draftNameProblem(name);
  if (problem) throw new CallRefusal(Code.InvalidArgument, problem);
  return name;
}

function amountIn(view: MemberView, asked: string): number {
  const amount = readAmount(asked, view.currency);
  if (amount !== null) return amount;
  throw new CallRefusal(
    Code.InvalidArgument,
    `“${asked}” isn't an amount the Budget can hold. Write it as in 1250 or 12.50.`,
  );
}

function rateAsked(asked: string): number | undefined {
  if (asked === "") return undefined;
  const [, whole, part = ""] = /^(\d{1,4})(?:\.(\d{1,2}))?\s?%?$/.exec(asked.trim()) ?? [];
  if (whole !== undefined) return Number(whole + part.padEnd(2, "0"));
  throw new CallRefusal(
    Code.InvalidArgument,
    `“${asked}” isn't a yearly rate. Write a percentage, as in 19.9.`,
  );
}

function onlyAName(): CallRefusal {
  return new CallRefusal(
    Code.FailedPrecondition,
    "A heading has only a name and a place, where what's under it adds up.",
  );
}
