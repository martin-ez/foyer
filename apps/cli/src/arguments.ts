import { closest } from "./closest.ts";
import type { Command, Given, Option, Root } from "./command.ts";
import { Failure } from "./failure.ts";
import { everyCommand, type Found, roots } from "./roots.ts";

/** The options that every command has. */
export const optionsOfAll: readonly Option[] = [
  { name: "json", does: "Answers in JSON." },
  { name: "help", does: "Shows this help and does nothing else." },
];

/** What someone asked for: help on everything, on a root or on a command, all the help at once, or
 *  a command with its options. */
export type Asked =
  | { is: "help"; about: Root | Found | null; json: boolean }
  | { is: "all-help"; json: boolean }
  | { is: "command"; found: Found; given: Given; json: boolean };

/** Reads what someone typed after `foyer`. Fails when it isn't something the command does, naming
 *  the closest thing that is. */
export function readArguments(typed: readonly string[]): Asked {
  const start = typed.findIndex((argument) => argument.startsWith("-"));
  const words = start === -1 ? typed : typed.slice(0, start);
  const rest = start === -1 ? [] : typed.slice(start);
  const json = rest.includes("--json");
  const [first, ...others] = words;
  if (first === "help") {
    if (others.length === 0 && rest.includes("--all")) {
      readOptions([{ name: "all", does: "" }], rest, "foyer help");
      return { is: "all-help", json };
    }
    readOptions([], rest, "foyer help");
    return { is: "help", about: aboutWhat(others), json };
  }
  const about = aboutWhat(words);
  if (about === null || "commands" in about || rest.includes("--help")) {
    const options = about && "command" in about ? about.command.options : [];
    const path = about && ("path" in about ? about.path : about.name);
    readOptions(options, rest, path === null ? "foyer" : `foyer ${path}`);
    return { is: "help", about, json };
  }
  const given = readOptions(about.command.options, rest, `foyer ${about.path}`);
  return { is: "command", found: about, given, json };
}

function aboutWhat(words: readonly string[]): Root | Found | null {
  const [first, second, ...others] = words;
  if (first === undefined) return null;
  const root = roots.find(({ name }) => name === first);
  if (!root) throw noSuchCommand(words);
  if (second === undefined) return root;
  const found = everyCommand().find((each) => each.root === root && each.command.name === second);
  if (!found) throw noSuchCommand(words, root);
  if (others.length > 0) {
    throw new Failure(
      "mistyped",
      `foyer ${found.path} takes nothing but options, and "${others.join(" ")}" isn't one.`,
      `foyer ${found.path} --help`,
    );
  }
  return found;
}

function noSuchCommand(words: readonly string[], root?: Root): Failure {
  const known = everyCommand().filter((each) => !root || each.root === root);
  const typed = words.slice(0, 2).join(" ");
  const last = words.slice(0, 2).at(-1) ?? "";
  const names = known.flatMap(({ command, path }) => [path, command.name]);
  const nearest = closest(names.includes(last) ? last : typed, names);
  const path = known.find((each) => each.path === nearest || each.command.name === nearest)?.path;
  return new Failure(
    "mistyped",
    `There's no command "foyer ${words.join(" ")}". The closest is "foyer ${path}".`,
    `foyer ${path} --help`,
  );
}

function readOptions(options: Command["options"], typed: readonly string[], path: string): Given {
  const known = [...options, ...optionsOfAll];
  const given: Record<string, string | true> = {};
  const left = [...typed];
  const mistyped = (message: string) => new Failure("mistyped", message, `${path} --help`);
  while (left.length > 0) {
    const argument = left.shift() ?? "";
    if (!argument.startsWith("-")) {
      throw mistyped(
        `"${argument}" doesn't belong to an option. Put quotes around text with spaces.`,
      );
    }
    const [, name = "", value] = /^-+([^=]*)(?:=(.*))?$/s.exec(argument) ?? [];
    const option = known.find((each) => argument.startsWith("--") && each.name === name);
    if (!option) {
      const nearest = closest(
        name,
        known.map((each) => each.name),
      );
      throw mistyped(`${path} has no option "${argument}". The closest is "--${nearest}".`);
    }
    if (option.name in given) throw mistyped(`--${name} is given twice.`);
    if (option.value === undefined) {
      if (value !== undefined) throw mistyped(`--${name} takes no value.`);
      given[name] = true;
      continue;
    }
    const text = value ?? left.shift();
    if (text === undefined || (value === undefined && text.startsWith("--"))) {
      throw mistyped(`--${name} needs a value: --${name} <${option.value}>.`);
    }
    given[name] = text;
  }
  return given;
}
