import type { WhenValue } from "@foyer/shared/documents";
import { whenBetween, whenOnDays } from "../documents/google/times";
import type { TodaysItem } from "./today";

/** When one of today's events is, for a space whose calendar is in a time zone. */
export function whenOfEvent(event: TodaysItem, timeZone: string): WhenValue | null {
  const { starts_on, ends_on, starts_at, ends_at } = event;
  if (starts_on !== null) return whenOnDays(starts_on, ends_on ?? starts_on);
  if (starts_at === null) return null;
  return whenBetween(starts_at, ends_at ?? starts_at, timeZone);
}
