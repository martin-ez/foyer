import { messageStays } from "../design/tokens";
import { Store } from "./store";

/** What Foyer tells someone in passing, such as where something went. `undo` puts back what they
 *  just did. */
export type Message = { id: number; words: string; undo?: () => void };

/** The message over the page. There's one at a time, and it leaves on its own after a moment. */
export class Messages {
  readonly shown = new Store<Message | null>(null);
  #last = 0;
  #leaving: ReturnType<typeof setTimeout> | undefined;

  /** Shows `words` in place of any other message. */
  say(words: string, undo?: () => void) {
    this.#last += 1;
    this.shown.set({ id: this.#last, words, ...(undo ? { undo } : {}) });
    clearTimeout(this.#leaving);
    this.#leaving = setTimeout(() => this.shown.set(null), messageStays);
  }

  /** Puts back what the message is about, and takes the message away. */
  undo() {
    const message = this.shown.get();
    clearTimeout(this.#leaving);
    this.shown.set(null);
    message?.undo?.();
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
