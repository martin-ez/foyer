import { reset } from "cloudflare:test";
import { Code } from "@connectrpc/connect";
import { newId } from "@foyer/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeGoogle } from "../../src/fake-google";
import { backendUrl } from "../backend";
import { change, itemCreate, makeSpace } from "../device";
import { Account, work } from "../google";
import { refusalOf } from "../programs";
import { type Household, make, pass, startHousehold, undoLast } from "./program-writing";

let household: Household;

beforeEach(async () => {
  fakeGoogle.reset();
  household = await startHousehold();
});

afterEach(async () => {
  await work();
  vi.useRealTimers();
  await reset();
});

const names = async () =>
  (await household.program.spaces.list({})).spaces.map(({ title }) => title);

const undoes = async () => {
  expect(await undoLast(household.program)).toBeNull();
};

describe("making a space", () => {
  it("makes it private, with a colour none of the others has", async () => {
    const { program, alexes } = household;
    const { action, space } = await program.spaces.add({ name: "Garden", icon: "leaf" });

    expect(action?.what).toBe("Made the space “Garden”");
    expect(space).toMatchObject({ title: "Garden", icon: "leaf", shared: false });
    const { spaces } = await program.spaces.list({});
    const others = spaces.filter(({ id }) => id !== space?.id);
    expect(others.map((each) => each.space?.colour)).not.toContain(space?.space?.colour);
    await alexes.sync();
    expect(alexes.has(space?.id ?? "")).toBe(false);
  });

  it("numbers a name another space has, and refuses what a space can't have", async () => {
    const { spaces } = household.program;
    expect((await spaces.add({ name: "Home", colour: "moss" })).space).toMatchObject({
      title: "Home 2",
      space: { colour: "moss" },
    });
    for (const asked of [{ name: " " }, { name: "Den", colour: "red" }, { name: "A\nB" }]) {
      expect((await refusalOf(spaces.add(asked)))?.code).toBe(Code.InvalidArgument);
    }
    expect((await refusalOf(spaces.add({ name: "Den", icon: "No such icon" })))?.code).toBe(
      Code.InvalidArgument,
    );
    expect(await names()).not.toContain("Den");
  });

  it("can't be undone, and says to archive it", async () => {
    await household.program.spaces.add({ name: "Garden" });
    expect(await undoLast(household.program)).toBe(
      "A space is never deleted, so it stays. Archive it to put it away.",
    );
    expect(await names()).toContain("Garden");
  });
});

describe("changing a space", () => {
  it("changes only what's asked, and undoes it", async () => {
    const { program, home } = household;
    const before = (await program.spaces.get({ space: home })).document?.item;

    const { action, space } = await program.spaces.set({
      ...{ space: "home", name: "Our home", colour: "plum", icon: "star", showDone: true },
    });

    expect(action?.what).toBe("Changed the space “Home”");
    expect(space).toMatchObject({
      ...{ id: home, title: "Our home", icon: "star", shared: true },
      space: { colour: "plum", hidesDone: false },
    });
    await undoes();
    expect((await program.spaces.get({ space: home })).document?.item).toEqual(before);
    expect((await program.spaces.set({ space: home, name: "Home" })).action).toBeUndefined();
  });

  it("changes nothing of the Inbox or of the Budget, which is always ochre", async () => {
    const { spaces } = household.program;
    const { action, space } = await spaces.set({ space: "Budget", colour: "ochre" });
    expect(action).toBeUndefined();
    expect(space?.space?.colour).toBe("ochre");
    for (const asked of [
      { space: "Budget", colour: "teal" },
      { space: "Budget", name: "Money" },
      { space: "Inbox", name: "In" },
      { space: "Inbox", colour: "teal" },
    ]) {
      expect((await refusalOf(spaces.set(asked)))?.code).toBe(Code.FailedPrecondition);
    }
    expect((await refusalOf(spaces.set({ space: "Home" })))?.code).toBe(Code.InvalidArgument);
    const clash = await refusalOf(spaces.set({ space: "Home", name: "presents" }));
    expect(clash?.message).toBe("Another space you see is called “Presents”.");
  });

  it("stays when someone changed it since", async () => {
    const { program, alexes, home } = household;
    await program.spaces.set({ space: "Home", colour: "plum" });
    pass(1000);
    await make(alexes, change("spaceSetColour", { spaceId: home, colour: "moss" }));
    expect(await undoLast(program)).toBe("It has changed since, so it stays.");
  });
});

describe("ordering the spaces", () => {
  it("moves one for the member alone, and undoes it", async () => {
    const { program, alexes, sams } = household;
    await makeSpace(sams, "Garden");
    expect(await names()).toEqual(["Inbox", "Home", "Presents", "Garden", "Budget"]);

    const { action, spaces } = await program.spaces.move({
      space: "Garden",
      beside: { case: "before", value: "Presents" },
    });

    expect(action?.what).toBe("Moved the space “Garden” before “Presents”");
    expect(spaces.map(({ title }) => title)).toEqual(["Home", "Garden", "Presents"]);
    await alexes.sync();
    expect(alexes.spacePositions.size).toBe(0);
    await undoes();
    expect(await names()).toEqual(["Inbox", "Home", "Presents", "Garden", "Budget"]);

    pass(1000);
    await program.spaces.move({ space: "Home", beside: { case: "after", value: "Garden" } });
    expect(await names()).toEqual(["Inbox", "Presents", "Garden", "Home", "Budget"]);
    const stays = { space: "Home", beside: { case: "after", value: "Garden" } } as const;
    expect((await program.spaces.move(stays)).action).toBeUndefined();
  });

  it("refuses a place beside itself, or beside the Inbox", async () => {
    const { spaces } = household.program;
    const beside = (value: string) => ({ beside: { case: "after", value } as const });
    expect((await refusalOf(spaces.move({ space: "Home", ...beside("Home") })))?.code).toBe(
      Code.InvalidArgument,
    );
    expect((await refusalOf(spaces.move({ space: "Home", ...beside("Inbox") })))?.code).toBe(
      Code.FailedPrecondition,
    );
    expect((await refusalOf(spaces.move({ space: "Home" })))?.code).toBe(Code.InvalidArgument);
  });
});

describe("asking to share a space", () => {
  it("answers with where its owner is asked, and shares nothing", async () => {
    const { program, alexes, presents } = household;
    const { address, space } = await program.spaces.requestShare({ space: "Presents" });

    expect(address).toBe(`${new URL(backendUrl).origin}/${presents}?share`);
    expect(space).toMatchObject({ id: presents, shared: false });
    await alexes.sync();
    expect(alexes.has(presents)).toBe(false);
    expect((await program.history.list({})).actions).toEqual([]);
  });

  it("is refused for one that's shared, archived or not to be shared", async () => {
    const { spaces } = household.program;
    expect((await refusalOf(spaces.requestShare({ space: "Home" })))?.message).toBe(
      "Everyone sees “Home” already.",
    );
    expect((await refusalOf(spaces.requestShare({ space: "Inbox" })))?.message).toBe(
      "The Inbox is always there, in a place of its own, and seen by only you.",
    );
    await spaces.archive({ space: "Presents" });
    expect((await refusalOf(spaces.requestShare({ space: "Presents" })))?.message).toBe(
      "“Presents” is archived. Restore it first.",
    );
    expect((await refusalOf(spaces.requestShare({ space: "Garden" })))?.code).toBe(Code.NotFound);
  });
});

describe("archiving a space", () => {
  it("puts it away and back, and undoes either", async () => {
    const { program } = household;
    const archived = await program.spaces.archive({ space: "Home" });
    expect(archived.action?.what).toBe("Archived the space “Home”");
    expect(archived.space?.archived).toBe(true);
    expect(archived.leftGoogle).toBe(false);
    expect(await names()).not.toContain("Home");
    await undoes();
    expect(await names()).toContain("Home");

    pass(1000);
    await program.spaces.archive({ space: "Home" });
    pass(1000);
    expect((await program.spaces.restore({ space: "Home" })).action?.what).toBe(
      "Restored the space “Home”",
    );
    expect(await names()).toContain("Home");
    expect((await program.spaces.restore({ space: "Home" })).action).toBeUndefined();
    expect((await refusalOf(program.spaces.archive({ space: "Budget" })))?.code).toBe(
      Code.FailedPrecondition,
    );
  });

  it("says when what was coming up left Google Calendar", async () => {
    const { program, sams, home, presents } = household;
    const dated = (starts: string, parentId: string) =>
      itemCreate(newId(), parentId, { title: "Dinner", when: { starts, timeZone: "" } });
    await make(sams, dated("2054-12-24T20:00", home), dated("2054-12-21T20:00", presents));
    expect((await program.spaces.archive({ space: "Home" })).leftGoogle).toBe(false);
    await program.spaces.restore({ space: "Home" });

    await new Account(sams).connect();
    expect((await program.spaces.archive({ space: "Home" })).leftGoogle).toBe(true);
    expect((await program.spaces.archive({ space: "Presents" })).leftGoogle).toBe(false);
  });
});
