/** What hears text pasted into a line: the text, and what the line holds before and after where
 *  it goes. Returns whether it takes the text, keeping it out of the line. */
export type PasteHeard = (pasted: string, before: string, after: string) => boolean;

/** Hears what's pasted into the text `input`, where the line would drop its line breaks, until the
 *  returned function is called. The iPad's line keeps them, so its changes show them instead. */
export function listenForPastes(_input: unknown, _heard: PasteHeard): () => void {
  return () => {};
}
