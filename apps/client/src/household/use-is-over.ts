import { useCallback, useSyncExternalStore } from "react";
import { followMinutes, isOver } from "./minute-of-day";

/** Whether something is over by now, following the clock: `overAt` is the moment it is, such as
 *  "2026-12-22T19:00", or null for something that's never over. */
export function useIsOver(overAt: string | null): boolean {
  return useSyncExternalStore(
    overAt === null ? followNothing : followMinutes,
    useCallback(() => isOver(overAt), [overAt]),
  );
}

function followNothing(): () => void {
  return () => {};
}
