import { type DocumentRow, plainText } from "@foyer/shared/documents";
import type { HouseholdView } from "./view";

/** Google's own description of an item, to show over the rows of its document, or an empty string
 *  when there's none, or when those rows already start with the same words. */
export function descriptionOver(view: HouseholdView, itemId: string): string {
  const description = view.item(itemId)?.googleDescription.trim() ?? "";
  const said = wordsIn(description.split("\n"));
  const written = wordsIn(view.rowsIn(itemId).map(wordsOf));
  return said.every((words, index) => words === written[index]) ? "" : description;
}

function wordsIn(lines: readonly string[]): string[] {
  return lines.map((line) => line.replace(/\s+/g, " ").trim()).filter((line) => line !== "");
}

function wordsOf(row: DocumentRow): string {
  return row.is === "item" ? row.item.title : plainText(row.line.text);
}
