/** Tells `moved` whenever `row` may lie somewhere else on its page, or be another one, because
 *  something among the `words` around it changed, or the page's size did. */
export function followRow(
  { page, words }: { page: HTMLElement; words: HTMLElement; row: () => HTMLElement | null },
  moved: () => void,
): () => void {
  const sized = new ResizeObserver(moved);
  sized.observe(words);
  sized.observe(page);
  const changed = new MutationObserver(moved);
  changed.observe(words, { childList: true, subtree: true, characterData: true });
  return () => {
    sized.disconnect();
    changed.disconnect();
  };
}
