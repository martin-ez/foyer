/** Whether someone points with a mouse or a trackpad, rather than a finger. */
export function usesMouse(): boolean {
  return false;
}

/** Whether someone works as at a desk, with a keyboard of its own, so that nothing comes over the
 *  bottom of the screen as they type. */
export function useAtDesk(): boolean {
  return false;
}
