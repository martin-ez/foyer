import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import {
  asBudgetKind,
  type BudgetItemValue,
  budgetItemProblem,
  changesBackTo,
  draftNameProblem,
  dueFrom,
  formatRepeat,
  isId,
  isIsoDate,
  isPosition,
  latestStatements,
  newId,
  parseRepeat,
  textProblem,
  titleProblem,
} from "@foyer/shared/documents";
import { BudgetKind, DebtSetStatementSchema } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { DeleteSchema, MoveSchema } from "@foyer/shared/gen/foyer/documents/v1/document_pb";
import {
  BudgetDraftChangeKind,
  type BudgetDraftItem,
  BudgetDraftItemSchema,
  type BudgetDraftLine,
  BudgetDraftLineSchema,
  type BudgetPlan,
  BudgetPlanSchema,
  type DraftApply,
  type DraftChange,
  type DraftCreate,
  type DraftDiscard,
  type DraftFromVersion,
  type DraftRename,
  type DraftUndoChange,
  type DraftUndoStatement,
} from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import { ItemCreateSchema, RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import {
  LineCreateSchema,
  LineKind,
  LineSetKindSchema,
  LineSetTextSchema,
} from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { RowKind } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import {
  type Act,
  finds,
  first,
  insert,
  Refusal,
  refuse,
  refuseFor,
  type SetAt,
  update,
  waitFor,
  wins,
} from "./act";
import { budgetRefusals, budgetValueOf, setStatement, statementProblem } from "./budget";
import { createItem } from "./items";
import { createLine, setKind, setText } from "./lines";
import { move, remove } from "./places";
import { rowsInSpace } from "./rows";
import {
  itemFor,
  lineFor,
  markGone,
  positionIn,
  refusals,
  refuseUsedId,
  type StoredItem,
  setAtOf,
  storedItem,
  storedLine,
  whenColumns,
  write,
} from "./things";

/** Why changes to the Budget's drafts are refused. */
export const draftRefusals = {
  noDraft: "There's no such draft.",
  closed: "This draft is already the plan, and changes no more.",
  noVersion: "There's no such earlier plan.",
  takenOut: "This draft takes it out. Take that back to change it.",
  staysInPlace: "In the Budget, a line stays in its kind's section or its document.",
} as const;

const { ADD, EDIT, REMOVE } = BudgetDraftChangeKind;

const everyone = { shared: 1, owner_id: null };

type StoredDraft = { id: string; name: string; closed_at: number | null; set_at: string };

type StoredChange = {
  id: string;
  target_id: string;
  target: "item" | "line";
  change: BudgetDraftChangeKind;
  fields: ArrayBuffer;
  set_at: string;
};

/** Opens a new draft over the plan, with no changes. */
export function createDraft(act: Act, change: DraftCreate): void {
  addDraft(act, change.draftId, change.name);
}

/** Renames an open draft. */
export function renameDraft(act: Act, change: DraftRename): void {
  const name = change.name.trim();
  refuseFor(draftNameProblem(name));
  const draft = openDraftFor(act, change.draftId);
  if (!draft) return;
  const setAt = setAtOf(draft);
  if (!wins(act, setAt, "name")) return;
  update(act.sql, "budget_drafts", draft.id, {
    name,
    set_at: JSON.stringify(setAt),
    seq: act.seq,
  });
}

/** Adds, changes or removes an item or a line in an open draft, merging each value into what the
 *  draft does to it unless a later change to it won. */
export function changeDraft(act: Act, change: DraftChange): void {
  const { target, targetId, change: kind } = change;
  if (target.case === undefined) refuse("A draft changes an item or a line.");
  if (![ADD, EDIT, REMOVE].includes(kind)) refuse("A draft adds, changes or removes something.");
  const draft = openDraftFor(act, change.draftId);
  if (!draft) return;
  const existing = changeFor(act, draft.id, targetId);
  if (existing && existing.target !== target.case) refuse("This is another kind of thing.");
  if (existing?.change === REMOVE && kind !== REMOVE) refuse(draftRefusals.takenOut);
  if (kind === REMOVE) {
    removeInDraft(act, draft.id, targetId, target.case, existing);
    return;
  }

  const adds = (existing?.change ?? kind) === ADD;
  if (adds && !existing) refuseUsedId(act, targetId);
  else if (!adds && kind === ADD) refuse("An item or a line with this id already exists.");
  const planned = adds ? null : plannedFor(act, target.case, targetId);
  if (!adds && !planned) return;

  const setAt: SetAt = existing ? setAtOf(existing) : {};
  let fields: Uint8Array;
  if (target.case === "item") {
    const before = existing ? itemFields(existing) : create(BudgetDraftItemSchema);
    const item = planned?.item ?? null;
    const won = winning(act, setAt, valuesSet(target.value));
    const implied = impliedByKind(act, item, before, won);
    winning(act, setAt, implied);
    const merged = create(BudgetDraftItemSchema, { ...before, ...won, ...implied });
    refuseFor(itemProblem(act, item, merged));
    fields = toBinary(BudgetDraftItemSchema, merged);
  } else {
    const before = existing ? lineFields(existing) : create(BudgetDraftLineSchema);
    refuseMovedLine(act, draft.id, target.value, adds && !existing ? null : before);
    const { kind: lineKind, text, position } = target.value;
    const values = winning(act, setAt, { kind: lineKind, text, position });
    const place = adds && !existing ? target.value : before;
    const { parentId, budgetKind } = place;
    const merged = create(BudgetDraftLineSchema, { ...before, ...values, parentId, budgetKind });
    refuseFor(lineProblem(merged, adds, planned?.atTop ?? parentId === ""));
    fields = toBinary(BudgetDraftLineSchema, merged);
  }
  keepChange(act, draft.id, existing, {
    target_id: targetId,
    target: target.case,
    change: adds ? ADD : EDIT,
    fields: bufferOf(fields),
    set_at: JSON.stringify(setAt),
  });
}

/** Takes back what an open draft does to an item or a line, and with an added item, the lines the
 *  draft adds under it. */
export function undoDraftChange(act: Act, change: DraftUndoChange): void {
  const draft = openDraftFor(act, change.draftId);
  const existing = draft && changeFor(act, draft.id, change.targetId);
  if (existing) takeBack(act, draft.id, existing);
}

/** Takes back the statement an open draft sets for a Debt, and the whole change when that leaves
 *  an edit that sets nothing. */
export function undoDraftStatement(act: Act, change: DraftUndoStatement): void {
  const draft = openDraftFor(act, change.draftId);
  const existing = draft && changeFor(act, draft.id, change.itemId);
  if (!draft || existing?.target !== "item") return;
  const fields = itemFields(existing);
  if (!fields.statement) return;
  delete fields.statement;
  const { statement: _, ...setAt } = setAtOf(existing);
  const setsNothing = itemValues.every((value) => fields[value] === undefined);
  if (existing.change === EDIT && setsNothing) {
    takeBack(act, draft.id, existing);
    return;
  }
  update(act.sql, "budget_draft_changes", existing.id, {
    fields: bufferOf(toBinary(BudgetDraftItemSchema, fields)),
    set_at: JSON.stringify(setAt),
    seq: act.seq,
  });
}

/** Throws an open draft away, with its changes. */
export function discardDraft(act: Act, change: DraftDiscard): void {
  const draft = openDraftFor(act, change.draftId);
  if (!draft) return;
  const changes = changesOf(act, draft.id).map(({ id }) => id);
  act.sql.exec("DELETE FROM budget_draft_changes WHERE draft_id = ?", draft.id);
  act.sql.exec("DELETE FROM budget_drafts WHERE id = ?", draft.id);
  markGone(act, RowKind.BUDGET_DRAFT_CHANGE, changes, everyone);
  markGone(act, RowKind.BUDGET_DRAFT, [draft.id], everyone);
}

/** Makes an open draft the plan and closes it, keeping the plan before as an earlier plan. All its
 *  changes apply or none, but for those to what was deleted since. */
export function applyDraft(act: Act, change: DraftApply): void {
  if (!isIsoDate(change.today)) refuse("Today is a day, as in “2026-12-22”.");
  const draft = draftFor(act, change.draftId);
  if (!draft || draft.closed_at !== null) return;
  const budget = budgetSpaceId(act.sql);
  const before = planNow(act.sql, budget);

  const changes = changesOf(act, draft.id);
  const of = (target: "item" | "line", kind: BudgetDraftChangeKind) =>
    changes.filter((each) => each.target === target && each.change === kind);
  for (const each of of("item", ADD)) addItem(act, budget, each);
  for (const each of of("item", EDIT)) editItem(act, each, change.today);
  for (const each of of("line", ADD)) addLine(act, budget, each);
  for (const each of of("line", EDIT)) editLine(act, each);
  for (const { target_id: id } of [...of("line", REMOVE), ...of("item", REMOVE)]) {
    remove(act, create(DeleteSchema, { id }));
  }

  update(act.sql, "budget_drafts", draft.id, { closed_at: act.at, seq: act.seq });
  insert(act.sql, "budget_versions", {
    id: newId(),
    draft_id: draft.id,
    draft_name: draft.name,
    made_by: act.memberId,
    made_at: act.at,
    plan: bufferOf(toBinary(BudgetPlanSchema, before)),
    seq: act.seq,
  });
}

/** Opens a new draft of the changes that put an earlier plan back over the plan as it is now. */
export function draftFromVersion(act: Act, change: DraftFromVersion): void {
  if (!isIsoDate(change.today)) refuse("Today is a day, as in “2026-12-22”.");
  const version = first<{ plan: ArrayBuffer }>(
    act.sql,
    "SELECT plan FROM budget_versions WHERE id = ?",
    change.versionId,
  );
  if (!version) refuse(draftRefusals.noVersion);
  addDraft(act, change.draftId, change.name);
  const earlier = fromBinary(BudgetPlanSchema, new Uint8Array(version.plan));
  const plan = planNow(act.sql, budgetSpaceId(act.sql));
  for (const each of changesBackTo(plan, earlier, change.today, newId)) {
    const { target } = each;
    if (target.case === undefined) continue;
    const fields =
      target.case === "item"
        ? toBinary(BudgetDraftItemSchema, target.value)
        : toBinary(BudgetDraftLineSchema, target.value);
    keepChange(act, change.draftId, null, {
      target_id: each.targetId,
      target: target.case,
      change: each.change,
      fields: bufferOf(fields),
      set_at: "{}",
    });
  }
}

const itemValues = [
  "title",
  "kind",
  "amount",
  "repeat",
  "due",
  "task",
  "position",
  "statement",
] as const;

function draftFor(act: Act, id: string): StoredDraft | null {
  const draft = first<StoredDraft>(
    act.sql,
    "SELECT id, name, closed_at, set_at FROM budget_drafts WHERE id = ?",
    id,
  );
  if (draft || wasDiscarded(act, id)) return draft;
  return refuse(draftRefusals.noDraft);
}

function openDraftFor(act: Act, id: string): StoredDraft | null {
  const draft = draftFor(act, id);
  if (draft && draft.closed_at !== null) refuse(draftRefusals.closed);
  return draft;
}

function wasDiscarded(act: Act, id: string): boolean {
  return finds(act.sql, `SELECT 1 FROM gone WHERE kind = ${RowKind.BUDGET_DRAFT} AND id = ?`, id);
}

function addDraft(act: Act, id: string, wanted: string): void {
  const name = wanted.trim();
  if (!isId(id)) refuse("A draft's id must be a UUID version 7.");
  if (finds(act.sql, "SELECT 1 FROM budget_drafts WHERE id = ?", id) || wasDiscarded(act, id)) {
    refuse("A draft with this id already exists.");
  }
  refuseFor(draftNameProblem(name));
  const made = { made_by: act.memberId, made_at: act.at };
  insert(act.sql, "budget_drafts", { id, name, ...made, seq: act.seq });
}

const changeColumns = "id, target_id, target, change, fields, set_at";

function changeFor(act: Act, draftId: string, targetId: string): StoredChange | null {
  return first<StoredChange>(
    act.sql,
    `SELECT ${changeColumns} FROM budget_draft_changes WHERE draft_id = ? AND target_id = ?`,
    draftId,
    targetId,
  );
}

function changesOf(act: Act, draftId: string): StoredChange[] {
  return act.sql
    .exec<StoredChange>(
      `SELECT ${changeColumns} FROM budget_draft_changes WHERE draft_id = ? ORDER BY id`,
      draftId,
    )
    .toArray();
}

function keepChange(
  act: Act,
  draftId: string,
  existing: StoredChange | null,
  values: Omit<StoredChange, "id">,
): void {
  if (existing) update(act.sql, "budget_draft_changes", existing.id, { ...values, seq: act.seq });
  else {
    const row = { id: newId(), draft_id: draftId, ...values, seq: act.seq };
    insert(act.sql, "budget_draft_changes", row);
  }
}

function removeInDraft(
  act: Act,
  draftId: string,
  targetId: string,
  target: "item" | "line",
  existing: StoredChange | null,
): void {
  if (existing?.change === ADD) {
    takeBack(act, draftId, existing);
    return;
  }
  if (existing?.change === REMOVE || (!existing && !plannedFor(act, target, targetId))) return;
  const change = { target_id: targetId, target, change: REMOVE };
  keepChange(act, draftId, existing, { ...change, fields: new ArrayBuffer(0), set_at: "{}" });
}

function takeBack(act: Act, draftId: string, change: StoredChange): void {
  const under = changesOf(act, draftId).filter(
    (each) =>
      change.target === "item" &&
      each.target === "line" &&
      each.change === ADD &&
      lineFields(each).parentId === change.target_id,
  );
  const ids = [change, ...under].map(({ id }) => id);
  for (const id of ids) act.sql.exec("DELETE FROM budget_draft_changes WHERE id = ?", id);
  markGone(act, RowKind.BUDGET_DRAFT_CHANGE, ids, everyone);
}

function itemFields(change: StoredChange): BudgetDraftItem {
  return fromBinary(BudgetDraftItemSchema, new Uint8Array(change.fields));
}

function lineFields(change: StoredChange): BudgetDraftLine {
  return fromBinary(BudgetDraftLineSchema, new Uint8Array(change.fields));
}

type Planned = { item: StoredItem | null; atTop: boolean };

function plannedFor(act: Act, target: "item" | "line", id: string): Planned | null {
  const item = target === "item" ? storedItem(act.sql, id) : null;
  const line = target === "line" ? lineFor(act, id) : null;
  const found = target === "item" ? item && itemFor(act, id) : line;
  if (target === "item" && !item) refuse(budgetRefusals.notBudgetItem);
  if (!found) return null;
  if (found.space_kind !== SpaceKind.BUDGET || found.parent_id === null) {
    refuse(budgetRefusals.notBudgetItem);
  }
  return { item, atTop: found.parent_id === found.space_id };
}

function winning<Values extends object>(act: Act, setAt: SetAt, values: Values): Partial<Values> {
  const won = Object.entries(values).filter(
    ([name, value]) => !name.startsWith("$") && value !== undefined && wins(act, setAt, name),
  );
  return Object.fromEntries(won) as Partial<Values>;
}

function valueWith(
  sql: SqlStorage,
  item: StoredItem | null,
  fields: Partial<BudgetDraftItem>,
): BudgetItemValue {
  const planned: BudgetItemValue = item
    ? budgetValueOf(sql, item)
    : {
        kind: BudgetKind.UNSPECIFIED,
        amount: 0,
        task: false,
        when: null,
        repeat: "",
        repeatFrom: RepeatFrom.SCHEDULE,
      };
  const { kind, amount, task, repeat, due } = fields;
  return {
    ...(kind === undefined ? planned : asBudgetKind(planned, kind, "")),
    ...(amount === undefined ? {} : { amount: Number(amount) }),
    ...(task === undefined ? {} : { task }),
    ...(repeat === undefined ? {} : { repeat }),
    ...(due === undefined ? {} : { when: whenDue(due) }),
  };
}

function whenDue(due: string): BudgetItemValue["when"] {
  return due === "" ? null : { starts: due, ends: "", timeZone: "" };
}

function valuesSet(incoming: BudgetDraftItem): Partial<BudgetDraftItem> {
  const values: Partial<BudgetDraftItem> = {};
  for (const name of itemValues) {
    if (incoming[name] !== undefined) Object.assign(values, { [name]: incoming[name] });
  }
  if (values.title !== undefined) values.title = values.title.trim();
  const rule = values.repeat === undefined ? null : parseRepeat(values.repeat);
  if (rule) values.repeat = formatRepeat(rule);
  return values;
}

function impliedByKind(
  act: Act,
  item: StoredItem | null,
  before: BudgetDraftItem,
  won: Partial<BudgetDraftItem>,
): Partial<BudgetDraftItem> {
  if (won.kind === undefined) return {};
  const was = valueWith(act.sql, item, before);
  const now = asBudgetKind(was, won.kind, "");
  const implied: Partial<BudgetDraftItem> = {};
  if (won.task === undefined && was.task !== now.task) implied.task = now.task;
  if (won.due === undefined && was.when && !now.when) implied.due = "";
  if (won.repeat === undefined && was.repeat !== now.repeat) implied.repeat = now.repeat;
  return implied;
}

function itemProblem(act: Act, item: StoredItem | null, fields: BudgetDraftItem): string | null {
  const { title = "", position, statement, due = "" } = fields;
  if (due !== "" && !isIsoDate(due)) return "A due date is a day, as in “2026-12-22”.";
  const value = valueWith(act.sql, item, fields);
  if (statement && value.kind !== BudgetKind.DEBT) return budgetRefusals.onlyDebts;
  return (
    titleProblem(title) ??
    budgetItemProblem(value) ??
    (statement ? statementProblem(statement) : null) ??
    positionProblem(position)
  );
}

function refuseMovedLine(
  act: Act,
  draftId: string,
  incoming: BudgetDraftLine,
  before: BudgetDraftLine | null,
): void {
  const { parentId, budgetKind } = incoming;
  if (before) {
    const placed = parentId !== "" || budgetKind !== BudgetKind.UNSPECIFIED;
    const moved = parentId !== before.parentId || budgetKind !== before.budgetKind;
    if (placed && moved) refuse(draftRefusals.staysInPlace);
    return;
  }
  const inSection = budgetKind in BudgetKind && budgetKind !== BudgetKind.UNSPECIFIED;
  if ((parentId === "") !== inSection) {
    refuse("Only a line at the top of the Budget is in the section of a kind.");
  }
  if (parentId === "") return;
  const parent = changeFor(act, draftId, parentId);
  if (parent?.change === REMOVE) refuse(draftRefusals.takenOut);
  if (parent?.change === ADD && parent.target === "item") return;
  if (!plannedFor(act, "item", parentId)) refuse(refusals.parentDeleted);
}

function lineProblem(line: BudgetDraftLine, adds: boolean, atTop: boolean): string | null {
  const { kind, text = "", position } = line;
  if (kind !== undefined || adds) {
    const headings = [LineKind.HEADING, LineKind.SMALL_HEADING];
    const typed = [...headings, LineKind.TEXT, LineKind.BULLET, LineKind.NUMBER];
    const can = atTop ? headings : typed;
    if (kind === undefined || !can.includes(kind)) return refusals.inBudget;
  }
  return textProblem(text) ?? positionProblem(position);
}

function positionProblem(position: string | undefined): string | null {
  return position === undefined || isPosition(position) ? null : "That isn't a position.";
}

function budgetSpaceId(sql: SqlStorage): string {
  return sql
    .exec<{ id: string }>(`SELECT item_id AS id FROM spaces WHERE kind = ${SpaceKind.BUDGET}`)
    .one().id;
}

function planNow(sql: SqlStorage, budget: string): BudgetPlan {
  const rows = rowsInSpace(sql, budget);
  return create(BudgetPlanSchema, {
    items: rows.flatMap((row) => (row.case === "item" && !row.value.space ? [row.value] : [])),
    lines: rows.flatMap((row) => (row.case === "line" ? [row.value] : [])),
    statements: latestStatements(
      rows.flatMap((row) => (row.case === "debtStatement" ? [row.value] : [])),
    ),
  });
}

function addItem(act: Act, budget: string, change: StoredChange): void {
  const fields = itemFields(change);
  naming(fields.title, () => {
    const { kind, amount, task, when, repeat, repeatFrom } = valueWith(act.sql, null, fields);
    const item = create(ItemCreateSchema, {
      itemId: change.target_id,
      parentId: budget,
      position: fields.position ?? "",
      title: fields.title ?? "",
      task,
      ...(when ? { when } : {}),
      repeat,
      repeatFrom,
      budget: { kind, amount: BigInt(amount) },
    });
    createItem(act, item);
    addStatement(act, change.target_id, fields);
  });
}

function editItem(act: Act, change: StoredChange, today: string): void {
  const item = storedItem(act.sql, change.target_id) && itemFor(act, change.target_id);
  if (!item) return;
  const fields = itemFields(change);
  if (fields.title !== undefined && fields.title !== item.title) waitFor(act, [item.id]);
  naming(fields.title ?? item.title, () => {
    const setAt = setAtOf(item);
    const { title, amount, kind, task, repeat, due, position } = fields;
    const wonKind = winning(act, setAt, { kind });
    const keepsKind = kind !== undefined && wonKind.kind === undefined;
    const won = {
      ...wonKind,
      ...winning(act, setAt, { title, amount, place: position }),
      ...(keepsKind ? {} : winning(act, setAt, { task, repeat, when: due })),
    };
    const value = valueWith(act.sql, item, { ...won, due: won.when });
    if (value.task && item.task === 0 && value.when) {
      value.when = whenDue(dueFrom(value.when.starts, value.repeat, today));
    }
    refuseFor(budgetItemProblem(value));
    write(act, "items", item.id, setAt, {
      ...(won.title === undefined ? {} : { title: won.title }),
      ...(won.place === undefined
        ? {}
        : { position: positionIn(act.sql, item.space_id, won.place) }),
      ...whenColumns(value.when),
      repeat: value.repeat,
      task: value.task ? 1 : 0,
    });
    act.sql.exec(
      "UPDATE budget_items SET kind = ?, amount = ? WHERE item_id = ?",
      value.kind,
      value.amount,
      item.id,
    );
    addStatement(act, item.id, fields);
  });
}

function addStatement(act: Act, itemId: string, { statement }: BudgetDraftItem): void {
  if (!statement) return;
  const { on, balance, rate } = statement;
  const set = {
    statementId: newId(),
    itemId,
    on,
    balance,
    ...(rate === undefined ? {} : { rate }),
  };
  setStatement(act, create(DebtSetStatementSchema, set));
}

function addLine(act: Act, budget: string, change: StoredChange): void {
  const { parentId, budgetKind, position, text, kind } = lineFields(change);
  const parent = storedItem(act.sql, parentId === "" ? budget : parentId);
  if (!parent || parent.deleted_at !== null) return;
  const line = create(LineCreateSchema, {
    lineId: change.target_id,
    parentId: parent.id,
    position: position ?? "",
    kind: kind ?? LineKind.TEXT,
    text: text ?? "",
    budgetKind,
  });
  createLine(act, line);
}

function editLine(act: Act, change: StoredChange): void {
  const { kind, text, position } = lineFields(change);
  const line = storedLine(act.sql, change.target_id);
  if (!line) return;
  const lineId = line.id;
  if (kind !== undefined) setKind(act, create(LineSetKindSchema, { lineId, kind }));
  if (text !== undefined) setText(act, create(LineSetTextSchema, { lineId, text }));
  if (position === undefined) return;
  move(act, create(MoveSchema, { id: lineId, parentId: line.parent_id, position }));
}

function naming(title: string | undefined, apply: () => void): void {
  try {
    apply();
  } catch (error) {
    if (!(error instanceof Refusal) || !title) throw error;
    refuse(`“${title}”: ${error.message}`);
  }
}

function bufferOf(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer as ArrayBuffer;
}
