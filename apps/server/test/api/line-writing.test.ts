import { reset } from "cloudflare:test";
import { Code } from "@connectrpc/connect";
import { newId } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/api/v1/document_pb";
import { LineKind as StoredLineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { itemCreate, jpeg, lineCreate } from "../device";
import { closeApps, OpenApp } from "../open-app";
import { refusalOf } from "../programs";
import {
  connect,
  type Household,
  idsOf,
  make,
  pass,
  startHousehold,
  undoLast,
  wordsIn,
} from "./program-writing";

let household: Household;
let party: string;

beforeEach(async () => {
  household = await startHousehold();
  party = newId();
  await make(household.sams, itemCreate(party, household.home, { title: "Party" }));
});

afterEach(async () => {
  await closeApps();
  vi.useRealTimers();
  await reset();
});

async function idsOfLinesWritten(...texts: string[]): Promise<string[]> {
  const ids = texts.map(() => newId());
  await make(household.sams, ...ids.map((id, index) => lineCreate(id, party, texts[index] ?? "")));
  return ids;
}

describe("writing in a document", () => {
  it("writes a whole Markdown text at once, with its tasks", async () => {
    const { program, alexes } = household;
    const markdown = [
      "## Food",
      "Six of us, **no nuts**.",
      "- Bread",
      "1. Starter",
      "- [ ] Order the goose",
      "- [x] Book the table",
      "",
    ].join("\n");

    const { action, rows, shared, in: document } = await program.lines.add({ in: party, markdown });

    expect(action?.what).toBe("Added 6 lines to Party");
    expect({ document, shared }).toMatchObject({ document: { id: party }, shared: true });
    expect(rows.map(({ row }) => row.value)).toMatchObject([
      { kind: LineKind.HEADING, text: "Food" },
      { kind: LineKind.TEXT, text: "Six of us, **no nuts**." },
      { kind: LineKind.BULLET, text: "Bread" },
      { kind: LineKind.NUMBER, text: "Starter" },
      { title: "Order the goose", task: true },
      { title: "Book the table", task: true, done: { by: "housemate" } },
    ]);
    expect(await wordsIn(alexes, party)).toEqual([
      ...["Food", "Six of us, **no nuts**.", "Bread", "Starter"],
      ...["Order the goose", "Book the table"],
    ]);
  });

  it("shows it whole to someone writing in the same document, whose line stays theirs", async () => {
    const { program, alex } = household;
    const [guests = ""] = await idsOfLinesWritten("Guests");
    const app = await OpenApp.open(alex);
    const writing = app.write(guests);
    writing.type("Guests: Ana", 11);

    await program.lines.add({
      markdown: "Drinks\nMusic",
      beside: { case: "before", value: guests },
    });

    await app.shows(() => expect(app.words(party)).toEqual(["Drinks", "Music", "Guests: Ana"]));
    writing.leave();
    await app.sent();
    expect(await wordsIn(household.sams, party)).toEqual(["Drinks", "Music", "Guests: Ana"]);
  });

  it("goes in the Inbox without a place, and links only to what its member sees", async () => {
    const { program, alexes, sams } = household;
    const secret = newId();
    await make(alexes, itemCreate(secret, alexes.space(SpaceKind.INBOX), { title: "Surprise" }));

    const { shared, rows } = await program.lines.add({ markdown: `See [Party](item:${party})` });
    expect(shared).toBe(false);
    expect(rows[0]?.row.value).toMatchObject({ text: `See [Party](item:${party})` });
    expect(await wordsIn(sams, sams.space(SpaceKind.INBOX))).toEqual([`See [](item:${party})`]);

    const refusal = await refusalOf(program.lines.add({ markdown: `See [it](item:${secret})` }));
    expect(refusal?.code).toBe(Code.InvalidArgument);
    expect(refusal?.message).toContain("nothing you can see has that id");
  });

  it.each([
    ["", "There's nothing to write."],
    ["- ", "There's nothing to write."],
    ["Milk\n".repeat(501), "One call can write 500 lines at most."],
    ["Milk ".repeat(20_001), "One call can write 100,000 characters at most."],
    ["Milk ".repeat(2_001), "A line can't be longer than 10,000 characters."],
  ])("refuses what can't be written: %#", async (markdown, why) => {
    const refusal = await refusalOf(household.program.lines.add({ in: party, markdown }));
    expect(refusal?.code).toBe(Code.InvalidArgument);
    expect(refusal?.message).toContain(why);
  });

  it("writes as much as one call can", async () => {
    const markdown = "- Milk\n".repeat(500);
    const { rows } = await household.program.lines.add({ in: party, markdown });
    expect(rows).toHaveLength(500);
  });
});

describe("changing a line", () => {
  it("changes its words when they're still what was read, or says what they are now", async () => {
    const { program, sams } = household;
    const [guests = ""] = await idsOfLinesWritten(`Guests of the [](item:${party})`);
    const read = `Guests of the [Party](item:${party})`;

    const { lines, action } = await program.lines.set({
      ...{ ids: [guests], text: "Guests: *Ana*, 2 * Bo", was: read },
    });
    const late = await refusalOf(program.lines.set({ ids: [guests], text: "Nobody", was: read }));

    expect(action?.what).toBe("Changed “Guests of the Party”");
    expect(lines[0]?.text).toBe("Guests: *Ana*, 2 \\* Bo");
    expect(late).toEqual({
      code: Code.FailedPrecondition,
      message: "It has changed since you read it. Now it says: Guests: *Ana*, 2 \\* Bo",
    });
    expect(await wordsIn(sams, party)).toEqual(["Guests: *Ana*, 2 \\* Bo"]);
  });

  it("refuses words while anyone is writing there, its own member too, and says who", async () => {
    const { program, alex, sam, home } = household;
    const [guests = "", food = ""] = await idsOfLinesWritten("Guests", "Food");
    const [alexs, samsOwn] = [await OpenApp.open(alex), await OpenApp.open(sam)];
    alexs.write(guests).type("Guests: Ana", 11);
    samsOwn.write(food).type("Food: goose", 11);
    const refused = async (ids: string[]) =>
      (await refusalOf(program.lines.set({ ids, text: "Nobody", was: "Read before" })))?.message;

    await vi.waitFor(async () => {
      expect(await refused([guests])).toContain("member is writing in “Guests");
      expect(await refused([food])).toContain("housemate is writing in “Food");
    });
    expect((await refusalOf(program.lines.delete({ ids: [guests] })))?.message).toContain("member");
    expect((await refusalOf(program.lines.convert({ ids: [food] })))?.message).toContain(
      "housemate",
    );

    await program.lines.move({ ids: [guests], in: home });
    await alexs.shows(() => expect(alexs.words(home)).toContain("Guests: Ana"));
  });

  it("says who is writing in a line or a title, until they stop", async () => {
    const { program, alex, sams, home } = household;
    const [guests = "", food = ""] = await idsOfLinesWritten("Guests", "Food");
    const cake = newId();
    await make(sams, itemCreate(cake, party, { title: "Cake", task: true }));
    const alexs = await OpenApp.open(alex);
    const writers = async () => {
      const { document } = await program.items.get({ id: party });
      return document?.rows.map(({ row }) => [row.value?.id, row.value?.writer]);
    };
    const nobody = [guests, food, cake].map((id) => [id, ""]);
    expect(await writers()).toEqual(nobody);

    alexs.write(guests).type("Guests: Ana", 11);
    await vi.waitFor(async () => {
      expect(await writers()).toEqual([[guests, "member"], ...nobody.slice(1)]);
    });
    alexs.write(cake).type("Cake with", 9);
    await vi.waitFor(async () => {
      expect(await writers()).toEqual([...nobody.slice(0, 2), [cake, "member"]]);
    });
    const { items } = await program.items.move({ ids: [cake], in: home });
    expect(items[0]?.writer).toBe("member");

    pass(2 * 60_000);
    expect((await program.items.get({ id: cake })).document?.item?.writer).toBe("");
  });

  it("changes what kind several are", async () => {
    const { program } = household;
    const ids = await idsOfLinesWritten("Bread", "Butter");
    const changed = await program.lines.set({ ids, kind: LineKind.BULLET });
    expect(changed.action?.what).toBe("Changed 2 lines in Party");
    expect(changed.lines.map(({ kind }) => kind)).toEqual([LineKind.BULLET, LineKind.BULLET]);
    expect((await program.lines.set({ ids, kind: LineKind.BULLET })).action).toBeUndefined();
  });

  it("refuses what makes no sense, pictures, and links it would lose", async () => {
    const { program, alexes, sams } = household;
    const [guests = "", food = ""] = await idsOfLinesWritten("Guests", "Food");
    const [secret, link, picture] = [newId(), newId(), newId()];
    await make(
      alexes,
      itemCreate(secret, alexes.space(SpaceKind.INBOX), { title: "Surprise" }),
      lineCreate(link, party, `The [](item:${secret})`),
    );
    const files = { pictureId: newId(), width: 800, height: 600 };
    await make(
      sams,
      lineCreate(picture, party, "Us", { kind: StoredLineKind.PICTURE, picture: files }),
    );
    const refused = async (asked: Parameters<typeof program.lines.set>[0]) =>
      (await refusalOf(program.lines.set(asked)))?.message;
    const ids = [guests];

    expect(await refused({ ids })).toBe("Say what to change.");
    expect(await refused({ ids, text: "A" })).toBe("Say the words it had when you read it too.");
    expect(await refused({ ids, text: " ", was: "Guests" })).toContain("delete it");
    expect(await refused({ ids, text: "A\nB", was: "Guests" })).toContain("several lines");
    expect(await refused({ ids: [guests, food], text: "A", was: "Guests" })).toContain("Only one");
    expect(await refused({ ids: [party], kind: LineKind.TEXT })).toContain("the id of an item");
    expect(await refused({ ids: [picture], kind: LineKind.TEXT })).toContain("is a picture");
    expect(await refused({ ids, kind: LineKind.PICTURE })).toBe("A line can't become that.");
    expect(
      await refused({ ids: [link], text: "The scarf", was: "The Something private" }),
    ).toContain("something you can't see");
  });
});

describe("converting, moving and deleting lines", () => {
  it("turns lines into tasks, or into a page with the rest inside", async () => {
    const { program, sams } = household;
    const [bread = "", butter = "", leak = ""] = await idsOfLinesWritten(
      "Bread",
      "Butter",
      "The leak is back. The plumber comes on Monday.",
    );

    const tasks = await program.lines.convert({ ids: [bread, butter], task: true });
    expect(tasks.action?.what).toBe("Made 2 lines in Party tasks");
    expect(tasks.items.map(({ id, task }) => [id, task])).toEqual([
      [bread, true],
      [butter, true],
    ]);

    const page = await program.lines.convert({ ids: [leak] });
    expect(page.items).toMatchObject([{ id: leak, title: "The leak is back.", task: false }]);
    expect(await wordsIn(sams, leak)).toEqual(["The plumber comes on Monday."]);
  });

  it("moves lines in the order asked, and a heading with what's under it", async () => {
    const { program, sams, presents } = household;
    const { rows } = await program.lines.add({
      in: party,
      markdown: "Guests\n# Food\nBread\n- [ ] Butter\n# Music\nA song",
    });
    const [guests = "", food = "", bread = "", , , song = ""] = idsOf(rows);

    await program.lines.move({ ids: [song, bread], beside: { case: "after", value: guests } });
    expect(await wordsIn(sams, party)).toEqual([
      ...["Guests", "A song", "Bread", "Food", "Butter", "Music"],
    ]);

    const moved = await program.lines.move({ ids: [food], in: presents });
    expect(moved.action?.what).toBe("Moved 2 lines to Presents");
    expect(moved).toMatchObject({ shared: false, in: { title: "Presents" } });
    expect(moved.rows).toHaveLength(2);
    expect(await wordsIn(sams, presents)).toEqual(["Food", "Butter"]);

    const beside = { case: "after", value: song } as const;
    expect((await refusalOf(program.lines.move({ ids: [song], beside })))?.message).toBe(
      "“A song” can't go beside itself.",
    );
  });

  it("deletes lines, all or none", async () => {
    const { program, sams } = household;
    const ids = await idsOfLinesWritten("Bread", "Butter");
    const refusal = await refusalOf(program.lines.delete({ ids: [...ids, newId()] }));
    expect(refusal?.code).toBe(Code.NotFound);
    expect(await wordsIn(sams, party)).toEqual(["Bread", "Butter"]);

    expect((await program.lines.delete({ ids })).action?.what).toBe("Deleted 2 lines from Party");
    expect(await wordsIn(sams, party)).toEqual([]);
  });
});

describe("a picture", () => {
  const small = { picture: jpeg(1200, 800, 5000), thumbnail: jpeg(300, 200) };

  async function uploaded(): Promise<string> {
    const pictureId = newId();
    await household.program.lines.uploadPicture({ pictureId, ...small });
    return pictureId;
  }

  it("goes in a document with its caption, for everyone who sees it", async () => {
    const { program, alexes } = household;
    const [guests = ""] = await idsOfLinesWritten("Guests");
    const pictureId = await uploaded();

    const added = await program.lines.addPicture({
      ...{ pictureId, caption: "The **leak**", beside: { case: "before", value: guests } },
    });

    expect(added.action?.what).toBe("Added a picture to Party");
    expect(added).toMatchObject({ in: { id: party }, shared: true });
    expect(added.line).toMatchObject({
      ...{ kind: LineKind.PICTURE, text: "The **leak**" },
      picture: { width: 1200, height: 800 },
    });
    const { jpeg: kept } = await program.lines.getPicture({ lineId: added.line?.id ?? "" });
    expect(kept).toEqual(small.picture);
    expect(await wordsIn(alexes, party)).toEqual(["The **leak**", "Guests"]);
    expect(await undoLast(program)).toBeNull();
    expect(await wordsIn(alexes, party)).toEqual(["Guests"]);
  });

  it("gets another caption, or none", async () => {
    const { program } = household;
    const { line } = await program.lines.addPicture({ in: party, pictureId: await uploaded() });
    const ids = [line?.id ?? ""];
    expect(line?.text).toBe("");

    const set = await program.lines.set({ ids, text: "The leak", was: "" });
    expect(set.lines[0]).toMatchObject({ text: "The leak", kind: LineKind.PICTURE });
    expect((await refusalOf(program.lines.set({ ids, text: "A leak", was: "" })))?.message).toBe(
      "It has changed since you read it. Now it says: The leak",
    );
    expect((await program.lines.set({ ids, text: "", was: "The leak" })).lines[0]?.text).toBe("");
    expect((await refusalOf(program.lines.set({ ids, kind: LineKind.BULLET })))?.code).toBe(
      Code.FailedPrecondition,
    );
  });

  it("is refused past the limits, or when someone else uploaded it", async () => {
    const { program, alex } = household;
    const wide = { pictureId: newId(), ...small, picture: jpeg(2000, 1000) };
    expect(await refusalOf(program.lines.uploadPicture(wide))).toEqual({
      code: Code.InvalidArgument,
      message: "A picture can't be more than 1920 pixels on its longest side.",
    });
    const alexs = (await connect(alex)).lines;
    const pictureId = await uploaded();
    for (const add of [
      () => alexs.addPicture({ in: party, pictureId }),
      () => program.lines.addPicture({ in: party, pictureId: newId() }),
    ]) {
      expect((await refusalOf(add()))?.code).toBe(Code.NotFound);
    }
    expect((await refusalOf(program.lines.addPicture({ in: "Budget", pictureId })))?.code).toBe(
      Code.FailedPrecondition,
    );
  });
});
