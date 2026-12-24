/** What in Settings needs a look, in words, or null when nothing does: today's syncing is close to
 *  a limit, or Google has stopped letting Foyer in. */
export function whatNeedsALook({
  isClose,
  isGoogleStopped,
}: {
  isClose: boolean;
  isGoogleStopped: boolean;
}): string | null {
  const needs = [
    ...(isGoogleStopped ? ["Google Calendar needs connecting again"] : []),
    ...(isClose ? ["close to today’s limit"] : []),
  ];
  return needs.length > 0 ? needs.join(", ") : null;
}
