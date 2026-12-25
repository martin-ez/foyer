import {
  change,
  changeAmount,
  changeOwed,
  changePaidByHand,
  changeTick,
  newId,
} from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { BudgetDraftChangeKind } from "@foyer/shared/gen/foyer/documents/v1/draft_pb";
import { RowKind } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { debtOf, statementToTakeBack } from "../src/budget/budget-now";
import {
  closeDraft,
  draftsListed,
  followDraft,
  goBackTo,
  goOnWith,
  makeThePlan,
  putBackInDraft,
  rename,
  throwAway,
  tryChanges,
} from "../src/budget/drafts";
import { moveTo } from "../src/budget/moving";
import { holdMoving } from "../src/design/stillness";
import { messages } from "../src/frame/messages";
import { question } from "../src/frame/questions";
import { PretendBudget, today } from "./pretend-budget";

const { EXPENSE, DEBT, SUBSCRIPTION, BUDGET } = BudgetKind;

let device: PretendBudget;
let phone: string;
let gym: string;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendBudget().open();
  phone = device.item(EXPENSE, "Phone", 85_00);
  gym = device.item(SUBSCRIPTION, "Gym", 36_99);
});
afterEach(async () => {
  await device.close();
  vi.useRealTimers();
});

const amountOf = (id: string, view = device.view) => Number(view.item(id)?.budget?.amount);
const said = () => messages.shown.get()?.words;
const listed = () => draftsListed(device.household, device.view, today);
const start = (name: string) => {
  tryChanges(device.household);
  rename(device.household, name);
};

describe("a draft of the Budget", () => {
  it("shows its changes over the plan, which stays as it was", () => {
    start("Tighter");
    device.make(...changeAmount(phone, 60_00));
    device.make(change({ case: "delete", value: { id: gym } }));

    expect(amountOf(phone)).toBe(60_00);
    expect(amountOf(phone, device.view.asPlanned)).toBe(85_00);
    expect(device.view.draft).toMatchObject({ changes: 2 });
    expect([...(device.view.draft?.marks ?? [])]).toEqual([
      [phone, "changed"],
      [gym, "removed"],
    ]);

    closeDraft(device.household);
    expect(amountOf(phone)).toBe(85_00);
    expect(device.names()).toEqual(["Phone", "Gym"]);
    expect(said()).toBe("“Tighter” is kept in Drafts");
  });

  it("is in the list with what it changes, and goes on from there", () => {
    start("Tighter");
    device.make(...changeAmount(phone, 60_00));
    expect(listed().drafts).toEqual([]);
    closeDraft(device.household);

    const [draft] = listed().drafts;
    expect(draft).toMatchObject({ name: "Tighter", says: ["By Alex", "1 change"] });
    goOnWith(device.household, draft?.id ?? "");
    expect(amountOf(phone)).toBe(60_00);
  });

  it("isn't kept when it changes nothing", () => {
    start("Tighter");
    messages.drop();
    closeDraft(device.household);

    expect(listed().drafts).toEqual([]);
    expect(said()).toBeUndefined();
  });

  it("closes once someone leaves the Budget, and not on its own pages", () => {
    const stop = followDraft(device.household, device.places);
    start("Tighter");
    device.make(...changeAmount(phone, 60_00));

    device.places.open("expenses", "row");
    expect(device.view.draft).not.toBeNull();
    device.places.goTo([{ id: "today", way: "place" }]);
    expect(device.view.draft).toBeNull();
    expect(listed().drafts).toHaveLength(1);
    stop();
  });

  it("says how many of its changes were to something that's gone from the plan", () => {
    const films = newId();
    const place = { spaceId: device.budget, parentId: device.budget, position: "z" };
    const budget = { kind: SUBSCRIPTION, amount: 12_50n };
    device.send({ case: "item", value: { id: films, ...place, title: "Films", budget } });
    start("Tighter");
    device.make(...changeAmount(phone, 60_00));
    device.make(...changeAmount(films, 8_00));
    device.send({
      case: "gone",
      value: { kind: RowKind.ITEM, id: films, deletedBy: device.marta },
    });
    expect(device.view.draft).toMatchObject({ changes: 1, dropped: 1 });

    closeDraft(device.household);
    const lost = "1 more was to something gone from the plan";
    expect(listed().drafts[0]?.says).toEqual(["By Alex", "1 change", lost]);
  });

  it("keeps its name when it's given a blank one", () => {
    start("Tighter");
    rename(device.household, "  ");
    device.make(...changeAmount(phone, 60_00));
    closeDraft(device.household);

    expect(listed().drafts[0]?.name).toBe("Tighter");
  });

  it("puts one item back as the plan has it", () => {
    start("Tighter");
    device.make(...changeAmount(phone, 60_00));
    device.make(change({ case: "delete", value: { id: gym } }));
    putBackInDraft(device.household, gym);

    expect(device.view.draft?.changes).toBe(1);
    expect(device.view.draft?.marks.has(gym)).toBe(false);
  });

  it("holds a Debt's statement, a moved item and a new one until it's the plan", () => {
    const card = device.item(DEBT, "Credit card", 250_00);
    const item = device.found(card);
    if (!item) throw new Error("There's no card.");
    start("Tighter");
    device.make(...changeOwed(item, [], { balance: 4000_00, rate: 19_90 }, today).changes);
    moveTo(device.household, device.editor, gym, BUDGET, true);
    device.item(EXPENSE, "Dentist", 40_00);

    expect(device.view.asPlanned.rows.debtStatement.size).toBe(0);
    makeThePlan(device.household);
    expect(device.view.draft).toBeNull();
    expect([...device.view.rows.debtStatement.values()]).toMatchObject([{ balance: 400000n }]);
    expect(device.found(gym)?.budget?.kind).toBe(BUDGET);
    expect(device.names()).toEqual(["Phone", "Dentist", "Credit card", "Gym"]);
  });

  it("leaves ticking a bill to the plan", () => {
    const item = device.found(phone);
    if (!item) throw new Error("There's no phone.");
    device.make(...changePaidByHand(item, true, today));
    start("Tighter");
    device.make(changeTick(phone, "2027-01-01", true, today));

    expect(device.view.draft?.changes).toBe(0);
    expect(device.view.asPlanned.item(phone)?.when?.starts).toBe("2027-02-01");
  });

  it("changes what isn't in the Budget as always", () => {
    const itemId = newId();
    start("Tighter");
    const place = { itemId, parentId: device.home, position: "a0" };
    device.make(change({ case: "itemCreate", value: { ...place, title: "Milk" } }));

    expect(device.view.asPlanned.item(itemId)?.title).toBe("Milk");
    expect(device.view.draft?.changes).toBe(0);
  });
});

describe("a Debt's statement in a draft", () => {
  let card: string;

  beforeEach(() => {
    card = device.item(DEBT, "Credit card", 250_00);
  });

  const cardItem = () => {
    const item = device.found(card);
    if (!item) throw new Error("There's no card.");
    return item;
  };
  const sets = (balance: number) =>
    changeOwed(cardItem(), device.view.rows.debtStatement.values(), { balance }, today).changes;
  const owed = (view = device.view) => debtOf(view, cardItem(), today).statement?.balance;
  const offered = () => statementToTakeBack(device.view, cardItem(), today);
  const takeBack = (statementId = offered()?.id ?? "") =>
    device.editor.make(change({ case: "debtDeleteStatement", value: { statementId } }));

  it("is taken back when the draft sets it, which leaves the rest of the draft and the plan", () => {
    device.make(...sets(4000_00));
    start("Tighter");
    device.make(...changeAmount(card, 300_00));
    device.make(...sets(3500_00));
    expect(offered()?.balance).toBe(3500_00n);
    takeBack();

    expect(owed()).toBe(4000_00n);
    expect(owed(device.view.asPlanned)).toBe(4000_00n);
    expect(amountOf(card)).toBe(300_00);
    expect(device.view.draft?.changes).toBe(1);
  });

  it("isn't offered to be taken back when it's the plan's, and stays if it's asked for", () => {
    device.make(...sets(4000_00));
    const [planned] = device.view.rows.debtStatement.keys();
    expect(offered()?.id).toBe(planned);
    start("Tighter");
    expect(offered()).toBeNull();
    takeBack(planned);

    expect(owed()).toBe(4000_00n);
    expect(owed(device.view.asPlanned)).toBe(4000_00n);
    expect(device.view.draft?.changes).toBe(0);
  });

  it("comes back with Undo", () => {
    start("Tighter");
    device.make(...changeAmount(card, 300_00));
    device.make(...sets(3500_00));
    takeBack();
    expect(owed()).toBeUndefined();
    device.editor.takeBack();

    expect(owed()).toBe(3500_00n);
    expect(amountOf(card)).toBe(300_00);
    expect(device.view.asPlanned.rows.debtStatement.size).toBe(0);
  });

  it("is the plan's once the draft is, so another draft can't take it back", () => {
    const loan = device.item(DEBT, "Car loan", 380_00);
    start("Tighter");
    device.make(...sets(3500_00));
    makeThePlan(device.household);
    expect(offered()?.balance).toBe(3500_00n);

    start("Tighter still");
    expect(offered()).toBeNull();
    device.make(...sets(3000_00));
    expect(offered()?.balance).toBe(3000_00n);
    const loanItem = device.found(loan);
    expect(loanItem && statementToTakeBack(device.view, loanItem, today)).toBeNull();
  });
});

describe("undoing in a draft", () => {
  it("puts back what the draft had, not the plan", () => {
    start("Tighter");
    device.make(...changeAmount(gym, 20_00));
    moveTo(device.household, device.editor, gym, BUDGET, false);
    expect(said()).toBe("“Gym” is in Budgets");
    messages.take();

    expect(device.found(gym)?.budget?.kind).toBe(SUBSCRIPTION);
    expect(amountOf(gym)).toBe(20_00);
    expect(device.found(gym)?.when?.starts).toBe("2027-01-01");
  });

  describe("beside what someone else changed", () => {
    const { EDIT, REMOVE } = BudgetDraftChangeKind;
    const martaDoes = (
      targetId: string,
      kind: BudgetDraftChangeKind,
      value: { title?: string; amount?: bigint },
    ) => {
      const draftId = device.view.draft?.id ?? "";
      const target = { case: "item" as const, value };
      device.send({
        case: "budgetDraftChange",
        value: { id: newId(), draftId, targetId, change: kind, target },
      });
    };

    it("keeps the name Marta gave an item whose amount is put back", () => {
      start("Tighter");
      device.editor.make(...changeAmount(phone, 60_00));
      martaDoes(phone, EDIT, { title: "Mobile", amount: 60_00n });
      expect(device.found(phone)?.title).toBe("Mobile");
      device.editor.takeBack();

      expect(amountOf(phone)).toBe(85_00);
      expect(device.found(phone)?.title).toBe("Mobile");
      expect(device.view.draft?.changes).toBe(1);
    });

    it("leaves nothing in the draft when it held only what's taken back", () => {
      start("Tighter");
      device.editor.make(...changeAmount(phone, 60_00));
      device.editor.takeBack();

      expect(amountOf(phone)).toBe(85_00);
      expect(device.view.draft).toMatchObject({ changes: 0, dropped: 0 });
      expect(device.view.rows.budgetDraftChange.size).toBe(0);
    });

    it("says why it can't when Marta took the item out", () => {
      start("Tighter");
      device.editor.make(...changeAmount(phone, 60_00));
      martaDoes(phone, REMOVE, {});
      device.editor.takeBack();

      expect(device.view.draft?.marks.get(phone)).toBe("removed");
      expect(said()).toBe("It has changed since, so it can’t be undone");
    });

    it("keeps the name Marta gave an item while something moved", () => {
      start("Tighter");
      const stopMoving = holdMoving();
      martaDoes(phone, EDIT, { title: "Mobile" });
      device.editor.make(...changeAmount(phone, 60_00));
      stopMoving();
      device.editor.takeBack();

      expect(amountOf(phone)).toBe(85_00);
      expect(device.found(phone)?.title).toBe("Mobile");
    });
  });

  describe("something typed with its amount, which is done in two parts", () => {
    const typeWater = () => {
      start("Tighter");
      device.editor.add(device.paper("expenses"));
      device.type("Water 30");
      vi.advanceTimersByTime(2_000);
      device.editor.stop();
      const water = [...device.view.items].find(({ title }) => title === "Water");
      expect(Number(water?.budget?.amount)).toBe(30_00);
      return water?.id ?? "";
    };

    it("takes away all of it, and nothing else in the draft", () => {
      start("Looser");
      const water = typeWater();
      device.make(...changeAmount(phone, 60_00));

      device.editor.takeBack();

      expect(device.found(water)).toBeUndefined();
      expect(amountOf(phone)).toBe(60_00);
      expect(said()).toBeUndefined();
    });

    it("changes nothing, and says so, once someone else changed its amount", () => {
      const water = typeWater();
      device.make(...changeAmount(water, 45_00));

      device.editor.takeBack();

      expect(device.found(water)).toMatchObject({ title: "Water", budget: { amount: 45_00n } });
      expect(said()).toContain("changed since");
    });
  });

  describe("that Marta makes the plan while something moves", () => {
    let stopMoving: () => void;

    beforeEach(() => {
      const item = device.found(phone);
      if (!item) throw new Error("There's no phone.");
      device.make(...changePaidByHand(item, true, today));
      const draft = { id: newId(), name: "Tighter", madeBy: device.marta };
      device.send({ case: "budgetDraft", value: draft });
      goOnWith(device.household, draft.id);
      stopMoving = holdMoving();
      const closedAt = { seconds: BigInt(Date.UTC(2026, 11, 22, 9) / 1000) };
      device.send({ case: "budgetDraft", value: { ...draft, closedAt } });
      expect(device.view.draft).not.toBeNull();
    });
    afterEach(() => stopMoving());

    it("never changes the plan in the draft's place, and says it's gone", () => {
      device.editor.make(...changeAmount(phone, 60_00));

      expect(device.view.draft).toBeNull();
      expect(amountOf(phone)).toBe(85_00);
      expect(said()).toBe("“Tighter” is the plan now");
      expect(device.editor.canTakeBack.get()).toBe(false);
    });

    it("still ticks a bill, which was always in the plan", () => {
      device.editor.tick(phone, "2027-01-01", true);

      expect(device.view.draft).toBeNull();
      expect(device.view.rows.tick.size).toBe(1);
    });
  });
});

describe("taking back what was done", () => {
  it("unticks a bill in the plan while a draft is open", () => {
    const item = device.found(phone);
    if (!item) throw new Error("There's no phone.");
    device.make(...changePaidByHand(item, true, today));
    start("Tighter");
    device.editor.tick(phone, "2027-01-01", true);
    device.editor.takeBack();

    expect(device.view.asPlanned.item(phone)?.when?.starts).toBe("2027-01-01");
    expect(device.view.rows.tick.size).toBe(0);
  });

  it("leaves what was done before a draft opened or closed", () => {
    const erase = change({ case: "delete", value: { id: gym } });
    device.editor.make(...changeAmount(phone, 60_00));
    start("Tighter");
    expect(device.editor.canTakeBack.get()).toBe(false);
    device.editor.takeBack();
    expect(amountOf(phone)).toBe(60_00);
    device.editor.make(erase);
    closeDraft(device.household);
    device.editor.takeBack();

    expect(amountOf(phone)).toBe(60_00);
    expect(listed().drafts[0]?.says).toEqual(["By Alex", "1 change"]);
  });
});

describe("throwing a draft away", () => {
  afterEach(() => question.set(null));

  it("asks first when it changes something, and then it's gone for good", () => {
    start("Cheaper car");
    device.make(...changeAmount(phone, 60_00));
    device.make(change({ case: "delete", value: { id: gym } }));
    throwAway(device.household);

    expect(question.get()).toMatchObject({
      title: "Throw “Cheaper car” away?",
      words: "Its 2 changes can’t be brought back.",
      stay: "Keep it",
      go: { title: "Throw it away" },
    });
    expect(device.view.draft?.changes).toBe(2);

    question.get()?.go.onPress();
    expect(device.view.draft).toBeNull();
    expect(listed().drafts).toEqual([]);
    expect(amountOf(phone)).toBe(85_00);
    expect(messages.shown.get()).toMatchObject({
      words: "The draft is gone. The plan is as it was",
      offers: [],
    });
  });

  it("speaks of one change as one", () => {
    start("Cheaper car");
    device.make(...changeAmount(phone, 60_00));
    throwAway(device.household);

    expect(question.get()?.words).toBe("Its change can’t be brought back.");
  });

  it("doesn't ask when it changes nothing", () => {
    start("Cheaper car");
    throwAway(device.household);

    expect(question.get()).toBeNull();
    expect(device.view.draft).toBeNull();
    expect(listed().drafts).toEqual([]);
  });

  it("leaves another draft that's open by the time it's answered", () => {
    start("Cheaper car");
    device.make(...changeAmount(phone, 60_00));
    throwAway(device.household);
    start("Tighter");
    device.make(...changeAmount(gym, 20_00));
    question.get()?.go.onPress();

    expect(device.view.draft?.changes).toBe(1);
    expect(listed().drafts.map(({ name }) => name)).toEqual(["Cheaper car"]);
  });
});

describe("making a draft the plan", () => {
  it("does nothing while it changes nothing", () => {
    start("Tighter");
    makeThePlan(device.household);

    expect(device.view.draft).not.toBeNull();
  });

  it("keeps the plan before, which can be gone back to", () => {
    start("Tighter");
    device.make(...changeAmount(phone, 60_00));
    makeThePlan(device.household);
    expect(said()).toBe("“Tighter” is the plan now");
    expect(amountOf(phone)).toBe(60_00);

    const madeAt = { seconds: BigInt(Date.UTC(2026, 11, 22, 9) / 1000) };
    const version = { id: newId(), draftName: "Tighter", madeBy: device.alex, madeAt };
    device.send({ case: "budgetVersion", value: version });
    expect(listed().earlier).toEqual([
      { id: version.id, name: "Before “Tighter”", says: ["The plan until today"] },
    ]);

    goBackTo(device.household, version.id);
    expect(device.view.rows.budgetDraft.get(device.view.draft?.id ?? "")?.name).toBe(
      "Back to earlier today",
    );
  });

  it("puts the plan before back with Undo, which the page shows", () => {
    start("Tighter");
    const draftId = device.view.draft?.id ?? "";
    device.make(...changeAmount(phone, 60_00));
    makeThePlan(device.household);
    const madeAt = { seconds: BigInt(Date.UTC(2026, 11, 22, 9) / 1000) };
    const version = { id: newId(), draftId, draftName: "Tighter", madeBy: device.alex, madeAt };
    device.send({ case: "budgetVersion", value: version });
    messages.take();

    expect(said()).toBeUndefined();
    expect(messages.spoken.get()?.words).toBe("The plan is as it was");
  });

  it("says where the plan before is when it can't be put back yet", () => {
    start("Tighter");
    device.make(...changeAmount(phone, 60_00));
    makeThePlan(device.household);
    messages.take();

    expect(said()).toBe("The plan before is in Drafts, once this is saved");
  });
});
