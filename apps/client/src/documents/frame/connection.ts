import { Store } from "./store";

const tryingTakes = 700;

/** Whether this device reaches Foyer, and how many changes wait on it until it does. */
export class Connection {
  readonly online = new Store(true);
  readonly waiting = new Store(0);
  readonly trying = new Store(false);
  #reaches: () => boolean;

  /** `reaches` says whether Foyer can be reached now. */
  constructor(reaches: () => boolean) {
    this.#reaches = reaches;
    this.look();
  }

  /** Looks whether Foyer can be reached now. */
  look = () => {
    const online = this.#reaches();
    if (online) this.waiting.set(0);
    this.online.set(online);
  };

  /** Looks again because someone asked, long enough for them to see it. */
  tryAgain() {
    if (this.trying.get()) return;
    this.trying.set(true);
    setTimeout(() => {
      this.trying.set(false);
      this.look();
    }, tryingTakes);
  }

  /** Counts a change that waits to be sent. */
  changed() {
    if (!this.online.get()) this.waiting.set(this.waiting.get() + 1);
  }
}

/** What the Offline sign says about the changes that wait on this device. */
export function waitingWords(changes: number, device: string): string {
  if (changes === 0) return "Nothing is waiting to be sent.";
  return `${changes === 1 ? "1 change is" : `${changes} changes are`} waiting on this ${device}.`;
}

/** What signing out says when changes that haven't been sent would be lost. */
export function losingWords(changes: number): string {
  return changes === 1
    ? "1 change isn’t sent yet. Signing out loses it."
    : `${changes} changes aren’t sent yet. Signing out loses them.`;
}
