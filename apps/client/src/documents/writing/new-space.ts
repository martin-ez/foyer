import {
  type ChangeValue,
  change,
  defaultSpaceColour,
  newId,
  type SpaceColour,
} from "@foyer/shared/documents";
import { nameless } from "../household/item-facts";
import type { HouseholdView } from "../household/view";

/** A space someone just made, which stays on this device until it has a name or holds something. */
export type NewSpace = {
  id: string;
  name: string;
  colour: string;
  shared: boolean;
  showDone: boolean;
};

/** Starts a space only this person sees, in the first colour none of theirs has. */
export function startSpace(view: HouseholdView, budgetColour: SpaceColour): NewSpace {
  const colours = view.spaces.map(({ space }) => space?.colour ?? "");
  const colour = defaultSpaceColour([...colours, budgetColour]);
  return { id: newId(), name: "", colour, shared: false, showDone: true };
}

/** A new space after a change to its name, its colour, who sees it or whether it shows its done
 *  tasks, or null for any other change. */
export function changedSpace(space: NewSpace, does: ChangeValue): NewSpace | null {
  if (does.case === "itemSetTitle" && does.value.itemId === space.id) {
    return { ...space, name: does.value.title };
  }
  if (does.case === "spaceSetColour" && does.value.spaceId === space.id) {
    return { ...space, colour: does.value.colour };
  }
  if (does.case === "spaceSetShared" && does.value.spaceId === space.id) {
    return { ...space, shared: does.value.shared };
  }
  if (does.case === "spaceSetShowDone" && does.value.spaceId === space.id) {
    return { ...space, showDone: does.value.showDone };
  }
  return null;
}

/** The changes that make a space as it is now, or as it's `kept`, when it goes by a name even
 *  without one. */
export function makeSpace(
  { id: spaceId, name, colour, shared, showDone }: NewSpace,
  kept = false,
): ChangeValue[] {
  const called = kept && name.trim() === "" ? nameless : name;
  return [
    change({ case: "spaceCreate", value: { spaceId, name: called, colour } }),
    ...(shared ? [change({ case: "spaceSetShared", value: { spaceId, shared } })] : []),
    ...(showDone ? [] : [change({ case: "spaceSetShowDone", value: { spaceId, showDone } })]),
  ];
}
