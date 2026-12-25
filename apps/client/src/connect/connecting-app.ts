import { Code, ConnectError } from "@connectrpc/connect";
import { Store } from "../frame/store";

/** An app that signs in by itself, as the backend knows it. */
export type AppAsking = {
  name: string;
  /** The site that says that's its name. */
  publisher: string;
  /** The site that the answer goes to, or "" when it stays on this computer. */
  goesTo: string;
  /** The address that tells it no. */
  declineAddress: string;
};

/** What this device asks the backend about an app that signs in by itself, for whoever is signed in.
 *  Each fails as an invalid argument when what's asked isn't from an app that can connect. */
export type ConnectingAppCalls = {
  lookUp(query: string): Promise<AppAsking>;
  /** Gives the address that tells the app yes, which works once and not for long. */
  approve(query: string, timeZone: string): Promise<string>;
};

/** Where someone is on the way to connecting an app that signs in by itself: waiting for who it is,
 *  which may be unknown or out of reach, asked whether to connect it, or done, one way or the
 *  other. */
export type ConnectingAppStep =
  | { is: "looking" }
  | { is: "unreachable" }
  | { is: "unknown" }
  | { is: "asked"; app: AppAsking; problem: string | null }
  | { is: "approved"; name: string }
  | { is: "declined"; name: string };

/** Connects an app that signs in by itself, once the person signed in has said yes. */
export class ConnectingApp {
  readonly step = new Store<ConnectingAppStep>({ is: "looking" });
  readonly #query: string;
  readonly #calls: ConnectingAppCalls;
  readonly #then: { signedOut: () => void; answerApp: (address: string) => void };
  #asking = false;

  /** `signedOut` is called when the backend says that nobody is signed in any more, and `answerApp`
   *  with the address that gives the app its answer. */
  constructor(
    query: string,
    calls: ConnectingAppCalls,
    then: { signedOut: () => void; answerApp: (address: string) => void },
  ) {
    this.#query = query;
    this.#calls = calls;
    this.#then = then;
  }

  /** Looks up who is asking. */
  open(): Promise<void> {
    this.step.set({ is: "looking" });
    return this.#ask(
      async () => {
        const app = await this.#calls.lookUp(this.#query);
        this.step.set({ is: "asked", app, problem: null });
      },
      () => this.step.set({ is: "unreachable" }),
    );
  }

  /** Tells the app yes, whose days are those of `timeZone`. */
  async approve(timeZone: string): Promise<void> {
    const asked = this.step.get();
    if (asked.is !== "asked") return;
    await this.#ask(
      async () => {
        const address = await this.#calls.approve(this.#query, timeZone);
        this.step.set({ is: "approved", name: asked.app.name });
        this.#then.answerApp(address);
      },
      () => this.step.set({ ...asked, problem: unreachable }),
    );
  }

  /** Tells the app no. */
  decline(): void {
    const asked = this.step.get();
    if (asked.is !== "asked" || this.#asking) return;
    this.step.set({ is: "declined", name: asked.app.name });
    this.#then.answerApp(asked.app.declineAddress);
  }

  async #ask(call: () => Promise<void>, failed: () => void): Promise<void> {
    if (this.#asking) return;
    this.#asking = true;
    try {
      await call();
    } catch (error) {
      const { code } = ConnectError.from(error);
      if (code === Code.Unauthenticated) this.#then.signedOut();
      else if (code === Code.InvalidArgument) this.step.set({ is: "unknown" });
      else failed();
    } finally {
      this.#asking = false;
    }
  }
}

const unreachable = "Foyer couldn’t be reached. Check your connection and try again.";
