/** Keeps presses on a typing tool from taking the keyboard's focus from the line being typed. On
 *  the iPad, a press never takes it, so this does nothing. */
export function useKeepFocus(): Record<never, never> {
  return {};
}
