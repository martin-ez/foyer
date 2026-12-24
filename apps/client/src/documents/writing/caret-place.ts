import { caretInWords, placeInWords } from "../../../modules/documents";
import { wordsIn } from "../ipad/letters";

/** Where in the words of a view a point falls: how many characters come before it, counted as they're
 *  shown. */
export function placeIn(words: HTMLElement, x: number, y: number): number {
  const drawn = wordsIn(words);
  if (!drawn) return 0;
  const { left, top, width } = drawn.box;
  return placeInWords(drawn.words, drawn.letters, width, { x: x - left, y: y - top });
}

/** Where the caret is on the screen before the character `at` of the words of a view. */
export function boxAt(words: HTMLElement, at: number): DOMRect {
  const drawn = wordsIn(words);
  if (!drawn) return words.getBoundingClientRect();
  const { left, top, width } = drawn.box;
  const caret = caretInWords(drawn.words, drawn.letters, width, at);
  return new DOMRect(left + caret.x, top + caret.y, 0, caret.height);
}
