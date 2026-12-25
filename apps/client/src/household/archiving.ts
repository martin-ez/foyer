import { hasTime, lastDayOf } from "@foyer/shared";
import { messages, named } from "../frame/messages";
import type { Places } from "../frame/places";
import { googleStateOf } from "../settings/google-calendar";
import type { Editor } from "../writing/editor";
import { clock } from "./clock";
import type { Household } from "./household";

/** Archives a space and goes to Today, and says what became of what's in it, with a way to undo
 *  it. */
export function archiveSpace(
  editor: Editor,
  household: Household,
  places: Places,
  spaceId: string,
) {
  places.goTo([{ id: "today", way: "place" }]);
  const done = editor.setSpaceArchived(spaceId, true);
  if (!done) return;
  messages.sayAbout(spaceId, archivedWords(household, spaceId), () => {
    editor.takeBack(done);
    if (!household.isArchived(spaceId)) places.goTo([{ id: spaceId, way: "place" }]);
  });
}

/** Brings an archived space back to where it was, with everything in it. */
export function bringBack(editor: Editor, spaceId: string) {
  messages.drop();
  editor.setSpaceArchived(spaceId, false);
}

/** What a message says once a space is archived, and what leaves Google Calendar with it. */
export function archivedWords(household: Household, spaceId: string): string {
  const name = named(household.view.get().item(spaceId)?.title ?? "");
  const leaves = leavesGoogle(household, spaceId) ? `. ${leavesGoogleWords}` : "";
  return `${name} is archived, with everything in it${leaves}`;
}

const leavesGoogleWords =
  "What’s coming up leaves Google Calendar. Guests, places and reminders added there won’t come back";

function leavesGoogle({ view, memberId }: Household, spaceId: string): boolean {
  const now = view.get();
  if (googleStateOf(now.rows, memberId) === null) return false;
  return [...now.items].some((item) => {
    const when = item.spaceId === spaceId && now.currentOf(item, clock.get())?.when;
    return when && hasTime(when) && lastDayOf(when) >= clock.get().today;
  });
}
