import { closest, distance } from "./closest.ts";
import type { Command, Given, Option, Root, Topic } from "./command.ts";
import { Failure } from "./failure.ts";
import { everyCommand, type Found, roots } from "./roots.ts";
import { topics } from "./topics.ts";

/** The options that every command has. */
export const optionsOfAll: readonly Option[] = [
  { name: "json", does: "Answers in JSON." },
  { name: "help", does: "Shows this help and does nothing else." },
];

/** What help can be about, or null for everything. */
export type About = Root | Found | Topic | null;

/** What someone asked for: help, all of it at once, or a command with what they gave it. */
export type Asked =
  | { is: "help"; about: About; json: boolean }
  | { is: "all-help"; json: boolean }
  | { is: "command"; found: Found; given: Given; json: boolean };

/** Reads what someone typed after `foyer`. Fails when it isn't something the command does, naming
 *  the closest thing that is. */
export function readArguments(typed: readonly string[]): Asked {
  const start = typed.findIndex(isOption);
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
    return { is: "help", about: topicNamed(others) ?? named(others).about, json };
  }
  const { about, left } = named(words);
  if (about === null || "commands" in about) {
    readOptions([], rest, about === null ? "foyer" : `foyer ${about.name}`);
    return { is: "help", about, json };
  }
  const { command, path } = about;
  const { options, loose } = readOptions(command.options, rest, `foyer ${path}`, command.takes);
  if (rest.includes("--help")) return { is: "help", about, json };
  const given = { ...options, ...taken(about, [...left, ...loose]) };
  return { is: "command", found: about, given, json };
}

function topicNamed(words: readonly string[]): Topic | undefined {
  const [word] = words;
  if (words.length !== 1 || word === undefined) return undefined;
  const found = topics.find(({ name }) => name === word);
  if (found || roots.some(({ name }) => name === word)) return found;
  const names = topics.map(({ name }) => name);
  const nearest = closest(word, [...names, ...roots.map(({ name }) => name)]);
  if (!names.includes(nearest) || distance(word, nearest) > 2) return undefined;
  throw new Failure(
    "mistyped",
    `There's no help on "${word}". The closest is "foyer help ${nearest}".`,
    `foyer help ${nearest}`,
  );
}

function named(words: readonly string[]): { about: Root | Found | null; left: readonly string[] } {
  const [first, ...others] = words;
  if (first === undefined) return { about: null, left: [] };
  const root = roots.find(({ name }) => name === first);
  if (!root) throw noSuchCommand(words);
  const commands = everyCommand().filter((each) => each.root === root);
  const found = commands.find(({ path }) => startsWith(words, path.split(" ")));
  if (!found) {
    const isGroup = commands.some(({ path }) => startsWith(path.split(" "), words));
    if (others.length === 0 || isGroup) return { about: root, left: [] };
    throw noSuchCommand(words, root);
  }
  const left = words.slice(found.path.split(" ").length);
  if (left.length > 0 && !found.command.takes) {
    throw new Failure(
      "mistyped",
      `foyer ${found.path} takes nothing but options, and "${left.join(" ")}" isn't one.`,
      `foyer ${found.path} --help`,
    );
  }
  return { about: found, left };
}

function isOption(argument: string): boolean {
  return argument !== "-" && /^-+[^\s=]*(=|$)/.test(argument);
}

function startsWith(words: readonly string[], start: readonly string[]): boolean {
  return start.every((word, at) => words[at] === word);
}

function noSuchCommand(words: readonly string[], root?: Root): Failure {
  const known = everyCommand().filter((each) => !root || each.root === root);
  const farness = ({ path, command }: Found) =>
    Math.min(
      ...[path, command.name].map((name) =>
        distance(words.slice(0, name.split(" ").length).join(" "), name),
      ),
    );
  const [nearest] = known.sort((one, other) => farness(one) - farness(other));
  return new Failure(
    "mistyped",
    `There's no command "foyer ${words.join(" ")}". The closest is "foyer ${nearest?.path}".`,
    `foyer ${nearest?.path} --help`,
  );
}

function taken({ command: { takes }, path }: Found, words: readonly string[]): Given {
  if (!takes) return {};
  const { name, many, optional } = takes;
  const usage = `foyer ${path} <${name}>`;
  if (words.length === 0) {
    if (optional) return {};
    throw new Failure("mistyped", `Say which ${name}: ${usage}.`, `foyer ${path} --help`);
  }
  if (words.length > 1 && !many) {
    const extra = words.slice(1).join(" ");
    throw new Failure(
      "mistyped",
      `foyer ${path} takes one ${name}, and "${extra}" is more than that.`,
      `foyer ${path} --help`,
    );
  }
  return { [name]: words.join(" ") };
}

function readOptions(
  options: Command["options"],
  typed: readonly string[],
  path: string,
  takes?: Command["takes"],
): { options: Given; loose: string[] } {
  const known = [...options, ...optionsOfAll];
  const given: Record<string, string | true> = {};
  const loose: string[] = [];
  const left = [...typed];
  const mistyped = (message: string) => new Failure("mistyped", message, `${path} --help`);
  while (left.length > 0) {
    const argument = left.shift() ?? "";
    if (!isOption(argument)) {
      if (takes) {
        loose.push(argument);
        continue;
      }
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
    if (text === undefined || (value === undefined && /^--/.test(text) && isOption(text))) {
      throw mistyped(`--${name} needs a value: --${name} <${option.value}>.`);
    }
    if (option.oneOf && !option.oneOf.includes(text)) {
      throw mistyped(`--${name} is one of ${option.oneOf.join(", ")}, and "${text}" isn't.`);
    }
    given[name] = text;
  }
  return { options: given, loose };
}
