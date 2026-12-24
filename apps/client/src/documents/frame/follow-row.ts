/** Tells `moved` whenever `row` may lie somewhere else on its page, or be another one, because it or
 *  something it's in took another place or size, or the page did. */
export function followRow(
  { page, words, row }: { page: HTMLElement; words: HTMLElement; row: () => HTMLElement | null },
  moved: () => void,
): () => void {
  const followed = new Set<Element>();
  const places = new ResizeObserver(() => {
    followWhatItIsIn();
    moved();
  });
  const follow = (element: Element) => {
    if (followed.has(element)) return;
    followed.add(element);
    places.observe(element);
  };
  const followWhatItIsIn = () => {
    for (let at: Element | null = row(); at && at !== words; at = at.parentElement) follow(at);
  };
  follow(words);
  follow(page);
  followWhatItIsIn();
  return () => places.disconnect();
}
