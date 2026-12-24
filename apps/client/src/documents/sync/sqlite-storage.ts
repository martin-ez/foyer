import {
  type CopyState,
  emptyCopy,
  type KeptChange,
  type KeptPicture,
  type KeptRow,
  reaches,
  type Storage,
} from "./storage";

/** What a SQLite statement takes for each of its `?`. */
export type Bound = string | number | Uint8Array | null;

/** A SQLite database, as expo-sqlite opens it. */
export type SqlDatabase = {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params: Bound[]): Promise<unknown>;
  getAllAsync<Row>(source: string, params: Bound[]): Promise<Row[]>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
  closeAsync(): Promise<void>;
};

/** The file a member's database is in, which can't be removed while anything has it open. */
export type SqlFile = { name: string; open(): Promise<SqlDatabase>; remove(): Promise<void> };

const tables = `
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS copy (only_one INTEGER PRIMARY KEY CHECK (only_one = 1), state TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS rows (key TEXT PRIMARY KEY, seq INTEGER NOT NULL, row BLOB) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS changes (change_id TEXT PRIMARY KEY, made INTEGER NOT NULL, change BLOB NOT NULL);
  CREATE TABLE IF NOT EXISTS pictures (picture_id TEXT PRIMARY KEY, uploaded INTEGER NOT NULL, picture BLOB NOT NULL, thumbnail BLOB NOT NULL);
`;

const goneKeptFor = 10_000;
const rowsAtOnce = 200;

type Work<T> = (database: SqlDatabase) => Promise<T>;

type Shared = { last: Promise<unknown>; lettingGo: Set<() => Promise<void>> };

const files = new Map<string, Shared>();

function sharedBy(name: string): Shared {
  const shared = files.get(name) ?? { last: Promise.resolve(), lettingGo: new Set() };
  files.set(name, shared);
  return shared;
}

/** What a device keeps for a member in a SQLite database, one step at a time and in order, however
 *  many use the same file. When the file can't be opened, nothing is kept. */
export function sqliteStorage(file: SqlFile): Storage {
  const shared = sharedBy(file.name);
  let database: Promise<SqlDatabase | null> | null = null;

  const open = async () => {
    try {
      const opened = await file.open();
      shared.lettingGo.add(letGo);
      await opened.execAsync(tables);
      return opened;
    } catch {
      return null;
    }
  };
  const inTurn = <T>(fallback: T, work: Work<T>): Promise<T> => {
    const done = shared.last.then(async () => {
      database ??= open();
      const opened = await database;
      if (!opened) return fallback;
      try {
        return await work(opened);
      } catch {
        return fallback;
      }
    });
    shared.last = done;
    return done;
  };
  const atOnce = (work: Work<void>) =>
    inTurn(false, async (on) => {
      await on.withTransactionAsync(() => work(on));
      return true;
    });
  const letGo = async () => {
    await shared.last;
    const opened = await database;
    database = Promise.resolve(null);
    shared.lettingGo.delete(letGo);
    await opened?.closeAsync().catch(() => undefined);
  };

  const forgetRows: Work<void> = async (on) => {
    await on.runAsync("DELETE FROM rows", []);
    await on.runAsync("DELETE FROM copy", []);
  };
  const forgetCopy = async () => {
    await atOnce(forgetRows);
  };

  return {
    async load() {
      const copy = await inTurn(null, readCopy);
      const longGone = (copy?.cursor ?? 0) - goneKeptFor;
      const rows = await inTurn<KeptRow[]>([], async (on) => {
        await on.runAsync("DELETE FROM rows WHERE row IS NULL AND seq < ?", [longGone]);
        return on.getAllAsync("SELECT key, seq, row FROM rows", []);
      });
      const changes = await inTurn<KeptChange[]>([], (on) =>
        on.getAllAsync(
          'SELECT change_id AS changeId, made AS "order", change FROM changes ORDER BY made',
          [],
        ),
      );
      const pictures = await inTurn<{ pictureId: string; uploaded: number }[]>([], (on) =>
        on.getAllAsync("SELECT picture_id AS pictureId, uploaded FROM pictures", []),
      );
      return {
        copy,
        rows,
        changes,
        pictures: pictures.map(({ pictureId, uploaded }) => ({
          pictureId,
          uploaded: uploaded === 1,
        })),
      };
    },
    adopt: async () => ({ changes: [], pictures: [] }),
    async keepCopy(copy, from, rows) {
      const isKept = await atOnce(async (on) => {
        const before = await readCopy(on);
        if (before?.generation !== copy.generation) return;
        if (reaches(before, from, copy)) await writeCopy(on, copy);
        for (let at = 0; at < rows.length; at += rowsAtOnce) {
          await writeRows(on, rows.slice(at, at + rowsAtOnce));
        }
      });
      if (!isKept) await forgetCopy();
    },
    startCopy(generation) {
      atOnce(async (on) => {
        await forgetRows(on);
        await writeCopy(on, emptyCopy(generation));
      });
    },
    keepChanges(changes) {
      atOnce(async (on) => {
        for (const { changeId, order, change } of changes) {
          await on.runAsync(
            "INSERT OR REPLACE INTO changes (change_id, made, change) VALUES (?, ?, ?)",
            [changeId, order, change],
          );
        }
      });
    },
    forgetChanges(changeIds) {
      atOnce(async (on) => {
        for (const changeId of changeIds) {
          await on.runAsync("DELETE FROM changes WHERE change_id = ?", [changeId]);
        }
      });
    },
    keepPicture({ pictureId, uploaded, picture, thumbnail }) {
      atOnce(async (on) => {
        await on.runAsync(
          "INSERT OR REPLACE INTO pictures (picture_id, uploaded, picture, thumbnail) VALUES (?, ?, ?, ?)",
          [pictureId, uploaded ? 1 : 0, picture, thumbnail],
        );
      });
    },
    async readPicture(pictureId) {
      type Kept = Omit<KeptPicture, "uploaded"> & { uploaded: number };
      const [kept] = await inTurn<Kept[]>([], (on) =>
        on.getAllAsync(
          "SELECT picture_id AS pictureId, uploaded, picture, thumbnail FROM pictures WHERE picture_id = ?",
          [pictureId],
        ),
      );
      return kept ? { ...kept, uploaded: kept.uploaded === 1 } : null;
    },
    forgetPicture(pictureId) {
      atOnce(async (on) => {
        await on.runAsync("DELETE FROM pictures WHERE picture_id = ?", [pictureId]);
      });
    },
    forgetCopy,
    async forgetAll() {
      await letGo();
      await Promise.all([...shared.lettingGo].map((lets) => lets()));
      await file.remove().catch(() => undefined);
    },
    close: letGo,
  };
}

async function readCopy(on: SqlDatabase): Promise<CopyState | null> {
  const [kept] = await on.getAllAsync<{ state: string }>("SELECT state FROM copy", []);
  return kept ? JSON.parse(kept.state) : null;
}

async function writeCopy(on: SqlDatabase, copy: CopyState): Promise<void> {
  await on.runAsync("INSERT OR REPLACE INTO copy (only_one, state) VALUES (1, ?)", [
    JSON.stringify(copy),
  ]);
}

async function writeRows(on: SqlDatabase, rows: readonly KeptRow[]): Promise<void> {
  const places = rows.map(() => "(?, ?, ?)").join(", ");
  await on.runAsync(
    `INSERT INTO rows (key, seq, row) VALUES ${places} ON CONFLICT (key) DO UPDATE SET seq = excluded.seq, row = excluded.row WHERE excluded.seq >= rows.seq`,
    rows.flatMap(({ key, seq, row }) => [key, seq, row]),
  );
}
