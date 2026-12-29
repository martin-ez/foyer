import { reset } from "cloudflare:test";
import { newId, onToday } from "@foyer/shared";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { DropSpot } from "../../client/src/frame/dropping";
import { clock } from "../../client/src/household/clock";
import { Holding } from "../../client/src/moving/holding";
import { itemCreate } from "./device";
import { closeApps, OpenApp, signIn } from "./open-app";
import { OpenEditor } from "./open-editor";

let phone: OpenApp;
let home: string;

beforeEach(async () => {
  phone = await OpenApp.open(await signIn("member@example.com"));
  home = phone.makeSpace("Home");
});

afterEach(async () => {
  await closeApps();
  await reset();
});

const spot = (kind: DropSpot["kind"], id: string): DropSpot => ({ kind, id, top: 0 });

async function holdingOn(...rows: string[]) {
  const page = await OpenEditor.on(phone, home, rows);
  const holding = new Holding(page.editor, page.household);
  holding.follow();
  const place = (after: string | null, parentId = home) => ({
    paper: page.paper,
    place: { parentId, after, isInside: parentId !== home, y: 0 },
  });
  return { page, holding, ids: page.ids(), place };
}

describe("letting go of a held row", () => {
  it("moves it where it would land, or to the space under it", async () => {
    const plans = phone.makeSpace("Plans", false);
    const { page, holding, ids, place } = await holdingOn("Milk", "Bread", "Eggs");
    holding.lift(page.paper, ids[0] ?? "");
    holding.hover(place(ids[2] ?? null));
    holding.letGo(true);
    expect(page.page).toEqual(["Bread", "Eggs", "Milk"]);
    holding.lift(page.paper, ids[1] ?? "");
    holding.hover({ spaceId: plans });
    holding.letGo(true);
    expect(page.page).toEqual(["Eggs", "Milk"]);
    expect(page.said).toBe("“Bread” is in Plans, which only you see");
    expect(holding.held.get()).toBeNull();
  });

  it("leaves it where it was when it's nowhere it can land", async () => {
    const { page, holding, ids } = await holdingOn("Milk", "Bread");
    holding.lift(page.paper, ids[0] ?? "");
    holding.letGo(true);
    expect(page.page).toEqual(["Milk", "Bread"]);
    expect(holding.chosen.get()).toBeNull();
  });

  it("chooses it when it never moved, and a heading with its lines", async () => {
    const { page, holding, ids } = await holdingOn("Milk", "# Trip", "Tickets", "Bags");
    holding.lift(page.paper, ids[1] ?? "");
    expect(holding.held.get()?.ids).toEqual(ids.slice(1));
    holding.letGo(false);
    expect(holding.chosen.get()?.ids).toEqual(ids.slice(1));
  });
});

describe("rows held over another page beside", () => {
  it("land there, and never inside themselves", async () => {
    const { page, holding, ids } = await holdingOn("[ ] Dinner", "[ ] Shopping", "Milk");
    const [dinner = "", shopping = "", milk = ""] = ids;
    const beside = new OpenEditor(phone, dinner, page);
    holding.lift(page.paper, dinner);
    expect(holding.canLandOn(page.paper)).toBe(true);
    expect(holding.canLandOn(beside.paper)).toBe(false);
    holding.letGo(false);

    holding.lift(page.paper, milk);
    expect(holding.canLandOn(beside.paper)).toBe(true);
    const place = { parentId: dinner, after: null, isInside: false, y: 0 };
    holding.hover({ paper: beside.paper, place });
    holding.letGo(true);
    expect(page.ids()).toEqual([dinner, shopping]);
    expect(beside.page).toEqual(["Milk"]);
    expect(page.said).toBeNull();
    expect(page.spoken).toBe("“Milk” is inside “Dinner”");
  });

  it("can't land on a list of a day, which only takes items on Today", async () => {
    const { page, holding, ids } = await holdingOn("Milk", "[ ] Bread");
    const today = OpenEditor.onDay(phone, "2026-12-22", page);
    holding.lift(page.paper, ids[1] ?? "");
    expect(holding.canLandOn(today.paper)).toBe(false);
    expect(holding.takes(spot("place", "today"))).toBe(true);
    holding.lift(page.paper, ids[0] ?? "");
    expect(holding.takes(spot("place", "today"))).toBe(false);
    holding.stop();
    expect(holding.takes(spot("place", "today"))).toBe(false);
  });
});

describe("rows dropped beside the pages", () => {
  it("go to the end of a level above, to a space or to the Inbox", async () => {
    const plans = phone.makeSpace("Plans");
    const { page, holding, ids } = await holdingOn("[ ] Dinner", "Milk", "Bread", "Eggs");
    const [dinner = "", milk = "", bread = "", eggs = ""] = ids;
    const inbox = page.household.view.get().inbox?.id ?? "";
    const drop = (id: string, kind: DropSpot["kind"], to: string) => {
      holding.lift(page.paper, id);
      expect(holding.takes(spot(kind, to))).toBe(true);
      holding.hover({ spot: spot(kind, to) });
      holding.letGo(true);
      return page.said;
    };
    expect(drop(milk, "level", dinner)).toBe("“Milk” is inside “Dinner”");
    expect(drop(bread, "place", plans)).toBe("“Bread” is in Plans");
    expect(drop(eggs, "place", "inbox")).toContain("“Eggs” is in");
    const view = page.household.view.get();
    const inside = [dinner, plans, inbox].map((id) => view.rowsIn(id).map((row) => row.id));
    expect(inside).toEqual([[milk], [bread], [eggs]]);

    holding.lift(page.paper, dinner);
    expect(holding.takes(spot("level", dinner))).toBe(false);
    expect(holding.takes(spot("place", "calendar"))).toBe(false);
  });

  it("are on today, and what repeats just this once", async () => {
    const [bins, call] = [newId(), newId()];
    const [repeat, repeatFrom] = ["FREQ=WEEKLY;BYDAY=WE", RepeatFrom.SCHEDULE];
    const days = { starts: "2026-12-23", ends: "", timeZone: "" };
    const hours = { starts: "2026-12-24T17:00", ends: "2026-12-24T18:00" };
    phone.make(
      itemCreate(bins, home, { title: "Bins", when: days, repeat, repeatFrom }),
      itemCreate(call, home, { title: "Call", when: { ...hours, timeZone: "Europe/Madrid" } }),
    );
    const { page, holding, ids } = await holdingOn("[ ] Milk");
    const drop = (from: OpenEditor, id: string) => {
      holding.lift(from.paper, id);
      holding.hover({ spot: spot("place", "today") });
      holding.letGo(true);
      return page.said;
    };
    expect(drop(page, ids.at(-1) ?? "")).toBeNull();
    expect(page.spoken).toBe("“Milk” is on Today");
    expect(drop(OpenEditor.onDay(phone, "2026-12-24", page), call)).toBe("“Call” is on Today");
    drop(OpenEditor.onDay(phone, "2026-12-23", page), bins);

    const view = page.household.view.get();
    const { rows } = view;
    expect(rows.item.get(call)?.when?.starts).toBe("2026-12-22T17:00");
    expect(rows.item.get(bins)?.when?.starts).toBe("2026-12-23");
    const listed = onToday(view, clock.get()).map(({ item: { title } }) => title);
    expect(listed.toSorted()).toEqual(["Bins", "Call", "Milk"]);
  });

  it("are on today at the time they show, still in the time zone they're fixed in", async () => {
    const call = newId();
    const timeZone = "America/New_York";
    const when = { starts: "2026-12-24T11:00", ends: "2026-12-24T12:00", timeZone };
    phone.make(itemCreate(call, home, { title: "Call", when }));
    const { page, holding } = await holdingOn("[ ] Milk");

    holding.lift(OpenEditor.onDay(phone, "2026-12-24", page).paper, call);
    holding.hover({ spot: spot("place", "today") });
    holding.letGo(true);

    expect(page.household.view.get().rows.item.get(call)?.when).toMatchObject({
      starts: "2026-12-22T11:00",
      ends: "2026-12-22T12:00",
      timeZone,
    });
  });
});

describe("chosen rows", () => {
  it("are chosen by their dots, on one page at a time", async () => {
    const { page, holding, ids } = await holdingOn("[ ] Dinner", "Milk", "Bread");
    const [dinner = "", milk = "", bread = ""] = ids;
    holding.pick(page.paper, bread);
    holding.pick(page.paper, milk);
    expect(holding.chosen.get()?.ids).toEqual([milk, bread]);
    holding.pick(page.paper, bread);
    expect(holding.chosen.get()?.ids).toEqual([milk]);

    const inside = newId();
    phone.make(itemCreate(inside, dinner, { title: "Soup" }));
    const beside = new OpenEditor(phone, dinner, page);
    holding.pick(beside.paper, inside);
    expect(holding.chosen.get()).toEqual({ paper: beside.paper, ids: [inside] });
  });

  it("are kept in the page's order as others are chosen, until none is", async () => {
    const { page, holding, ids } = await holdingOn("Milk", "Bread", "Eggs");
    const [milk = "", bread = "", eggs = ""] = ids;
    holding.lift(page.paper, eggs);
    holding.letGo(false);
    holding.toggle(milk);
    expect(holding.chosen.get()?.ids).toEqual([milk, eggs]);
    holding.lift(page.paper, eggs);
    expect(holding.held.get()?.ids).toEqual([milk, eggs]);
    holding.letGo(false);
    holding.toggle(milk);
    holding.toggle(eggs);
    expect(holding.chosen.get()).toBeNull();
    holding.toggle(bread);
    expect(holding.chosen.get()).toBeNull();
  });

  it("move together, and say what can't be done", async () => {
    const { page, holding, ids } = await holdingOn("[ ] Shopping", "Milk", "Bread");
    holding.lift(page.paper, ids[1] ?? "");
    holding.letGo(false);
    holding.toggle(ids[2] ?? "");
    expect(holding.can).toEqual({ up: true, down: false, inside: true, out: false, send: true });
    holding.putInside();
    expect(page.page).toEqual(["[ ] Shopping", "  Milk", "  Bread"]);
    expect(holding.can).toEqual({ up: false, down: false, inside: false, out: true, send: true });
    holding.takeOut();
    holding.step("up");
    expect(page.page).toEqual(["Milk", "Bread", "[ ] Shopping"]);
    expect(holding.chosen.get()?.ids).toEqual(ids.slice(1));
  });

  it("aren't chosen any more once they're deleted or sent somewhere", async () => {
    const plans = phone.makeSpace("Plans");
    const { page, holding, ids } = await holdingOn("Milk", "Bread", "Eggs");
    holding.lift(page.paper, ids[0] ?? "");
    holding.letGo(false);
    holding.delete();
    expect(page.page).toEqual(["Bread", "Eggs"]);
    expect(holding.chosen.get()).toBeNull();
    holding.lift(page.paper, ids[1] ?? "");
    holding.letGo(false);
    holding.sending.set(true);
    holding.send(plans);
    expect(page.page).toEqual(["Eggs"]);
    expect(holding.chosen.get()).toBeNull();
    expect(holding.sending.get()).toBe(false);
  });
});
