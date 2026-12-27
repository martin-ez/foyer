import { type RefObject, useEffect, useRef, useState } from "react";
import type { HostInstance } from "react-native";
import type { Key } from "../frame/key";
import { followKeys } from "../frame/page-keys";

/** Has a board do what `press` does with the keys pressed while it's in sight. `press` gives the
 *  square to go to, or null when it did nothing with the key. Gives which square to draw a ring
 *  around, which is the last one a key went to: iPadOS draws none itself. */
export function useBoardKeys(
  _squares: RefObject<ReadonlyMap<number, HostInstance>>,
  _board: RefObject<HostInstance | null>,
  press: (key: Key) => number | null,
): number | null {
  const [ringed, setRinged] = useState<number | null>(null);
  const latest = useRef(press);
  latest.current = press;
  useEffect(
    () =>
      followKeys((key) => {
        const to = latest.current(key);
        if (to === null) return;
        key.preventDefault();
        setRinged(to);
      }),
    [],
  );
  return ringed;
}
