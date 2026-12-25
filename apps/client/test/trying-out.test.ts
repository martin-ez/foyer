import { change, changeAmount, newId } from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tryChanges } from "../src/budget/drafts";
import { messages } from "../src/frame/messages";
import { offlineWords } from "../src/household/household";
import { PretendBudget } from "./pretend-budget";

const line = newId();
const says = (text: string) => change({ case: "lineSetText", value: { lineId: line, text } });
const said = () => messages.shown.get()?.words;

let device: PretendBudget;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendBudget().open();
  const place = { spaceId: device.home, parentId: device.home, position: "a1" };
  device.send({ case: "line", value: { id: line, ...place, kind: LineKind.TEXT, text: "Rake" } });
});
afterEach(async () => {
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

describe("trying changes out", () => {
  it("says what they'd show, one after another, and makes none", () => {
    const phone = device.item(BudgetKind.EXPENSE, "Phone", 85_00);
    const tryOut = device.household.tryOut();

    expect(tryOut(says("Oil")).rows.line.get(line)?.text).toBe("Oil");
    const after = tryOut(change({ case: "delete", value: { id: phone } }));

    expect(after.rows.line.get(line)?.text).toBe("Oil");
    expect(after.has(phone)).toBe(false);
    expect(device.line(line)?.text).toBe("Rake");
    expect(device.found(phone)).toBeDefined();
  });

  it("takes changes to the Budget into the draft that's open", () => {
    const phone = device.item(BudgetKind.EXPENSE, "Phone", 85_00);
    tryChanges(device.household);
    const amountIn = (view = device.view) => Number(view.item(phone)?.budget?.amount);

    const tried = device.household.tryOut()(...changeAmount(phone, 60_00));

    expect(amountIn(tried)).toBe(60_00);
    expect(amountIn(tried.asPlanned)).toBe(85_00);
    expect(amountIn()).toBe(85_00);
  });
});

describe("whether changes can be made", () => {
  const archive = (id: string) =>
    change({ case: "spaceSetArchived", value: { spaceId: id, archived: true } });

  it("is so for one that can, which it doesn't make", () => {
    expect(device.household.canMake([says("Oil")])).toBe(true);

    expect(device.line(line)?.text).toBe("Rake");
    expect(said()).toBeUndefined();
  });

  it("isn't so for words without a connection, and says why", () => {
    device.drop();

    expect(device.household.canMake([says("Oil")])).toBe(false);

    expect(said()).toBe(offlineWords);
  });

  it("goes by what would be shown by then", () => {
    const archived = device.household.tryOut()(archive(device.home));

    expect(device.household.canMake([says("Oil")], archived)).toBe(false);

    expect(said()).toContain("is archived");
  });
});
