/** A row of a list as it's laid out: its item's id, how deep it is, and where it lies, in points
 *  from the top of the list. */
export type LaidOutRow = { id: string; depth: number; y: number; height: number };

/** The item that the row `id`, dragged `by` points down the list, goes after among the rows beside
 *  it, under the same item: the last whose rows, its own and those under it, have their middle
 *  above the dragged row's middle, or null when it goes first. Undefined when it stays where it is,
 *  or isn't in `rows`. */
export function dropAfter(
  rows: readonly LaidOutRow[],
  id: string,
  by: number,
): string | null | undefined {
  const dragged = rows.find((row) => row.id === id);
  const siblings = siblingsOf(rows, id);
  if (!dragged || !siblings) return undefined;
  const middle = dragged.y + dragged.height / 2 + by;
  let after: string | null = null;
  for (const { index, end } of siblings.blocks) {
    const row = rows[index];
    const last = rows[end - 1];
    if (!row || !last || row.id === id) continue;
    if ((row.y + last.y + last.height) / 2 < middle) after = row.id;
  }
  return after === siblings.before ? undefined : after;
}

/** The item that the row `id` goes after when it moves one place up or down among the rows beside
 *  it, under the same item, or null when it goes first. Undefined when it can't move that way. */
export function stepAfter(
  rows: readonly Pick<LaidOutRow, "id" | "depth">[],
  id: string,
  step: "up" | "down",
): string | null | undefined {
  const siblings = siblingsOf(rows, id);
  if (!siblings) return undefined;
  const ids = siblings.blocks.map(({ index }) => rows[index]?.id ?? "");
  const at = ids.indexOf(id);
  if (step === "up") return at <= 0 ? undefined : at === 1 ? null : ids[at - 2];
  return at === ids.length - 1 ? undefined : ids[at + 1];
}

function siblingsOf(
  rows: readonly Pick<LaidOutRow, "id" | "depth">[],
  id: string,
): { blocks: { index: number; end: number }[]; before: string | null } | null {
  const at = rows.findIndex((row) => row.id === id);
  const depth = rows[at]?.depth;
  if (depth === undefined) return null;
  let start = at;
  while (start > 0 && (rows[start - 1]?.depth ?? 0) >= depth) start -= 1;
  let end = at + 1;
  while (end < rows.length && (rows[end]?.depth ?? 0) >= depth) end += 1;
  const blocks: { index: number; end: number }[] = [];
  for (let index = start; index < end; index++) {
    if (rows[index]?.depth !== depth) continue;
    let blockEnd = index + 1;
    while (blockEnd < end && (rows[blockEnd]?.depth ?? 0) > depth) blockEnd += 1;
    blocks.push({ index, end: blockEnd });
  }
  const mine = blocks.findIndex(({ index }) => index === at);
  const before = mine > 0 ? (rows[blocks[mine - 1]?.index ?? -1]?.id ?? null) : null;
  return { blocks, before };
}
