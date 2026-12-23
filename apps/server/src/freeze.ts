/** When today's store stopped taking changes, and when the household switched to the new app, or
 *  null while it hasn't. */
export type Frozen = { frozenAt: number; switchedAt: number | null };

const key = "frozen";

/** What someone sees while today's store can't be changed. */
export const whyFrozen = {
  moving:
    "Foyer is moving to its new app. You can read it meanwhile. What you change is kept on this device.",
  moved: "Foyer has moved to its new app. This is how it was before, only to read.",
};

/** What the Shortcut says to a capture made while today's store can't be changed. */
export const captureLater = "Foyer is moving to its new app. Try again in a few minutes.";

/** Whether today's store can be changed. It's kept beside the store's tables, so nothing in them
 *  changes. */
export class Freeze {
  readonly #kv: SyncKvStorage;

  constructor(kv: SyncKvStorage) {
    this.#kv = kv;
  }

  /** Since when the store can't be changed, or null while it can. */
  get now(): Frozen | null {
    return this.#kv.get<Frozen>(key) ?? null;
  }

  /** Whether the household uses the new app and its store. */
  get hasSwitched(): boolean {
    return (this.now?.switchedAt ?? null) !== null;
  }

  /** What to tell someone who has today's app open, or null while the store can be changed. */
  get why(): string | null {
    if (!this.now) return null;
    return this.hasSwitched ? whyFrozen.moved : whyFrozen.moving;
  }

  /** Stops the store from being changed, if it isn't already. */
  start(): void {
    if (!this.now) this.#kv.put(key, { frozenAt: Date.now(), switchedAt: null } satisfies Frozen);
  }

  /** Marks that the household switched, at a time. */
  switched(at: number): void {
    if (this.now) this.#kv.put(key, { ...this.now, switchedAt: at } satisfies Frozen);
  }

  /** Puts back how the store was frozen, or wasn't, as after rolling it back, which undoes it. */
  putBack(frozen: Frozen | null): void {
    if (frozen) this.#kv.put(key, frozen satisfies Frozen);
    else this.end();
  }

  /** Lets the store be changed again. */
  end(): void {
    this.#kv.delete(key);
  }
}
