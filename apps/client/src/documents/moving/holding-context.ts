import { createContext, use, useCallback, useSyncExternalStore } from "react";
import type { Holding } from "./holding";

export const HoldingContext = createContext<Holding>(null as unknown as Holding);

/** The rows someone holds or chose. */
export function useHolding(): Holding {
  return use(HoldingContext);
}

/** Whether the row `id` is held or chosen, for that row alone. */
export function useRowHeld(id: string): "held" | "chosen" | null {
  const { held, chosen } = useHolding();
  const follow = useCallback(
    (changed: () => void) => {
      const stops = [held.follow(changed), chosen.follow(changed)];
      return () => {
        for (const stop of stops) stop();
      };
    },
    [held, chosen],
  );
  return useSyncExternalStore(follow, () =>
    held.get()?.ids.includes(id) ? "held" : chosen.get()?.ids.includes(id) ? "chosen" : null,
  );
}
