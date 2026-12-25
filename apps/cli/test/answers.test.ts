import { describe, expect, it } from "vitest";
import { Computer } from "./computer.ts";

function computerAnswered(answer: object, status = 200) {
  const asked: { method: string; request: unknown }[] = [];
  const computer = new Computer({
    installedFrom: "https://foyer.example",
    fetch: async (url, { body }) => {
      asked.push({
        method: url.split("foyer.api.v1.")[1] ?? "",
        request: JSON.parse(String(body)),
      });
      return Response.json(answer, { status });
    },
  });
  return { computer, asked };
}

it.each(["foyer item search oat milk --limit 5", 'foyer item search --limit 5 "oat milk"'])(
  "takes words before or after the options: %s",
  async (line) => {
    const { computer, asked } = computerAnswered({});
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
  const { computer } = computerAnswered({ document: { item: { title: "List" }, rows } });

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
  const { computer } = computerAnswered({ document: { item } });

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

it("says who is writing in a line or a title, since neither can change until they stop", async () => {
  const [when, shared, writer] = [{ starts: "2026-12-24" }, true, "Ana"];
  const wine = { id: "2", kind: "LINE_KIND_BULLET", text: "Wine: two bott", writer };
  const cheese = { id: "3", title: "Che", task: true, shared, when, writer };
  const document = {
    item: { id: "1", title: "Par", shared, writer },
    rows: [{ line: wine }, { item: cheese }],
  };
  const opened = await computerAnswered({ document }).computer.run("foyer item show 1");
  expect(opened.printed).toContain("\nWriting now: Ana, in its title\n");
  expect(opened.printed).toMatch(/\n2 +- Wine: two bott · Ana is writing here now\n/);
  expect(opened.printed).toMatch(/\n3 +- \[ \] Che · Thu 2026-12-24 · Ana is writing here now\n/);

  const results = [{ item: { ...cheese, in: [{ id: "1", title: "Party" }] } }];
  const found = await computerAnswered({ results }).computer.run("foyer item search cheese");
  expect(found.printed).toContain("· Ana is writing here now · in Party");
});

it("shows an item's icon, and the words in a picture as the picture's own", async () => {
  const picture = { width: 2, height: 1, words: "BAKERY\nTotal 12.50" };
  const line = { id: "2", kind: "LINE_KIND_PICTURE", text: "Receipt", picture };
  const document = { item: { id: "1", title: "Milk", icon: "milk" }, rows: [{ line }] };
  const { computer } = computerAnswered({ document });

  const { printed } = await computer.run("foyer item show 1");

  expect(printed).toContain("\nIcon: milk\n");
  expect(printed).toContain(
    "![Receipt] · picture of 2 × 1 · words in the picture: “BAKERY / Total 12.50”\n",
  );
});

it("says which day a task on Today was for when it wasn't today", async () => {
  const task = { id: "1", title: "Post the cards", task: true, shared: true };
  const { computer } = computerAnswered({
    today: "2026-12-25",
    items: [
      { ...task, when: { starts: "2026-12-22" }, done: { by: "Sam" } },
      { ...task, id: "2", title: "Call Alex", when: { starts: "2026-12-25T10:00" } },
    ],
  });

  const { printed } = await computer.run("foyer calendar today");

  expect(printed).toContain("- [x] Post the cards · Tue 2026-12-22 · done by Sam");
  expect(printed).toContain("10:00 - [ ] Call Alex");
});

it("says when a member is alone in the household, and that it has no currency", async () => {
  const { computer } = computerAnswered({ members: [{ id: "1", name: "Sam" }], actsFor: "1" });
  const { printed } = await computer.run("foyer household show");
  expect(printed).toContain("Nobody else has joined the household yet.");
  expect(printed).toContain("It has no currency yet.");
});

it("says when a search could only go by the words", async () => {
  const note = "This time, Foyer could only look for the words themselves, not what they mean.";
  const none = await computerAnswered({ wordsOnly: true }).computer.run("foyer item search gato");
  expect(none.printed).toBe(`Nothing found.\n\n${note} Try other words for the same thing.\n`);
  const results = [{ item: { id: "1", title: "Gato" } }];
  const some = await computerAnswered({ results, wordsOnly: true }).computer.run(
    "foyer item search gato",
  );
  expect(some.printed).toContain(note);
  const usual = await computerAnswered({ results }).computer.run("foyer item search gato");
  expect(usual.printed).not.toContain(note);
});

it("says how to see the done tasks a space leaves out", async () => {
  const { computer, asked } = computerAnswered({
    document: { item: { title: "Home" }, doneLeftOut: 2 },
  });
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
  ["foyer budget due --from tomorrow", "invalid_argument", 2, "foyer budget due --help"],
  ["foyer budget statement list 1", "failed_precondition", 4, "foyer budget show --kind debt"],
  ["foyer budget plan show 1", "not_found", 4, "foyer budget plan list"],
])("gives why %s fails with %s, and what to run next", async (line, code, exitCode, next) => {
  const { computer } = computerAnswered({ code, message: "Because of this." }, 400);
  const { written, ...ran } = await computer.run(line);
  expect({ code: ran.code, written }).toEqual({
    code: exitCode,
    written: `foyer: Because of this.\nRun next: ${next}\n`,
  });
});

const picture = { line: { id: "1", picture: { width: 2, height: 1 } }, jpeg: btoa("jpeg") };

it("saves a picture's own bytes, and never over another file", async () => {
  const { computer } = computerAnswered(picture);

  expect((await computer.run("foyer line download 1")).code).toBe(0);
  expect(new TextDecoder().decode(computer.saved.get("1.jpg"))).toBe("jpeg");

  const { code, written } = await computer.run("foyer line download 1");
  expect(code).toBe(4);
  expect(written).toContain("There's already a file at 1.jpg. Choose another with --to.");
});

it("says why a picture couldn't be saved", async () => {
  const { computer } = computerAnswered(picture);
  computer.surroundings.saveNew = async () => {
    throw new Error("no such folder");
  };
  const { code, written } = await computer.run("foyer line download 1 --to there/1.jpg");
  expect(code).toBe(4);
  expect(written).toContain("couldn't be saved as there/1.jpg: no such folder");
});

it("shows what Google says of an item, what's coming up in it and what links to it", async () => {
  const other = (id: string, title: string) => ({
    ...{ id, title, shared: true, in: [{ id: "9", title: "Home" }] },
    when: { starts: "2026-12-26" },
  });
  const { computer } = computerAnswered({
    document: {
      item: { id: "1", title: "Rehearsal", shared: true },
      googleDescription: "Bring the blue folder.",
      comingUp: [other("2", "Concert")],
      mentionedIn: [other("3", "Songs")],
    },
  });

  const { printed } = await computer.run("foyer item show 1");

  expect(printed).toContain("In Google Calendar it says\nBring the blue folder.\n");
  expect(printed).toMatch(/Coming up\n2 +▸ Concert · Sat 2026-12-26\n/);
  expect(printed).toMatch(/Mentioned in\n3 +▸ Songs · Sat 2026-12-26 · in Home\n/);
});

it.each([
  [
    "a debt that's never paid off",
    { kind: "BUDGET_KIND_DEBT", amount: "10", debt: { owed: "900", neverPaidOff: true } },
    "Still owes: 900, never paid off, since the payments are less than its interest",
  ],
  ["a bill without a price", { kind: "BUDGET_KIND_EXPENSE" }, "Costs: no price yet"],
  ["income without an amount", { kind: "BUDGET_KIND_INCOME" }, "Costs: no amount yet"],
])("says so of %s", async (_, budget, said) => {
  const { computer } = computerAnswered({ document: { item: { id: "1", title: "It", budget } } });
  expect((await computer.run("foyer item show 1")).printed).toContain(`\n${said}\n`);
});

it("says that a debt without statements owes nobody knows what", async () => {
  const { computer } = computerAnswered({ debt: { title: "Loan" }, currency: "EUR" });
  expect((await computer.run("foyer budget statement list 1")).printed).toContain(
    "Loan has no statement yet, so what it owes isn't known.",
  );
});

it("says that Google Calendar is off, and nothing of the calendars it would show", async () => {
  const { computer } = computerAnswered({ state: "GOOGLE_STATE_OFF" });
  expect((await computer.run("foyer calendar google status")).printed).toBe(
    "Google Calendar isn't connected. Connect it with foyer calendar google connect.\n",
  );
});

const bill = (title: string, amount: string, budget: object = {}) => ({
  title,
  when: { starts: "2026-12-28" },
  budget: { kind: "BUDGET_KIND_EXPENSE", amount, ...budget },
});

describe("what a draft changes", () => {
  const gym = {
    ...{ id: "1", title: "Gym", when: { starts: "2026-12-28" }, repeat: { words: "every month" } },
    budget: { kind: "BUDGET_KIND_SUBSCRIPTION", amount: "36.99", monthly: "36.99" },
  };
  const changedTo = (now: object, planned: object = gym) => ({
    ...{ mark: "DRAFT_MARK_CHANGED", now: { item: now }, planned: { item: planned } },
  });

  async function shown(...changes: object[]): Promise<string> {
    const { computer } = computerAnswered({ draft: { id: "7", name: "Cheaper" }, changes });
    const { printed } = await computer.run("foyer budget draft show 7");
    return printed.split("\n\n").slice(2).join("\n\n");
  }

  const budget = (changed: object) => ({ ...gym, budget: { ...gym.budget, ...changed } });

  it("is under one title for each thing it does, a row each", async () => {
    const line = (text: string) => ({ line: { id: "3", kind: "LINE_KIND_TEXT", text } });
    const changes = [
      changedTo(budget({ amount: "29.50", monthly: "29.50" })),
      { mark: "DRAFT_MARK_REMOVED", now: { item: { ...gym, id: "2", title: "Films" } } },
      {
        ...{ mark: "DRAFT_MARK_CHANGED", now: line("Ends in May"), planned: line("Ends in June") },
        in: { id: "1", title: "Gym" },
      },
      {
        ...{ mark: "DRAFT_MARK_ADDED", now: { item: { ...gym, id: "4", title: "Pool" } } },
        lines: [{ id: "5", kind: "LINE_KIND_TEXT", text: "On Mondays" }],
      },
    ];
    expect((await shown(...changes)).replaceAll(/^(\d) +/gm, "$1 ")).toBe(`Adds
4 ▸ Pool · 36.99 every month · next Mon 2026-12-28
5 On Mondays

Changes
1 ▸ Gym · 29.50 every month (36.99 as planned)
3 Ends in May (“Ends in June” as planned) · in Gym

Removes
2 ▸ Films · 36.99 every month · next Mon 2026-12-28
`);
  });

  it.each([
    [
      "how often",
      { ...budget({ monthly: "160.29" }), repeat: { words: "every week" } },
      "▸ Gym · 36.99 every week, 160.29 a month (36.99 every month as planned)",
    ],
    ["its name", { ...gym, title: "Pool" }, "▸ Pool (“Gym” as planned)"],
    [
      "when it's next due",
      { ...gym, when: { starts: "2026-12-30" } },
      "▸ Gym · next Wed 2026-12-30 (next Mon 2026-12-28 as planned)",
    ],
    [
      "who pays it",
      { ...budget({ byHand: true }), task: true },
      "- [ ] Gym · paid by hand (paid automatically as planned)",
    ],
    [
      "what kind it is",
      budget({ kind: "BUDGET_KIND_EXPENSE" }),
      "▸ Gym · in Expenses (in Subscriptions as planned)",
    ],
    ["its price, now unknown", budget({ amount: "" }), "▸ Gym · no price yet (36.99 as planned)"],
    ["only its place", gym, "▸ Gym · in another place"],
  ])("says only what differs from the plan: %s", async (_, now, said) => {
    expect(await shown(changedTo(now))).toMatch(/^Changes\n1 +/);
    expect(await shown(changedTo(now))).toContain(`  ${said}\n`);
  });

  it("says what changes for a debt", async () => {
    const debt = (owed: string, more: object) =>
      budget({ kind: "BUDGET_KIND_DEBT", debt: { owed, rate: "19.9", ...more } });
    const planned = debt("900", { neverPaidOff: true });
    const now = debt("800", { paidOffIn: "2027-05", interestLeft: "36.19" });
    expect(await shown(changedTo(now, planned))).toContain(
      "▸ Gym · still owes 800 (900 as planned) · paid off in 2027-05 with 36.19 more in interest (never as planned)\n",
    );
  });
});

it("lists what's due in columns, with what became of each", async () => {
  const long = "The painter who did the hall and is coming back for the stairs";
  const byHand = { byHand: true };
  const { computer } = computerAnswered({
    ...{ from: "2026-12-25", to: "2027-01-08", currency: "EUR", sum: "1072.50" },
    dates: [
      { item: { ...bill("Rent", "980", byHand), late: true } },
      { item: { ...bill("Water", "92.50", byHand), done: { by: "Alex" } } },
      { item: bill("Loan", "150", byHand), paidOff: true },
      { item: bill(long, "") },
      { item: bill("", "") },
    ],
  });

  expect((await computer.run("foyer budget due")).printed.split("\n").slice(2)).toEqual([
    `Mon 2026-12-28  ${"Rent".padEnd(40)}  980           by hand · late`,
    `Mon 2026-12-28  ${"Water".padEnd(40)}  92.50         by hand · done by Alex`,
    `Mon 2026-12-28  ${"Loan".padEnd(40)}  150           by hand · paid off, so not in the sum`,
    `Mon 2026-12-28  ${long}  no price yet  automatic`,
    `Mon 2026-12-28  ${"No name".padEnd(40)}  no price yet  automatic`,
    ...["", "Goes out: 1072.50", ""],
  ]);
});

it("says what comes in, and not how it's paid", async () => {
  const pay = bill("Pay", "2400", { kind: "BUDGET_KIND_INCOME" });
  const { computer, asked } = computerAnswered({
    ...{ from: "2026-12-25", to: "2026-12-31", currency: "EUR", sum: "2400" },
    dates: [{ item: pay }],
  });

  const { printed } = await computer.run(
    "foyer budget due --from 2026-12-25 --to 2026-12-31 --kind income",
  );

  expect(printed).toContain("\nMon 2026-12-28  Pay  2400\n\nComes in: 2400\n");
  expect(asked[0]).toEqual({
    method: "BudgetService/ListDue",
    request: { from: "2026-12-25", to: "2026-12-31", kind: "BUDGET_KIND_INCOME" },
  });
});

it.each([
  ["foyer budget due", "Nothing goes out then."],
  ["foyer budget due --kind income", "Nothing comes in then."],
])("says when nothing is due, for %s", async (line, said) => {
  const { computer } = computerAnswered({ from: "2026-12-25", to: "2027-01-08", sum: "0" });
  expect((await computer.run(line)).printed.split("\n\n")[1]).toBe(`${said}\n`);
});
