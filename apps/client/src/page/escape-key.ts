/** Calls `onEscape` when Escape is pressed while `on`, which the iPad app doesn't hear yet: its views
 *  close with VoiceOver's escape instead. */
export function useEscapeKey(_onEscape: () => void, _on: boolean): void {}
