import type { Tone } from "../design/words";
import { useIsOver } from "../household/use-is-over";

/** The tone of the name of something on the calendar: its `usual` one until the moment it's
 *  `overAt`, and then the grey of days that went by. */
export function useToneUntilOver(overAt: string | null, usual: Tone): Tone {
  return useIsOver(overAt) ? "past" : usual;
}
