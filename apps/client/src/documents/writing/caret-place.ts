/** Where in the words of a view a point falls. On the iPad, the field that lies over them says so
 *  itself, so this is only where they start. */
export function placeIn(_words: HTMLElement, _x: number, _y: number): number {
  return 0;
}

/** Where the caret is on the screen before the character `at` of the words of a view, as far as the
 *  iPad knows: somewhere in them. */
export function boxAt(words: HTMLElement, _at: number): DOMRect {
  return words.getBoundingClientRect();
}
