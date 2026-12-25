import { type About, optionsOfAll } from "./arguments.ts";
import type { Option, Refusal, Root, Topic } from "./command.ts";
import { exitCodes } from "./failure.ts";
import { everyCommand, type Found, roots } from "./roots.ts";
import { topics } from "./topics.ts";

const width = 80;

const whatFoyerIs =
  "Foyer is a household's planner for tasks, calendar and notes. This command does in it what you can do in the app, as you.";

/** What to read first: what Foyer is, the roots, and where to look next. */
export function firstScreen(): string {
  const width = Math.max(...roots.map(({ name }) => name.length));
  return [
    wrap(whatFoyerIs),
    roots.map(({ name, does }) => `  foyer ${name.padEnd(width)}   ${does}`).join("\n"),
    `Look next
  foyer auth login          Connect this computer, if it isn't yet
  foyer <command> --help    What a command does, with examples and their answers
  foyer help agents         How to work well in someone's household
  foyer help <guide>        ${wrap(guides(), " ".repeat(28)).trimStart()}
  foyer help --all --json   Every command and option at once, for tools`,
    `Every command takes --json, to answer in JSON. Exit codes tell failures apart:
${fill(exitCodesInWords(), "  ")}`,
  ].join("\n\n");
}

/** The help of a root: what it's for, and its commands. */
export function rootHelp({ name, does, about, commands }: Root): string {
  const longest = Math.max(...commands.map((command) => command.name.length));
  return [
    `foyer ${name}`,
    wrap(does),
    listed(
      "Commands",
      commands.map((command) => [`foyer ${name} ${command.name.padEnd(longest)}`, command.does]),
    ),
    paragraphs(about),
    `Look next\n  foyer ${name} <command> --help`,
  ].join("\n\n");
}

/** A guide to something that several commands share. */
export function topicHelp({ name, does, text }: Topic): string {
  return [`foyer help ${name}`, wrap(does), paragraphs(text)].join("\n\n");
}

/** The help of a command: what it does, what it takes, its options, examples with their answers, what can be
 *  refused and what to do then, and related commands. */
export function commandHelp({ command, path }: Found): string {
  const { does, takes, options, examples, refusals, related } = command;
  return [
    takes
      ? `foyer ${path} ${takes.optional ? `[<${takes.name}>]` : `<${takes.name}>`}`
      : `foyer ${path}`,
    wrap(does),
    ...(takes ? [listed("Takes", [[`<${takes.name}>`, takes.does]])] : []),
    listed(
      "Options",
      [...options, ...optionsOfAll].map((option) => [asTyped(option), option.does]),
    ),
    `Examples\n${examples.map(({ run, answer }) => indented(`$ ${run}\n${answer}`)).join("\n\n")}`,
    `When it's refused\n${refusals.map(refusalHelp).join("\n")}`,
    listed(
      "Related",
      everyCommand()
        .filter((each) => related.includes(each.path))
        .map((each) => [`foyer ${each.path}`, each.command.does]),
    ),
  ].join("\n\n");
}

/** All the help at once, in words. */
export function allHelp(): string {
  const perRoot = roots.map((root) =>
    [
      rootHelp(root),
      ...everyCommand()
        .filter((each) => each.root === root)
        .map(commandHelp),
    ].join(`\n\n${"-".repeat(width)}\n\n`),
  );
  return [firstScreen(), ...topics.map(topicHelp), ...perRoot].join(`\n\n${"-".repeat(width)}\n\n`);
}

/** Help as data for tools: all of it, or a part. */
export function helpAsData(about: About): object {
  if (about === null) {
    return {
      about: whatFoyerIs,
      exitCodes: { done: 0, ...exitCodes },
      optionsOfAll,
      guides: topics,
      roots: roots.map(rootAsData),
    };
  }
  if ("path" in about) return commandAsData(about);
  return "commands" in about ? rootAsData(about) : about;
}

function rootAsData(root: Root): object {
  const { name, does, about } = root;
  const commands = everyCommand().filter((each) => each.root === root);
  return { name, does, about, commands: commands.map(commandAsData) };
}

function commandAsData({ command, path }: Found): object {
  const { does, takes, options, examples, refusals, related } = command;
  return { command: `foyer ${path}`, does, takes, options, examples, refusals, related };
}

function exitCodesInWords(): string[] {
  const words: Record<keyof typeof exitCodes, string> = {
    unexpected: "something unexpected",
    mistyped: "mistyped",
    "not-connected": "not connected",
    refused: "refused",
    "share-used-up": "today's share used up",
    unreachable: "Foyer can't be reached",
  };
  const failures = (Object.keys(words) as (keyof typeof words)[]).map(
    (kind) => `${exitCodes[kind]} ${words[kind]}`,
  );
  return ["0 done", ...failures].map((each, at) => each + (at < failures.length ? "," : "."));
}

function refusalHelp({ when, whatToDo }: Refusal): string {
  return `${wrap(`${when}:`, "  ")}\n${wrap(whatToDo, "    ")}`;
}

function asTyped({ name, value }: Option): string {
  return value === undefined ? `--${name}` : `--${name} <${value}>`;
}

function listed(title: string, rows: readonly (readonly [string, string])[]): string {
  const longest = Math.max(...rows.map(([name]) => name.length));
  const lines = rows.map(([name, does]) => {
    const start = `  ${name.padEnd(longest)}   `;
    return start + wrap(does, " ".repeat(start.length)).trimStart();
  });
  return [title, ...lines].join("\n");
}

function indented(text: string): string {
  return text.replace(/^(?=.)/gm, "  ");
}

function guides(): string {
  const names = topics.map(({ name }) => name).filter((name) => name !== "agents");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function paragraphs(text: string): string {
  return text
    .split("\n\n")
    .map((paragraph) =>
      paragraph.startsWith("- ")
        ? paragraph
            .split("\n")
            .map((point) => `- ${wrap(point.slice(2), "  ").trimStart()}`)
            .join("\n")
        : wrap(paragraph),
    )
    .join("\n\n");
}

function wrap(text: string, indent = ""): string {
  return fill(text.split(" "), indent);
}

function fill(pieces: readonly string[], indent: string): string {
  const lines: string[] = [];
  let line = "";
  for (const piece of pieces) {
    if (line && indent.length + line.length + 1 + piece.length > width) {
      lines.push(indent + line);
      line = piece;
    } else {
      line = line ? `${line} ${piece}` : piece;
    }
  }
  return [...lines, indent + line].join("\n");
}
