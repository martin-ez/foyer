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

const takenPointers = new Set<number>();

/** Takes the pointer `pointerId` from the page under a view on it, such as a sticker a finger has
 *  held and lifted, which moves it from now on: the page stops following it. */
export function takePointer(pointerId: number): void {
  takenPointers.add(pointerId);
}

/** Gives the pointer `pointerId` back to the page once the view that took it has let it go. */
export function giveBackPointer(pointerId: number): void {
  takenPointers.delete(pointerId);
}

/** Whether a view on the page took the pointer `pointerId` from it. */
export function pointerTaken(pointerId: number): boolean {
  return takenPointers.has(pointerId);
}
