/** Whether an operation failed because the household used up one of the free plan's daily limits,
 *  such as its rows written, which start again at midnight UTC. */
export function isDailyLimit(error: unknown): boolean {
  return error instanceof Error && /free tier/i.test(error.message);
}
