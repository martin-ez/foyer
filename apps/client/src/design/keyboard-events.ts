/** What React Native calls the keyboard on the screen coming, going or changing its size, which
 *  iPadOS says before it moves. */
export const keyboardEvents = {
  moves: "keyboardWillChangeFrame",
  goes: "keyboardWillHide",
} as const;
