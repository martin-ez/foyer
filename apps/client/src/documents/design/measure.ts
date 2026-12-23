import { widthOfWords } from "../../../modules/documents";

/** How wide `words` are on one line, set in `family` at `size` points and `weight`. */
export function widthOf(
  words: string,
  { family, size, weight }: { family: string; size: number; weight: number },
): number {
  return widthOfWords(words, family, size, weight);
}
