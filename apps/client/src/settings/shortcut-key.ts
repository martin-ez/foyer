import { Store } from "../frame/store";
import { dayAt } from "../household/clock";
import { dayWords } from "../household/date-words";

/** When a Shortcut's key was made and last used, in milliseconds since 1970. Its last use is to
 *  within a day, or null before there was any. */
export type KeyTimes = { madeAt: number; lastUsedAt: number | null };

/** What this device asks the backend about the key of whoever is signed in. */
export type ShortcutKeyCalls = {
  read(): Promise<KeyTimes | null>;
  /** Gives the new key, which takes the place of any other. */
  make(): Promise<string>;
  remove(): Promise<void>;
};

/** What's known of someone's key. One that's `new` was just made, and is known in full only until
 *  they're done with it. */
export type KnownKey =
  | { is: "reading" }
  | { is: "unread" }
  | { is: "none" }
  | { is: "new"; key: string }
  | ({ is: "made" } & KeyTimes);

/** The key someone's iPhone Shortcut adds tasks to their Inbox with, as its page shows it: they
 *  make it, replace it and remove it here. */
export class ShortcutKey {
  readonly known = new Store<KnownKey>({ is: "reading" });
  /** Why making or removing it last failed, in words, or null. */
  readonly problem = new Store<string | null>(null);
  readonly #calls: ShortcutKeyCalls;
  readonly #now: () => number;
  #madeAt = 0;
  #asking = false;

  constructor(calls: ShortcutKeyCalls, now: () => number = Date.now) {
    this.#calls = calls;
    this.#now = now;
  }

  /** Reads whether there's a key, and when it was made and last used. */
  read(): Promise<void> {
    return this.#ask(async () => {
      this.known.set({ is: "reading" });
      try {
        const times = await this.#calls.read();
        this.known.set(times ? { is: "made", ...times } : { is: "none" });
      } catch {
        this.known.set({ is: "unread" });
      }
    });
  }

  /** Makes a key, in place of the one there was. */
  make(): Promise<void> {
    return this.#ask(async () => {
      try {
        const key = await this.#calls.make();
        this.#madeAt = this.#now();
        this.known.set({ is: "new", key });
      } catch {
        this.problem.set("Making a key didn’t work. Try again.");
      }
    });
  }

  /** Forgets the new key itself, once someone has copied it. */
  done(): void {
    if (this.known.get().is !== "new") return;
    this.known.set({ is: "made", madeAt: this.#madeAt, lastUsedAt: null });
  }

  remove(): Promise<void> {
    return this.#ask(async () => {
      try {
        await this.#calls.remove();
        this.known.set({ is: "none" });
      } catch {
        this.problem.set("Removing the key didn’t work. Try again.");
      }
    });
  }

  async #ask(call: () => Promise<void>): Promise<void> {
    if (this.#asking) return;
    this.#asking = true;
    this.problem.set(null);
    await call();
    this.#asking = false;
  }
}

/** When a key was made and last used, in words, on the day it is `today`. */
export function keyWords({ madeAt, lastUsedAt }: KeyTimes, today: string): string {
  const used = lastUsedAt === null ? "not used yet" : `last used ${onDay(lastUsedAt, today)}`;
  return `Its key was made ${onDay(madeAt, today)}, and ${used}.`;
}

function onDay(at: number, today: string): string {
  const day = dayAt(at);
  return day >= today ? "today" : `on ${dayWords(day, today)}`;
}
