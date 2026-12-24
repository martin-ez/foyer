/** Copies words, and says whether they're copied now. Fails when the browser doesn't allow it. */
export async function copyWords(words: string): Promise<boolean> {
  await navigator.clipboard.writeText(words);
  return true;
}
