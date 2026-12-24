import { expect, it } from "vitest";
import { Computer } from "./computer.ts";

/** A computer connected to a Foyer that gives an answer, or fails as one, to everything. */
function answered(answer: object, status = 200) {
  const asked: { method: string; request: unknown }[] = [];
  const computer = new Computer({
    installedFrom: "https://foyer.example",
    fetch: async (url, { body }) => {
      asked.push({ method: url.split("foyer.api.v1.")[1] ?? "", request: JSON.parse(body) });
      return Response.json(answer, { status });
    },
  });
  return { computer, asked };
}

it.each(["foyer item search oat milk --limit 5", 'foyer item search --limit 5 "oat milk"'])(
  "takes words before or after the options: %s",
  async (line) => {
    const { computer, asked } = answered({});
    expect((await computer.run(line)).printed).toBe("Nothing found.\n");
    expect(asked).toEqual([
      { method: "ItemService/Search", request: { words: "oat milk", limit: 5 } },
    ]);
  },
);

it("numbers the lines of each list, and shows what it doesn't know as a placeholder", async () => {
  const line = (kind: string, text: string) => ({ line: { id: text, kind, text } });
  const rows = [
    line("LINE_KIND_NUMBER", "one"),
    line("LINE_KIND_NUMBER", "two"),
    line("LINE_KIND_TEXT", "words"),
    line("LINE_KIND_NUMBER", "one again"),
    line("LINE_KIND_FROM_THE_FUTURE", "future"),
    {},
  ];
  const { computer } = answered({ document: { item: { title: "List" }, rows } });

  const { code, printed } = await computer.run("foyer item show 1");

  expect(code).toBe(0);
  const said = printed
    .split("\n")
    .slice(-7, -1)
    .map((each) => each.slice(38));
  expect(said.slice(0, 4)).toEqual(["1. one", "2. two", "words", "1. one again"]);
  expect(said[4]).toMatch(/^\[A kind of line this command is too old to show.*\] future$/);
  expect(said[5]).toMatch(/^\[A kind of line this command is too old to show.*\]$/);
});

it("says what an item is, was and will be", async () => {
  const item = {
    ...{ id: "1", task: true, done: { by: "Alex" }, archived: true },
    when: {
      ...{ starts: "2026-12-24T22:00", ends: "2026-12-25T01:00", timeZone: "America/New_York" },
    },
    ...{ occurrence: "2026-12-23", repeat: { rule: "FREQ=DAILY", words: "every day" } },
  };
  const { computer } = answered({ document: { item } });

  expect((await computer.run("foyer item show 1")).printed).toBe(`# No name
Id: 1
Seen by: only you
Archived: yes, so nothing in it can change
Task: done by Alex
When: Thu 2026-12-24, 22:00 to Fri 2026-12-25, 01:00 (fixed in America/New_York) (moved from 2026-12-23)
Repeats: every day

Nothing in it.
`);
});

it("says how to see the done tasks a space leaves out", async () => {
  const { computer, asked } = answered({ document: { item: { title: "Home" }, doneLeftOut: 2 } });
  const { printed } = await computer.run("foyer space show home");
  expect(printed).toContain("2 done tasks are left out. Add --done to see them.");
  await computer.run("foyer space show home --done");
  expect(asked.at(-1)?.request).toEqual({ space: "home", withDone: true });
});

it.each([
  ["foyer item show 1", "not_found", 4, "foyer item search --help"],
  ["foyer item show 1", "failed_precondition", 4, "foyer budget show"],
  ["foyer space show attic", "not_found", 4, "foyer space list"],
  ["foyer calendar day --date tomorrow", "invalid_argument", 2, "foyer calendar day --help"],
  ["foyer calendar google list", "failed_precondition", 4, "foyer calendar google status"],
  ["foyer budget show --draft 1", "not_found", 4, "foyer budget draft list"],
  ["foyer budget statement list 1", "failed_precondition", 4, "foyer budget show --kind debt"],
  ["foyer budget plan show 1", "not_found", 4, "foyer budget plan list"],
])("gives why %s fails with %s, and what to run next", async (line, code, exitCode, next) => {
  const { computer } = answered({ code, message: "Because of this." }, 400);
  const { written, ...ran } = await computer.run(line);
  expect({ code: ran.code, written }).toEqual({
    code: exitCode,
    written: `foyer: Because of this.\nRun next: ${next}\n`,
  });
});

const picture = { line: { id: "1", picture: { width: 2, height: 1 } }, jpeg: btoa("jpeg") };

it("saves a picture's own bytes, and never over another file", async () => {
  const { computer } = answered(picture);

  expect((await computer.run("foyer line download 1")).code).toBe(0);
  expect(new TextDecoder().decode(computer.saved.get("1.jpg"))).toBe("jpeg");

  const { code, written } = await computer.run("foyer line download 1");
  expect(code).toBe(4);
  expect(written).toContain("There's already a file at 1.jpg. Choose another with --to.");
});

it("says why a picture couldn't be saved", async () => {
  const { computer } = answered(picture);
  computer.surroundings.saveNew = async () => {
    throw new Error("no such folder");
  };
  const { code, written } = await computer.run("foyer line download 1 --to there/1.jpg");
  expect(code).toBe(4);
  expect(written).toContain("couldn't be saved as there/1.jpg: no such folder");
});
