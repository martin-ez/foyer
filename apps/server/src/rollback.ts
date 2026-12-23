const day = 24 * 60 * 60 * 1000;

/** How far back a store can be rolled back. */
export const rollbackLimit = 30 * day;

/** Has a store be as it was at a moment in the last 30 days, with everything kept beside its tables,
 *  from the next time it starts. Returns why it can't instead. */
export async function rollBackAtNextStart(
  storage: DurableObjectStorage,
  at: number,
): Promise<{ problem: string } | null> {
  const now = Date.now();
  if (!Number.isFinite(at) || at >= now) return { problem: "That moment hasn't passed yet." };
  if (at < now - rollbackLimit) return { problem: "Only the last 30 days can be rolled back to." };
  let bookmark: string;
  try {
    bookmark = await storage.getBookmarkForTime(at);
  } catch (error) {
    return { problem: `The household can't be rolled back: ${(error as Error).message}` };
  }
  await storage.onNextSessionRestoreBookmark(bookmark);
  return null;
}
