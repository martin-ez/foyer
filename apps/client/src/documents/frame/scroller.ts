/** What scrolls an element: the nearest view around it that does, or else the whole page. */
export function scrollerAround(element: HTMLElement): HTMLElement {
  let around = element;
  for (let at = element.parentElement; at; at = at.parentElement) {
    if ((at as { scrollTo?: unknown }).scrollTo) return at;
    around = at;
  }
  return around;
}
