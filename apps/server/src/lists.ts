import { isId, itemTitleProblem, listLinePositionProblem, listLineProblem } from "@foyer/shared";
import type {
  ListLineCreate,
  ListLineDelete,
  ListLineEdit,
  ListLineMove,
  ListLineToTask,
  TaskToListLine,
} from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import { type Applied, isLater, type Setter } from "./changes";
import { findItem, idWasUsed, insertItem, itemFor, sees } from "./items";
import { nextSeq, type RowKey } from "./rows";
import { canSee } from "./spaces";

/** Adds a line to a space's list, at the top or under an item in the same space, which the member
 *  sees. Adding a line under a deleted item has no effect, as the line would be deleted with it. */
export function createListLine(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  line: ListLineCreate,
): Applied {
  if (!isId(line.lineId)) return { refused: "A line's id must be a UUID version 7." };
  if (idWasUsed(sql, line.lineId)) {
    return { refused: "A line or an item with this id already exists." };
  }
  const problem = listLinePositionProblem(line.position) ?? listLineProblem(line.markdown);
  if (problem) return { refused: problem };
  if (!canSee(sql, memberId, line.spaceId)) return { refused: "There's no such space." };
  const key: RowKey = { kind: "list_line", id: line.lineId };
  const parent = parentFor(sql, memberId, line.spaceId, line.parentId);
  if ("refused" in parent) return parent;
  if ("gone" in parent) return { seq: nextSeq(sql), changed: [], unchanged: [key] };

  const seq = nextSeq(sql);
  insertLine(sql, {
    id: line.lineId,
    spaceId: line.spaceId,
    parentId: parent.parentId,
    position: line.position,
    markdown: line.markdown,
    createdBy: memberId,
    createdAt: setter.at,
    setter,
    seq,
  });
  return { seq, changed: [key], unchanged: [] };
}

/** Changes a line's text, unless a later change won. Editing a deleted line has no effect. */
export function editListLine(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  edit: ListLineEdit,
): Applied {
  const problem = listLineProblem(edit.markdown);
  if (problem) return { refused: problem };
  const found = lineFor(sql, memberId, edit.lineId);
  if (!("line" in found)) return found.applied;
  const { line } = found;
  const key: RowKey = { kind: "list_line", id: edit.lineId };
  if (!isLater(setter, { at: line.markdown_at, changeId: line.markdown_change_id })) {
    return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  }
  const seq = nextSeq(sql);
  sql.exec(
    `UPDATE list_lines SET markdown = ?, markdown_at = ?, markdown_change_id = ?, seq = ?
     WHERE id = ?`,
    edit.markdown,
    setter.at,
    setter.changeId,
    seq,
    edit.lineId,
  );
  return { seq, changed: [key], unchanged: [] };
}

/** Moves a line under another item in its space, or to the top, and among the lines and items
 *  there, unless a later move won. Moving a deleted line, or under a deleted item, does nothing. */
export function moveListLine(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  move: ListLineMove,
): Applied {
  const problem = listLinePositionProblem(move.position);
  if (problem) return { refused: problem };
  const found = lineFor(sql, memberId, move.lineId);
  if (!("line" in found)) return found.applied;
  const { line } = found;
  const key: RowKey = { kind: "list_line", id: move.lineId };
  const parent = parentFor(sql, memberId, line.space_id, move.parentId);
  if ("refused" in parent) return parent;
  if ("gone" in parent || !isLater(setter, { at: line.place_at, changeId: line.place_change_id })) {
    return { seq: nextSeq(sql), changed: [], unchanged: [key] };
  }
  const seq = nextSeq(sql);
  sql.exec(
    `UPDATE list_lines SET parent_id = ?, position = ?, place_at = ?, place_change_id = ?, seq = ?
     WHERE id = ?`,
    parent.parentId,
    move.position,
    setter.at,
    setter.changeId,
    seq,
    move.lineId,
  );
  return { seq, changed: [key], unchanged: [] };
}

/** Deletes a line, leaving a tombstone that the members who see its space receive. Deleting it
 *  again has no effect. */
export function deleteListLine(sql: SqlStorage, memberId: string, remove: ListLineDelete): Applied {
  const found = lineFor(sql, memberId, remove.lineId);
  if (!("line" in found)) return found.applied;
  const seq = nextSeq(sql);
  buryLine(sql, remove.lineId, found.line.owner_id, seq);
  return { seq, changed: [{ kind: "list_line", id: remove.lineId }], unchanged: [] };
}

/** Turns a line into a task with the same id, space, parent, position and creator, titled
 *  `title`. Only tasks and notes hold items, so a line under an event stays a line. Turning a
 *  deleted line has no effect. */
export function turnListLineIntoTask(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  turn: ListLineToTask,
): Applied {
  const title = turn.title.trim();
  const problem = itemTitleProblem(title);
  if (problem) return { refused: problem };
  const found = lineFor(sql, memberId, turn.lineId);
  if (!("line" in found)) return found.applied;
  const { line } = found;
  if (line.parent_id !== null && findItem(sql, line.parent_id)?.kind === "event") {
    return { refused: "Only tasks and notes can hold items." };
  }

  const seq = nextSeq(sql);
  buryLine(sql, turn.lineId, line.owner_id, seq);
  sql.exec("DELETE FROM tombstones WHERE kind = 'item' AND id = ?", turn.lineId);
  insertItem(sql, {
    itemId: turn.lineId,
    kind: "task",
    spaceId: line.space_id,
    title,
    description: "",
    date: null,
    time: null,
    createdBy: line.created_by,
    createdAt: line.created_at,
    setter,
    seq,
    place: { parentId: line.parent_id, position: line.position },
  });
  const changed: RowKey[] = [
    { kind: "list_line", id: turn.lineId },
    { kind: "item", id: turn.lineId },
  ];
  return { seq, changed, unchanged: [] };
}

const notPlain =
  "Only a task with nothing to lose can be turned into a line: no ticks, stickers, date, " +
  "description, page, or anything under it.";

/** Turns a task with nothing to lose into a line with the same id, space, parent, position and
 *  creator, holding `markdown`. Refused for any other item, so a tick or a sticker added on another
 *  device meanwhile is never lost. Turning a deleted task has no effect. */
export function turnTaskIntoListLine(
  sql: SqlStorage,
  memberId: string,
  setter: Setter,
  turn: TaskToListLine,
): Applied {
  const problem = listLineProblem(turn.markdown);
  if (problem) return { refused: problem };
  const found = itemFor(sql, memberId, turn.itemId);
  if (!("item" in found)) return found.applied;
  const { item } = found;
  if (item.kind !== "task") return { refused: "Only a task can be turned into a line." };
  const [task] = sql
    .exec<TaskToTurn>(
      `SELECT items.description, items.position, items.created_by, items.created_at,
         EXISTS (SELECT 1 FROM completions WHERE item_id = items.id)
         OR EXISTS (SELECT 1 FROM stickers WHERE item_id = items.id)
         OR EXISTS (SELECT 1 FROM pages WHERE item_id = items.id)
         OR EXISTS (SELECT 1 FROM items AS under WHERE under.parent_id = items.id)
         OR EXISTS (SELECT 1 FROM list_lines WHERE parent_id = items.id) AS holds
       FROM items WHERE items.id = ?`,
      turn.itemId,
    )
    .toArray();
  if (!task || task.holds || item.date !== null || task.description !== "") {
    return { refused: notPlain };
  }

  const seq = nextSeq(sql);
  sql.exec("DELETE FROM last_ticks WHERE item_id = ?", turn.itemId);
  sql.exec("DELETE FROM items WHERE id = ?", turn.itemId);
  sql.exec(
    "INSERT INTO tombstones (kind, id, visible_to, seq) VALUES ('item', ?, ?, ?)",
    turn.itemId,
    item.owner_id,
    seq,
  );
  sql.exec("DELETE FROM tombstones WHERE kind = 'list_line' AND id = ?", turn.itemId);
  insertLine(sql, {
    id: turn.itemId,
    spaceId: item.space_id,
    parentId: item.parent_id,
    position: task.position,
    markdown: turn.markdown,
    createdBy: task.created_by ?? memberId,
    createdAt: task.created_at,
    setter,
    seq,
  });
  const changed: RowKey[] = [
    { kind: "item", id: turn.itemId },
    { kind: "list_line", id: turn.itemId },
  ];
  return { seq, changed, unchanged: [] };
}

type TaskToTurn = {
  description: string;
  position: string;
  created_by: string | null;
  created_at: number;
  holds: number;
};

type LineRow = {
  space_id: string;
  parent_id: string | null;
  position: string;
  created_by: string;
  created_at: number;
  owner_id: string | null;
  space_kind: string;
  place_at: number;
  place_change_id: string;
  markdown_at: number;
  markdown_change_id: string;
};

function lineFor(
  sql: SqlStorage,
  memberId: string,
  lineId: string,
): { line: LineRow } | { applied: Applied } {
  const [line] = sql
    .exec<LineRow>(
      `SELECT list_lines.space_id, list_lines.parent_id, list_lines.position,
         list_lines.created_by, list_lines.created_at, spaces.owner_id,
         spaces.kind AS space_kind, list_lines.place_at, list_lines.place_change_id,
         list_lines.markdown_at, list_lines.markdown_change_id
       FROM list_lines JOIN spaces ON spaces.id = list_lines.space_id WHERE list_lines.id = ?`,
      lineId,
    )
    .toArray();
  if (line && sees(memberId, line)) return { line };
  const deleted =
    !line &&
    sql.exec("SELECT 1 FROM tombstones WHERE kind = 'list_line' AND id = ?", lineId).toArray()
      .length > 0;
  if (!deleted) return { applied: { refused: "There's no such line." } };
  const key: RowKey = { kind: "list_line", id: lineId };
  return { applied: { seq: nextSeq(sql), changed: [], unchanged: [key] } };
}

function parentFor(
  sql: SqlStorage,
  memberId: string,
  spaceId: string,
  parentId: string,
): { parentId: string | null } | { gone: true } | { refused: string } {
  if (parentId === "") return { parentId: null };
  const parent = findItem(sql, parentId);
  if (parent && canSee(sql, memberId, parent.spaceId)) {
    if (parent.spaceId !== spaceId) return { refused: "A line goes under an item in its space." };
    return { parentId };
  }
  const deleted =
    !parent &&
    sql.exec("SELECT 1 FROM tombstones WHERE kind = 'item' AND id = ?", parentId).toArray().length >
      0;
  return deleted ? { gone: true } : { refused: "There's no such item to go under." };
}

function insertLine(
  sql: SqlStorage,
  line: {
    id: string;
    spaceId: string;
    parentId: string | null;
    position: string;
    markdown: string;
    createdBy: string;
    createdAt: number;
    setter: Setter;
    seq: number;
  },
): void {
  const { at, changeId } = line.setter;
  sql.exec(
    `INSERT INTO list_lines (id, space_id, parent_id, position, place_at, place_change_id,
       markdown, markdown_at, markdown_change_id, created_by, created_at, seq)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    line.id,
    line.spaceId,
    line.parentId,
    line.position,
    at,
    changeId,
    line.markdown,
    at,
    changeId,
    line.createdBy,
    line.createdAt,
    line.seq,
  );
}

function buryLine(sql: SqlStorage, lineId: string, visibleTo: string | null, seq: number): void {
  sql.exec("DELETE FROM list_lines WHERE id = ?", lineId);
  sql.exec(
    "INSERT INTO tombstones (kind, id, visible_to, seq) VALUES ('list_line', ?, ?, ?)",
    lineId,
    visibleTo,
    seq,
  );
}
