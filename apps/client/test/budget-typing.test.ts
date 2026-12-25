import { changeAmount, newId } from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../src/frame/messages";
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

  it("leaves nothing to take back when what was typed was erased at once", () => {
    device.item(EXPENSE, "Phone", 85_00);
    device.editor.add(device.paper("expenses"));
    device.type("Gym");
    device.editor.type(device.editor.on.get()?.id ?? "", "", 0);
    device.editor.stop();

    expect(device.names()).toEqual(["Phone"]);
    expect(device.editor.canTakeBack.get()).toBe(false);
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

  it("gives an item its name back when the connection is lost before it's left without one", () => {
    const phone = device.item(EXPENSE, "Phone", 85_00);
    device.tap(device.paper(), phone);
    device.drop();
    device.editor.type(phone, "", 0);
    vi.advanceTimersByTime(2_000);
    device.editor.stop();

    expect(device.names()).toEqual(["Phone"]);
    expect(messages.shown.get()).toBeNull();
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

  it("takes back an amount that's still being typed", () => {
    const phone = device.item(EXPENSE, "Phone", 85_00);
    device.tap(device.paper(), phone);
    device.editor.openPanel("amount");
    expect(device.editor.canTakeBack.get()).toBe(false);
    device.editor.typeChanges(changeAmount(phone, 60_00));
    expect(device.editor.canTakeBack.get()).toBe(true);
    device.editor.takeBack();

    expect(amounts()).toEqual([["Phone", 85_00]]);
    expect(device.editor.canTakeBack.get()).toBe(false);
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

  it.each([
    ["the plan", () => {}],
    ["a draft", () => void device.draft()],
  ])(
    "takes back a new row of %s with its amount, whether someone still types or not",
    (_, start) => {
      device.item(EXPENSE, "Phone", 85_00);
      start();
      device.editor.add(device.paper("expenses"));
      device.type("Gym 36");
      device.editor.press("Enter", false);
      expect(amounts()).toContainEqual(["Gym", 36_00]);
      device.editor.takeBack();
      device.editor.stop();
      expect(amounts()).toEqual([["Phone", 85_00]]);

      device.editor.add(device.paper("expenses"));
      device.type("Gym 36");
      device.editor.stop();
      device.editor.takeBack();
      expect(amounts()).toEqual([["Phone", 85_00]]);
    },
  );

  it("deletes a row whose name was erased, under the name it had, and brings it back", () => {
    const phone = device.item(EXPENSE, "Phone", 85_00);
    device.tap(device.paper(), phone);
    device.editor.type(phone, "", 0);
    device.editor.press("Backspace", false);
    expect(device.names()).toEqual([]);
    expect(messages.shown.get()?.words).toBe("“Phone” is deleted");
    messages.take();
    expect(amounts()).toEqual([["Phone", 85_00]]);
  });

  it.each([
    ["the plan", () => {}],
    ["a draft", () => void device.draft()],
  ])("moves the row being typed in up and down in %s, and goes on in it", (_, start) => {
    device.item(EXPENSE, "Phone", 85_00);
    const rent = device.item(EXPENSE, "Rent", 900_00);
    device.item(EXPENSE, "Water", 30_00);
    start();
    device.tap(device.paper(), rent);
    device.type("s");
    device.editor.step("up");
    expect(device.names()).toEqual(["Rents", "Phone", "Water"]);
    expect(messages.shown.get()).toBeNull();
    expect(messages.spoken.get()?.words).toBe("“Rents” moved up");

    device.type("!");
    device.editor.step("down");
    device.editor.step("down");
    expect(device.names()).toEqual(["Phone", "Water", "Rents!"]);
    expect(device.editor.on.get()).toMatchObject({ id: rent, from: 6, typing: true });
    device.editor.takeBack();
    expect(device.names()).toEqual(["Phone", "Rents!", "Water"]);
  });

  it("keeps the row being typed in within its kind", () => {
    device.item(EXPENSE, "Phone", 85_00);
    const rent = device.item(EXPENSE, "Rent", 900_00);
    device.item(SUBSCRIPTION, "Gym", 36_00);
    device.tap(device.paper(), rent);
    device.editor.step("down");

    expect(device.names("expenses")).toEqual(["Phone", "Rent"]);
    expect(device.names("subscriptions")).toEqual(["Gym"]);
    expect(device.editor.on.get()).toMatchObject({ id: rent });
  });

  it("moves a heading being typed in with its lines", () => {
    device.item(EXPENSE, "Phone", 85_00);
    const housing = device.heading(EXPENSE, "Housing");
    device.item(EXPENSE, "Rent", 900_00);
    device.tap(device.paper(), housing);
    device.editor.step("up");

    expect(device.names()).toEqual(["# Housing", "Rent", "Phone"]);
  });

  it("moves a new row before its amount is all typed, and takes the amount in the end", () => {
    device.item(EXPENSE, "Phone", 85_00);
    device.editor.add(device.paper("expenses"));
    device.type("Gym 3");
    device.editor.step("up");
    device.type("6");
    device.editor.stop();

    expect(amounts()).toContainEqual(["Gym", 36_00]);
    expect(device.names()).toEqual(["Gym", "Phone"]);
  });

  it("leaves nothing behind of a new row that was only moved", () => {
    device.item(EXPENSE, "Phone", 85_00);
    device.editor.add(device.paper("expenses"));
    device.editor.step("up");
    device.editor.stop();

    expect(device.names()).toEqual(["Phone"]);
  });

  it("puts no row inside the one above, whether it's new or not", () => {
    device.item(EXPENSE, "Phone", 85_00);
    const rent = device.item(EXPENSE, "Rent", 900_00);
    device.tap(device.paper(), rent);
    device.editor.putInside();
    expect(device.names()).toEqual(["Phone", "Rent"]);

    device.editor.add(device.paper("expenses"));
    device.editor.putInside();
    device.type("Water 30");
    device.editor.stop();
    expect(device.names()).toEqual(["Phone", "Rent", "Water"]);
  });

  it("links nothing and takes no picture in a heading", () => {
    const housing = device.heading(EXPENSE, "Housing");
    device.item(EXPENSE, "Phone", 85_00);
    device.tap(device.paper(), housing);
    device.type(" @pho");
    device.editor.link();

    expect(device.editor.linking.get()).toBeNull();
    expect(device.editor.spot()).toBeNull();
    device.editor.stop();
    expect(device.names()).toContain("# Housing @pho");
  });

  it("adds nothing without a connection, and says so", () => {
    device.item(EXPENSE, "Phone", 85_00);
    device.drop();
    device.editor.add(device.paper("expenses"));

    expect(device.editor.on.get()).toBeNull();
    expect(messages.shown.get()?.words).toContain("offline");
    expect(device.names()).toEqual(["Phone"]);
  });

  describe("as the connection drops", () => {
    let rent: string;

    beforeEach(() => {
      rent = newId();
      const place = { spaceId: device.budget, parentId: device.budget, position: "a5" };
      const budget = { kind: EXPENSE };
      device.send({ case: "item", value: { id: rent, ...place, title: "Rent", budget } });
    });

    it("goes on in a name in the plan", () => {
      device.tap(device.paper(), rent);
      device.drop();
      expect(device.editor.canWrite(rent)).toBe(true);
      device.type(" and water");
      device.editor.stop();

      expect(device.names()).toEqual(["Rent and water"]);
    });

    it("stops in a name in a draft, whose changes can't wait on the device", () => {
      device.draft();
      device.tap(device.paper(), rent);
      device.drop();

      expect(device.editor.canWrite(rent)).toBe(false);
    });
  });
});
