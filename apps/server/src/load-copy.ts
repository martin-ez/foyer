import {
  type CopiesReader,
  chunkKey,
  type FileInCopy,
  fileKey,
  finishedCopies,
  fromBase64,
  isCopyIn,
  type Manifest,
  manifestKey,
  tablesIn,
} from "./backups";

/** What loading a copy needs of the store it's loaded into. */
export type LoadedStore = {
  /** The folder of the bucket that the store's own copies are in, as copying them has it. */
  folder: string;
  /** How many storage changes the store's code has. */
  migrations: number;
  /** Makes the tables of an emptied store as they were after a storage change, by its number. */
  makeTables: (migration: number) => void;
  /** Called just before a copy replaces everything the store holds. */
  replacing: () => void;
  /** Called once everything the copy holds is in, with the number of its latest change, to run the
   *  storage changes newer than the copy's and to have devices download everything again. */
  filled: (seq: number) => void;
};

/** Where loading a copy into a store has got to, or why it can't. */
export type LoadingCopy = { problem: string } | { loaded: number; chunks: number; done: boolean };

/** What someone hears who needs the household while a copy loads. */
export const beingRestored = "The household is being restored. Try again in a few minutes.";

type Loading = {
  name: string;
  manifest: Manifest;
  order: string[];
  table: number;
  chunk: number;
  loaded: number;
  chunks: number;
};

type Revocation = Record<string, SqlStorageValue>;

const revocationsKey = "google_revocations kept";

type ForeignKey = { table: string; from: string; to: string | null };

type Restoring = { name: string; loading?: Loading };

const restoringKey = "restoring";

/** Loads finished copies of a store from R2 in place of everything it holds. The store can't be used
 *  from the first step until the last. */
export class CopyLoader {
  readonly #storage: DurableObjectStorage;
  readonly #bucket: CopiesReader | undefined;
  readonly #store: LoadedStore;

  constructor(storage: DurableObjectStorage, bucket: CopiesReader | undefined, store: LoadedStore) {
    this.#storage = storage;
    this.#bucket = bucket;
    this.#store = store;
  }

  /** Whether the store holds only part of a copy, and can't be used until it holds all of it. */
  get isLoading(): boolean {
    return this.#storage.kv.get(restoringKey) !== undefined;
  }

  /** The names of the store's finished copies that can be loaded, newest first. */
  async copies(): Promise<string[]> {
    return this.#bucket ? finishedCopies(this.#bucket, this.#store.folder) : [];
  }

  /** Takes the next step of loading a copy: the first empties the store, each next loads a chunk, and
   *  the last makes it usable again. Naming another copy starts again with it. */
  async load(name: string): Promise<LoadingCopy> {
    const bucket = this.#bucket;
    if (!bucket) return { problem: "This backend has no copies to load." };
    const { kv } = this.#storage;
    const restoring = kv.get<Restoring>(restoringKey);
    const loading = restoring?.name === name ? restoring.loading : undefined;
    if (!loading) return this.#start(bucket, name);
    const next = await loadNextChunk(this.#storage, bucket, loading);
    if (next) {
      kv.put(restoringKey, { name, loading: next } satisfies Restoring);
      return { loaded: next.loaded, chunks: next.chunks, done: false };
    }
    this.#store.filled(loading.manifest.seq);
    putRevocationsBack(this.#storage);
    kv.delete(restoringKey);
    return { loaded: loading.chunks, chunks: loading.chunks, done: true };
  }

  async #start(bucket: CopiesReader, name: string): Promise<LoadingCopy> {
    const { folder, migrations, replacing } = this.#store;
    const manifest = isCopyIn(folder, name) ? await readManifest(bucket, name) : null;
    if (!manifest) {
      const finished = await finishedCopies(bucket, folder);
      const listed =
        finished.length > 0
          ? `The finished copies of the store it uses are ${finished.join(", ")}.`
          : "There are no finished copies of the store it uses.";
      return { problem: `The household can't load a copy named “${name}”. ${listed}` };
    }
    if (manifest.migration > migrations) {
      return { problem: "That copy was made by newer code than this backend runs." };
    }
    const { kv } = this.#storage;
    replacing();
    kv.put(restoringKey, { name } satisfies Restoring);
    const loading = startLoading(this.#storage, this.#store, name, manifest);
    kv.put(restoringKey, { name, loading } satisfies Restoring);
    return { loaded: 0, chunks: loading.chunks, done: false };
  }
}

async function readManifest(bucket: CopiesReader, name: string): Promise<Manifest | null> {
  const object = await bucket.get(manifestKey(name));
  return object ? object.json<Manifest>() : null;
}

function startLoading(
  storage: DurableObjectStorage,
  store: LoadedStore,
  name: string,
  manifest: Manifest,
): Loading {
  const { sql } = storage;
  storage.transactionSync(() => {
    keepRevocations(storage);
    sql.exec("PRAGMA defer_foreign_keys = on");
    for (const table of referredToFirst(sql, tablesIn(sql)).reverse()) {
      sql.exec(`DROP TABLE "${table}"`);
    }
  });
  store.makeTables(manifest.migration);
  const tables = tablesIn(sql).filter((table) => table !== "migrations");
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

async function loadNextChunk(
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
        `DELETE FROM "${table}" WHERE rowid IN (SELECT value FROM json_each(?)) AND "${key.from}" IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM "${key.table}" WHERE "${key.table}"."${to}" = "${table}"."${key.from}")`,
        JSON.stringify(rowids),
      );
    }
  });
  return { ...loading, table: index, chunk: chunk + 1, loaded: loading.loaded + 1 };
}

function putRevocationsBack(storage: DurableObjectStorage): void {
  storage.transactionSync(() => {
    for (const waiting of storage.kv.get<Revocation[]>(revocationsKey) ?? []) {
      const columns = Object.keys(waiting);
      storage.sql.exec(
        `INSERT OR REPLACE INTO google_revocations (${columns.join(", ")})
         VALUES (${columns.map(() => "?").join(", ")})`,
        ...Object.values(waiting),
      );
    }
    storage.kv.delete(revocationsKey);
  });
}

function keepRevocations(storage: DurableObjectStorage): void {
  const { sql, kv } = storage;
  if (!tablesIn(sql).includes("google_revocations")) return;
  const waiting = sql.exec<Revocation>("SELECT * FROM google_revocations").toArray();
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
