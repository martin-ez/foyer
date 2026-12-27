/** What React Native calls the keyboard on the screen coming, going or changing its size, which on
 *  Android it only says as it moves. */
export const keyboardEvents = {
  moves: "keyboardDidShow",
  goes: "keyboardDidHide",
} as const;
