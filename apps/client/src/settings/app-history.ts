import { withCurlyApostrophes } from "../frame/messages";
import { Store } from "../frame/store";
import { dayAt, timeAt } from "../household/clock";
import { pastDayWords } from "../household/date-words";

/** One thing an app did, however many things it changed, at a time in milliseconds since 1970. */
export type Did = { id: string; at: number; what: string; undone: boolean };

/** Why something an app did stays as it is, and whether that's only for now. */
export type Stays = { words: string; onlyForNow: boolean };

/** Something an app did, and what came of undoing it on this device: whether that's still being
 *  asked, and why it stays, or null when nothing said so. */
export type ShownDid = Did & { undoing: boolean; stays: Stays | null };

/** What an app did, newest first, or null before it was read, and whether the last try to read it
 *  failed. */
export type AppHistory = { did: ShownDid[] | null; failed: boolean };

/** What this device asks the backend about what an app did. */
export type AppHistoryCalls = {
  /** Gives it newest first. */
  list(appId: string): Promise<Did[]>;
  /** Undoes one thing, or gives why it stays. */
  undo(appId: string, id: string): Promise<Stays | null>;
};

const unread: AppHistory = { did: null, failed: false };

/** What each app that uses Foyer as whoever is signed in did, as its page lists it and undoes it. */
export class AppHistories {
  readonly #calls: AppHistoryCalls;
  readonly #known = new Map<string, Store<AppHistory>>();

  constructor(calls: AppHistoryCalls) {
    this.#calls = calls;
  }

  /** What an app did, as far as this device knows. */
  of(appId: string): Store<AppHistory> {
    const known = this.#known.get(appId) ?? new Store<AppHistory>(unread);
    this.#known.set(appId, known);
    return known;
  }

  /** Reads what an app did, and keeps what came of undoing it here. */
  async read(appId: string): Promise<void> {
    const known = this.of(appId);
    try {
      const did = await this.#calls.list(appId);
      const before = new Map(known.get().did?.map((each) => [each.id, each]));
      this.#set(appId, known, {
        did: did.map((each) => readAgain(each, before.get(each.id))),
        failed: false,
      });
    } catch {
      this.#set(appId, known, { ...known.get(), failed: true });
    }
  }

  /** Undoes one thing an app did, unless it has to stay. Gives whether the household answered. */
  async undo(appId: string, id: string): Promise<boolean> {
    const known = this.of(appId);
    const change = (changed: (each: ShownDid) => Partial<ShownDid>) => {
      const { did, failed } = known.get();
      if (did) this.#set(appId, known, { did: did.map((e) => ({ ...e, ...changed(e) })), failed });
    };
    change((each) => (each.id === id ? { undoing: true, stays: null } : {}));
    try {
      const stays = await this.#calls.undo(appId, id);
      change((each) => {
        if (each.id === id) return { undoing: false, undone: stays === null, stays };
        return stays === null && each.stays?.onlyForNow ? { stays: null } : {};
      });
      return true;
    } catch {
      change((each) => (each.id === id ? { undoing: false } : {}));
      return false;
    }
  }

  /** Forgets it all, once the person has signed out. */
  signedOut(): void {
    this.#known.clear();
  }

  #set(appId: string, known: Store<AppHistory>, history: AppHistory): void {
    if (this.#known.get(appId) === known) known.set(history);
  }
}

function readAgain(did: Did, before: ShownDid | undefined): ShownDid {
  const { undone = false, undoing = false, stays = null } = before ?? {};
  return { ...did, undone: did.undone || undone, undoing, stays: stays?.onlyForNow ? null : stays };
}

/** What an app did by day, newest first, each day with its name. */
export function byDay(
  did: readonly ShownDid[],
  now: number,
): { day: string; name: string; did: ShownDid[] }[] {
  const today = dayAt(now);
  const days = Map.groupBy(did, ({ at }) => dayAt(at));
  return [...days].map(([day, all]) => ({ day, name: pastDayWords(day, today), did: all }));
}

/** What's said under something an app did: when, and why it stays when it has to. */
export function underDid({ at, stays }: ShownDid): string {
  return stays ? `${timeAt(at)}. ${withCurlyApostrophes(stays.words)}` : timeAt(at);
}

/** Whether something an app did can be undone, as far as this device knows. */
export function canUndo({ undone, undoing, stays }: ShownDid): boolean {
  return !undone && !undoing && (stays === null || stays.onlyForNow);
}
