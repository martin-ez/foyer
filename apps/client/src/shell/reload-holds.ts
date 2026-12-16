import { useEffect } from "react";

const holds = new Set<object>();
const freed = new Set<() => void>();

/** Keeps the web app from reloading into a new version until the returned function lets go, as
 *  while something is open whose state a reload would lose. */
export function holdReload(): () => void {
  const hold = {};
  holds.add(hold);
  return () => {
    if (!holds.delete(hold) || holds.size > 0) return;
    for (const then of [...freed]) then();
  };
}

/** Holds the web app's reload into a new version while `holding`, as `holdReload` does. */
export function useHoldsReload(holding: boolean): void {
  useEffect(() => (holding ? holdReload() : undefined), [holding]);
}

/** Whether anything holds the web app's reload into a new version now. */
export function reloadHeld(): boolean {
  return holds.size > 0;
}

/** Calls `then` each time the last hold on the reload lets go, until the returned function stops
 *  it. */
export function whenReloadFreed(then: () => void): () => void {
  freed.add(then);
  return () => freed.delete(then);
}
