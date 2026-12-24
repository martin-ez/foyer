/** What scrolls an element: the nearest view around it that does, or else the whole page. */
export function scrollerAround(element: HTMLElement): HTMLElement {
  for (let at = element.parentElement; at; at = at.parentElement) {
    if (at.scrollHeight > at.clientHeight && getComputedStyle(at).overflowY !== "visible")
      return at;
  }
  return document.documentElement;
}
