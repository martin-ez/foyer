/** A row of a list as it's laid out: its item's id, how deep it is, and where it lies, in points
 *  from the top of the list. */
export type LaidOutRow = { id: string; depth: number; y: number; height: number };

/** The item that the row `id`, dragged `by` points down, goes after among the rows beside it: the
 *  last whose block, with the rows under it, has its middle above the dragged row's middle, or null
 *  to go first. Undefined when it stays where it is or isn't in `rows`. */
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

/** Where a row carried off its list would land in it: nowhere, as over the spaces' cards, back in
 *  its own place, or just after `after` among the rows beside it, or first when null. */
export type Landing = "nowhere" | "home" | { after: string | null };

/** While the row `id`, with the rows under it, is carried off its list: how far down each other row
 *  moves, closing up behind it and parting where it would `land`, and how far down from its place it
 *  lands, or null for nowhere, in points. The last row is followed by `gap`, as between rows. */
export function partedRows(
  rows: readonly LaidOutRow[],
  id: string,
  land: Landing,
  gap: number,
): { shifts: ReadonlyMap<string, number>; lands: number | null } {
  const shifts = new Map<string, number>();
  const at = rows.findIndex((row) => row.id === id);
  const first = rows[at];
  if (!first) return { shifts, lands: null };
  if (land === "home") return { shifts, lands: 0 };
  let end = at + 1;
  while (end < rows.length && (rows[end]?.depth ?? 0) > first.depth) end += 1;
  const next = rows[end];
  const last = rows[end - 1] ?? first;
  const room = (next ? next.y : last.y + last.height + gap) - first.y;
  let opensAt = land === "nowhere" ? null : opening(rows, at, land.after);
  if (opensAt === at) opensAt = end;
  rows.forEach((row, index) => {
    if (index >= at && index < end) return;
    const closed = index >= end ? -room : 0;
    shifts.set(row.id, closed + (opensAt !== null && index >= opensAt ? room : 0));
  });
  if (opensAt === null) return { shifts, lands: null };
  const below = rows[opensAt];
  const lastRow = rows.at(-1) ?? first;
  const top = below
    ? below.y - (opensAt >= end ? room : 0)
    : end === rows.length
      ? first.y
      : lastRow.y + lastRow.height + gap - room;
  return { shifts, lands: top - first.y };
}

/** The index of the first row below the room opened for the row `at` just after `after`, or the
 *  rows' length at the end. */
function opening(rows: readonly LaidOutRow[], at: number, after: string | null): number {
  const depth = rows[at]?.depth ?? 0;
  if (after === null) {
    let start = at;
    while (start > 0 && (rows[start - 1]?.depth ?? 0) >= depth) start -= 1;
    return start;
  }
  const before = rows.findIndex((row) => row.id === after);
  if (before < 0) return at;
  let end = before + 1;
  while (end < rows.length && (rows[end]?.depth ?? 0) > depth) end += 1;
  return end;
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
