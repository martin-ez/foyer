const hour = 60 * 60 * 1000;
const day = 24 * hour;

/** How long after a copy starts the next one is due, at the quiet hour. */
export const copyInterval = 7 * day;

/** How many finished copies are kept. Older ones, and unfinished ones, are deleted. */
export const keptCopies = 4;

/** The hour copies start at, in the time zone of the household's first Google connection, or UTC
 *  without one. */
export const quietHour = 3;

/** The most a chunk of a copy holds: rows, and bytes of JSON lines and of the files its rows name.
 *  A chunk always holds at least one row, whatever its files take. */
export const chunkLimits = { rows: 500, bytes: 512 * 1024 };

/** The largest blob a row holds in base64. A larger one, such as a picture, is a file of its own. */
export const inlineBlobLimit = 64 * 1024;

/** How long a store waits to try a step of a copy again after one fails. */
export const copyRetryDelay = 15 * 60 * 1000;

/** What copying needs to know of a store: the folder of the bucket that its copies are in, ending in
 *  a slash, or empty for the bucket itself, and the number of its latest change. A copy's name starts
 *  with its store's folder, so the stores' copies are never mistaken for each other. */
export type CopiedStore = { folder: string; latestSeq: (sql: SqlStorage) => number };

/** What a finished copy holds, written last as `<name>/manifest.json`: the store's latest change and
 *  storage change, each table's number of chunks, and when the copy was made. */
export type Manifest = {
  seq: number;
  migration: number;
  tables: Record<string, number>;
  startedAt: string;
  finishedAt: string;
};

/** What reading copies needs of their bucket, so that loading one can never change it. */
export type CopiesReader = Pick<R2Bucket, "get" | "head" | "list">;

/** What a copied row holds in place of a blob that is a file of its own: which of the copy's
 *  files it is. */
export type FileInCopy = { file: string };

type Row = Record<string, SqlStorageValue>;

type CopiedFile = { path: string; bytes: ArrayBuffer };

type Copying = {
  name: string;
  startedAt: number;
  migration: number;
  tables: string[];
  table: number;
  afterRowid: number;
  chunks: Record<string, number>;
};

type CopyState = { nextAt: number; copying?: Copying; cleaning?: boolean; asked?: string };

/** What became of a copy the owner asked for: its name once it's finished, whether it's still being
 *  made, or why there's none. */
export type AskedCopy = { done: string } | { copying: string } | { problem: string };

const stateKey = "backups";
const noCopies = { problem: "This backend makes no copies." };
const rowidColumn = "rowid_in_copy";

const leftOutOfCopies: ReadonlySet<string> = new Set(["google_revocations", "other_events"]);

/** Whether this is a preview that was deployed to hold a copy of the household's data. */
export function holdsCopy(bindings: Env): boolean {
  return bindings.HOLDS_COPY === "1";
}

/** The buckets a backend was given: the one it copies to, which previews don't have, and the one it
 *  loads copies from, which only a preview deployed to hold a copy has. */
export function copyBuckets(bindings: Env): { copyTo?: R2Bucket; loadFrom?: CopiesReader } {
  const { BACKUPS, COPIES } = bindings as { BACKUPS?: R2Bucket; COPIES?: CopiesReader };
  return { copyTo: BACKUPS, loadFrom: BACKUPS ?? (holdsCopy(bindings) ? COPIES : undefined) };
}

/** A store's tables, by name, leaving out SQLite's and Cloudflare's own. */
export function tablesIn(sql: SqlStorage): string[] {
  return sql
    .exec<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table'
       AND substr(name, 1, 7) != 'sqlite_' AND substr(name, 1, 4) != '_cf_' ORDER BY name`,
    )
    .toArray()
    .map(({ name }) => name);
}

/** The number of the last storage change a store ran. */
export function lastMigration(sql: SqlStorage): number {
  return (
    sql.exec<{ number: number | null }>("SELECT max(number) AS number FROM migrations").one()
      .number ?? 0
  );
}

/** Where a chunk of a copy is kept: chunks of each table are numbered from 1. */
export function chunkKey(name: string, table: string, chunk: number): string {
  return `${name}/${table}/${chunk}.jsonl`;
}

/** Where one of a copy's files is kept. */
export function fileKey(name: string, path: string): string {
  return `${name}/files/${path}`;
}

/** Where a copy's manifest is kept. A copy without one is unfinished. */
export function manifestKey(name: string): string {
  return `${name}/manifest.json`;
}

/** Whether a name is one that a store's copies have: its folder, then the day the copy started, with
 *  a number when it isn't that day's first. */
export function isCopyIn(folder: string, name: string): boolean {
  return name.startsWith(folder) && /^\d{4}-\d{2}-\d{2}(-\d+)?$/.test(name.slice(folder.length));
}

/** The names of a store's finished copies in the bucket, newest first. */
export async function finishedCopies(bucket: CopiesReader, folder: string): Promise<string[]> {
  return (await copiesIn(bucket, folder)).finished;
}

/** Copies a store to R2 every `copyInterval`, at the quiet hour, a chunk at each run of its alarm,
 *  then deletes its copies no longer kept. Without a bucket to write to, as on previews, it does
 *  nothing. The store runs `work` when `nextAt` says. */
export class Backups {
  readonly #storage: DurableObjectStorage;
  readonly #bucket: R2Bucket | undefined;
  readonly #store: CopiedStore;
  #notBefore = 0;

  constructor(storage: DurableObjectStorage, bucket: R2Bucket | undefined, store: CopiedStore) {
    this.#storage = storage;
    this.#bucket = bucket;
    this.#store = store;
  }

  /** When the next step of copying is due, in milliseconds since 1970, or null when nothing is ever
   *  copied. */
  nextAt(): number | null {
    if (!this.#bucket) return null;
    const { copying, cleaning, nextAt } = this.#state();
    return Math.max(this.#notBefore, copying || cleaning ? Date.now() : nextAt);
  }

  /** Takes the next step, if one is due: copies one chunk, writes a copy's manifest, or deletes a
   *  batch of copies no longer kept. A step that fails is tried again later. */
  async work(): Promise<void> {
    const bucket = this.#bucket;
    if (!bucket || Date.now() < this.#notBefore) return;
    try {
      await this.#step(bucket);
    } catch (error) {
      console.error(`Copying the household failed: ${error}`);
      this.#notBefore = Date.now() + copyRetryDelay;
    }
  }

  /** Has a copy that's being made start again, as once the store holds something else. */
  startAgain(): void {
    const state = this.#storage.kv.get<CopyState>(stateKey);
    if (!state?.copying) return;
    const { name, startedAt } = state.copying;
    const copying = startCopy(this.#storage.sql, name, startedAt);
    this.#storage.kv.put(stateKey, { ...state, copying } satisfies CopyState);
  }

  /** Forgets any copy that's being made and when the next is due, so that the next one is the first
   *  again, as when the household starts to use the store. */
  forget(): void {
    this.#storage.kv.delete(stateKey);
  }

  /** Starts a copy now, whenever the next one is due, unless one asked for is still being made. It's
   *  named by the day, and numbered from 2 when that day has a finished copy already. */
  async startNow(): Promise<AskedCopy> {
    const bucket = this.#bucket;
    if (!bucket) return noCopies;
    const { asked, copying } = this.#state();
    if (asked !== undefined && copying?.name === asked) return { copying: asked };
    const now = Date.now();
    const first = this.#nameAt(now);
    let name = first;
    for (let number = 2; await bucket.head(manifestKey(name)); number++) {
      name = `${first}-${number}`;
    }
    this.#storage.kv.put(stateKey, {
      nextAt: this.#state().nextAt,
      copying: startCopy(this.#storage.sql, name, now),
      asked: name,
    } satisfies CopyState);
    this.#notBefore = 0;
    return { copying: name };
  }

  /** What became of the last copy that `startNow` started. */
  asked(): AskedCopy {
    if (!this.#bucket) return noCopies;
    const { asked, copying } = this.#state();
    if (asked === undefined) return { problem: "No copy was asked for." };
    return copying?.name === asked ? { copying: asked } : { done: asked };
  }

  #state(): CopyState {
    const kept = this.#storage.kv.get<CopyState>(stateKey);
    if (kept) return kept;
    const state = { nextAt: quietHourAtOrAfter(Date.now() + hour, this.#timeZone()) };
    this.#storage.kv.put(stateKey, state);
    return state;
  }

  async #step(bucket: R2Bucket): Promise<void> {
    const { sql } = this.#storage;
    const state = this.#state();
    const now = Date.now();
    if (state.cleaning) {
      const more = await deleteOneBatchNotKept(bucket, this.#store.folder);
      this.#storage.kv.put(stateKey, more ? state : { ...state, cleaning: false });
      return;
    }
    let copying = state.copying;
    if (!copying) {
      if (now < state.nextAt) return;
      const name = this.#nameAt(now);
      if (await bucket.head(manifestKey(name))) {
        this.#storage.kv.put(stateKey, { ...state, nextAt: this.#nextAfter(now) });
        return;
      }
      copying = startCopy(sql, name, now);
    } else if (copying.migration !== lastMigration(sql)) {
      copying = startCopy(sql, copying.name, copying.startedAt);
    }

    for (;;) {
      const table: string | undefined = copying.tables[copying.table];
      if (table === undefined) break;
      const chunk = readChunk(sql, table, copying.afterRowid);
      const done = copying.chunks[table] ?? 0;
      if (chunk.lines.length > 0) {
        for (const { path, bytes } of chunk.files) {
          await bucket.put(fileKey(copying.name, path), bytes);
        }
        await bucket.put(chunkKey(copying.name, table, done + 1), `${chunk.lines.join("\n")}\n`);
      }
      const chunks: Record<string, number> = {
        ...copying.chunks,
        [table]: done + (chunk.lines.length > 0 ? 1 : 0),
      };
      copying = chunk.more
        ? { ...copying, afterRowid: chunk.lastRowid, chunks }
        : { ...copying, table: copying.table + 1, afterRowid: 0, chunks };
      if (chunk.lines.length > 0) {
        this.#storage.kv.put(stateKey, { ...state, copying });
        return;
      }
    }

    const finished = copying;
    const manifest: Manifest = {
      seq: this.#store.latestSeq(sql),
      migration: finished.migration,
      tables: Object.fromEntries(finished.tables.map((name) => [name, finished.chunks[name] ?? 0])),
      startedAt: new Date(finished.startedAt).toISOString(),
      finishedAt: new Date(now).toISOString(),
    };
    await bucket.put(manifestKey(finished.name), JSON.stringify(manifest, null, 2));
    this.#storage.kv.put(stateKey, {
      nextAt: this.#nextAfter(finished.startedAt),
      cleaning: true,
      ...(state.asked === finished.name ? { asked: state.asked } : {}),
    });
  }

  #nameAt(startedAt: number): string {
    return `${this.#store.folder}${new Date(startedAt).toISOString().slice(0, 10)}`;
  }

  #nextAfter(startedAt: number): number {
    return quietHourAtOrAfter(startedAt + copyInterval - 12 * hour, this.#timeZone());
  }

  #timeZone(): string {
    const [first] = this.#storage.sql
      .exec<{ time_zone: string }>(
        "SELECT time_zone FROM google_connections ORDER BY connected_at LIMIT 1",
      )
      .toArray();
    return first && isTimeZone(first.time_zone) ? first.time_zone : "UTC";
  }
}

/** The first whole hour at or after `at` that is the quiet hour in a time zone. */
export function quietHourAtOrAfter(at: number, timeZone: string): number {
  const hours = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" });
  const first = Math.ceil(at / hour) * hour;
  for (let each = first; each < first + 2 * day; each += hour) {
    if (Number(hours.format(each)) === quietHour) return each;
  }
  return first;
}

function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

function startCopy(sql: SqlStorage, name: string, startedAt: number): Copying {
  return {
    name,
    startedAt,
    migration: lastMigration(sql),
    tables: tablesIn(sql).filter((table) => !leftOutOfCopies.has(table)),
    table: 0,
    afterRowid: 0,
    chunks: {},
  };
}

function readChunk(
  sql: SqlStorage,
  table: string,
  afterRowid: number,
): { lines: string[]; files: CopiedFile[]; lastRowid: number; more: boolean } {
  const encoder = new TextEncoder();
  const lines: string[] = [];
  const files: CopiedFile[] = [];
  let bytes = 0;
  let lastRowid = afterRowid;
  for (let next = rowAfter(sql, table, lastRowid); next; next = rowAfter(sql, table, lastRowid)) {
    const copied = copiedRow(table, next.rowid, next.row);
    const line = JSON.stringify(copied.row);
    const size = copied.files.reduce(
      (sum, file) => sum + file.bytes.byteLength,
      encoder.encode(line).length + 1,
    );
    if (
      lines.length === chunkLimits.rows ||
      (lines.length > 0 && bytes + size > chunkLimits.bytes)
    ) {
      return { lines, files, lastRowid, more: true };
    }
    lines.push(line);
    files.push(...copied.files);
    bytes += size;
    lastRowid = next.rowid;
  }
  return { lines, files, lastRowid, more: false };
}

function rowAfter(
  sql: SqlStorage,
  table: string,
  afterRowid: number,
): { rowid: number; row: Row } | null {
  const [next] = sql
    .exec<Row>(
      `SELECT rowid AS ${rowidColumn}, * FROM "${table}" WHERE rowid > ? ORDER BY rowid LIMIT 1`,
      afterRowid,
    )
    .toArray();
  if (!next) return null;
  const { [rowidColumn]: rowid, ...row } = next;
  return { rowid: Number(rowid), row };
}

function copiedRow(
  table: string,
  rowid: number,
  row: Row,
): { row: Record<string, unknown>; files: CopiedFile[] } {
  const copied: Record<string, unknown> = {};
  const files: CopiedFile[] = [];
  for (const [column, value] of Object.entries(row)) {
    if (!(value instanceof ArrayBuffer)) {
      copied[column] = value;
    } else if (value.byteLength <= inlineBlobLimit) {
      copied[column] = toBase64(new Uint8Array(value));
    } else {
      const path = `${table}/${rowid}-${column}`;
      files.push({ path, bytes: value });
      copied[column] = { file: path } satisfies FileInCopy;
    }
  }
  if (table === "google_connections") {
    copied.refresh_token = "";
    copied.access_token = null;
    copied.access_token_expires_at = null;
  }
  return { row: copied, files };
}

/** Writes bytes in base64, as a copy holds a blob. */
export function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (let start = 0; start < bytes.length; start += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(text);
}

/** Reads bytes written in base64, as a copy holds a blob. */
export function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
}

async function copiesIn(
  bucket: CopiesReader,
  folder: string,
): Promise<{ finished: string[]; unfinished: string[] }> {
  const finished: string[] = [];
  const unfinished: string[] = [];
  let cursor: string | undefined;
  do {
    const listed = await bucket.list({ prefix: folder, delimiter: "/", cursor });
    for (const prefix of listed.delimitedPrefixes) {
      const name = prefix.slice(0, -1);
      if (!isCopyIn(folder, name)) continue;
      ((await bucket.head(manifestKey(name))) ? finished : unfinished).push(name);
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
  return { finished: finished.sort().reverse(), unfinished };
}

async function deleteOneBatchNotKept(bucket: R2Bucket, folder: string): Promise<boolean> {
  const { finished, unfinished } = await copiesIn(bucket, folder);
  const [name] = [...unfinished, ...finished.slice(keptCopies)];
  if (name === undefined) return false;
  await bucket.delete(manifestKey(name));
  const listed = await bucket.list({ prefix: `${name}/`, limit: 1000 });
  if (listed.objects.length > 0) await bucket.delete(listed.objects.map(({ key }) => key));
  return true;
}
