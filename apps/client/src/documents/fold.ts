/** Words as they're compared when accents and capitals make no difference. */
export function fold(words: string): string {
  return words.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}
