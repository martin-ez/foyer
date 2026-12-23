import { messageStays } from "../design/stays";
import { Store } from "./store";

/** What a message offers to do, on a button that says `title`. */
export type Offer = { title: string; go: () => void };

/** What Foyer tells someone in passing, such as where something went, and what it offers with it,
 *  such as to put back what they just did. */
export type Message = { id: number; words: string; offer?: Offer };

/** The message over the page. There's one at a time, and it leaves on its own after a moment. */
export class Messages {
  readonly shown = new Store<Message | null>(null);
  #last = 0;
  #leaving: ReturnType<typeof setTimeout> | undefined;

  /** Shows `words` in place of any other message, with a button that offers something, which says
   *  "Undo" when it's only given what to do. */
  say(words: string, offer?: Offer | (() => void)) {
    this.#last += 1;
    const offers = typeof offer === "function" ? { title: "Undo", go: offer } : offer;
    this.shown.set({ id: this.#last, words, ...(offers ? { offer: offers } : {}) });
    clearTimeout(this.#leaving);
    this.#leaving = setTimeout(() => this.shown.set(null), messageStays);
  }

  /** Takes the message away, when what it offers no longer makes sense. */
  drop() {
    clearTimeout(this.#leaving);
    this.shown.set(null);
  }

  /** Does what the message offers, and takes the message away. */
  take() {
    const message = this.shown.get();
    this.drop();
    message?.offer?.go();
  }
}

/** The messages of the app. */
export const messages = new Messages();

const longestName = 24;

/** The name of something in a message, in quotes, cut so the message stays short. */
export function named(name: string): string {
  const letters = [...name];
  const cut = letters.slice(0, longestName).join("").trimEnd();
  return `“${letters.length > longestName ? `${cut}…` : name}”`;
}
