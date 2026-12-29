import type { Tone } from "../design/words";
import { useIsOver } from "../household/use-is-over";

const onceOver = { ink: "label", strong: "label", label: "past" } as const;

/** The tone of the name of something on the calendar: its `usual` one until the moment it's
 *  `overAt`, and then as grey as what's done, or paler when it's as grey as that from the start. */
export function useToneUntilOver(overAt: string | null, usual: keyof typeof onceOver): Tone {
  return useIsOver(overAt) ? onceOver[usual] : usual;
}
