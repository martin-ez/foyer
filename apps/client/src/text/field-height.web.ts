/** How tall a field's words are now, in points, to measure again when its width changes: a
 *  browser's field says how tall they are only as they change, not as it narrows or widens. */
export function wordsHeight(field: unknown): number | null {
  if (!(field instanceof HTMLTextAreaElement)) return null;
  const was = field.style.height;
  field.style.height = "0px";
  const height = field.scrollHeight;
  field.style.height = was;
  return height;
}

/** How wide a field is now, in points, as the browser measured its words' height at when it was
 *  added, so that they're measured again only once it's laid out wider or narrower. */
export function fieldWidth(field: unknown): number | null {
  return field instanceof HTMLTextAreaElement ? field.offsetWidth : null;
}
