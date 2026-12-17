/** How tall a field's words are now, in points, to measure again when its width changes, or null
 *  where the field says so itself, as the iPad's do. */
export function wordsHeight(_field: unknown): number | null {
  return null;
}

/** How wide a field is now, in points, as its words' height was last measured at, or null where
 *  the field measures its words itself. */
export function fieldWidth(_field: unknown): number | null {
  return null;
}
