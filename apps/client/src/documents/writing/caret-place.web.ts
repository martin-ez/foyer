/** Where in the words of a view a point falls: how many characters come before it, counted as they're
 *  shown. */
export function placeIn(words: HTMLElement, x: number, y: number): number {
  const walker = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let before = 0;
  let nearest = { at: 0, down: Number.POSITIVE_INFINITY, across: Number.POSITIVE_INFINITY };
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0;
    range.selectNodeContents(node);
    const isNear = [...range.getClientRects()].some(
      ({ top, bottom }) => distance(y, top, bottom) <= nearest.down,
    );
    for (let index = 0; isNear && index < length; index += 1) {
      range.setStart(node, index);
      range.setEnd(node, index + 1);
      const box = range.getClientRects()[0];
      if (!box) continue;
      const down = distance(y, box.top, box.bottom);
      for (const [at, side] of [
        [index, box.left],
        [index + 1, box.right],
      ] as const) {
        const across = Math.abs(x - side);
        if (down > nearest.down || (down === nearest.down && across >= nearest.across)) continue;
        nearest = { at: before + at, down, across };
      }
    }
    before += length;
  }
  return nearest.at;
}

/** Where the caret is on the screen before the character `at` of the words of a view. */
export function boxAt(words: HTMLElement, at: number): DOMRect {
  const walker = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
  let left = at;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0;
    if (left > length) {
      left -= length;
      continue;
    }
    const range = document.createRange();
    range.setStart(node, left);
    const box = range.getClientRects()[0];
    return box ?? words.getBoundingClientRect();
  }
  return words.getBoundingClientRect();
}

function distance(at: number, from: number, to: number): number {
  return Math.max(from - at, 0, at - to);
}
