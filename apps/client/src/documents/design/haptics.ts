const light = 8;

/** Gives the finger a light tap, on a device that can. */
export function tapFinger() {
  navigator.vibrate?.(light);
}
