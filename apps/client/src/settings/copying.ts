import { Share } from "react-native";

/** Offers words to copy, in the share sheet, which says so itself once they are. */
export async function copyWords(words: string): Promise<boolean> {
  await Share.share({ message: words });
  return false;
}
