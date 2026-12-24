import { SQLiteStorage } from "expo-sqlite/kv-store";
import { keptAs } from "../../session/kept-as";

/** Gives the iPad's app a browser's `localStorage`, kept in a SQLite database. */
export function provideLocalStorage(): void {
  const kept = new SQLiteStorage(keptAs("foyer-documents-local-storage"));
  const storage: Storage = {
    get length() {
      return kept.getLengthSync();
    },
    key: (index) => kept.getKeyByIndexSync(index),
    getItem: (key) => kept.getItemSync(key),
    setItem: (key, value) => kept.setItemSync(key, value),
    removeItem: (key) => {
      kept.removeItemSync(key);
    },
    clear: () => {
      kept.clearSync();
    },
  };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
}
