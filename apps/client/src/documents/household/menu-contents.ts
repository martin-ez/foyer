import { onToday } from "@foyer/shared/documents";
import type { MenuContents } from "../frame/library";
import { clock } from "./clock";
import { hueOf, iconOfSpace, spaceName } from "./item-facts";
import { toSort } from "./to-sort";
import type { HouseholdView } from "./view";

/** What the menu lists of the household as it is, without the draft someone is trying out: how much
 *  waits in its places, and the spaces, those everyone sees apart from this person's own. */
export function menuContentsIn({
  asPlanned: now,
}: HouseholdView): Omit<MenuContents, "settingsNeeds"> {
  const at = clock.get();
  const spacesSeenBy = (everyone: boolean) =>
    now.spaces
      .filter(({ space }) => Boolean(space?.shared) === everyone)
      .map(({ id, title }) => ({
        id,
        name: spaceName(now, id),
        hue: hueOf(now, id),
        icon: iconOfSpace(now, id),
        stays: title === "",
      }));
  return {
    leftToday: onToday(now, at).filter(({ item, tick }) => item.task && !tick).length,
    inInbox: toSort(now, at).length,
    hasBudget: now.budget !== undefined,
    shared: spacesSeenBy(true),
    mine: spacesSeenBy(false),
    archived: now.everySpace
      .filter(({ space }) => space?.archived)
      .map(({ id }) => ({
        id,
        name: spaceName(now, id),
        hue: hueOf(now, id),
        icon: iconOfSpace(now, id),
      })),
  };
}
