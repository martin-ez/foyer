import type { Surroundings } from "./surroundings.ts";

/** An option of a command. One without a `value` is on when it's given. */
export type Option = { name: string; value?: string; does: string };

/** A command as someone runs it, and everything it then writes. A test runs each one against a
 *  made-up household. */
export type Example = { run: string; answer: string };

/** Something that keeps a command from doing what it says, and what to do then. */
export type Refusal = { when: string; whatToDo: string };

/** The values of the options someone gave: text, or true for one without a value. */
export type Given = Readonly<Record<string, string | true>>;

/** What a command answers: exactly, for `--json`, and in words. */
export type Answer = { json: object; text: string };

/** Something the command does, with its help. */
export type Command = {
  name: string;
  /** What it does, in one sentence. */
  does: string;
  options: readonly Option[];
  examples: readonly [Example, Example, ...Example[]];
  refusals: readonly Refusal[];
  /** The commands to look at next, such as "auth status". */
  related: readonly string[];
  run(given: Given, on: Surroundings): Promise<Answer>;
};

/** A kind of thing in Foyer, and what can be done with it. */
export type Root = {
  name: string;
  does: string;
  /** What to know before using any of its commands. */
  about: string;
  commands: readonly Command[];
};
