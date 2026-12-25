import { afterMoves } from "../design/stillness";
import type { Found, Library, Lists } from "./library";
import { Store } from "./store";

/** How long after the last letter the household is asked what's close in meaning, and how long after
 *  that letter the list stops waiting for its answer, in milliseconds. */
export const asksAfter = 333;
export const waitsAtMost = 2000;

/** What a search shows, best first. Until it's `settled`, what's found by meaning can still join. */
export type Results = { found: readonly Found[]; settled: boolean };

/** A search as someone types it. What has the words shows at once. What's found by their meaning
 *  joins once, after they stop, and never while something moves or a finger is on it. */
export class TypedSearch {
  /** What's found, or null while there's too little to look for. */
  readonly results = new Store<Results | null>(null);
  readonly #library: Pick<Library, "search" | "connection">;
  #words: string;
  #missedMeaning = false;
  #drop = () => {};

  constructor(library: Pick<Library, "search" | "connection">, words: string) {
    this.#library = library;
    this.#words = words;
  }

  /** Searches until the function it gives is called. What found only the words for want of a
   *  connection is searched again once there's one. */
  follow(): () => void {
    const { online } = this.#library.connection;
    this.type(this.#words);
    const stop = online.follow(() => {
      if (online.get() && this.#missedMeaning) this.type(this.#words);
    });
    return () => {
      stop();
      this.#drop();
    };
  }

  /** Searches for `words` in place of those before. */
  type(words: string) {
    this.#drop();
    this.#words = words;
    const { online } = this.#library.connection;
    const search = this.#library.search(words);
    this.#missedMeaning = search !== null && !online.get();
    this.results.set(search && { found: search.byWords(), settled: !online.get() });
    if (!search || !online.get()) return;

    const asking = new AbortController();
    const settle = (lists: Lists) => {
      stopWaiting();
      this.#drop = afterMoves(() => this.results.set({ found: lists(), settled: true }));
    };
    const giveUp = () => {
      if (asking.signal.aborted) return;
      this.#missedMeaning = !online.get();
      settle(search.byWords);
    };
    const ask = async () => {
      try {
        const lists = await search.withMeaning(asking.signal);
        if (!asking.signal.aborted) settle(lists);
      } catch {
        giveUp();
      }
    };
    const timers = [setTimeout(ask, asksAfter), setTimeout(giveUp, waitsAtMost)];
    const stopWaiting = () => {
      asking.abort();
      for (const timer of timers) clearTimeout(timer);
    };
    this.#drop = stopWaiting;
  }

  /** Leaves the list as it is until someone types again, as when they picked something on it. */
  keep() {
    this.#drop();
    this.#missedMeaning = false;
    const now = this.results.get();
    if (now && !now.settled) this.results.set({ ...now, settled: true });
  }
}
