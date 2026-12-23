import { changeAmount } from "@foyer/shared/documents";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../src/documents/frame/messages";
import { PretendBudget } from "./pretend-budget";

const { EXPENSE, SUBSCRIPTION } = BudgetKind;

let device: PretendBudget;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendBudget().open();
});
afterEach(async () => {
  await device.close();
  vi.useRealTimers();
});

const amounts = () =>
  [...device.view.rows.item.values()]
    .filter(({ budget }) => budget)
    .map(({ title, budget }) => [title, Number(budget?.amount)]);

describe("typing in the Budget", () => {
  it("takes the amount typed after a name, and goes on with another of the same kind", () => {
    device.item(SUBSCRIPTION, "Music", 11_99);
    device.editor.add(device.paper("subscriptions"));
    device.type("Newspaper 14.50");
    device.editor.press("Enter", false);
    device.type("Gym 36");
    device.editor.stop();

    expect(device.names("subscriptions")).toEqual(["Music", "Newspaper", "Gym"]);
    expect(amounts()).toEqual([
      ["Music", 11_99],
      ["Newspaper", 14_50],
      ["Gym", 36_00],
    ]);
  });

  it("keeps an item without an amount, and a number in the name of one that has its amount", () => {
    const channel = device.item(SUBSCRIPTION, "Channel", 5_00);
    device.tap(device.paper(), channel);
    device.type(" 4");
    device.editor.stop();
    device.editor.add(device.paper("subscriptions"));
    device.type("Gym");
    device.editor.stop();

    expect(amounts()).toEqual([
      ["Channel 4", 5_00],
      ["Gym", 0],
    ]);
  });

  it("leaves nothing behind when nothing was typed", () => {
    device.item(EXPENSE, "Phone", 85_00);
    device.editor.add(device.paper("expenses"));
    device.editor.press("Enter", false);

    expect(device.editor.on.get()).toBeNull();
    expect(device.names()).toEqual(["Phone"]);
  });

  it("goes to the row above from an empty one with Backspace", () => {
    const phone = device.item(EXPENSE, "Phone", 85_00);
    device.editor.add(device.paper("expenses"));
    device.editor.press("Backspace", false);

    expect(device.editor.on.get()).toMatchObject({ id: phone, from: 5 });
    expect(device.names()).toEqual(["Phone"]);
  });

  it.each([
    ["the plan", () => {}],
    ["a draft", () => void device.draft()],
  ])("makes a new row a heading of %s with a # and a space, and goes on in it", (_, start) => {
    device.item(EXPENSE, "Phone", 85_00);
    start();
    device.editor.add(device.paper("expenses"));
    device.type("# Health");
    device.editor.press("Enter", false);
    device.type("Pills 9");
    device.editor.stop();

    expect(device.names()).toEqual(["Phone", "# Health", "Pills"]);
  });

  it("gives an item its name back when it's left without one", () => {
    const phone = device.item(EXPENSE, "Phone", 85_00);
    device.tap(device.paper(), phone);
    device.editor.type(phone, "", 0);
    device.editor.stop();

    expect(device.names()).toEqual(["Phone"]);
  });

  it("shows an amount as it's typed, and makes it once the person goes on", () => {
    const phone = device.item(EXPENSE, "Phone", 85_00);
    const { waiting } = device;
    device.tap(device.paper(), phone);
    device.editor.typeChanges(changeAmount(phone, 6_00));
    device.editor.typeChanges(changeAmount(phone, 60_00));

    expect(amounts()).toEqual([["Phone", 60_00]]);
    expect(device.waiting).toBe(waiting);
    device.editor.stop();
    expect(amounts()).toEqual([["Phone", 60_00]]);
    expect(device.waiting).toBe(waiting + 1);
  });

  it("saves what's typed without leaving it, as when the browser is hidden", () => {
    const phone = device.item(EXPENSE, "Phone", 85_00);
    device.tap(device.paper(), phone);
    device.type("s");
    const { waiting } = device;
    device.editor.save();

    expect(device.names()).toEqual(["Phones"]);
    expect(device.waiting).toBe(waiting + 1);
    expect(device.editor.on.get()).toMatchObject({ id: phone, from: 6 });
  });

  it("changes only the draft that's open", () => {
    const phone = device.item(EXPENSE, "Phone", 85_00);
    device.draft();
    device.tap(device.paper(), phone);
    device.type("s");
    device.editor.stop();

    expect(device.names()).toEqual(["Phones"]);
    device.household.openDraft(null);
    expect(device.names()).toEqual(["Phone"]);
  });

  it("waits for whoever is writing in the plan, and for nobody in a draft", () => {
    const phone = device.item(EXPENSE, "Phone", 85_00);
    device.receive({
      case: "holds",
      value: { lines: [{ lineId: phone, memberId: device.marta, freeIn: 60_000 }] },
    });
    device.tap(device.paper(), phone);
    expect(device.editor.on.get()).toBeNull();
    expect(messages.shown.get()?.words).toBe("Marta is writing here");

    device.draft();
    device.tap(device.paper(), phone);
    device.type("s");
    device.editor.stop();
    expect(device.names()).toEqual(["Phones"]);
  });

  it("adds nothing without a connection, and says so", () => {
    device.item(EXPENSE, "Phone", 85_00);
    device.drop();
    device.editor.add(device.paper("expenses"));

    expect(device.editor.on.get()).toBeNull();
    expect(messages.shown.get()?.words).toContain("offline");
    expect(device.names()).toEqual(["Phone"]);
  });
});
