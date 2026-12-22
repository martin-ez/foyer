/** The address the new app answers at while today's app has Foyer's own, `/`. */
export const newAppAddress = "/new";

/** Whether a path is one of the new app's. */
export function isNewAppAddress(pathname: string): boolean {
  return pathname === newAppAddress || pathname.startsWith(`${newAppAddress}/`);
}
