import type { Surroundings } from "./surroundings.ts";

/** An option of a command. One without a `value` is on when it's given, and one with `oneOf` takes
 *  only those values. */
export type Option = { name: string; value?: string; does: string; oneOf?: readonly string[] };

/** What a command takes after its name without an option, such as the id in `foyer item show <id>`.
 *  With `many`, it's every word that's typed, and with `optional`, it can be left out. */
export type Taken = { name: string; does: string; many?: true; optional?: true };

/** A command as someone runs it, and everything it then writes. A test runs each one against a
 *  made-up household. */
export type Example = { run: string; answer: string };

/** Something that keeps a command from doing what it says, and what to do then. */
export type Refusal = { when: string; whatToDo: string };

/** What someone gave a command, by name: what it takes, and its options, as text, or true for one
 *  without a value. */
export type Given = Readonly<Record<string, string | true>>;

/** What a command answers: exactly, for `--json`, and in words. */
export type Answer = { json: object; text: string };

/** What running a command does: it only looks, it changes something or starts to, or it works on the
 *  computer it runs on, so that nothing without one can run it. */
export type CommandKind = "look" | "change" | "computer";

/** Something the command does, with its help. */
export type Command = {
  /** Its words after its root's, such as "draft show". */
  name: string;
  kind: CommandKind;
  /** What it does, in one sentence. */
  does: string;
  takes?: Taken;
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

/** A guide to something that several commands share. */
export type Topic = { name: string; does: string; text: string };
