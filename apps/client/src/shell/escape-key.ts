/** Calls `onEscape` when Escape is pressed while `on`, which the iPad app doesn't hear yet: its views
 *  close with VoiceOver's escape instead. */
export function useEscapeKey(_onEscape: () => void, _on: boolean): void {}

/** Calls `onEscape` when Escape is pressed while `on`, once nothing else has taken it, which the
 *  iPad app doesn't hear yet: its views close with VoiceOver's escape instead. */
export function useUntakenEscape(_onEscape: () => void, _on: boolean): void {}
