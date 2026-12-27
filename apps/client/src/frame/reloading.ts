let holding = 0;

/** Keeps the app from reloading into a new version until what it gives is called, as while something
 *  someone did is only in memory. */
export function holdReload(): () => void {
  holding += 1;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    holding -= 1;
  };
}

/** Whether something keeps the app from reloading now. */
export function isReloadHeld(): boolean {
  return holding > 0;
}
