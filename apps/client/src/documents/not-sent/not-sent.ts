import { Store } from "../frame/store";

/** Something the member did before the switch that this device never sent, in the words it was kept
 *  with, how many times they did it in a row, and when they last did, in milliseconds since 1970. */
export type NotSent = { id: string; words: string; times: number; at: number };

/** Where this device keeps what a member did that was never sent. */
export type KeptNotSent = {
  /** Everything kept, in the order it was done. */
  load: () => Promise<NotSent[]>;
  forget: (id: string) => void;
  /** Keeps something again that `forget` just forgot. */
  keepAgain: (id: string) => void;
};

/** What the member did before the switch that this device never sent, for them to do again or tick
 *  off. What's ticked is forgotten, and stays in the list to untick until the app opens again. */
export class NotSentList {
  readonly all = new Store<readonly NotSent[]>([]);
  readonly ticked = new Store<ReadonlySet<string>>(new Set());
  #kept: KeptNotSent | null = null;

  /** Lists what's in `kept`, or nothing for null, as once nobody is signed in. */
  async open(kept: KeptNotSent | null): Promise<void> {
    this.#kept = kept;
    this.all.set([]);
    this.ticked.set(new Set());
    const all = (await kept?.load()) ?? [];
    if (this.#kept === kept) this.all.set(all);
  }

  /** Ticks something off, or unticks it when it's ticked. */
  tick(id: string) {
    const ticked = new Set(this.ticked.get());
    if (ticked.delete(id)) this.#kept?.keepAgain(id);
    else {
      ticked.add(id);
      this.#kept?.forget(id);
    }
    this.ticked.set(ticked);
  }
}

/** What this device never sent before the switch. It stays empty until the switch fills it. */
export const notSent = new NotSentList();

/** What Today says of `count` things that were never sent, or null when there are none. */
export function notSentWords(count: number): string | null {
  if (count === 0) return null;
  return count === 1
    ? "1 change wasn’t sent before the switch"
    : `${count} changes weren’t sent before the switch`;
}

/** When something was last done, `day` and `time`, and how many times when it's more than once. */
export function doneWords({ day, time, times }: { day: string; time: string; times: number }) {
  return times === 1 ? `${day}, ${time}` : `${times} times, last ${day}, ${time}`;
}
