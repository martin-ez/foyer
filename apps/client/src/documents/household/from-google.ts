import { descriptionOver as descriptionOverRows } from "@foyer/shared/documents";
import type { HouseholdView } from "./view";

/** Google's own description of an item, to show over the rows of its document, or an empty string
 *  when there's none, or when those rows already start with the same words. */
export function descriptionOver(view: HouseholdView, itemId: string): string {
  const { googleDescription = "" } = view.item(itemId) ?? {};
  return descriptionOverRows(googleDescription, view.rowsIn(itemId));
}
