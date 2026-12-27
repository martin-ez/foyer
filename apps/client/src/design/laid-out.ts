const roundedBy = 0.5;

/** How wide `element` is laid out, to a part of a point, or in whole points while a move draws it
 *  larger or smaller. */
export function widthLaidOut(element: HTMLElement): number {
  const drawn = element.getBoundingClientRect().width;
  const whole = element.offsetWidth;
  return Math.abs(drawn - whole) <= roundedBy ? drawn : whole;
}
