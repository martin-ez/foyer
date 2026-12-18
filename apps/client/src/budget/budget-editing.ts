import {
  budgetKindName,
  budgetRule,
  canBePaidByHand,
  formatRepeat,
  hasDueDate,
  newId,
  positionAtEnd,
  type RepeatRule,
} from "@foyer/shared";
import {
  BudgetDraftChangeKind,
  BudgetDraftTarget,
} from "@foyer/shared/gen/foyer/budget/v1/budget_pb";
import type { BudgetKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type {
  AddedBudgetItem,
  DraftChangeInit,
  HouseholdSync,
  ListEdit,
} from "../sync/household-sync";
import { wordsAsLines } from "../tasks/document";
import { dueOncePaidByHand } from "./budget-item";
import type { DraftedBudget } from "./drafts";

/** A Debt's balance on the day `on`, in minor units, and its yearly rate from then in hundredths of
 *  a percent, or the rate before when `rate` is left out. */
export type BalanceOn = { on: string; balance: bigint; rate?: number };

/** What changes the Budget space's items and lines: the plan itself, or, while a draft is open on
 *  the device, the draft, which takes each change as what it does to the plan. */
export type BudgetEditor = {
  /** The draft the changes go to, or null when they change the plan. */
  readonly drafted: DraftedBudget | null;
  editList(edits: readonly ListEdit[]): void;
  setAmount(itemId: string, amount: bigint): void;
  /** Whether someone pays an item, and when it's next due with it, from `today`, when one paid
   *  automatically until then becomes paid by hand. */
  setPaidByHand(itemId: string, paidByHand: boolean, today: string): void;
  /** How often an item comes, and when it's next due with it, given a `date`. */
  setRepeat(itemId: string, rule: RepeatRule, date?: string): void;
  /** When an item is next due, and how often it comes with it, given a `rule`. */
  setDate(itemId: string, date: string, rule?: RepeatRule): void;
  /** What kind an item is, next due on `date` when a Budget turns into another kind. */
  setKind(itemId: string, kind: BudgetKind, date: string): void;
  setStatement(itemId: string, statement: BalanceOn): void;
  /** Whether it can delete the statement `statementId`: any of the plan's, but in a draft only the
   *  one the draft sets, since the plan's record what a lender said. */
  deletesStatement(statementId: string): boolean;
  /** Deletes the statement `statementId` of the Debt `itemId`, if it can. */
  deleteStatement(itemId: string, statementId: string): void;
  /** Adds a budget item called `title` as one action, at the end of its kind unless `added` places
   *  it, with any words starting its document, and returns its id. */
  addItem(title: string, added: AddedBudgetItem): string;
};

type PlanSync = Pick<
  HouseholdSync,
  | "addBudgetItem"
  | "editList"
  | "setAmount"
  | "setPaidByHand"
  | "setBudgetRepeat"
  | "setBudgetDate"
  | "setBudgetKind"
  | "setDebtStatement"
  | "deleteDebtStatement"
>;

/** Changes the plan of the Budget space `spaceId`. */
export function planEditor(sync: PlanSync, spaceId: string): BudgetEditor {
  return {
    drafted: null,
    editList: (edits) => sync.editList(spaceId, [...edits]),
    setAmount: (itemId, amount) => sync.setAmount(itemId, amount),
    setPaidByHand: (itemId, paidByHand, today) => sync.setPaidByHand(itemId, paidByHand, today),
    setRepeat: (itemId, rule, date) => sync.setBudgetRepeat(itemId, rule, date),
    setDate: (itemId, date, rule) => sync.setBudgetDate(itemId, date, rule),
    setKind: (itemId, kind, date) => sync.setBudgetKind(itemId, kind, date),
    setStatement: (itemId, statement) => sync.setDebtStatement(itemId, statement),
    deletesStatement: () => true,
    deleteStatement: (_itemId, statementId) => sync.deleteDebtStatement(statementId),
    addItem: (title, added) => sync.addBudgetItem(spaceId, title, added),
  };
}

/** Changes the open draft `drafted` lays over the plan, leaving alone what it takes out. */
export function draftEditor(
  sync: Pick<HouseholdSync, "changeDraft" | "undoDraftStatement">,
  drafted: DraftedBudget,
): BudgetEditor {
  const { draft } = drafted;
  const titleOf = (itemId: string) => drafted.items.get(itemId)?.title ?? "an item";
  const change = (describe: string, changes: readonly DraftChangeInit[]) =>
    sync.changeDraft(draft.id, changes, `${describe} in “${draft.name}”`);
  const item = (itemId: string, describe: string, fields: ItemFields) => {
    if (drafted.marks.get(itemId) === "removed") return;
    change(`${describe} “${titleOf(itemId)}”`, [itemChange(itemId, fields)]);
  };
  const deletesStatement = (statementId: string) =>
    drafted.debtStatements.has(statementId) && !drafted.plan.debtStatements.has(statementId);
  return {
    drafted,
    editList: (edits) => change("changing the list", draftListChanges(edits, drafted)),
    setAmount: (itemId, amount) => item(itemId, "changing", { amount }),
    setPaidByHand: (itemId, paidByHand, today) => {
      const shown = drafted.items.get(itemId);
      const date = paidByHand && shown ? dueOncePaidByHand(shown, today) : null;
      item(itemId, "changing how", { paidByHand, ...(date ? { date } : {}) });
    },
    setRepeat: (itemId, rule, date) =>
      item(itemId, "changing how often", { repeat: formatRepeat(rule), ...(date ? { date } : {}) }),
    setDate: (itemId, date, rule) =>
      item(itemId, "changing when", { date, ...(rule ? { repeat: formatRepeat(rule) } : {}) }),
    setKind: (itemId, budgetKind, date) =>
      item(itemId, "changing what", { budgetKind, ...(date ? { date } : {}) }),
    setStatement: (itemId, { on, balance, rate }) =>
      item(itemId, "setting the balance of", { statement: { on, balance, rate } }),
    deletesStatement,
    deleteStatement: (itemId, statementId) => {
      if (deletesStatement(statementId)) sync.undoDraftStatement(draft.id, itemId);
    },
    addItem: (title, added) => {
      const itemId = newId();
      const fields = addedItemFields(title.trim(), added, drafted);
      const lines = wordsAsLines(added.words ?? "").map(({ lineId, position, markdown }) =>
        lineChange(lineId, BudgetDraftChangeKind.ADD, { markdown, position, parentId: itemId }),
      );
      change(`adding “${fields.title}”`, [
        {
          targetId: itemId,
          target: BudgetDraftTarget.ITEM,
          change: BudgetDraftChangeKind.ADD,
          fields: { case: "item", value: fields },
        },
        ...lines,
      ]);
      return itemId;
    },
  };
}

function addedItemFields(
  title: string,
  { budgetKind, amount, repeat, date, paidByHand, position, statement }: AddedBudgetItem,
  drafted: DraftedBudget,
): ItemFields {
  const kind = budgetKindName(budgetKind);
  const atTop = [...drafted.items.values(), ...drafted.listLines.values()]
    .filter(({ parentId }) => parentId === "")
    .map((each) => each.position);
  return {
    title,
    budgetKind,
    amount,
    repeat: kind === "budget" ? budgetRule : formatRepeat(repeat),
    date: kind !== null && hasDueDate(kind) ? date : "",
    paidByHand: kind !== null && canBePaidByHand(kind) && paidByHand,
    position: position ?? positionAtEnd(atTop),
    ...(statement && kind === "debt" ? { statement } : {}),
  };
}

type ItemFields = Extract<NonNullable<DraftChangeInit["fields"]>, { case: "item" }>["value"];

/** What typing in the Budget space's list does to the draft `drafted` lays over it: lines added,
 *  changed, moved and taken out, and items renamed, moved and taken out, but nothing to what the
 *  draft already takes out. */
export function draftListChanges(
  edits: readonly ListEdit[],
  drafted: DraftedBudget,
): DraftChangeInit[] {
  const removed = (id: string) => drafted.marks.get(id) === "removed";
  return edits.flatMap((edit): DraftChangeInit[] => {
    switch (edit.kind) {
      case "addLine": {
        const { lineId, parentId, position, markdown, budgetKind } = edit;
        return [
          lineChange(lineId, BudgetDraftChangeKind.ADD, {
            markdown,
            position,
            parentId,
            ...(budgetKind === undefined ? {} : { budgetKind }),
          }),
        ];
      }
      case "editLine":
        return [lineChange(edit.lineId, BudgetDraftChangeKind.EDIT, { markdown: edit.markdown })];
      case "moveLine":
        return [lineChange(edit.lineId, BudgetDraftChangeKind.EDIT, { position: edit.position })];
      case "deleteLine":
        return [removal(edit.lineId, BudgetDraftTarget.LINE)];
      case "retitle":
        return removed(edit.itemId) ? [] : [itemChange(edit.itemId, { title: edit.title })];
      case "placeItem":
        return removed(edit.itemId) ? [] : [itemChange(edit.itemId, { position: edit.position })];
      case "deleteItem":
        return removed(edit.itemId) ? [] : [removal(edit.itemId, BudgetDraftTarget.ITEM)];
      default:
        return [];
    }
  });
}

function itemChange(targetId: string, fields: ItemFields): DraftChangeInit {
  return {
    targetId,
    target: BudgetDraftTarget.ITEM,
    change: BudgetDraftChangeKind.EDIT,
    fields: { case: "item", value: fields },
  };
}

type LineFields = Extract<NonNullable<DraftChangeInit["fields"]>, { case: "line" }>["value"];

function lineChange(
  targetId: string,
  change: BudgetDraftChangeKind,
  fields: LineFields,
): DraftChangeInit {
  return {
    targetId,
    target: BudgetDraftTarget.LINE,
    change,
    fields: { case: "line", value: fields },
  };
}

function removal(targetId: string, target: BudgetDraftTarget): DraftChangeInit {
  return { targetId, target, change: BudgetDraftChangeKind.REMOVE };
}
