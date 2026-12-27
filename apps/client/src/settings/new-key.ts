import { Store } from "../frame/store";
import { keyNameProblem } from "./connected-apps";

/** Where someone is on the way to a new key: naming what it's for, with what's wrong if anything
 *  is, or done, with the key itself. */
export type NewKeyStep =
  | { is: "naming"; problem: string | null }
  | { is: "made"; name: string; key: string };

/** A key someone makes for an app that can't sign in by itself, known only for as long as this is. */
export class NewKey {
  readonly at = new Store<NewKeyStep>({ is: "naming", problem: null });
  readonly #make: (name: string) => Promise<string>;
  #isMaking = false;

  /** `make` has the household make a key by a name, and gives it. */
  constructor(make: (name: string) => Promise<string>) {
    this.#make = make;
  }

  /** Makes the key, for an app of the name someone typed. */
  async make(typed: string): Promise<void> {
    if (this.#isMaking) return;
    const problem = keyNameProblem(typed);
    if (problem !== null) return this.at.set({ is: "naming", problem });
    this.#isMaking = true;
    const name = typed.trim();
    try {
      this.at.set({ is: "made", name, key: await this.#make(name) });
    } catch {
      this.at.set({ is: "naming", problem: "Making a key didn’t work. Try again." });
    } finally {
      this.#isMaking = false;
    }
  }
}
