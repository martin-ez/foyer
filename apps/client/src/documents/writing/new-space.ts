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
export type NewSpace = { id: string; name: string; colour: string; shared: boolean };

/** Starts a space only this person sees, in the first colour none of theirs has. */
export function startSpace(view: HouseholdView, budgetColour: SpaceColour): NewSpace {
  const colours = view.spaces.map(({ space }) => space?.colour ?? "");
  const colour = defaultSpaceColour([...colours, budgetColour]);
  return { id: newId(), name: "", colour, shared: false };
}

/** The changes that make a space as it is now, or as it's `kept`, when it goes by a name even
 *  without one. */
export function makeSpace(
  { id: spaceId, name, colour, shared }: NewSpace,
  kept = false,
): ChangeValue[] {
  const called = kept && name.trim() === "" ? nameless : name;
  return [
    change({ case: "spaceCreate", value: { spaceId, name: called, colour } }),
    ...(shared ? [change({ case: "spaceSetShared", value: { spaceId, shared } })] : []),
  ];
}
