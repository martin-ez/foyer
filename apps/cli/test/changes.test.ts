import { isId } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { Computer } from "./computer.ts";

type Asked = { method: string; request: Record<string, unknown> };

const connectionDrops = null;

function computerAnsweredInTurn(...answers: (object | typeof connectionDrops)[]) {
  const asked: Asked[] = [];
  const waited: number[] = [];
  const computer = new Computer({
    installedFrom: "https://foyer.example",
    fetch: async (url, { body }) => {
      asked.push({ method: url.split("foyer.api.v1.")[1] ?? "", request: JSON.parse(body) });
      const answer = answers.length > 1 ? answers.shift() : answers[0];
      if (!answer) throw new Error("dropped");
      return Response.json(answer, { status: "code" in answer ? 400 : 200 });
    },
    wait: async (seconds) => {
      waited.push(seconds);
    },
  });
  const requests = () => asked.map(({ request: { actionId: _, ...request } }) => request);
  return { computer, asked, requests, waited };
}

const action = { id: "a1", at: "2026-12-02T09:30:00Z", what: "Ticked “Milk”" };

describe("a command that changes something", () => {
  it("is one action with an id of its own", async () => {
    const { computer, asked } = computerAnsweredInTurn({ action });
    await computer.run("foyer item tick 1 2");
    await computer.run("foyer item tick 1 2");
    const [one, other] = asked.map(({ request }) => String(request.actionId));
    expect(isId(one ?? "") && isId(other ?? "")).toBe(true);
    expect(one).not.toBe(other);
  });

  it("is sent again as the same action when the connection drops", async () => {
    const { computer, asked, waited } = computerAnsweredInTurn(
      connectionDrops,
      { code: "unavailable", message: "Foyer is starting again." },
      { action },
    );
    const { code, written } = await computer.run("foyer item tick 1");
    expect(code).toBe(0);
    expect(written).toBe("Ticked “Milk”.\nTake it back with foyer history undo a1\n");
    expect(asked).toHaveLength(3);
    expect(new Set(asked.map(({ request }) => request.actionId)).size).toBe(1);
    expect(waited).toHaveLength(2);
  });

  it.each([
    [connectionDrops, "Foyer can't be reached at https://foyer.example. Check the connection."],
    [{ code: "unavailable", message: "Foyer is starting again." }, "Foyer is starting again."],
  ])("says that it may have been done when it's never answered: %j", async (answer, why) => {
    const { computer, asked } = computerAnsweredInTurn(answer);
    const { code, written } = await computer.run("foyer item delete 1");
    expect(code).toBe(6);
    expect(written).toBe(
      `foyer: ${why} It may have been done all the same, so look at what was done before you try again.\nRun next: foyer history list\n`,
    );
    expect(asked).toHaveLength(3);
  });

  it("isn't sent again when it's refused", async () => {
    const { computer, asked } = computerAnsweredInTurn({
      code: "failed_precondition",
      message: "No.",
    });
    expect((await computer.run("foyer item set 1 --task")).code).toBe(4);
    expect(asked).toHaveLength(1);
  });

  it("says when it changed nothing", async () => {
    const { computer } = computerAnsweredInTurn({ items: [{ id: "1", title: "Milk" }] });
    const { printed } = await computer.run("foyer item tick 1");
    expect(printed).toContain("Nothing changed, since it was like that already.");
  });

  it.each([
    ["foyer item add Milk --in Attic", "not_found", 4, "foyer space list"],
    ["foyer item add Milk --date soon", "invalid_argument", 2, "foyer item add --help"],
    ["foyer item set 1 --task", "not_found", 4, "foyer item search --help"],
    ["foyer item set 1 --title A --was B", "failed_precondition", 4, "foyer item show 1"],
    ["foyer item move 1 2 --in Home", "failed_precondition", 4, "foyer item move --help"],
    ["foyer line add Milk --in 1", "failed_precondition", 4, "foyer line add --help"],
    ["foyer line set 1 --text A --was B", "not_found", 4, "foyer item show --help"],
    ["foyer history undo 1", "not_found", 4, "foyer history list"],
    ["foyer history undo 1", "failed_precondition", 4, "foyer help undo"],
  ])("gives why %s fails with %s, and what to run next", async (line, code, exitCode, next) => {
    const { computer } = computerAnsweredInTurn({ code, message: "Because of this." });
    const { written, ...ran } = await computer.run(line);
    expect({ code: ran.code, written }).toEqual({
      code: exitCode,
      written: `foyer: Because of this.\nRun next: ${next}\n`,
    });
  });
});

describe("what a command asks for", () => {
  it.each([
    [
      "foyer item add Buy oat milk --page --icon milk --after 7",
      { title: "Buy oat milk", page: true, icon: "milk", after: "7" },
    ],
    [
      "foyer item set 1 2 --no-task --no-icon --no-date",
      { ids: ["1", "2"], task: false, icon: "", dating: { noDate: true } },
    ],
    [
      "foyer item set --from 2026-12-08 --time 9:00 --no-repeat 1",
      { ids: ["1"], from: "2026-12-08", dating: { time: "9:00", noRepeat: true } },
    ],
    ['foyer item delete "1 2" 3', { ids: ["1", "2", "3"] }],
    ["foyer line set 1 --kind small-heading", { ids: ["1"], kind: "LINE_KIND_SMALL_HEADING" }],
    ['foyer line set 1 --text "- A" --was=--B', { ids: ["1"], text: "- A", was: "--B" }],
  ])("is what was typed: %s", async (line, request) => {
    const { computer, requests } = computerAnsweredInTurn({});
    expect((await computer.run(line)).code).toBe(0);
    expect(requests()).toEqual([request]);
  });

  it.each([
    ['foyer line add "- [ ] Bread" --in 1', "- [ ] Bread"],
    ["foyer line add - Bread --in 1", "- Bread"],
    ['foyer line add --in 1 "-5 degrees outside"', "-5 degrees outside"],
  ])("takes text that starts with a dash: %s", async (line, markdown) => {
    const { computer, requests } = computerAnsweredInTurn({});
    expect((await computer.run(line)).code).toBe(0);
    expect(requests()).toEqual([{ in: "1", markdown }]);
  });

  it.each(["plan.md", "-"])("reads a whole text from %s", async (file) => {
    const { computer, requests } = computerAnsweredInTurn({});
    computer.files.set(file, "# Plan\n- [ ] Bread\n");
    await computer.run(`foyer line add --file ${file} --in 1`);
    expect(requests()).toEqual([{ in: "1", markdown: "# Plan\n- [ ] Bread\n" }]);
  });

  it("says why a file couldn't be read, and asks for nothing", async () => {
    const { computer, asked } = computerAnsweredInTurn({});
    const { code, written } = await computer.run("foyer line add --file plan.md");
    expect(code).toBe(4);
    expect(written).toContain("plan.md couldn't be read: no such file");
    expect(asked).toEqual([]);
  });
});

describe("who sees what was added or moved", () => {
  it.each([
    ["foyer item add Milk", { item: { id: "1", title: "Milk" } }, false],
    ["foyer item add Milk --in Home", { item: { id: "1", title: "Milk", shared: true } }, true],
    ["foyer item move 1 --in Home", { items: [{ id: "1", title: "Milk", shared: true }] }, true],
    ["foyer line add Milk", { rows: [{ line: { id: "1", text: "Milk" } }] }, false],
    ["foyer line move 1 --in Home", { rows: [], shared: true }, true],
  ])("is said after %s", async (line, answer, isShared) => {
    const { computer } = computerAnsweredInTurn({ action, ...answer });
    const { printed } = await computer.run(line);
    expect(printed).toContain(
      isShared ? "Seen by everyone in the household." : "Seen only by you.",
    );
  });
});

describe("foyer history undo", () => {
  const actions = [{ ...action, id: "a3", undone: true }, { ...action, id: "a2" }, action];

  it("takes back the last action that isn't undone, or the one named", async () => {
    const { computer, asked } = computerAnsweredInTurn({ actions }, connectionDrops, { action });
    expect((await computer.run("foyer history undo")).printed).toBe("Undone: Ticked “Milk”.\n");
    await computer.run("foyer history undo a1");
    expect(asked).toEqual([
      { method: "HistoryService/List", request: { limit: 0 } },
      { method: "HistoryService/Undo", request: { actionId: "a2" } },
      { method: "HistoryService/Undo", request: { actionId: "a2" } },
      { method: "HistoryService/Undo", request: { actionId: "a1" } },
    ]);
  });

  it.each([
    [{}, "There's nothing to undo", "foyer history list"],
    [
      { actions: [actions[0]], more: true },
      "Name an earlier one",
      "foyer history list --limit 500",
    ],
  ])("says when there's none left: %j", async (answer, why, next) => {
    const { computer, asked } = computerAnsweredInTurn(answer);
    const { code, written } = await computer.run("foyer history undo");
    expect(code).toBe(4);
    expect(written).toContain(why);
    expect(written).toContain(`Run next: ${next}\n`);
    expect(asked).toHaveLength(1);
  });

  it("lists nothing for a connection that did nothing", async () => {
    const { computer } = computerAnsweredInTurn({});
    expect((await computer.run("foyer history list")).printed).toBe(
      "This connection did nothing in the last 30 days.\n",
    );
  });
});
