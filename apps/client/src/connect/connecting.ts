import { Code, ConnectError } from "@connectrpc/connect";
import { connectionCodeFrom } from "@foyer/shared";
import { Store } from "../frame/store";

/** How an app opened the page that connects it: with the code it shows, or "" for someone to type it,
 *  or to sign in by itself, with everything it asks for in the address's query. */
export type AskedToConnect = { by: "code"; code: string } | { by: "itself"; query: string };

/** What this device asks the backend about a code that an app shows, for whoever is signed in. Each
 *  fails as not found once the code doesn't work any more. */
export type ConnectingCalls = {
  /** Gives what the app is called, and the code as it shows it. */
  lookUp(code: string): Promise<{ name: string; code: string }>;
  approve(code: string, timeZone: string): Promise<void>;
  decline(code: string): Promise<void>;
};

/** Where someone is on the way to connecting an app: typing its code, which may be wrong, waiting
 *  for what the code in the address stands for, asked whether to connect it, or done, one way or the
 *  other. */
export type ConnectingStep =
  | { is: "typing"; problem: string | null }
  | { is: "looking" }
  | { is: "asked"; name: string; code: string; problem: string | null }
  | { is: "connected"; name: string }
  | { is: "declined"; name: string };

/** Connects an app that shows a code, once the person signed in has said yes. */
export class Connecting {
  readonly step = new Store<ConnectingStep>({ is: "typing", problem: null });
  readonly #calls: ConnectingCalls;
  readonly #signedOut: () => void;
  #asking = false;

  /** `signedOut` is called when the backend says that nobody is signed in any more. */
  constructor(calls: ConnectingCalls, signedOut: () => void) {
    this.#calls = calls;
    this.#signedOut = signedOut;
  }

  /** Looks up the code in the address the app opened, or has someone type it when there's none. */
  open(code: string): Promise<void> {
    if (code === "") return Promise.resolve();
    this.step.set({ is: "looking" });
    return this.lookUp(code);
  }

  /** Looks up the code someone typed, to ask whether to connect the app that shows it. */
  lookUp(typed: string): Promise<void> {
    return this.#ask(
      async () => {
        const code = connectionCodeFrom(typed);
        if (code === null) return this.#typeAgain(codeEnded);
        this.step.set({ is: "asked", ...(await this.#calls.lookUp(code)), problem: null });
      },
      (problem) => this.#typeAgain(problem),
    );
  }

  /** Connects the app, whose days are those of `timeZone`. */
  approve(timeZone: string): Promise<void> {
    return this.#answer("connected", (code) => this.#calls.approve(code, timeZone));
  }

  decline(): Promise<void> {
    return this.#answer("declined", (code) => this.#calls.decline(code));
  }

  async #answer(is: "connected" | "declined", call: (code: string) => Promise<void>) {
    const asked = this.step.get();
    if (asked.is !== "asked") return;
    await this.#ask(
      async () => {
        await call(asked.code);
        this.step.set({ is, name: asked.name });
      },
      (problem) => this.step.set({ ...asked, problem }),
    );
  }

  async #ask(call: () => Promise<void> | void, failed: (problem: string) => void): Promise<void> {
    if (this.#asking) return;
    this.#asking = true;
    try {
      await call();
    } catch (error) {
      const { code } = ConnectError.from(error);
      if (code === Code.Unauthenticated) this.#signedOut();
      else if (code === Code.NotFound) this.#typeAgain(codeEnded);
      else failed(unreachable);
    } finally {
      this.#asking = false;
    }
  }

  #typeAgain(problem: string): void {
    this.step.set({ is: "typing", problem });
  }
}

const codeEnded =
  "That code doesn’t work any more. A code lasts 10 minutes and works once. Ask the computer for a new one.";
const unreachable = "Foyer couldn’t be reached. Check your connection and try again.";
