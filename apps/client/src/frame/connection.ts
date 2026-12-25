import type { ConnectionState } from "../sync/connection";
import { Store } from "./store";

const tryingTakes = 700;
const longWait = 24 * 60 * 60 * 1000;

/** How many changes wait on this device to be sent, and since when, in milliseconds since 1970. */
export type Waiting = { count: number; since: number | null };

/** What the Offline sign says of the connection to the household. */
export class Connection {
  readonly online = new Store(true);
  /** Whether it waits for the day's limits to start again. */
  readonly limited = new Store(false);
  readonly waiting = new Store<Waiting>({ count: 0, since: null });
  readonly trying = new Store(false);
  #tryNow: () => void;

  /** `tryNow` tries to connect without waiting for the next try. */
  constructor(tryNow: () => void) {
    this.#tryNow = tryNow;
  }

  /** Takes in how the connection is, and what waits. */
  take(state: ConnectionState, { count, since }: Waiting) {
    const before = this.waiting.get();
    if (before.count !== count || before.since !== since) this.waiting.set({ count, since });
    this.limited.set(state === "limited");
    this.online.set(state === "open" || state === "opening");
  }

  /** Tries to connect because someone asked, long enough for them to see it. */
  tryAgain() {
    if (this.trying.get()) return;
    this.trying.set(true);
    this.#tryNow();
    setTimeout(() => this.trying.set(false), tryingTakes);
  }
}

/** What the Offline sign says about the changes that wait on this device, and since when once it's
 *  been over a day, with `day` to say it in words. */
export function waitingWords(
  { count, since }: Waiting,
  device: string,
  now: number,
  day: (at: number) => string,
): string {
  if (count === 0) return "Nothing is waiting to be sent.";
  const waits = `${count === 1 ? "1 change is" : `${count} changes are`} waiting on this ${device}`;
  return since !== null && now - since > longWait ? `${waits} since ${day(since)}.` : `${waits}.`;
}

/** What signing out says when changes that haven't been sent would be lost. */
export function losingWords(changes: number): string {
  return changes === 1
    ? "1 change isn’t sent yet. Signing out loses it."
    : `${changes} changes aren’t sent yet. Signing out loses them.`;
}
