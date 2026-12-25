import { reset } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { everyCommand } from "../../cli/src/roots";
import { topics } from "../../cli/src/topics";
import { Computer } from "../../cli/test/computer";
import { connectionsShare } from "../src/documents/connections";
import { requestBackendWith } from "./backend";
import { analyticsSecrets, answerAnalytics } from "./cloudflare-analytics";
import { fillHousehold, type MadeUp } from "./made-up-household";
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

const codeIn = (written: string) => /[A-Z]{4}-[A-Z]{4}/.exec(written)?.[0] ?? "";

const examples = everyCommand().flatMap(({ path, command }) =>
  command.examples.map(({ run, answer }) => ({ path, run, answer })),
);

function computer(): Computer {
  const made: Computer = new Computer({
    installedFrom: "https://foyer.example",
    fetch: (url, init) =>
      requestBackendWith(analyticsSecrets as Partial<Cloudflare.Env>, url, init),
    wait: async (seconds) => {
      vi.setSystemTime(Date.now() + seconds * 1000);
      const approved = { code: codeIn(made.written), timeZone: "Europe/Madrid" };
      await settings(household.sam.token).approveCode(approved);
    },
  });
  return made;
}

describe("the examples in the command's help", () => {
  it.each(examples)("$run answers what it says", async ({ path, run, answer }) => {
    const made = computer();
    if (path !== "auth login") expect((await made.run("foyer auth login")).code).toBe(0);
    const asReal = household.given.reduce(
      (line, [real, inHelp]) => line.replaceAll(inHelp, real),
      run,
    );

    const { code, written } = await made.run(asReal);

    const asInHelp = household.given.reduce(
      (text, [real, inHelp]) => text.replaceAll(real, inHelp),
      codeIn(written) ? written.replaceAll(codeIn(written), codeIn(answer)) : written,
    );
    expect(asInHelp).toBe(`${answer}\n`);
    expect(code).toBe(0);
  });
});

it("has the numbers of the share that connections have, in the guide to limits", () => {
  const guide = topics.find(({ name }) => name === "limits")?.text;
  for (const most of Object.values(connectionsShare)) {
    expect(guide).toContain(most.toLocaleString("en"));
  }
});
