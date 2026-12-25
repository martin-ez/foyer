import { reset, runInDurableObject } from "cloudflare:test";
import { spaceColours } from "@foyer/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { everyCommand } from "../../cli/src/roots";
import { topics } from "../../cli/src/topics";
import { Computer } from "../../cli/test/computer";
import { iconGroups } from "../../client/src/design/item-icons";
import { connectionsShare } from "../src/connections";
import { requestBackendWith } from "./backend";
import { analyticsSecrets, answerAnalytics } from "./cloudflare-analytics";
import { jpeg, theStore } from "./device";
import { fillHousehold, ids, type MadeUp } from "./made-up-household";
import { settings } from "./programs";

const connectedAt = Date.UTC(2026, 11, 2, 9, 30);

let household: MadeUp;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  answerAnalytics();
  household = await fillHousehold(connectedAt - 5000);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

const codeIn = (written: string) => /^ +([A-Z]{4}-[A-Z]{4})$/m.exec(written)?.[1] ?? "";

const addressIn = (written: string) =>
  /https:[^\s"]+[?&]client_id=[^\s"]+/.exec(written)?.[0] ?? "";

const examples = everyCommand().flatMap(({ path, command }) =>
  command.examples.map(({ run, answer }) => ({ path, run, answer, kind: command.kind })),
);

const changesMade = () =>
  runInDurableObject(theStore(), (_, { storage: { sql } }) =>
    sql
      .exec("SELECT last_seq, (SELECT count(*) FROM connection_actions) AS actions FROM household")
      .one(),
  );

const plan = "## Plan\n- [ ] Blow up the balloons\nCake at eight, with **six** candles\n";

const historyInHelp = [
  { did: `line add --file plan.md --in ${ids.party}`, id: "01a221a4-02f3-7c1e-8a5b-d94e60b7f218" },
  { did: `item set ${ids.cake} --date 2026-12-04`, id: "01a221a4-ed53-7f60-b2c7-3e81a5d9046b" },
  { did: `item tick ${ids.milk}`, id: "01a221a5-d7b3-7a29-94e6-c05f7b1d38a2" },
];

const doneBefore: Record<string, string[]> = {
  "history list": historyInHelp.map(({ did }) => did),
  "history undo": historyInHelp.map(({ did }) => did),
  "budget draft revert": [
    `budget statement add ${ids.card} --balance 800 --draft ${ids.shortDraft}`,
  ],
  "item untick": [`item tick ${ids.cake}`, `item tick ${ids.bins} --only 2026-12-08`],
};

const anyId = /[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g;

function withNewIdsAsInHelp(answer: string, text: string, known: ReadonlySet<string>): string {
  const inHelp = answer.match(anyId) ?? [];
  const made = new Map<string, string>();
  for (const [at, id] of (text.match(anyId) ?? []).entries()) {
    const as = inHelp[at];
    if (known.has(id) || made.has(id) || !as || known.has(as)) continue;
    if (![...made.values()].includes(as)) made.set(id, as);
  }
  return text.replaceAll(anyId, (id) => made.get(id) ?? id);
}

async function actionIdsOfCommandsBefore(
  path: string,
  made: Computer,
): Promise<[real: string, inHelp: string][]> {
  const before = doneBefore[path] ?? [];
  for (const line of before) {
    vi.setSystemTime(Date.now() + 60_000);
    expect((await made.run(`foyer ${line}`)).code).toBe(0);
  }
  if (before.length === 0 || !path.startsWith("history ")) return [];
  const { actions } = JSON.parse((await made.run("foyer history list --json")).printed);
  const oldestFirst: { id: string }[] = actions.reverse();
  return oldestFirst.map(({ id }, at) => [id, historyInHelp[at]?.id ?? ""]);
}

function computer(): Computer {
  const made: Computer = new Computer({
    installedFrom: "https://foyer.example",
    fetch: (url, init) =>
      requestBackendWith(analyticsSecrets as Partial<Cloudflare.Env>, url, init),
    asJpeg: async (picture, { longest }) => (longest < 1024 ? jpeg(512, 384) : picture),
    wait: async (seconds) => {
      vi.setSystemTime(Date.now() + seconds * 1000);
      const approved = { code: codeIn(made.written), timeZone: "Europe/Madrid" };
      await settings(household.sam.token).approveCode(approved);
    },
  });
  made.files.set("plan.md", plan);
  made.files.set("cake.jpg", jpeg(1024, 768, 90_000));
  return made;
}

function madeByChance(written: string, answer: string): [real: string, inHelp: string][] {
  return [codeIn, addressIn].flatMap((find): [string, string][] =>
    find(written) ? [[find(written), find(answer)]] : [],
  );
}

describe("the examples in the command's help", () => {
  it.each(examples)("$run answers what it says", async ({ path, run, answer, kind }) => {
    const made = computer();
    if (path !== "auth login") expect((await made.run("foyer auth login")).code).toBe(0);
    const given = [...household.given, ...(await actionIdsOfCommandsBefore(path, made))];
    const asReal = given.reduce((line, [real, inHelp]) => line.replaceAll(inHelp, real), run);

    const before = await changesMade();
    const { code, written } = await made.run(asReal);

    if (kind === "look") expect(await changesMade()).toEqual(before);
    const asInHelp = [...given, ...madeByChance(written, answer)].reduce(
      (text, [real, inHelp]) => text.replaceAll(real, inHelp),
      written,
    );
    const known = new Set([...Object.values(ids), ...given.map(([, inHelp]) => inHelp)]);
    expect(withNewIdsAsInHelp(answer, asInHelp, known)).toBe(`${answer}\n`);
    expect(code).toBe(0);
  });
});

it("lists the icons that the app has, in the guide to icons", () => {
  const guide = topics.find(({ name }) => name === "icons")?.text ?? "";
  const names = Object.values(iconGroups).flatMap((icons) => Object.keys(icons));
  const listed = guide
    .split("\n- ")
    .slice(1)
    .flatMap((group) =>
      group
        .slice(group.indexOf(":") + 1, -1)
        .split(",")
        .map((name) => name.trim()),
    );
  expect(listed).toEqual(names);
});

it("names the colours that a space can have", () => {
  const add = everyCommand().find(({ path }) => path === "space add")?.command;
  const colour = add?.options.find(({ name }) => name === "colour")?.does ?? "";
  const [, named = ""] = /Its colour: ([^.]+)\./.exec(colour) ?? [];
  expect(named.split(/, | or /)).toEqual([...spaceColours]);
});

it("has the numbers of the share that connections have, in the guide to limits", () => {
  const guide = topics.find(({ name }) => name === "limits")?.text;
  for (const most of Object.values(connectionsShare)) {
    expect(guide).toContain(most.toLocaleString("en"));
  }
});
