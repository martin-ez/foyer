import { reset } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Holding } from "../../../client/src/documents/moving/holding";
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

describe("chosen rows", () => {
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
