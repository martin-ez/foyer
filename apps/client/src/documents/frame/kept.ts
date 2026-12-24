import type { Kept } from "./browser";

/** Something this device keeps in one of its storages, under `name`. */
export function keptIn<Value>(storage: () => Storage, name: string): Kept<Value> {
  return {
    read: () => {
      try {
        return JSON.parse(storage().getItem(name) ?? "null");
      } catch {
        return null;
      }
    },
    write: (value) => {
      try {
        storage().setItem(name, JSON.stringify(value));
      } catch {}
    },
  };
}
