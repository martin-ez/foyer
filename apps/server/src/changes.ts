import { create } from "@bufbuild/protobuf";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  buildsOn,
  type ChangeValue,
  idsChangedBy,
  isId,
  newId,
  paintProblem,
  type SomePaint,
  wholePaint,
} from "@foyer/shared";
import {
  type Change,
  type ChangeResult,
  ChangeResultSchema,
} from "@foyer/shared/gen/foyer/documents/v1/change_pb";
import type { PaintSet } from "@foyer/shared/gen/foyer/documents/v1/household_pb";
import { type Act, first, HeldElsewhere, Refusal, refuse, refuseFor, wins } from "./act";
import { deleteStatement, setAmount, setBudgetKind, setStatement } from "./budget";
import {
  applyDraft,
  changeDraft,
  createDraft,
  discardDraft,
  draftFromVersion,
  renameDraft,
  undoDraftChange,
  undoDraftStatement,
} from "./drafts";
import { setExplained, setHabitColour, setHabitEnded } from "./habits";
import {
  createItem,
  setIcon,
  setRepeat,
  setTask,
  setTitle,
  setWhen,
  tick,
  turnIntoText,
  untick,
} from "./items";
import { createLine, setKind, setText, turnIntoItem } from "./lines";
import { setOccurrence } from "./occurrences";
import { move, remove, restore } from "./places";
import {
  createSpace,
  nextSeq,
  setArchived,
  setColour,
  setPosition,
  setShared,
  setShowDone,
} from "./spaces";
import { setAtOf } from "./things";

const day = 24 * 60 * 60 * 1000;

/** How long the household remembers what became of a change, to answer it the same way again. */
export const changesRemembered = 90 * day;

/** Applies a member's changes in order, each on its own, or with those of the same action next to
 *  it, all or none, and says what became of each. One sent before gets the same answer again. One
 *  that needs a line another device holds waits, with those that build on it. */
export function applyChanges(
  storage: DurableObjectStorage,
  memberId: string,
  changes: readonly Change[],
  now: number,
  heldElsewhere: ReadonlySet<string> = new Set(),
): ChangeResult[] {
  const { sql } = storage;
  sql.exec("DELETE FROM changes WHERE received_at <= ?", now - changesRemembered);
  const waiting = new Set<string>();
  return actionsIn(changes).flatMap((action) => {
    const answered = action.map(({ changeId }) => outcomeOf(sql, changeId));
    if (answered.every((outcome) => outcome !== null)) return answered;
    const answerAll = (answer: (change: Change) => ChangeResult) =>
      action.map((change, index) => answered[index] ?? answer(change));
    try {
      if (action.some(({ change }) => buildsOn(change, waiting))) throw new HeldElsewhere();
      return storage.transactionSync(() =>
        answerAll((change) => applyOne(change, { sql, memberId, now, heldElsewhere })),
      );
    } catch (error) {
      if (error instanceof HeldElsewhere) {
        for (const { change } of action) for (const id of idsChangedBy(change)) waiting.add(id);
        return answerAll(({ changeId }) => resultOf(changeId, "held"));
      }
      if (!(error instanceof Refusal)) throw error;
      return storage.transactionSync(() =>
        answerAll(({ changeId }) => remember(sql, changeId, now, { refused: error.message })),
      );
    }
  });
}

/** Makes changes in order, now, that no device sends again, so what became of them isn't remembered.
 *  The first that can't be made throws its `Refusal` or `HeldElsewhere`, and the caller's transaction
 *  has to undo the others. */
export function makeChanges(
  changes: readonly ChangeValue[],
  from: Pick<Act, "sql" | "memberId" | "now" | "heldElsewhere">,
): void {
  for (const change of changes) {
    applyValue({ ...from, at: from.now, changeId: newId(), seq: nextSeq(from.sql) }, change);
  }
}

function actionsIn(changes: readonly Change[]): Change[][] {
  const actions: Change[][] = [];
  for (const change of changes) {
    const last = actions.at(-1);
    if (last && change.actionId !== "" && last[0]?.actionId === change.actionId) last.push(change);
    else actions.push([change]);
  }
  return actions;
}

function applyOne(
  { changeId, at, change }: Change,
  from: Pick<Act, "sql" | "memberId" | "now" | "heldElsewhere">,
): ChangeResult {
  const { sql, now } = from;
  if (!isId(changeId)) refuse("A change's id must be a UUID version 7.");
  if (!at) return refuse("A change must say when it was made.");
  const seq = nextSeq(sql);
  applyValue({ ...from, at: Math.min(timestampMs(at), now), changeId, seq }, change);
  return remember(sql, changeId, now, { seq });
}

function outcomeOf(sql: SqlStorage, changeId: string): ChangeResult | null {
  const known = first<{ seq: number; refused: string | null }>(
    sql,
    "SELECT seq, refused FROM changes WHERE id = ?",
    changeId,
  );
  if (!known) return null;
  return resultOf(changeId, known.refused === null ? known : { refused: known.refused });
}

type Outcome = { seq: number } | { refused: string };

function remember(sql: SqlStorage, id: string, now: number, outcome: Outcome): ChangeResult {
  if (isId(id)) {
    const refused = "refused" in outcome ? outcome.refused : null;
    const seq = "seq" in outcome ? outcome.seq : 0;
    sql.exec(
      "INSERT OR IGNORE INTO changes (id, received_at, seq, refused) VALUES (?, ?, ?, ?)",
      id,
      now,
      seq,
      refused,
    );
  }
  return resultOf(id, outcome);
}

function resultOf(changeId: string, outcome: Outcome | "held"): ChangeResult {
  if (outcome === "held") {
    return create(ChangeResultSchema, { changeId, result: { case: "held", value: {} } });
  }
  return create(ChangeResultSchema, {
    changeId,
    result:
      "seq" in outcome
        ? { case: "seq", value: BigInt(outcome.seq) }
        : { case: "refused", value: outcome.refused },
  });
}

type Known = Extract<Change["change"], { case: string }>;

const appliers: { [Each in Known as Each["case"]]: (act: Act, change: Each["value"]) => void } = {
  itemCreate: createItem,
  itemSetTitle: setTitle,
  itemSetTask: setTask,
  itemSetWhen: setWhen,
  itemSetRepeat: setRepeat,
  itemSetIcon: setIcon,
  itemTick: tick,
  itemUntick: untick,
  itemTurnIntoText: turnIntoText,
  lineCreate: createLine,
  lineSetText: setText,
  lineSetKind: setKind,
  lineTurnIntoItem: turnIntoItem,
  move: move,
  delete: remove,
  restore: restore,
  spaceCreate: createSpace,
  spaceSetShared: setShared,
  spaceSetColour: setColour,
  spaceSetArchived: setArchived,
  spaceSetShowDone: setShowDone,
  spaceSetPosition: setPosition,
  paintSet: setPaint,
  budgetSetAmount: setAmount,
  budgetSetKind: setBudgetKind,
  debtSetStatement: setStatement,
  debtDeleteStatement: deleteStatement,
  draftCreate: createDraft,
  draftRename: renameDraft,
  draftChange: changeDraft,
  draftUndoChange: undoDraftChange,
  draftUndoStatement: undoDraftStatement,
  draftDiscard: discardDraft,
  draftApply: applyDraft,
  draftFromVersion: draftFromVersion,
  occurrenceSet: setOccurrence,
  habitSetColour: setHabitColour,
  habitSetEnded: setHabitEnded,
  puzzleSetExplained: setExplained,
};

function applyValue(act: Act, change: Change["change"]): void {
  if (change.case === undefined) refuse("The household doesn't know this kind of change.");
  const apply = appliers[change.case] as (act: Act, value: Known["value"]) => void;
  apply(act, change.value);
}

function setPaint(act: Act, change: PaintSet): void {
  const { paint } = change;
  if (!paint) refuse("The change has no mix of paint.");
  const columns = "SELECT paint, set_at FROM household";
  const household = act.sql.exec<{ paint: string; set_at: string }>(columns).one();
  const value = wholePaint(paint, JSON.parse(household.paint) as SomePaint);
  refuseFor(paintProblem(value));
  const setAt = setAtOf(household);
  if (!wins(act, setAt, "paint")) return;
  act.sql.exec(
    "UPDATE household SET paint = ?, set_at = ?, seq = ?",
    JSON.stringify(value),
    JSON.stringify(setAt),
    act.seq,
  );
}
