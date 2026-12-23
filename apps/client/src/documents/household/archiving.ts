import { change, hasTime, lastDayOf } from "@foyer/shared/documents";
import { messages, named } from "../frame/messages";
import type { Places } from "../frame/places";
import { googleStateOf } from "../settings/google-calendar";
import { clock } from "./clock";
import type { Household } from "./household";

/** Archives a space and goes to Today, and says what became of what's in it, with a way to undo
 *  it. */
export function archiveSpace(household: Household, places: Places, spaceId: string) {
  places.goTo([{ id: "today", way: "place" }]);
  if (!setArchived(household, spaceId, true)) return;
  const name = named(household.view.get().item(spaceId)?.title ?? "");
  const leaves = leavesGoogle(household, spaceId) ? `. ${leavesGoogleWords}` : "";
  messages.say(`${name} is archived, with everything in it${leaves}`, () => {
    if (setArchived(household, spaceId, false)) places.goTo([{ id: spaceId, way: "place" }]);
  });
}

/** Brings an archived space back to where it was, with everything in it. */
export function bringBack(household: Household, spaceId: string) {
  messages.drop();
  setArchived(household, spaceId, false);
}

const leavesGoogleWords =
  "What’s coming up leaves Google Calendar. Guests, places and reminders added there won’t come back";

function setArchived(household: Household, spaceId: string, archived: boolean): boolean {
  return household.make(change({ case: "spaceSetArchived", value: { spaceId, archived } }));
}

function leavesGoogle({ view, memberId }: Household, spaceId: string): boolean {
  const now = view.get();
  if (googleStateOf(now.rows, memberId) === null) return false;
  return [...now.items].some((item) => {
    const when = item.spaceId === spaceId && now.currentOf(item, clock.get())?.when;
    return when && hasTime(when) && lastDayOf(when) >= clock.get().today;
  });
}
