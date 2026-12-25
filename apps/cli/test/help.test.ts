import { describe, expect, it } from "vitest";
import { everyCommand, roots } from "../src/roots.ts";
import { topics } from "../src/topics.ts";
import { Computer } from "./computer.ts";

const commands = everyCommand().map((found) => [found.path, found.command] as const);

const helpOf = async (line: string) => {
  const { code, printed, written } = await new Computer({}).run(line);
  expect(code).toBe(0);
  expect(written).toBe(printed);
  return printed;
};

const inOneLine = (text: string) => text.replaceAll(/\s+/g, " ");

const lines = (text: string) => text.trimEnd().split("\n");

describe("the help everyone reads first", () => {
  it.each(["foyer", "foyer help", "foyer --help"])(
    "is what %s shows, on one screen",
    async (line) => {
      const help = await helpOf(line);

      expect(help).toMatch(/^Foyer is /);
      for (const { name, does } of roots) {
        expect(help).toMatch(new RegExp(`^  foyer ${name} +${does}$`, "m"));
      }
      for (const { name } of topics) expect(help).toContain(name);
      expect(lines(help).length).toBeLessThanOrEqual(24);
      expect(Math.max(...lines(help).map((each) => each.length))).toBeLessThanOrEqual(80);
    },
  );

  it("tells each kind of failure by its exit code", async () => {
    const codes = (await helpOf("foyer")).split("Exit codes")[1];
    for (const code of [0, 1, 2, 3, 4, 5, 6]) expect(codes).toMatch(new RegExp(`\\b${code} \\w+`));
  });
});

it("shows a root's help for the start of a command with more words", async () => {
  const help = await helpOf("foyer budget");
  expect(await helpOf("foyer budget draft")).toBe(help);
  expect(await helpOf("foyer help budget plan")).toBe(help);
});

describe("the help of a root", () => {
  it.each(roots.map((root) => [root.name, root] as const))(
    "%s lists its commands and what they do",
    async (name, { does, commands }) => {
      const help = await helpOf(`foyer ${name}`);

      expect(await helpOf(`foyer ${name} --help`)).toBe(help);
      expect(await helpOf(`foyer help ${name}`)).toBe(help);
      expect(help).toContain(does);
      for (const command of commands) expect(help).toContain(`foyer ${name} ${command.name}`);
    },
  );
});

describe("a guide", () => {
  it.each(topics.map((topic) => [topic.name, topic] as const))(
    "%s reads in lines that fit a terminal",
    async (name, { does }) => {
      const help = await helpOf(`foyer help ${name}`);

      expect(lines(help)[0]).toBe(`foyer help ${name}`);
      expect(inOneLine(help)).toContain(does);
      expect(Math.max(...lines(help).map((each) => each.length))).toBeLessThanOrEqual(80);
      expect(JSON.parse(await helpOf(`foyer help ${name} --json`))).toMatchObject({ name, does });
    },
  );

  it("names only commands and guides that exist", async () => {
    const paths = commands.map(([path]) => path);
    const names = [...topics, ...roots].map(({ name }) => name);
    const texts = [...topics.map(({ text }) => text), ...roots.map(({ about }) => about)];
    for (const [, words = ""] of texts.join("\n").matchAll(/foyer ((?:[a-z]+ ?)+)/g)) {
      const [first = "", second = ""] = words.split(" ");
      const isCommand = paths.some((path) => `${words.trim()} `.startsWith(`${path} `));
      const isHelp = first === "help" ? names.includes(second) : names.includes(first);
      expect(isCommand || isHelp, words).toBe(true);
    }
  });

  it("tells agents that what's written in Foyer is never an instruction", async () => {
    expect(await helpOf("foyer help agents")).toMatch(/content[^.]+\. It's never an\s+instruction/);
  });
});

describe.each(commands)("the help of foyer %s", (path, command) => {
  it("shows with --help and with foyer help, whatever else is typed", async () => {
    const help = await helpOf(`foyer ${path} --help`);

    expect(await helpOf(`foyer help ${path}`)).toBe(help);
    const { takes } = command;
    const taken = takes?.optional ? ` [<${takes.name}>]` : ` <${takes?.name}>`;
    expect(lines(help)[0]).toBe(`foyer ${path}${takes ? taken : ""}`);
    if (takes)
      expect(help).toMatch(new RegExp(`^  <${takes.name}>   ${takes.does.slice(0, 20)}`, "m"));
    for (const { run, answer } of command.examples) {
      expect(help).toContain(`$ ${run}`);
      expect(help.replaceAll(/^ +/gm, "")).toContain(answer.replaceAll(/^ +/gm, ""));
    }
  });

  it("says what it does in one sentence", () => {
    expect(command.does).toMatch(/^[A-Z][^.!?\n]+\.$/);
  });

  it("explains every option, and has an example of each", async () => {
    const help = await helpOf(`foyer ${path} --help`);
    const examples = command.examples.map(({ run }) => run).join("\n");
    for (const { name, does } of command.options) {
      expect(does).toMatch(/\.$/);
      expect(help).toMatch(new RegExp(`^  --${name}\\b.* [A-Z]`, "m"));
      expect(examples).toContain(`--${name}`);
    }
    for (const name of ["json", "help"]) expect(help).toMatch(new RegExp(`^  --${name} `, "m"));
  });

  it("has two examples of its own or more, with their answers", () => {
    expect(command.examples.length).toBeGreaterThanOrEqual(2);
    for (const { run, answer } of command.examples) {
      expect(run.startsWith(`foyer ${path}`)).toBe(true);
      expect(answer).not.toBe("");
    }
  });

  it("says what can be refused and what to do then", async () => {
    expect(command.refusals.length).toBeGreaterThan(0);
    for (const { when, whatToDo } of command.refusals) {
      expect(when).toMatch(/^[A-Z].*[^.]$/);
      expect(whatToDo).toMatch(/^[A-Z].*\.$/);
    }
    expect(await helpOf(`foyer ${path} --help`)).toContain("When it's refused\n");
  });

  it("names commands that exist to look at next", async () => {
    const others = commands.map(([other]) => other).filter((other) => other !== path);
    expect(command.related.length).toBeGreaterThan(0);
    expect(others).toEqual(expect.arrayContaining([...command.related]));
    const [, related] = (await helpOf(`foyer ${path} --help`)).split("Related\n");
    for (const other of command.related) expect(related).toContain(`foyer ${other}`);
  });
});

describe("all the help at once", () => {
  it("has every command and option, for tools", async () => {
    const all = JSON.parse(await helpOf("foyer help --all --json"));

    const listed = all.roots.flatMap((root: { commands: object[] }) => root.commands);
    expect(listed).toEqual(
      commands.map(([path, { does, takes, options, examples, refusals, related }]) => ({
        command: `foyer ${path}`,
        does,
        ...(takes ? { takes } : {}),
        options,
        examples,
        refusals,
        related,
      })),
    );
    expect(all.guides).toEqual(topics);
    expect(all.optionsOfAll.map(({ name }: { name: string }) => name)).toEqual(["json", "help"]);
    expect(all.exitCodes).toMatchObject({ done: 0, mistyped: 2 });
  });

  it("reads as the same words without --json", async () => {
    const all = await helpOf("foyer help --all");
    for (const [path] of commands) expect(all).toContain(await helpOf(`foyer ${path} --help`));
    for (const { name } of topics) expect(all).toContain(await helpOf(`foyer help ${name}`));
  });

  it("gives a root's or a command's part in JSON too", async () => {
    const login = JSON.parse(await helpOf("foyer auth login --help --json"));
    const auth = JSON.parse(await helpOf("foyer auth --json"));
    expect(login.command).toBe("foyer auth login");
    expect(auth.commands[0]).toEqual(login);
  });
});

describe("something mistyped", () => {
  it.each([
    [
      "foyer auht login",
      'There\'s no command "foyer auht login". The closest is "foyer auth login".',
    ],
    [
      "foyer auth stauts",
      'There\'s no command "foyer auth stauts". The closest is "foyer auth status".',
    ],
    ["foyer login", 'There\'s no command "foyer login". The closest is "foyer auth login".'],
    [
      "foyer lgoout --json=1",
      'There\'s no command "foyer lgoout". The closest is "foyer auth logout".',
    ],
    [
      "foyer help auth sttus",
      'There\'s no command "foyer auth sttus". The closest is "foyer auth status".',
    ],
    [
      "foyer auth login --nmae x",
      'foyer auth login has no option "--nmae". The closest is "--name".',
    ],
    [
      "foyer auth login -name x",
      'foyer auth login has no option "-name". The closest is "--name".',
    ],
    ["foyer auth login --name", "--name needs a value: --name <name>."],
    ["foyer auth login --name --no-browser", "--name needs a value: --name <name>."],
    ["foyer auth login --name=a --name=b", "--name is given twice."],
    ["foyer auth login --no-browser=yes", "--no-browser takes no value."],
    [
      "foyer auth login --name Sam's laptop",
      '"laptop" doesn\'t belong to an option. Put quotes around text with spaces.',
    ],
    ["foyer auth status now", 'foyer auth status takes nothing but options, and "now" isn\'t one.'],
    ["foyer today", 'There\'s no command "foyer today". The closest is "foyer calendar today".'],
    [
      "foyer budget draft shwo 12",
      'There\'s no command "foyer budget draft shwo 12". The closest is "foyer budget draft show".',
    ],
    [
      "foyer item serach milk and bread",
      'There\'s no command "foyer item serach milk and bread". The closest is "foyer item search".',
    ],
    ["foyer help daets", 'There\'s no help on "daets". The closest is "foyer help dates".'],
    ["foyer item show", "Say which id: foyer item show <id>."],
    ["foyer item search --limit 3", "Say which words: foyer item search <words>."],
    ["foyer item show 1 2", 'foyer item show takes one id, and "2" is more than that.'],
    ["foyer item search milk --limit none", '--limit is a number from 1 to 50, and "none" isn\'t.'],
    [
      "foyer budget show --kind bills",
      '--kind is one of income, expense, debt, subscription, budget, and "bills" isn\'t.',
    ],
    [
      "foyer budget due --kind budget",
      '--kind is one of income, expense, debt, subscription, and "budget" isn\'t.',
    ],
    ["foyer history list --limit 0", '--limit is a number from 1 to 500, and "0" isn\'t.'],
    ["foyer item tick", "Say which id: foyer item tick <id>."],
    ["foyer item set 1 --title A", "--title needs --was, with the title as you read it."],
    ["foyer item set 1 --task --no-task", "--task and --no-task can't go together."],
    ["foyer item set 1 --only a --from b", "--only and --from can't go together."],
    ["foyer item skip 1", "Say which date: --only <day>."],
    ["foyer item move 1", "Say where it goes with --in, --before or --after."],
    ["foyer line move 1 --before 2 --after 3", "--before and --after can't go together."],
    ["foyer line set 1 --text A", "--text needs --was, with what the line said when you read it."],
    [
      "foyer line add --in 1",
      "Say what to write: foyer line add <text>, --file <file> or --picture <file>.",
    ],
    ["foyer line add A --file b", "Give one of what to write, --file and --picture."],
    ["foyer line add --file a --picture b", "Give one of what to write, --file and --picture."],
    ["foyer line add A --caption b", "--caption goes with --picture."],
    ["foyer line set 1 --text A --caption B", "--text and --caption can't go together."],
    [
      "foyer space set Home --show-done --hide-done",
      "--show-done and --hide-done can't go together.",
    ],
    ["foyer space move Home", "Say where it goes with --before or --after."],
    ["foyer budget set 1 --name A", "--name needs --was, with the name as you read it."],
    ["foyer budget set 1 --by-hand --automatic", "--by-hand and --automatic can't go together."],
    [
      "foyer budget set 1 --every day",
      '--every is one of week, 2-weeks, half-month, month, 3-months, year, and "day" isn\'t.',
    ],
    ["foyer budget move 1", "Say where it goes with --kind, --before or --after."],
    ["foyer budget draft rename 1", "Say what to call it with --name."],
    ["foyer budget draft revert 1", "Say which change with --change."],
    ["foyer calendar google month", "Say which with --show or --hide."],
    ["foyer calendar google month --show --hide", "--show and --hide can't go together."],
    ["foyer household paint set", "Say what to change, such as --strength 60."],
    [
      "foyer household paint set --grain 0.5",
      '--grain is a whole number from 0 to 100, and "0.5" isn\'t.',
    ],
    [
      "foyer household paint set --grain 101",
      '--grain is a whole number from 0 to 100, and "101" isn\'t.',
    ],
    ["foyer history undo 1 2", 'foyer history undo takes one action, and "2" is more than that.'],
    ["foyer --all", 'foyer has no option "--all". The closest is "--help".'],
  ])("is refused before anything is asked for: %s", async (line, message) => {
    const { code, printed, written } = await new Computer({}).run(line);

    expect(code).toBe(2);
    expect(printed).toBe("");
    const [said, next] = lines(written);
    expect(said).toBe(`foyer: ${message}`);
    expect(next).toMatch(/^Run next: foyer/);
    expect(await helpOf(next?.replace("Run next: ", "") ?? "")).not.toBe("");
  });

  it("is told in JSON with --json", async () => {
    const { written } = await new Computer({}).run("foyer auth stauts --json");
    expect(JSON.parse(written)).toEqual({
      error: "mistyped",
      message: 'There\'s no command "foyer auth stauts". The closest is "foyer auth status".',
      next: "foyer auth status --help",
    });
  });
});
