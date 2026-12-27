import {
  defaultMemberColour,
  freeSpaceName,
  isPosition,
  isSpaceColour,
  nameClashProblem,
  newId,
  puzzleColour,
  spaceNameProblem,
} from "@foyer/shared";
import { RowKind } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import {
  type SpaceCreate,
  SpaceKind,
  type SpaceSetArchived,
  type SpaceSetColour,
  type SpaceSetPosition,
  type SpaceSetShared,
  type SpaceSetShowDone,
} from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { type Act, finds, first, insert, refuse, refuseFor, type SetAt, update, wins } from "./act";
import { currencyOfLanguages } from "./currency";
import { itemFor, markGone, refuseUsedId, type StoredItem, setAtOf, write } from "./things";

const fixedRules = "The Inbox, the Budget and Habits can't change like other spaces.";

/** Adds a member who joined, with a colour, their Inbox, and their Habits with the daily puzzle in it.
 *  Does nothing but take their name for one who's here already. */
export function join(sql: SqlStorage, member: { id: string; name: string }, now: number): void {
  const known = first<{ name: string }>(sql, "SELECT name FROM members WHERE id = ?", member.id);
  if (known?.name === member.name) return;
  const seq = nextSeq(sql);
  if (known) {
    sql.exec("UPDATE members SET name = ?, seq = ? WHERE id = ?", member.name, seq, member.id);
    return;
  }
  const taken = sql.exec<{ colour: string }>("SELECT colour FROM members").toArray();
  const colour = defaultMemberColour(taken.map((each) => each.colour));
  insert(sql, "members", { ...member, colour, seq });

  const heldElsewhere = new Set<string>();
  const act = { sql, memberId: member.id, at: now, changeId: newId(), now, seq, heldElsewhere };
  addSpace(act, newId(), { kind: SpaceKind.INBOX, name: "", colour: "" });
  const habits = newId();
  addSpace(act, habits, { kind: SpaceKind.HABITS, name: "", colour: "" });
  addPuzzle(act, habits);
}

/** Sets the household's currency from the languages a member's sign-in or device asked for, unless
 *  it has one, which never changes. */
export function takeCurrency(sql: SqlStorage, acceptLanguage: string | null): void {
  if (!finds(sql, "SELECT 1 FROM household WHERE currency = ''")) return;
  const currency = currencyOfLanguages(acceptLanguage);
  if (!currency) return;
  const seq = nextSeq(sql);
  sql.exec("UPDATE household SET currency = ?, seq = ?", currency, seq);
}

/** Gives the household's next number, which everything a change touches takes. */
export function nextSeq(sql: SqlStorage): number {
  return sql
    .exec<{ seq: number }>("UPDATE household SET last_seq = last_seq + 1 RETURNING last_seq AS seq")
    .one().seq;
}

/** Makes a space, private to the member. A name another space they see has is numbered. */
export function createSpace(act: Act, change: SpaceCreate): void {
  refuseUsedId(act, change.spaceId);
  const name = change.name.trim();
  refuseFor(spaceNameProblem(name));
  refuseNotColour(change.colour);
  const taken = spacesSeen(act.sql, act.memberId).map((space) => space.name);
  const { colour } = change;
  addSpace(act, change.spaceId, {
    kind: SpaceKind.ORDINARY,
    name: freeSpaceName(name, taken),
    colour,
  });
}

/** Renames a space, unless a later change won, or with `follows`, always, to a name no other space
 *  the member sees has. */
export function renameSpace(
  act: Act,
  space: StoredItem,
  name: string,
  takes: typeof wins = wins,
): void {
  refuseFixed(space);
  const others = spacesSeen(act.sql, act.memberId).filter(({ id }) => id !== space.id);
  refuseFor(spaceNameProblem(name) ?? nameClashProblem(name, others));
  const setAt = setAtOf(space);
  if (takes(act, setAt, "title")) write(act, "items", space.id, setAt, { title: name });
}

/** Shares a space with everyone, numbering a name another space has, or makes one that holds nothing
 *  private again. Nothing inside it is rewritten: its row says when it was shared, so devices know to
 *  fetch what's in it. */
export function setShared(act: Act, change: SpaceSetShared): void {
  const space = spaceFor(act, change.spaceId);
  if (!space) return;
  refuseFixed(space);
  if (space.owner_id !== act.memberId) refuse("Only its owner can change who sees a space.");
  if ((space.shared !== 0) === change.shared) return;
  const holds = finds(
    act.sql,
    `SELECT 1 FROM items WHERE parent_id = ?1 AND deleted_at IS NULL
     UNION ALL SELECT 1 FROM lines WHERE parent_id = ?1 AND deleted_at IS NULL`,
    space.id,
  );
  if (!change.shared && holds)
    refuse("A shared space that holds something can't be private again.");
  const values = { shared: change.shared ? 1 : 0, shared_seq: change.shared ? act.seq : 0 };
  if (!setValue(act, space, "shared", values)) return;
  if (change.shared) {
    const title = freeSpaceName(space.title, otherNames(act.sql, space.id));
    if (title !== space.title) update(act.sql, "items", space.id, { title });
  } else {
    markGone(act, RowKind.ITEM, [space.id], space, { butOwner: true });
  }
}

/** Changes a space's colour. The Inbox and Habits have none, and the Budget is always ochre. */
export function setColour(act: Act, change: SpaceSetColour): void {
  refuseNotColour(change.colour);
  const space = spaceFor(act, change.spaceId);
  if (!space) return;
  refuseFixed(space);
  setValue(act, space, "colour", { colour: change.colour });
}

/** Archives a space, or restores it. */
export function setArchived(act: Act, change: SpaceSetArchived): void {
  const space = spaceFor(act, change.spaceId, { inArchived: true });
  if (!space) return;
  refuseFixed(space);
  setValue(act, space, "archived", { archived: change.archived ? 1 : 0 });
}

/** Shows or hides a space's done tasks. */
export function setShowDone(act: Act, change: SpaceSetShowDone): void {
  const space = spaceFor(act, change.spaceId);
  if (!space) return;
  refuseFixed(space);
  setValue(act, space, "show_done", { show_done: change.showDone ? 1 : 0 });
}

/** Changes where a space is in the member's own order. */
export function setPosition(act: Act, change: SpaceSetPosition): void {
  if (!isPosition(change.position)) refuse("That isn't a position.");
  const space = spaceFor(act, change.spaceId, { inArchived: true });
  if (!space) return;
  refuseFixed(space);
  const last = first<{ set_at: string }>(
    act.sql,
    "SELECT set_at FROM space_positions WHERE member_id = ? AND space_id = ?",
    act.memberId,
    space.id,
  );
  const setAt: SetAt = last ? setAtOf(last) : {};
  if (!wins(act, setAt, "position")) return;
  act.sql.exec(
    `INSERT OR REPLACE INTO space_positions (member_id, space_id, position, set_at, seq)
     VALUES (?, ?, ?, ?, ?)`,
    act.memberId,
    space.id,
    change.position,
    JSON.stringify(setAt),
    act.seq,
  );
}

type SeenSpace = { id: string; name: string; archived: boolean };

function spacesSeen(sql: SqlStorage, memberId: string): SeenSpace[] {
  return sql
    .exec<{ id: string; name: string; archived: number }>(
      `SELECT items.id, items.title AS name, spaces.archived
       FROM spaces JOIN items ON items.id = spaces.item_id
       WHERE spaces.kind = ${SpaceKind.ORDINARY} AND (spaces.shared = 1 OR spaces.owner_id = ?)`,
      memberId,
    )
    .toArray()
    .map((space) => ({ ...space, archived: space.archived !== 0 }));
}

function otherNames(sql: SqlStorage, spaceId: string): string[] {
  return sql
    .exec<{ name: string }>(
      `SELECT items.title AS name FROM spaces JOIN items ON items.id = spaces.item_id
       WHERE spaces.kind = ${SpaceKind.ORDINARY} AND spaces.item_id != ?`,
      spaceId,
    )
    .toArray()
    .map(({ name }) => name);
}

function addSpace(
  act: Act,
  id: string,
  { kind, name, colour }: { kind: SpaceKind; name: string; colour: string },
): void {
  insert(act.sql, "items", {
    id,
    space_id: id,
    position: "",
    title: name,
    created_by: act.memberId,
    created_at: act.at,
    seq: act.seq,
  });
  insert(act.sql, "spaces", { item_id: id, kind, owner_id: act.memberId, shared: 0, colour });
}

function addPuzzle(act: Act, habits: string): void {
  const id = newId();
  insert(act.sql, "items", {
    id,
    parent_id: habits,
    space_id: habits,
    position: "",
    title: "",
    created_by: act.memberId,
    created_at: act.at,
    seq: act.seq,
  });
  insert(act.sql, "habits", { item_id: id, colour: puzzleColour, puzzle_of: act.memberId });
}

function spaceFor(act: Act, id: string, options?: { inArchived: boolean }): StoredItem | null {
  const space = itemFor(act, id, options);
  if (space && space.parent_id !== null) refuse("That isn't a space.");
  return space;
}

function setValue(
  act: Act,
  space: StoredItem,
  value: string,
  columns: Record<string, SqlStorageValue>,
): boolean {
  const setAt = setAtOf(space);
  if (!wins(act, setAt, value)) return false;
  const names = Object.keys(columns).map((column) => `${column} = ?`);
  act.sql.exec(
    `UPDATE spaces SET ${names.join(", ")} WHERE item_id = ?`,
    ...Object.values(columns),
    space.id,
  );
  write(act, "items", space.id, setAt, {});
  return true;
}

/** Refuses the Inbox, the Budget and Habits, whose rules are fixed. */
export function refuseFixed(space: StoredItem): void {
  if (space.space_kind !== SpaceKind.ORDINARY) refuse(fixedRules);
}

/** Refuses a colour that isn't in the palette. */
export function refuseNotColour(colour: string): void {
  if (!isSpaceColour(colour)) refuse("There's no such colour.");
}
