import { Refused, Unreadable } from "./models";
import { unitsTaken } from "./units";

const minute = 60 * 1000;
const hour = 60 * minute;
const day = 24 * hour;

/** When what's in the household is indexed for search. */
export const indexing = {
  /** How long the words of a document stay the same before they're indexed, and how long after a
   *  picture is added it is. */
  settlesIn: hour,
  /** How long after the first change the words are indexed even if they never settle. */
  waitsAtMost: day,
  /** How long until it's tried again after the free units are used up. */
  retriesRefusedIn: hour,
  /** How long until it's tried again after anything else goes wrong. */
  retriesFailedIn: 15 * minute,
  /** How many of the 10,000 free units a day it leaves for searches. */
  stopsAt: 8_000,
} as const;

/** Work that asks the models while nobody waits for it. Once the free units it may take are used up,
 *  or a model refuses or fails, it stops for a while. */
export class BackgroundWork {
  readonly #storage: DurableObjectStorage;
  readonly #pausedUntilKey: string;

  /** `name` tells its pauses from those of other work. */
  constructor(storage: DurableObjectStorage, name: string) {
    this.#storage = storage;
    this.#pausedUntilKey = `${name}-paused-until`;
  }

  /** Until when it's stopped, or 0 when it isn't. */
  get pausedUntil(): number {
    return this.#storage.kv.get<number>(this.#pausedUntilKey) ?? 0;
  }

  /** Lets it go on at once. */
  resume(): void {
    this.#storage.kv.delete(this.#pausedUntilKey);
  }

  /** Does some of the work, unless too few free units are left. */
  async run(work: () => Promise<void>): Promise<void> {
    if (unitsTaken(this.#storage.sql, Date.now()) >= indexing.stopsAt) {
      return this.#pause(indexing.retriesRefusedIn);
    }
    try {
      await work();
    } catch (error) {
      if (error instanceof Refused) return this.#pause(indexing.retriesRefusedIn);
      console.error(`Indexing for search failed: ${error}`);
      this.#pause(indexing.retriesFailedIn);
    }
  }

  #pause(time: number): void {
    this.#storage.kv.put(this.#pausedUntilKey, Date.now() + time);
  }
}

/** Waits until everything asked at once is answered, then fails if any of it did, as refused when a
 *  model refused. */
export async function allDone(asked: readonly Promise<void>[]): Promise<void> {
  const done = await Promise.allSettled(asked);
  const failed = done.filter((each) => each.status === "rejected").map(({ reason }) => reason);
  if (failed.length > 0) throw failed.find((why) => why instanceof Refused) ?? failed[0];
}

/** What a model answers, or null when it can't read what it was sent. */
export async function orNull<Value>(asked: Promise<Value>): Promise<Value | null> {
  try {
    return await asked;
  } catch (error) {
    if (error instanceof Unreadable) return null;
    throw error;
  }
}
