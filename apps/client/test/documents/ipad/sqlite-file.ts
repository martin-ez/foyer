import { rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { Bound, SqlFile } from "../../../src/documents/sync/sqlite-storage";

/** A database file at `path`, opened with Node's own SQLite as expo-sqlite opens one on the iPad. */
export function sqliteFile(path: string): SqlFile {
  return {
    async open() {
      const raw = new DatabaseSync(path);
      return {
        execAsync: async (source) => raw.exec(source),
        runAsync: async (source, params) => raw.prepare(source).run(...params),
        getAllAsync: async <Row>(source: string, params: Bound[]) =>
          raw.prepare(source).all(...params) as Row[],
        async withTransactionAsync(task) {
          raw.exec("BEGIN");
          try {
            await task();
            raw.exec("COMMIT");
          } catch (error) {
            raw.exec("ROLLBACK");
            throw error;
          }
        },
        closeAsync: async () => raw.close(),
      };
    },
    remove: async () => rmSync(path),
  };
}
