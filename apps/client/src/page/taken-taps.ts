const taken = new WeakSet<Event>();

/** Keeps the tap of the pointer that pressed `event` from the page under a view on it, such as a
 *  sticker, which hears the tap itself, while the page still follows the pointer to move it. */
export function takeTap(event: Event): void {
  taken.add(event);
}

/** Whether a view on the page took the tap of the pointer that pressed `event`. */
export function tapTaken(event: Event): boolean {
  return taken.has(event);
}
