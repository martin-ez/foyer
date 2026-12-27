/** How wide `element` is laid out, to a part of a point, however a move draws it. */
export function widthLaidOut(element: HTMLElement): number {
  return Number.parseFloat(getComputedStyle(element).width) || 0;
}
