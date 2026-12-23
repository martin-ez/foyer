import { createContext, use, useCallback, useRef, useSyncExternalStore } from "react";
import type { Store } from "../frame/store";
import type { Household } from "./household";
import type { HouseholdView } from "./view";

export const HouseholdContext = createContext<Household>(null as unknown as Household);

/** The household the views around are in. */
export function useHousehold(): Household {
  return use(HouseholdContext);
}

/** What `read` gives of the household, following it as it changes. A view renders again only once
 *  that's something else. */
export function useView<Read>(read: (view: HouseholdView) => Read): Read {
  return useRead(useHousehold().view, read);
}

/** What `read` gives of what `store` holds, following it as it changes. A view renders again only
 *  once that's something else. */
export function useRead<Value, Read>(store: Store<Value>, read: (value: Value) => Read): Read {
  const last = useRef<{ read: Read } | null>(null);
  const look = () => {
    const now = read(store.get());
    if (last.current && isSame(last.current.read, now)) return last.current.read;
    last.current = { read: now };
    return now;
  };
  return useSyncExternalStore(
    useCallback((changed) => store.follow(changed), [store]),
    look,
  );
}

/** Whether two values hold the same, as plain objects and lists do whose every part is the same. */
export function isSame(one: unknown, other: unknown): boolean {
  if (Object.is(one, other)) return true;
  if (!isPlain(one) || !isPlain(other)) return false;
  const [mine, its] = [Object.keys(one), Object.keys(other)];
  return (
    mine.length === its.length &&
    mine.every((key) => key in other && isSame(one[key], other[key])) &&
    Array.isArray(one) === Array.isArray(other)
  );
}

function isPlain(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const kind = Object.getPrototypeOf(value);
  return kind === Object.prototype || kind === Array.prototype;
}
