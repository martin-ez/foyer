type Span = { top: number; bottom: number };

/** How far down to scroll, or up when it's less than 0, so that what lies over `own` is all in
 *  `shown`, by the shortest way. When it's taller than that, its top is. */
export function scrollToShow(own: Span, shown: Span): number {
  const above = own.top - shown.top;
  const below = own.bottom - shown.bottom;
  if (above < 0) return above;
  return below > 0 ? Math.min(above, below) : 0;
}
