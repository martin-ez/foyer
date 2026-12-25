/** The browser's window, whose events the app listens to when they aren't of one view alone, or null
 *  where there's none, as on the iPad. */
export function wholePage(): Window | null {
  return null;
}

/** Names the browser's tab after what the page shows. The iPad has no tab to name. */
export function nameTab(_: string): void {}
