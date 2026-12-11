/** A straight line, from its first end to its second, in points. */
export type Line = readonly [x1: number, y1: number, x2: number, y2: number];

/** Each of a set of lines drawn one after the other, with how far through the drawing it starts
 *  and ends: from 0, nothing drawn, to 1, all of them, each taking its share of their whole
 *  length. */
export function strokeSpans(
  lines: readonly Line[],
): { line: Line; length: number; from: number; to: number }[] {
  const lengths = lines.map(([x1, y1, x2, y2]) => Math.hypot(x2 - x1, y2 - y1));
  const whole = lengths.reduce((sum, length) => sum + length, 0);
  let drawn = 0;
  return lines.map((line, index) => {
    const length = lengths[index] ?? 0;
    const from = whole > 0 ? drawn / whole : 0;
    drawn += length;
    return { line, length, from, to: whole > 0 ? drawn / whole : 1 };
  });
}
