/** How words are set: how large, how tall their lines are, how wide each line is and the widest. */
export type WordsShape = { size: number; lineHeight: number; width: number; lines: number[] };

/** The shape of the words of `name` as they lie on the page. */
export function wordsIn(name: HTMLElement): WordsShape {
  const words = name.firstElementChild ?? name;
  const style = getComputedStyle(words);
  const range = document.createRange();
  range.selectNodeContents(words);
  const lines = new Map<number, number>();
  for (const { top, width } of range.getClientRects()) {
    const line = Math.round(top);
    lines.set(line, (lines.get(line) ?? 0) + width);
  }
  return {
    size: Number.parseFloat(style.fontSize),
    lineHeight: Number.parseFloat(style.lineHeight),
    width: Math.max(1, ...lines.values()),
    lines: [...lines.values()],
  };
}
