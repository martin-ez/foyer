import { messages } from "../frame/messages";
import { copyWords } from "./copying";

/** Copies words, and says that `what` they are is copied, or that someone has to do it themselves. */
export async function copy(what: string, words: string): Promise<void> {
  try {
    if (await copyWords(words)) messages.say(`The ${what} is copied`);
  } catch {
    messages.say(`Copying didn’t work. Select the ${what} and copy it yourself`);
  }
}
