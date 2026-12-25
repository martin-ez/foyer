import { messageStays } from "../design/stays";
import { Store } from "./store";

/** What a message offers to do, on a button that says `title`. */
export type Offer = { title: string; go: () => void };

/** What a message is about: one thing someone did, or an item, by its id. */
export type Subject = { readonly id: number } | string;

/** What Foyer tells someone in passing, such as where something went, and what it offers with it,
 *  such as to put back what they just did. */
export type Message = { id: number; words: string; offers: Offer[]; about: Subject | null };

/** The message over the page. There's one at a time, and it leaves on its own after a moment. */
export class Messages {
  readonly shown = new Store<Message | null>(null);
  #last = 0;
  #leaving: ReturnType<typeof setTimeout> | undefined;

  /** Shows `words` in place of any other message, with a button for each thing it offers, which
   *  says "Undo" when it's only given what to do. */
  say(words: string, ...offered: (Offer | (() => void))[]) {
    this.sayAbout(null, words, ...offered);
  }

  /** Shows a message as `say` does, which `dropAbout` takes away once what it's about is taken
   *  back. */
  sayAbout(about: Subject | null, words: string, ...offered: (Offer | (() => void))[]) {
    this.#last += 1;
    const offers = offered.map((offer) =>
      typeof offer === "function" ? { title: "Undo", go: offer } : offer,
    );
    this.shown.set({ id: this.#last, words, offers, about });
    clearTimeout(this.#leaving);
    this.#leaving = setTimeout(() => this.shown.set(null), messageStays);
  }

  /** Takes the message away, when what it offers no longer makes sense. */
  drop() {
    clearTimeout(this.#leaving);
    this.shown.set(null);
  }

  /** Takes the message away when it's about this, and leaves any other. */
  dropAbout(about: Subject) {
    if (this.shown.get()?.about === about) this.drop();
  }

  /** Does one of the things the message offers, the first unless another is given, and takes the
   *  message away. */
  take(offer = this.shown.get()?.offers[0]) {
    const message = this.shown.get();
    this.drop();
    if (offer && message?.offers.includes(offer)) offer.go();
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
