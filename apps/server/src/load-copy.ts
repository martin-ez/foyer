import {
  type CopiesReader,
  chunkKey,
  type FileInCopy,
  fileKey,
  fromBase64,
  householdTables,
  type Manifest,
  manifestKey,
} from "./backups";
import { householdMigrations, migrate } from "./migrations";
import { inJson } from "./rows";

/** A copy being loaded into the household: its manifest, its tables in the order they load, and
 *  the next chunk to load. */
export type Loading = {
  name: string;
  manifest: Manifest;
  order: string[];
  table: number;
  chunk: number;
  loaded: number;
  chunks: number;
};

type Revocation = { refresh_token: string; tries: number; next_attempt_at: number };

const revocationsKey = "google_revocations kept";

type ForeignKey = { table: string; from: string; to: string | null };

/** A finished copy's manifest, or null for a copy that doesn't exist or isn't finished. */
export async function readManifest(bucket: CopiesReader, name: string): Promise<Manifest | null> {
  const object = await bucket.get(manifestKey(name));
  return object ? object.json<Manifest>() : null;
}

/** Empties the household's storage and remakes its tables as they were after the copy's last
 *  storage change, ready to load the copy's tables, each after those its rows refer to. Keeps the
 *  Google tokens waiting to be revoked for `putRevocationsBack`. */
export function startLoading(
  storage: DurableObjectStorage,
  name: string,
  manifest: Manifest,
): Loading {
  const { sql } = storage;
  storage.transactionSync(() => {
    keepRevocations(storage);
    sql.exec("PRAGMA defer_foreign_keys = on");
    for (const table of referredToFirst(sql, householdTables(sql)).reverse()) {
      sql.exec(`DROP TABLE "${table}"`);
    }
  });
  migrate(storage, householdMigrations.slice(0, manifest.migration));
  const tables = householdTables(sql).filter((table) => table !== "migrations");
  storage.transactionSync(() => {
    for (const table of referredToFirst(sql, tables).reverse()) sql.exec(`DELETE FROM "${table}"`);
  });
  const order = referredToFirst(
    sql,
    tables.filter((table) => (manifest.tables[table] ?? 0) > 0),
  );
  const chunks = order.reduce((sum, table) => sum + (manifest.tables[table] ?? 0), 0);
  return { name, manifest, order, table: 0, chunk: 1, loaded: 0, chunks };
}

/** Loads the next chunk of a copy, leaving out rows that refer to rows the copy doesn't hold, as
 *  when they changed while it was made. Returns where loading has got to, or null once every
 *  chunk is loaded. */
export async function loadNextChunk(
  storage: DurableObjectStorage,
  bucket: CopiesReader,
  loading: Loading,
): Promise<Loading | null> {
  let { table: index, chunk } = loading;
  while (index < loading.order.length && chunk > chunksOf(loading, index)) {
    index += 1;
    chunk = 1;
  }
  const table = loading.order[index];
  if (table === undefined) return null;
  const key = chunkKey(loading.name, table, chunk);
  const object = await bucket.get(key);
  if (!object) throw new Error(`The copy is missing ${key}.`);
  const rows = (await object.text())
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
  for (const row of rows) await readFiles(bucket, loading.name, row);

  const { sql } = storage;
  const blobs = blobColumns(sql, table);
  const keys = foreignKeys(sql, table);
  storage.transactionSync(() => {
    sql.exec("PRAGMA defer_foreign_keys = on");
    const rowids = rows.map((row) => insertRow(sql, table, row, blobs));
    for (const key of keys) {
      const to = key.to ?? primaryKeyOf(sql, key.table);
      sql.exec(
        `DELETE FROM "${table}" WHERE rowid IN ${inJson} AND "${key.from}" IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM "${key.table}" WHERE "${key.table}"."${to}" = "${table}"."${key.from}")`,
        JSON.stringify(rowids),
      );
    }
  });
  return { ...loading, table: index, chunk: chunk + 1, loaded: loading.loaded + 1 };
}

/** Finishes loading a copy: the household's sequence goes on from the copy's latest change, and
 *  the members whose Google tokens the copy left out are asked to connect Google again. */
export function finishLoading(storage: DurableObjectStorage, loading: Loading): void {
  const { sql } = storage;
  storage.transactionSync(() => {
    sql.exec("INSERT OR IGNORE INTO household (id, seq) VALUES (1, 0)");
    sql.exec("UPDATE household SET seq = max(seq, ?)", loading.manifest.seq);
    sql.exec(
      `UPDATE google_connections SET state = 'needs_reconnecting', access_token = NULL,
         access_token_expires_at = NULL
       WHERE refresh_token = ''`,
    );
  });
}

/** Puts back the Google tokens that were waiting to be revoked when loading a copy started, once
 *  every storage change has run. */
export function putRevocationsBack(storage: DurableObjectStorage): void {
  storage.transactionSync(() => {
    for (const waiting of storage.kv.get<Revocation[]>(revocationsKey) ?? []) {
      storage.sql.exec(
        `INSERT OR REPLACE INTO google_revocations (refresh_token, tries, next_attempt_at)
         VALUES (?, ?, ?)`,
        waiting.refresh_token,
        waiting.tries,
        waiting.next_attempt_at,
      );
    }
    storage.kv.delete(revocationsKey);
  });
}

function keepRevocations(storage: DurableObjectStorage): void {
  const { sql, kv } = storage;
  if (!householdTables(sql).includes("google_revocations")) return;
  const waiting = sql
    .exec<Revocation>("SELECT refresh_token, tries, next_attempt_at FROM google_revocations")
    .toArray();
  if (waiting.length === 0) return;
  kv.put(revocationsKey, [...(kv.get<Revocation[]>(revocationsKey) ?? []), ...waiting]);
}

async function readFiles(
  bucket: CopiesReader,
  name: string,
  row: Record<string, unknown>,
): Promise<void> {
  for (const [column, value] of Object.entries(row)) {
    if (!isFileInCopy(value)) continue;
    const key = fileKey(name, value.file);
    const object = await bucket.get(key);
    if (!object) throw new Error(`The copy is missing ${key}.`);
    row[column] = await object.arrayBuffer();
  }
}

function isFileInCopy(value: unknown): value is FileInCopy {
  return typeof value === "object" && value !== null && "file" in value;
}

function chunksOf(loading: Loading, index: number): number {
  return loading.manifest.tables[loading.order[index] ?? ""] ?? 0;
}

function insertRow(
  sql: SqlStorage,
  table: string,
  row: Record<string, unknown>,
  blobs: ReadonlySet<string>,
): number {
  const columns = Object.keys(row);
  const values = columns.map((column) => {
    const value = row[column];
    if (blobs.has(column) && typeof value === "string") return fromBase64(value);
    return value as SqlStorageValue;
  });
  const names = columns.map((column) => `"${column}"`).join(", ");
  const places = columns.map(() => "?").join(", ");
  return sql
    .exec<{ rowid: number }>(
      `INSERT OR REPLACE INTO "${table}" (${names}) VALUES (${places}) RETURNING rowid`,
      ...values,
    )
    .one().rowid;
}

function blobColumns(sql: SqlStorage, table: string): Set<string> {
  const columns = sql.exec<{ name: string; type: string }>(`PRAGMA table_info("${table}")`);
  return new Set(
    [...columns].filter(({ type }) => type.toUpperCase() === "BLOB").map(({ name }) => name),
  );
}

function primaryKeyOf(sql: SqlStorage, table: string): string {
  const columns = sql.exec<{ name: string; pk: number }>(`PRAGMA table_info("${table}")`);
  return [...columns].find(({ pk }) => pk === 1)?.name ?? "rowid";
}

function foreignKeys(sql: SqlStorage, table: string): ForeignKey[] {
  return sql
    .exec<ForeignKey>(`PRAGMA foreign_key_list("${table}")`)
    .toArray()
    .filter((key) => key.table !== table);
}

function referredToFirst(sql: SqlStorage, tables: readonly string[]): string[] {
  const waiting = new Map(
    tables.map((table) => [
      table,
      new Set(
        foreignKeys(sql, table)
          .map((key) => key.table)
          .filter((to) => tables.includes(to)),
      ),
    ]),
  );
  const ordered: string[] = [];
  while (waiting.size > 0) {
    const ready = [...waiting].find(([, needs]) => [...needs].every((to) => !waiting.has(to)));
    const [table] = ready ?? [...waiting][0] ?? [];
    if (table === undefined) break;
    ordered.push(table);
    waiting.delete(table);
  }
  return ordered;
}
