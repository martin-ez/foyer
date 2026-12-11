import type { PasteHeard } from "./pastes";

export type { PasteHeard } from "./pastes";

/** Hears what's pasted into the text `input`, a browser's one-line field, which would drop its
 *  line breaks, until the returned function is called. */
export function listenForPastes(input: unknown, heard: PasteHeard): () => void {
  if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)) return () => {};
  const pasting = (event: Event) => {
    const clipboard = event instanceof ClipboardEvent ? event.clipboardData : null;
    const pasted = clipboard?.getData("text/plain") ?? "";
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    if (heard(pasted, input.value.slice(0, start), input.value.slice(end))) event.preventDefault();
  };
  input.addEventListener("paste", pasting);
  return () => input.removeEventListener("paste", pasting);
}
