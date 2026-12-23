import { isIsoDate, plainText } from "@foyer/shared/documents";
import { messages, named } from "../frame/messages";
import type { Places } from "../frame/places";
import { lastOf } from "../frame/trail";
import { settingsFacts } from "../settings/pages";
import type { Household } from "./household";

/** Closes the page someone has open once it's gone, or one it's in, and says who took it away.
 *  Notes what's opened, too, until the function it gives is called. */
export function followPages(household: Household, places: Places): () => void {
  const { view, opened } = household;
  const names = new Map<string, string>();
  const isThere = (id: string) =>
    !isOwnId(id) || settingsFacts(id) !== null || view.get().wayTo(id) !== null;
  const nameOf = (id: string) => {
    const line = view.get().rows.line.get(id);
    return view.get().item(id)?.title ?? (line && plainText(line.text));
  };
  const look = () => {
    const { trail } = places.place.get();
    for (const { id } of trail) names.set(id, nameOf(id) ?? names.get(id) ?? "");
    const gone = trail.findIndex(({ id }) => !isThere(id));
    const { id } = trail[gone] ?? {};
    if (id === undefined) {
      const at = lastOf(trail).id;
      if (opened[0] === at) return;
      opened.splice(0, opened.length, at, ...opened.filter((each) => each !== at));
      return;
    }
    const by = household.goneBy(id);
    if (gone === 0) places.goTo([{ id: "today", way: "place" }]);
    else places.goUpTo(gone - 1);
    if (by === null || by === household.memberId) return;
    const name = named(names.get(id) || "No name");
    messages.say(
      by === ""
        ? `${name} isn’t shared with you any more`
        : `${household.nameOf(by)} deleted ${name}`,
    );
  };
  look();
  const stops = [view.follow(look), places.place.follow(look)];
  return () => {
    for (const stop of stops) stop();
  };
}

function isOwnId(id: string): boolean {
  return id.includes("-") && !isIsoDate(id);
}
