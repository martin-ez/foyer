const told = new Set<() => void>();

/** Calls `then` each time the household says why it takes no changes, as while it moves to the new
 *  app and once it has, until the returned function stops it. */
export function whenFrozen(then: () => void): () => void {
  told.add(then);
  return () => told.delete(then);
}

/** Says that the household takes no changes, or why has changed. */
export function foundFrozen(): void {
  for (const then of [...told]) then();
}
