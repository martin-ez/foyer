import { reset } from "cloudflare:test";
import {
  changeDue,
  changePaidByHand,
  changeTick,
  datesBetween,
  holdsOn,
  newBudgetItem,
  newId,
  onToday,
} from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { messages } from "../../client/src/frame/messages";
import { lastOf } from "../../client/src/frame/trail";
import { showCalendarAt } from "../../client/src/household/calendar-at";
import { clock } from "../../client/src/household/clock";
import { type HeldDate, moveOnCalendar } from "../../client/src/household/moving";
import { itemCreate } from "./device";
import { closeApps, OpenApp, signIn } from "./open-app";
import { OpenEditor } from "./open-editor";

const today = "2026-12-22";
const timeZone = "Europe/Madrid";
const at = (day: string, from: string, until: string) => ({
  starts: `${day}T${from}`,
  ends: `${day}T${until}`,
  timeZone,
});

let phone: OpenApp;
let home: string;

beforeEach(async () => {
  phone = await OpenApp.open(await signIn("member@example.com"));
  home = phone.makeSpace("Home");
});

afterEach(async () => {
  messages.drop();
  await phone.sent();
  expect(phone.refused).toEqual([]);
  await closeApps();
  await reset();
});

const titlesOn = ({ household }: OpenEditor, day: string) => {
  const holds = holdsOn(datesBetween(household.view.get(), clock.get(), day, day), day);
  const titles = (dates: typeof holds.hours) => dates.map(({ item }) => item.title);
  return { hours: titles(holds.hours), names: titles(holds.names), tasks: titles(holds.tasks) };
};
const rowsIn = (page: OpenEditor, id: string) =>
  page.household.view
    .get()
    .rowsIn(id)
    .map((row) => (row.is === "item" ? row.item.title : row.line.text));
const inboxOf = (page: OpenEditor) => page.household.view.get().inbox?.id ?? "";

describe("adding on a day", () => {
  it("makes a task for that day in the Inbox, and another on Return", async () => {
    const page = OpenEditor.onDay(phone, "2026-12-24");
    page.add();
    page.type("Buy bread");
    page.press("Enter");
    page.type("Wrap the presents");
    page.editor.stop();

    expect(titlesOn(page, "2026-12-24").tasks).toEqual(["Buy bread", "Wrap the presents"]);
    expect(rowsIn(page, inboxOf(page))).toEqual(["Buy bread", "Wrap the presents"]);
  });

  it("starts from the calendar too, on the day it's at", () => {
    const page = OpenEditor.onDay(phone, today);
    const addFrom = (day: string) => {
      showCalendarAt(day, today);
      page.editor.addTo("calendar");
      return lastOf(page.places.place.get().trail).id;
    };
    expect(addFrom(today)).toBe(today);
    expect(addFrom("2027-02-01")).toBe("2027-02-01");

    const opened = OpenEditor.onDay(phone, "2027-02-01", page);
    opened.type("Book the boiler service");
    opened.editor.stop();

    expect(titlesOn(opened, "2027-02-01").tasks).toEqual(["Book the boiler service"]);
  });

  it("leaves nothing behind when nothing is typed", () => {
    const page = OpenEditor.onDay(phone, today);
    page.add();
    page.editor.stop();

    expect(titlesOn(page, today).tasks).toEqual([]);
  });

  it("doesn't move it on the page it lives on, or take a picture", () => {
    const page = OpenEditor.onDay(phone, today);
    for (const title of ["Buy bread", "Call the vet"]) {
      page.add();
      page.type(title);
    }
    expect(page.editor.spot()).toBeNull();
    page.editor.step("up");
    page.editor.stop();

    expect(rowsIn(page, inboxOf(page))).toEqual(["Buy bread", "Call the vet"]);
  });

  it("keeps the task on Today while someone picks its date and space, and then says where it went", () => {
    const page = OpenEditor.onDay(phone, today);
    page.add();
    page.type("Call the vet");
    page.editor.moveTo(home);
    expect(page.said).toBe("“Call the vet” is in Home, which everyone sees");
    page.editor.setWhen({ starts: "2026-12-23", ends: "", timeZone: "" });
    expect(page.writing).toBe("Call the vet|");

    page.editor.stop();

    expect(page.said).toBe("“Call the vet” is tomorrow");
    expect(rowsIn(page, home)).toEqual(["Call the vet"]);
    page.takeOffer();
    const { view } = page.household;
    expect(onToday(view.get(), clock.get()).map(({ item }) => item.title)).toEqual([
      "Call the vet",
    ]);
  });
});

describe("starting something at an hour", () => {
  it("names it there, without a line on any page", () => {
    const page = OpenEditor.onDay(phone, "2026-12-23");
    page.startAt(15 * 60 + 30, 60);
    page.type("Sofa delivery");
    page.press("Enter");

    expect(page.writing).toBeNull();
    expect(titlesOn(page, "2026-12-23")).toEqual({
      hours: ["Sofa delivery"],
      names: [],
      tasks: [],
    });
    expect(rowsIn(page, inboxOf(page))).toEqual([]);
  });

  it("gives it a line on its page once it's a task", () => {
    const page = OpenEditor.onDay(phone, "2026-12-23");
    page.startAt(600, 60);
    page.type("Ring the bank");

    page.editor.makeTask(true);

    expect(rowsIn(page, inboxOf(page))).toEqual(["Ring the bank"]);
    expect(titlesOn(page, "2026-12-23").hours).toEqual(["Ring the bank"]);
  });
});

const outOfSight = { isInSight: () => false };

describe("moving something on the calendar", () => {
  const dated = (title: string, day: string, repeat = ""): HeldDate => {
    const when = at(day, "17:00", "18:00");
    const repeatFrom = repeat ? RepeatFrom.SCHEDULE : RepeatFrom.UNSPECIFIED;
    const id = newId();
    phone.make(itemCreate(id, home, { title, when, repeat, repeatFrom, position: "" }));
    return { id, occurrence: repeat && day, when };
  };

  it("says where it went when that's out of sight, and puts it back", () => {
    const page = OpenEditor.onDay(phone, today);
    const sofa = dated("Sofa delivery", today);
    const later = at("2026-12-23", "15:30", "16:30");
    moveOnCalendar(page.household, page.editor, sofa, later, outOfSight);
    expect(page.said).toBe("“Sofa delivery” is tomorrow, 15:30");
    expect(titlesOn(page, "2026-12-23").hours).toEqual(["Sofa delivery"]);

    page.takeOffer();

    expect(titlesOn(page, "2026-12-23").hours).toEqual([]);
    expect(titlesOn(page, today).hours).toEqual(["Sofa delivery"]);
  });

  it("only tells screen readers when it ends if that's in sight, and nothing if it's the same", () => {
    const page = OpenEditor.onDay(phone, today);
    const sofa = dated("Sofa delivery", today);
    const inSight = { isInSight: () => true, ends: true };
    moveOnCalendar(page.household, page.editor, sofa, sofa.when, inSight);
    expect(page.spoken).toBeNull();

    moveOnCalendar(page.household, page.editor, sofa, at(today, "17:00", "18:30"), inSight);

    expect(page.spoken).toBe("“Sofa delivery” ends at 18:30");
    expect(page.said).toBeNull();
  });

  it("moves one date of what repeats, and offers to move them all even in sight", () => {
    const page = OpenEditor.onDay(phone, today);
    const swimming = dated("Swimming", today, "FREQ=WEEKLY;BYDAY=TU");
    const later = at("2026-12-23", "10:00", "11:00");
    const isInSight = () => true;
    moveOnCalendar(page.household, page.editor, swimming, later, { isInSight });
    expect(page.said).toBe("“Swimming” is tomorrow, 10:00, just this once");
    expect(titlesOn(page, "2026-12-29").hours).toEqual(["Swimming"]);

    page.takeOffer();

    expect(page.said).toBe("“Swimming” is now every Wednesday, 10:00");
    expect(titlesOn(page, "2026-12-29").hours).toEqual([]);
    expect(titlesOn(page, "2026-12-30").hours).toEqual(["Swimming"]);

    page.takeOffer();

    expect(titlesOn(page, today).hours).toEqual(["Swimming"]);
    expect(titlesOn(page, "2026-12-29").hours).toEqual(["Swimming"]);
    expect(titlesOn(page, "2026-12-30").hours).toEqual([]);
  });

  it("is taken back before what was done earlier", () => {
    const page = OpenEditor.onDay(phone, today);
    page.add();
    page.type("Buy bread");
    page.editor.stop();
    const sofa = dated("Sofa delivery", today);
    const later = at("2026-12-23", "15:30", "16:30");
    moveOnCalendar(page.household, page.editor, sofa, later, outOfSight);

    page.editor.takeBack();

    expect(titlesOn(page, today)).toEqual({
      hours: ["Sofa delivery"],
      names: [],
      tasks: ["Buy bread"],
    });
    page.editor.takeBack();
    expect(titlesOn(page, today).tasks).toEqual([]);
  });

  it("goes to another space without a line on its page, and back", async () => {
    const plans = phone.makeSpace("Plans");
    const sofa = dated("Sofa delivery", today);
    await phone.sent();
    const page = new OpenEditor(phone, sofa.id);
    page.editor.goTo({ paper: page.paper, id: sofa.id, parentId: home, isTitle: true }, 0);
    page.editor.moveTo(plans);

    const spaceOf = () => page.household.view.get().item(sofa.id)?.spaceId;
    expect(page.said).toBeNull();
    expect(page.spoken).toBe("“Sofa delivery” is in Plans");
    expect([spaceOf(), rowsIn(page, plans)]).toEqual([plans, []]);
    page.editor.takeBack();
    expect([spaceOf(), rowsIn(page, home)]).toEqual([home, []]);
  });
});

describe("moving a bill on the calendar", () => {
  const inSight = { isInSight: () => true };
  const on = (day: string) => ({ starts: day, ends: "", timeZone: "" });
  const heldOn = (id: string, day: string): HeldDate => ({ id, occurrence: day, when: on(day) });
  const rentDue = (page: OpenEditor, due: string) => {
    const { household } = page;
    const budgetId = household.view.get().budget?.id ?? "";
    const section = { budgetId, kind: BudgetKind.EXPENSE, rows: [] };
    const { id, changes } = newBudgetItem(section, null, today, "Rent");
    household.make(...changes);
    const item = () => {
      const found = household.view.get().item(id);
      if (!found) throw new Error("There's no Rent.");
      return found;
    };
    household.make(...changePaidByHand(item(), true, today));
    household.make(...changeDue(item(), due, today));
    return id;
  };

  it("says when it's due from then on even in sight, and puts it back", () => {
    const page = OpenEditor.onDay(phone, today);
    const rent = rentDue(page, "2027-01-01");

    moveOnCalendar(
      page.household,
      page.editor,
      heldOn(rent, "2027-01-01"),
      on("2027-01-31"),
      inSight,
    );

    expect(page.said).toBe("“Rent” is due Sun 31 Jan, then every month");
    expect(titlesOn(page, "2027-01-01").tasks).toEqual([]);
    expect(titlesOn(page, "2027-01-31").tasks).toEqual(["Rent"]);
    expect(titlesOn(page, "2027-02-28").tasks).toEqual(["Rent"]);

    page.takeOffer();

    expect(titlesOn(page, "2027-01-01").tasks).toEqual(["Rent"]);
    expect(titlesOn(page, "2027-02-01").tasks).toEqual(["Rent"]);
    expect(titlesOn(page, "2027-01-31").tasks).toEqual([]);
  });

  it("moves the ones to pay before a later one too, and says when the next is due", () => {
    const page = OpenEditor.onDay(phone, today);
    const rent = rentDue(page, "2026-12-22");

    moveOnCalendar(
      page.household,
      page.editor,
      heldOn(rent, "2027-01-22"),
      on("2027-01-23"),
      inSight,
    );

    expect(page.said).toBe("“Rent” is due tomorrow, then every month");
    expect(titlesOn(page, "2026-12-23").tasks).toEqual(["Rent"]);
    expect(titlesOn(page, "2027-01-23").tasks).toEqual(["Rent"]);
  });

  it("leaves one that was paid, and says nothing", () => {
    const page = OpenEditor.onDay(phone, today);
    const rent = rentDue(page, today);
    page.household.make(changeTick(rent, today, true, today));

    moveOnCalendar(page.household, page.editor, heldOn(rent, today), on("2026-12-24"), inSight);

    expect(page.said).toBeNull();
    expect(titlesOn(page, today).tasks).toEqual(["Rent"]);
    expect(titlesOn(page, "2027-01-22").tasks).toEqual(["Rent"]);
  });
});
