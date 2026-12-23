import { change, newId } from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../src/documents/frame/messages";
import { Holding } from "../../src/documents/moving/holding";
import { Paper } from "../../src/documents/writing/paper";
import { PretendBudget } from "./pretend-budget";

let device: PretendBudget;
let gym: string;
let paper: Paper;
let holding: Holding;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendBudget().open();
  gym = device.item(BudgetKind.SUBSCRIPTION, "Gym", 36_99);
  paper = new Paper(gym, gym, { onlyWords: true });
  holding = new Holding(device.editor, device.household);
  for (const text of ["Card number", "Opening hours"]) line(text);
});
afterEach(async () => {
  await device.close();
  vi.useRealTimers();
});

function line(text: string): void {
  const value = { lineId: newId(), parentId: gym, position: "", kind: LineKind.TEXT, text };
  device.make(change({ case: "lineCreate", value }));
}

const words = () =>
  paper.rows(device.view).map(({ row }) => (row.is === "line" ? row.line.text : row.item.title));
const idOf = (text: string) =>
  paper.rows(device.view).find(({ row }) => row.is === "line" && row.line.text === text)?.row.id ??
  "";

function choose(text: string): void {
  holding.lift(paper, idOf(text));
  holding.letGo(false);
}

describe.each([
  ["the plan", () => {}],
  ["a draft", () => void device.draft()],
])("what's written about a budget item in %s", (_, start) => {
  it("moves up and down and is deleted, and can't leave the Budget", () => {
    start();
    choose("Opening hours");
    expect(holding.can).toEqual({ up: true, down: false, inside: false, out: false, send: false });
    holding.step("up");
    expect(words()).toEqual(["Opening hours", "Card number"]);
    messages.take();
    expect(words()).toEqual(["Card number", "Opening hours"]);

    holding.delete();
    expect(words()).toEqual(["Card number"]);
    messages.take();
    expect(words()).toEqual(["Card number", "Opening hours"]);
  });

  it("links to anything, and takes no picture", () => {
    const phone = device.item(BudgetKind.EXPENSE, "Phone", 85_00);
    start();
    const id = idOf("Card number");
    device.editor.goTo({ paper, id, parentId: gym, isTitle: false }, 11);
    device.type(" @pho");
    expect(device.editor.linking.get()?.choices).toMatchObject([{ name: "Phone" }]);
    device.editor.press("Enter", false);
    device.editor.stop();

    expect(device.view.mentionsOf(phone)).toEqual([gym]);
    device.editor.goTo({ paper, id, parentId: gym, isTitle: false }, 0);
    expect(device.editor.spot()).toBeNull();
  });
});
