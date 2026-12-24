import { connectionNameProblem } from "@foyer/shared/documents";
import { Store } from "../frame/store";
import { dayAt } from "../household/clock";
import { agoWords, fullDateWords } from "../household/date-words";

/** A program that uses Foyer as whoever is signed in. Its times are in milliseconds since 1970: when
 *  it was last used, or null when it never was, and when it was removed and leaves the list for
 *  good, or null while it works. */
export type ConnectedApp = {
  id: string;
  name: string;
  connectedAt: number;
  lastUsedAt: number | null;
  removedAt: number | null;
  goneAt: number | null;
};

/** What this device asks the backend about the apps of whoever is signed in. */
export type ConnectedAppsCalls = {
  /** Gives them in the order they're listed in. */
  list(): Promise<ConnectedApp[]>;
  /** Makes a key for an app of that name, whose days are those of `timeZone`. */
  make(name: string, timeZone: string): Promise<{ key: string; app: ConnectedApp }>;
  remove(id: string): Promise<void>;
  restore(id: string): Promise<void>;
};

/** The apps as last read, or null before any were, and whether the last try to read them failed. */
export type KnownApps = { apps: ConnectedApp[] | null; failed: boolean };

/** The apps that use Foyer as whoever is signed in, as Settings lists them: they're removed there,
 *  and keys for others are made. */
export class ConnectedApps {
  readonly known = new Store<KnownApps>({ apps: null, failed: false });
  readonly #calls: ConnectedAppsCalls;
  readonly #now: () => number;
  #round = 0;

  constructor(calls: ConnectedAppsCalls, now: () => number = Date.now) {
    this.#calls = calls;
    this.#now = now;
  }

  async read(): Promise<void> {
    this.#round += 1;
    const round = this.#round;
    try {
      const apps = await this.#calls.list();
      if (round === this.#round) this.known.set({ apps, failed: false });
    } catch {
      if (round === this.#round) this.known.set({ apps: this.known.get().apps, failed: true });
    }
  }

  /** Makes a key for an app that can't show a code, and gives it. It's never known again. */
  async make(name: string, timeZone: string): Promise<string> {
    const { key, app } = await this.#calls.make(name, timeZone);
    this.#round += 1;
    const { apps } = this.known.get();
    if (apps) this.known.set({ apps: [app, ...apps], failed: false });
    return key;
  }

  /** Removes an app, which stops working at once. Gives whether that worked. */
  remove(id: string): Promise<boolean> {
    const now = this.#now();
    return this.#change(id, { removedAt: now }, () => this.#calls.remove(id));
  }

  /** Has an app that was removed work again. Gives whether that worked. */
  restore(id: string): Promise<boolean> {
    return this.#change(id, { removedAt: null, goneAt: null }, () => this.#calls.restore(id));
  }

  /** Forgets them, once the person has signed out. */
  signedOut(): void {
    this.#round += 1;
    this.known.set({ apps: null, failed: false });
  }

  async #change(
    id: string,
    changed: Partial<ConnectedApp>,
    call: () => Promise<void>,
  ): Promise<boolean> {
    this.#round += 1;
    const { apps, failed } = this.known.get();
    if (apps) {
      const all = apps.map((app) => (app.id === id ? { ...app, ...changed } : app));
      const removed = all.filter((app) => !isWorking(app));
      this.known.set({ apps: [...all.filter(isWorking), ...removed], failed });
    }
    let worked = true;
    try {
      await call();
    } catch {
      worked = false;
    }
    await this.read();
    return worked;
  }
}

/** Whether an app still works, rather than being listed only because it did. */
export function isWorking({ removedAt }: ConnectedApp): boolean {
  return removedAt === null;
}

/** What the row of an app says under its name. */
export function rowWords(app: ConnectedApp, now: number): string {
  if (!isWorking(app)) return staysWords("Removed. It stays here until", app, now) ?? "Removed";
  return app.lastUsedAt === null ? "Not used yet" : `Used ${agoWords(app.lastUsedAt, now)}`;
}

/** What the page of an app says of it. */
export function appWords(app: ConnectedApp, now: number): string {
  const connected = `Connected ${agoWords(app.connectedAt, now)}.`;
  if (app.removedAt !== null) {
    const stays = staysWords(" It stays in the list until", app, now);
    return `${connected} Removed ${agoWords(app.removedAt, now)}.${stays ? `${stays}.` : ""}`;
  }
  const used =
    app.lastUsedAt === null ? "Not used yet" : `Last used ${agoWords(app.lastUsedAt, now)}`;
  return `${connected} ${used}.`;
}

/** Why a key can't be made for an app of this name, or null when it can. */
export function keyNameProblem(name: string): string | null {
  if (name.trim() === "") return "Give it a name, to know it by.";
  return connectionNameProblem(name.trim()) && "That name can’t be used. Try a shorter one.";
}

function staysWords(until: string, { goneAt }: ConnectedApp, now: number): string | null {
  return goneAt === null ? null : `${until} ${fullDateWords(dayAt(goneAt), dayAt(now))}`;
}
