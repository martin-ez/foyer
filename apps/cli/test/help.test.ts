import { describe, expect, it } from "vitest";
import { everyCommand, roots } from "../src/roots.ts";
import { Computer } from "./computer.ts";

const commands = everyCommand().map((found) => [found.path, found.command] as const);

const helpOf = async (line: string) => {
  const { code, printed, written } = await new Computer({}).run(line);
  expect(code).toBe(0);
  expect(written).toBe(printed);
  return printed;
};

const lines = (text: string) => text.trimEnd().split("\n");

describe("the help everyone reads first", () => {
  it.each(["foyer", "foyer help", "foyer --help"])(
    "is what %s shows, on one screen",
    async (line) => {
      const help = await helpOf(line);

      expect(help).toMatch(/^Foyer is /);
      for (const { name, does } of roots) expect(help).toContain(`foyer ${name}   ${does}`);
      expect(lines(help).length).toBeLessThanOrEqual(24);
      expect(Math.max(...lines(help).map((each) => each.length))).toBeLessThanOrEqual(80);
    },
  );

  it("tells each kind of failure by its exit code", async () => {
    const codes = (await helpOf("foyer")).split("Exit codes")[1];
    for (const code of [0, 1, 2, 3, 4, 5, 6]) expect(codes).toMatch(new RegExp(`\\b${code} \\w+`));
  });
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

describe.each(commands)("the help of foyer %s", (path, command) => {
  it("shows with --help and with foyer help, whatever else is typed", async () => {
    const help = await helpOf(`foyer ${path} --help`);

    expect(await helpOf(`foyer help ${path}`)).toBe(help);
    expect(lines(help)[0]).toBe(`foyer ${path}`);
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
      commands.map(([path, { does, options, examples, refusals, related }]) => ({
        command: `foyer ${path}`,
        does,
        options,
        examples,
        refusals,
        related,
      })),
    );
    expect(all.optionsOfAll.map(({ name }: { name: string }) => name)).toEqual(["json", "help"]);
    expect(all.exitCodes).toMatchObject({ done: 0, mistyped: 2 });
  });

  it("reads as the same words without --json", async () => {
    const all = await helpOf("foyer help --all");
    for (const [path] of commands) expect(all).toContain(await helpOf(`foyer ${path} --help`));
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
