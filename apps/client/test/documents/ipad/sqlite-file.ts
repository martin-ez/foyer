import { rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { Bound, SqlFile } from "../../../src/documents/sync/sqlite-storage";

/** A database file at `path`, opened with Node's own SQLite as expo-sqlite opens one on the iPad:
 *  everything that opens it shares a connection, and it can't be removed while that's open. */
export function sqliteFile(path: string): SqlFile {
  let raw: DatabaseSync | null = null;
  let users = 0;
  return {
    name: path,
    async open() {
      raw ??= new DatabaseSync(path);
      users += 1;
      const shared = raw;
      return {
        execAsync: async (source) => shared.exec(source),
        runAsync: async (source, params) => shared.prepare(source).run(...params),
        getAllAsync: async <Row>(source: string, params: Bound[]) =>
          shared.prepare(source).all(...params) as Row[],
        async withTransactionAsync(task) {
          shared.exec("BEGIN");
          try {
            await task();
            shared.exec("COMMIT");
          } catch (error) {
            shared.exec("ROLLBACK");
            throw error;
          }
        },
        async closeAsync() {
          users -= 1;
          if (users > 0) return;
          shared.close();
          raw = null;
        },
      };
    },
    async remove() {
      if (raw) throw new Error("The database is open.");
      rmSync(path, { force: true });
    },
  };
}
