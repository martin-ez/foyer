import { Store } from "../frame/store";
import type { Usage } from "./usage";

/** What's known of the usage on this device: the last numbers read, or null before any were, and
 *  whether the last try to read them failed. */
export type KnownUsage = { usage: Usage | null; failed: boolean };

/** How long the numbers are used before they're read again, in milliseconds. */
export const readAgainAfter = 5 * 60_000;

/** Reads how much of the free plan is used, when something is about to show it, but not each
 *  time. */
export class UsageReading {
  readonly known = new Store<KnownUsage>({ usage: null, failed: false });
  readonly #ask: () => Promise<Usage>;
  readonly #now: () => number;
  #reading = false;

  constructor(ask: () => Promise<Usage>, now: () => number = Date.now) {
    this.#ask = ask;
    this.#now = now;
  }

  /** Reads the numbers, unless they were read a moment ago or are being read. */
  async read(): Promise<void> {
    const { usage } = this.known.get();
    if (this.#reading || (usage && this.#now() - usage.readAt < readAgainAfter)) return;
    this.#reading = true;
    try {
      this.known.set({ usage: await this.#ask(), failed: false });
    } catch {
      this.known.set({ usage, failed: true });
    } finally {
      this.#reading = false;
    }
  }
}
