let ruler: CanvasRenderingContext2D | null | undefined;

/** How wide `words` are on one line, set in `family` at `size` points and `weight`. */
export function widthOf(
  words: string,
  { family, size, weight }: { family: string; size: number; weight: number },
): number {
  ruler ??= document.createElement("canvas").getContext("2d");
  if (!ruler) return words.length * size * 0.55;
  ruler.font = `${weight} ${size}px "${family}", sans-serif`;
  return ruler.measureText(words).width;
}
