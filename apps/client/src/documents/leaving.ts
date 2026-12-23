/** The backend's part in signing out. */
export type EndsSession = { signOut: (request: Record<string, never>) => Promise<unknown> };

/** Whether this device still has to tell the backend that someone signed out. */
export type KeptLeaving = { read: () => boolean; write: (leaving: boolean) => void };

/** Signs someone out here at once, and ends their session on the backend as soon as it can be
 *  reached, which may be the next time Foyer opens. */
export class Leaving {
  readonly #sessions: EndsSession;
  readonly #kept: KeptLeaving;
  #ending: Promise<boolean> | null = null;
  #refusedToKeep = false;

  constructor(sessions: EndsSession, kept: KeptLeaving) {
    this.#sessions = sessions;
    this.#kept = kept;
  }

  /** Whether the backend has yet to end a session someone signed out of. */
  get isUnfinished(): boolean {
    return this.#refusedToKeep || this.#kept.read();
  }

  /** Notes that someone signed out, whatever the backend says. */
  start(): void {
    this.#kept.write(true);
    this.#refusedToKeep = !this.#kept.read();
  }

  /** Ends the session someone signed out of, and says whether the backend has none left to end. */
  finish(): Promise<boolean> {
    if (!this.isUnfinished) return Promise.resolve(true);
    this.#ending ??= this.#end().finally(() => {
      this.#ending = null;
    });
    return this.#ending;
  }

  /** Forgets about it, as when someone signs in again, which gives the browser another session. */
  drop(): void {
    this.#kept.write(false);
    this.#refusedToKeep = false;
  }

  async #end(): Promise<boolean> {
    try {
      await this.#sessions.signOut({});
    } catch {
      return false;
    }
    this.drop();
    return true;
  }
}
