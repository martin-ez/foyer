/** A change being applied: whose it is, when they made it, its id, the household's clock, the number
 *  everything it touches takes, and the ids of the lines other devices hold. */
export type Act = {
  sql: SqlStorage;
  memberId: string;
  at: number;
  changeId: string;
  now: number;
  seq: number;
  heldElsewhere: ReadonlySet<string>;
};

/** Why the household won't make a change, as a sentence for whoever made it. Throwing one undoes
 *  everything the change did. */
export class Refusal extends Error {}

/** That a change has to wait for someone to leave a line, with its id when that's known. Throwing one
 *  undoes everything the change did. */
export class HeldElsewhere extends Error {
  readonly lineId: string;

  constructor(lineId = "") {
    super();
    this.lineId = lineId;
  }
}

/** Makes the change being applied wait while another device holds one of these lines. */
export function waitFor(act: Act, ids: readonly string[]): void {
  const held = ids.find((id) => act.heldElsewhere.has(id));
  if (held !== undefined) throw new HeldElsewhere(held);
}

/** Refuses the change being applied. */
export function refuse(why: string): never {
  throw new Refusal(why);
}

/** Refuses the change being applied if there's a problem with it. */
export function refuseFor(problem: string | null): void {
  if (problem !== null) refuse(problem);
}

/** When each value of a thing was last set, by the clock of the device that set it, and by which
 *  change. A value nobody has set since the thing was made isn't in it. */
export type SetAt = Record<string, [at: number, changeId: string]>;

/** Whether a change to a value wins over the last one, being made later, and if so notes it in
 *  `setAt`. Of two made at the same time, the one with the larger id wins. */
export function wins(act: Act, setAt: SetAt, value: string): boolean {
  const last = setAt[value];
  if (last && (act.at < last[0] || (act.at === last[0] && act.changeId < last[1]))) return false;
  setAt[value] = [act.at, act.changeId];
  return true;
}

/** Notes in `setAt` a change to a value that was made knowing the last one, so it always wins,
 *  whatever the clock of the device that made it says. */
export function follows(act: Act, setAt: SetAt, value: string): true {
  setAt[value] = [Math.max(act.at, setAt[value]?.[0] ?? 0), act.changeId];
  return true;
}

/** The first row a query finds, or null. */
export function first<Row extends Record<string, SqlStorageValue>>(
  sql: SqlStorage,
  query: string,
  ...values: SqlStorageValue[]
): Row | null {
  return sql.exec<Row>(query, ...values).toArray()[0] ?? null;
}

/** Whether a query finds anything. */
export function finds(sql: SqlStorage, query: string, ...values: SqlStorageValue[]): boolean {
  const { found } = sql
    .exec<{ found: number }>(`SELECT EXISTS (${query}) AS found`, ...values)
    .one();
  return found !== 0;
}

/** Adds a row to a table. */
export function insert(sql: SqlStorage, table: string, row: Record<string, SqlStorageValue>): void {
  const columns = Object.keys(row);
  sql.exec(
    `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
    ...Object.values(row),
  );
}

/** Changes the columns given of the row with an id. */
export function update(
  sql: SqlStorage,
  table: string,
  id: string,
  row: Record<string, SqlStorageValue>,
): void {
  const columns = Object.keys(row).map((column) => `${column} = ?`);
  sql.exec(`UPDATE ${table} SET ${columns.join(", ")} WHERE id = ?`, ...Object.values(row), id);
}

/** A condition that a column is one of the values of a JSON array bound to it. */
export const inJson = "IN (SELECT value FROM json_each(?))";
