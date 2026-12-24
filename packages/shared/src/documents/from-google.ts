import type { DocumentRow } from "./actions";
import { plainText } from "./text";

/** Google's own description of an item, to show over the rows of its document, or an empty string
 *  when there's none, or when those rows already start with the same words. */
export function descriptionOver(description: string, rows: readonly DocumentRow[]): string {
  const said = wordsIn(description.split("\n"));
  const written = wordsIn(rows.map(wordsOf));
  return said.every((words, index) => words === written[index]) ? "" : description.trim();
}

function wordsIn(lines: readonly string[]): string[] {
  return lines.map((line) => line.replace(/\s+/g, " ").trim()).filter((line) => line !== "");
}

function wordsOf(row: DocumentRow): string {
  return row.is === "item" ? row.item.title : plainText(row.line.text);
}
