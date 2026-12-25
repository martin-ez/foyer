/** Which of some choices an arrow key goes to from the one at `from`, or null for another key. `lefts`
 *  says where each starts across, in the order they're read. ← and → go to the one before or after, ↑
 *  and ↓ to the nearest in the row above or below, and past either end each goes on at the other. */
export function choiceBeside(lefts: readonly number[], from: number, key: string): number | null {
  const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[key];
  const left = lefts[from];
  if (by === undefined || left === undefined) return null;
  const rows = rowsOf(lefts);
  if (key === "ArrowLeft" || key === "ArrowRight" || rows.length === 1) {
    return around(from + by, lefts.length);
  }
  const at = rows.findIndex((row) => row.includes(from));
  const row = rows[around(at + by, rows.length)] ?? [];
  const away = (each: number) => Math.abs((lefts[each] ?? 0) - left);
  return row.reduce((nearest, each) => (away(each) < away(nearest) ? each : nearest));
}

function rowsOf(lefts: readonly number[]): number[][] {
  const rows: number[][] = [];
  lefts.forEach((left, index) => {
    const row = rows.at(-1);
    if (row && left > (lefts[index - 1] ?? 0)) row.push(index);
    else rows.push([index]);
  });
  return rows;
}

function around(index: number, count: number): number {
  return (index + count) % count;
}
