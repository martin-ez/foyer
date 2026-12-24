/** The browser's window, whose events the app listens to when they aren't of one view alone, or null
 *  where there's none. */
export function wholePage(): Window | null {
  return window;
}

/** Names the browser's tab after what the page shows. */
export function nameTab(name: string): void {
  document.title = `${name} · Foyer`;
}
