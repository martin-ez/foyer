import { defaultSpaceColour, freeSpaceName, newId } from "@foyer/shared";
import { currencyOfLanguages } from "./currency";
import { nextSeq, type RowKey } from "./rows";

/** Gives a member who just joined their Inbox, and a personal space named "Personal" that they can
 *  rename, as part of the change numbered `seq`. The personal space is numbered, as in
 *  "Personal 2", when a shared space has that name, and takes the colour a new space would. */
export function createFirstSpaces(sql: SqlStorage, memberId: string, seq: number): void {
  const now = Date.now();
  const personal = {
    name: freeSpaceName("Personal", namesSeenBy(sql, memberId)),
    colour: defaultSpaceColour(coloursSeenBy(sql, memberId)),
  };
  for (const [kind, { name, colour }] of [
    ["inbox", { name: null, colour: "" }],
    ["personal", personal],
  ] as const) {
    sql.exec(
      `INSERT INTO spaces (id, kind, owner_id, name, created_by, created_at, seq, name_at, colour,
         colour_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      newId(),
      kind,
      memberId,
      name,
      memberId,
      now,
      seq,
      now,
      colour,
      now,
    );
  }
}

/** Sets the household's currency from the languages a member's sign-in or device asked for,
 *  unless it has one, and returns the Budget space's row, which carries it, if it changed. */
export function takeCurrency(sql: SqlStorage, acceptLanguage: string | null): RowKey[] {
  const { currency } = sql.exec<{ currency: string }>("SELECT currency FROM household").one();
  if (currency !== "") return [];
  const wanted = currencyOfLanguages(acceptLanguage);
  if (!wanted) return [];
  const seq = nextSeq(sql);
  sql.exec("UPDATE household SET currency = ?", wanted);
  return sql
    .exec<{ id: string }>("UPDATE spaces SET seq = ? WHERE kind = 'budget' RETURNING id", seq)
    .toArray()
    .map(({ id }): RowKey => ({ kind: "space", id }));
}

/** The colours of the spaces a member sees that aren't archived, which a new space's colour is
 *  worked out from: every shared space's, the Budget space's and their own personal spaces'. */
export function coloursSeenBy(sql: SqlStorage, memberId: string): string[] {
  return sql
    .exec<{ colour: string }>(
      `SELECT colour FROM spaces
       WHERE (kind IN ('shared', 'budget') OR (kind = 'personal' AND owner_id = ?))
         AND archived = 0`,
      memberId,
    )
    .toArray()
    .map(({ colour }) => colour);
}

/** Whether a member can see a space, and so its items: every member sees every shared space and
 *  the Budget space, and only its owner sees an Inbox or a personal space. False for a member or a
 *  space that doesn't exist. */
export function canSee(sql: SqlStorage, memberId: string, spaceId: string): boolean {
  return (
    sql
      .exec(
        `SELECT 1 FROM spaces JOIN members ON members.id = ?
         WHERE spaces.id = ? AND (spaces.owner_id IS NULL OR spaces.owner_id = members.id)`,
        memberId,
        spaceId,
      )
      .toArray().length > 0
  );
}

/** The names a new name mustn't clash with: those of the spaces a member sees, archived ones
 *  included, leaving out `except`. Others' personal spaces don't count, so that a refusal never
 *  reveals a private space's name. */
export function namesSeenBy(sql: SqlStorage, memberId: string, except = ""): string[] {
  return spacesSeenBy(sql, memberId, except).map(({ name }) => name);
}

/** The names of the spaces `namesSeenBy` gives, with whether each space is archived. */
export function spacesSeenBy(
  sql: SqlStorage,
  memberId: string,
  except = "",
): { name: string; archived: boolean }[] {
  return sql
    .exec<{ name: string; archived: number }>(
      `SELECT name, archived FROM spaces
       WHERE (kind IN ('shared', 'budget') OR (kind = 'personal' AND owner_id = ?)) AND id != ?`,
      memberId,
      except,
    )
    .toArray()
    .map(({ name, archived }) => ({ name, archived: archived !== 0 }));
}

/** What kind of space a space is, or null for one that doesn't exist. */
export function spaceKindOf(
  sql: SqlStorage,
  spaceId: string,
): "inbox" | "personal" | "shared" | "budget" | null {
  const [space] = sql
    .exec<{ kind: "inbox" | "personal" | "shared" | "budget" }>(
      "SELECT kind FROM spaces WHERE id = ?",
      spaceId,
    )
    .toArray();
  return space?.kind ?? null;
}
