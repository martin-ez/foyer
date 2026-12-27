import { reset, runInDurableObject } from "cloudflare:test";
import { createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { newId } from "@foyer/shared";
import { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { SearchService, SearchSource } from "@foyer/shared/gen/foyer/search/v1/search_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeGoogle } from "../src/fake-google";
import { asksForWords, FakeModels, fakeModels } from "../src/fake-models";
import { indexing } from "../src/search/background";
import { meaningModel, pickingModel } from "../src/search/models";
import { mostReadInADay } from "../src/search/reading";
import { backendUrl, requestBackend } from "./backend";
import { emptyBucket, loadCopy, manifestOf } from "./copies";
import {
  type ChangeInit,
  change,
  type Device,
  itemCreate,
  join,
  jpeg,
  lineCreate,
  makeSpace,
  theStore,
} from "./device";
import { Account, passTime, work } from "./google";
import { closeApps, OpenApp, signIn } from "./open-app";
import { lastStorageChangeWithInk, startAgainFrom } from "./stored-ink";

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

const aheadOfRealAlarms = Date.UTC(2054, 11, 22, 9);

const aDayOfPicturesOnABusyMachine = 20_000;

const refusal = new Error(
  "4006: you have used up your daily free allocation of 10,000 neurons, please upgrade to Cloudflare's Workers Paid plan",
);

let alex: Device;
let sam: Device;
let home: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: aheadOfRealAlarms });
  fakeGoogle.reset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  alex = await join("Alex");
  sam = await join("Sam");
  home = await makeSpace(alex, "Home");
  await settle();
});

afterEach(async () => {
  await closeApps();
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
  await emptyBucket();
});

async function settle(): Promise<void> {
  passTime(indexing.settlesIn);
  await work();
}

const search = (device: Device, typed: string, { limit = 0, withWords = false } = {}) =>
  theStore().search(device.memberId, { typed, limit, withWords });

const idsFound = async (device: Device, typed: string, options = {}) =>
  (await search(device, typed, options)).map(({ itemId }) => itemId);

async function make(device: Device, ...changes: ChangeInit[]): Promise<void> {
  expect(await device.make(...changes)).toEqual(changes.map(() => null));
}

async function write(
  device: Device,
  parentId: string,
  title: string,
  ...lines: string[]
): Promise<string> {
  const id = newId();
  const adding = lines.map((text) => lineCreate(newId(), id, text));
  await make(device, itemCreate(id, parentId, { title }), ...adding);
  return id;
}

const thumbnail = jpeg(512, 384);

async function addPicture(
  device: Device,
  parentId: string,
  shows: string,
  { says = "", caption = "", pictureId = newId() } = {},
): Promise<string> {
  const lineId = newId();
  const files = { picture: jpeg(1600, 1200, 400), thumbnail: thumbnail.slice() };
  for (const [index, file] of Object.values(files).entries()) {
    file.set(new TextEncoder().encode(`${pictureId}`), 20);
    fakeModels.show(file, index === 0 ? `It shows ${shows}.` : shows);
  }
  if (says) fakeModels.write(files.picture, says);
  const picture = { pictureId, width: 1600, height: 1200 };
  await make(device, lineCreate(lineId, parentId, caption, { kind: LineKind.PICTURE, picture }));
  await theStore().keepPicture(device.memberId, { pictureId, ...files });
  return lineId;
}

type Asked = { input?: string[]; messages?: { content: string | { text?: string }[] }[] };

function watchModels() {
  const run = vi.spyOn(fakeModels, "run").mockClear();
  const inputs = (model: string) =>
    run.mock.calls.filter(([name]) => name === model).map(([, input]) => input as Asked);
  const aboutPictures = () =>
    [meaningModel, pickingModel]
      .flatMap(inputs)
      .map(({ messages }) => messages?.[0]?.content)
      .filter((content) => Array.isArray(content));
  return {
    get calls() {
      return run.mock.calls.length;
    },
    get texts() {
      return inputs(meaningModel).flatMap(({ input }) => input ?? []);
    },
    get pictures() {
      return aboutPictures().filter((content) => !asksForWords(content)).length;
    },
    get read() {
      return aboutPictures().filter(asksForWords).length;
    },
    get picking() {
      return inputs(pickingModel)
        .map(({ messages }) => messages?.[0]?.content)
        .filter((content) => typeof content === "string");
    },
  };
}

function answering(model: string, answer: (input: Asked) => Promise<unknown>) {
  const usual = fakeModels.run.bind(fakeModels);
  return vi
    .spyOn(fakeModels, "run")
    .mockImplementation((name, input) =>
      name === model ? answer(input as Asked) : usual(name, input),
    );
}

const picking = (said: string) => async () => ({ choices: [{ message: { content: said } }] });

const countRows = (query: string, ...values: string[]) =>
  runInDurableObject(theStore(), (_, { storage }) =>
    Number(storage.sql.exec<{ n: number }>(`SELECT count(*) AS n ${query}`, ...values).one().n),
  );

describe("a search", () => {
  it("finds things by what they mean, in either language and whatever the accents", async () => {
    const cat = await write(alex, home, "Feed the kitten");
    await write(alex, home, "Pay the plumber");
    await settle();

    expect(await search(sam, "gato")).toEqual([
      { itemId: cat, lineId: "", source: SearchSource.WORDS, picked: true },
    ]);
    expect(await idsFound(sam, "  GÁTO ")).toEqual([cat]);
  });

  it("says which line matches best", async () => {
    const winter = await write(alex, home, "Before winter");
    const [heading, line] = [newId(), newId()];
    await make(
      alex,
      lineCreate(newId(), winter, "Sweep the leaves"),
      lineCreate(heading, winter, "Caldera", { kind: LineKind.HEADING }),
      lineCreate(line, winter, "Ask Marta"),
    );
    await settle();

    expect(await search(sam, "heating")).toMatchObject([{ itemId: winter, lineId: heading }]);
  });

  it("finds a picture by what it shows, once its file is here", async () => {
    const summer = await write(alex, home, "August");
    const line = await addPicture(alex, summer, "a kitten in a basket");
    await settle();

    expect(await search(sam, "gato")).toEqual([
      { itemId: summer, lineId: line, source: SearchSource.PICTURE, picked: true },
    ]);
  });

  it("finds a space by its name", async () => {
    const holidays = await makeSpace(alex, "Holidays");
    await settle();

    expect(await idsFound(sam, "vacaciones")).toEqual([holidays]);
  });

  it("finds a heading of the Budget by its name", async () => {
    const budget = alex.space(SpaceKind.BUDGET);
    const heading = newId();
    const values = { kind: LineKind.HEADING, budgetKind: BudgetKind.EXPENSE };
    await make(alex, lineCreate(heading, budget, "Caldera", values));
    await settle();

    expect(await search(sam, "boiler")).toMatchObject([{ itemId: budget, lineId: heading }]);
  });

  it("finds an event by the description it has in Google", async () => {
    const account = new Account(alex);
    await account.connect();
    const when = { starts: "2054-12-28T09:00" };
    const visit = newId();
    await make(alex, itemCreate(visit, home, { title: "Tuesday", when }));
    await settle();
    await account.change(account.event("Tuesday").id, {
      description: "Ask the médico<br>Bring ID",
    });
    await settle();

    expect(await search(sam, "doctor")).toMatchObject([{ itemId: visit, lineId: "" }]);
  });

  it("finds nothing for fewer than two letters, or when nothing is close", async () => {
    await write(alex, home, "Feed the kitten");
    await settle();
    const models = watchModels();

    expect(await search(sam, " c ")).toEqual([]);
    expect(models.calls).toBe(0);
    expect(await search(sam, "passport")).toEqual([]);
  });

  it("returns as many as asked for, and 50 at most", async () => {
    const made = Array.from({ length: 60 }, (_, index) =>
      itemCreate(newId(), home, { title: `Kitten ${index}` }),
    );
    await make(alex, ...made);
    await settle();

    expect(await search(sam, "gato", { limit: 3 })).toHaveLength(3);
    expect(await search(sam, "gato")).toHaveLength(50);
    expect(await search(sam, "gato", { limit: 500 })).toHaveLength(50);
  });

  it("puts what the model picked first, in its order, then the rest that's close", async () => {
    const [exact, tins, vet] = [
      await write(alex, home, "Kitten"),
      await write(alex, home, "Kitten tins"),
      await write(alex, home, "Kitten vet visit"),
    ];
    await settle();
    answering(pickingModel, picking("3, 2, 99, 3"));

    expect(await search(sam, "gato")).toMatchObject([
      { itemId: vet, picked: true },
      { itemId: tins, picked: true },
      { itemId: exact, picked: false },
    ]);
  });

  it("puts done things after the rest, and archived ones last", async () => {
    const attic = await makeSpace(alex, "Attic");
    const [archived, done, open] = [
      await write(alex, attic, "Kitten"),
      newId(),
      await write(alex, home, "Kitten food for the week"),
    ];
    await make(
      alex,
      itemCreate(done, home, { title: "Kitten", task: true }),
      change("itemTick", { tickId: newId(), itemId: done, occurrence: "", today: "2054-12-22" }),
      change("spaceSetArchived", { spaceId: attic, archived: true }),
    );
    await settle();

    expect(await idsFound(sam, "gato")).toEqual([open, done, archived]);
  });

  it("offers the model 12 things at most, with what they say and what their pictures show", async () => {
    const cat = await write(alex, home, "August", "Sun", "Sea", "Sand", "Shade", "The gato, again");
    await addPicture(alex, cat, "a kitten in a basket");
    for (let made = 0; made < 14; made += 1) await write(alex, home, `Kitten ${made}`);
    await settle();
    const models = watchModels();
    await search(sam, "gato");

    const [asked = ""] = models.picking;
    expect(asked).toContain('Someone typed: "gato"');
    expect(asked).toContain(
      "August — The gato, again / Sun / Sea / Sand [picture: It shows a kitten in a basket.]",
    );
    expect(asked.match(/^\d+\. /gm)).toHaveLength(12);
  });
});

describe("a search that asks for words too", () => {
  it("lists names that say them, then picks, then documents that say them, then what's close", async () => {
    const [close, says, picked, named] = [
      await write(alex, home, "Kitten"),
      await write(alex, home, "Neighbours", "Their gato is called Miso"),
      await write(alex, home, "Kitten vet"),
      await write(alex, home, "Gato food"),
    ];
    await settle();
    answering(pickingModel, async ({ messages }) => {
      const asked = String(messages?.[0]?.content);
      return picking(/^(\d+)\. Kitten vet$/m.exec(asked)?.[1] ?? "NONE")();
    });

    expect(await idsFound(sam, "gato", { withWords: true })).toEqual([named, picked, says, close]);
  });

  it("finds words that aren't indexed yet, and says which line has them", async () => {
    const trip = await write(alex, home, "Lisbon");
    const line = newId();
    await make(
      alex,
      lineCreate(newId(), trip, "Tram tickets"),
      lineCreate(line, trip, "See the [aquarium](https://aquarium.example)"),
    );

    expect(await search(sam, "aquárium", { withWords: true })).toEqual([
      { itemId: trip, lineId: line, source: SearchSource.WORDS, picked: true },
    ]);
  });

  it("finds them even when the models don't answer", async () => {
    const cat = await write(alex, home, "Feed the kitten");
    await settle();
    vi.spyOn(fakeModels, "run").mockRejectedValue(refusal);

    expect(await search(sam, "kitten", { withWords: true })).toEqual([
      { itemId: cat, lineId: "", source: SearchSource.WORDS, picked: false },
    ]);
  });
});

describe("what a search can find", () => {
  it("is only what the member can see", async () => {
    const personal = await makeSpace(alex, "Personal", false);
    const [inInbox, inPersonal] = [
      await write(alex, alex.space(SpaceKind.INBOX), "Kitten"),
      await write(alex, personal, "Kitten"),
    ];
    await settle();
    const models = watchModels();

    expect(await search(sam, "gato", { withWords: true })).toEqual([]);
    expect(models.picking.join()).not.toContain("Kitten");
    expect((await idsFound(alex, "gato")).toSorted()).toEqual([inInbox, inPersonal].toSorted());
  });

  it("follows a space that's shared, and something that moves, without indexing again", async () => {
    const personal = await makeSpace(alex, "Personal", false);
    const cat = await write(alex, home, "Kitten");
    await settle();
    const models = watchModels();

    await make(alex, change("move", { id: cat, parentId: personal }));
    expect(await idsFound(sam, "gato")).toEqual([]);
    expect(await idsFound(alex, "gato")).toEqual([cat]);
    await make(alex, change("spaceSetShared", { spaceId: personal, shared: true }));
    expect(await idsFound(sam, "gato")).toEqual([cat]);
    await settle();
    expect(models.texts.filter((text) => text.startsWith("title:"))).toEqual([]);
  });

  it("leaves out what someone can't see from the documents that link to it", async () => {
    const personal = await makeSpace(alex, "Personal", false);
    const surprise = await write(alex, personal, "Kitten");
    await write(alex, home, "Birthday", `Ask about [](item:${surprise})`);
    await settle();
    const models = watchModels();

    expect(await idsFound(sam, "gato", { withWords: true })).toEqual([]);
    expect(models.picking.join()).not.toContain("Kitten");
  });

  it("loses something deleted at once, and has it again when it's brought back", async () => {
    const summer = await write(alex, home, "August");
    const line = newId();
    await make(alex, lineCreate(line, summer, "Kitten"));
    const cat = await write(alex, home, "Kitten");
    await settle();

    await make(alex, change("delete", { id: line }));
    expect(await idsFound(sam, "gato")).toEqual([cat]);
    await make(alex, change("delete", { id: cat }));
    expect(await idsFound(sam, "gato")).toEqual([]);
    await make(alex, change("restore", { id: cat }), change("restore", { id: line }));
    expect((await idsFound(sam, "gato")).toSorted()).toEqual([summer, cat].toSorted());
  });

  it("leaves out a habit its member deleted, until it's started again", async () => {
    const habits = alex.space(SpaceKind.HABITS);
    const id = newId();
    await make(alex, itemCreate(id, habits, { title: "Kitten", habit: { colour: "moss" } }));
    await settle();
    expect(await idsFound(alex, "gato")).toEqual([id]);

    await make(alex, change("habitSetEnded", { itemId: id, ended: true }));
    expect(await idsFound(alex, "gato")).toEqual([]);
    await make(alex, change("habitSetEnded", { itemId: id, ended: false }));
    expect(await idsFound(alex, "gato")).toEqual([id]);
    expect(await idsFound(sam, "gato")).toEqual([]);
  });

  it("keeps nothing of what's erased", async () => {
    const summer = await write(alex, home, "August", "Kitten");
    await addPicture(alex, summer, "a kitten in a basket");
    await settle();
    expect(await countRows("FROM search_pieces WHERE item_id = ?", summer)).toBe(3);

    await make(alex, change("delete", { id: summer }));
    passTime(31 * day);
    await work();
    expect(await countRows("FROM search_pieces WHERE item_id = ?", summer)).toBe(0);
  });
});

describe("indexing", () => {
  it("waits for an hour without changes, and sends a document edited many times once", async () => {
    const models = watchModels();
    const shopping = await write(alex, home, "Shopping");
    for (const title of ["Shopping list", "Shopping for the kitten"]) {
      passTime(50 * minute);
      await work();
      await make(alex, change("itemSetTitle", { itemId: shopping, title }));
    }
    passTime(59 * minute);
    await work();
    expect(models.texts).toEqual([]);

    passTime(minute);
    await work();
    expect(models.texts).toEqual(["title: Home | text: Shopping for the kitten"]);
  });

  it("doesn't wait for more than a day when a document never settles", async () => {
    const diary = await write(alex, home, "Kitten diary");
    const models = watchModels();
    for (let edits = 0; edits < 28; edits += 1) {
      passTime(50 * minute);
      await work();
      await make(alex, change("itemSetTitle", { itemId: diary, title: `Kitten diary ${edits}` }));
    }
    passTime(50 * minute);
    await work();

    expect(models.texts).toHaveLength(1);
    expect(await idsFound(sam, "gato")).toEqual([diary]);
  });

  it("sends only the pieces whose words changed", async () => {
    const winter = await write(alex, home, "Before winter", "Sweep the leaves");
    const line = newId();
    await make(
      alex,
      lineCreate(newId(), winter, "Heating", { kind: LineKind.HEADING }),
      lineCreate(line, winter, "Ask Marta"),
    );
    await settle();
    const models = watchModels();
    await make(alex, change("lineSetText", { lineId: line, text: "Ask Luis" }));
    await settle();

    expect(models.texts).toEqual(["title: Before winter | text: Heating\nAsk Luis"]);
  });

  it("sends nothing for ticks, dates and a new order", async () => {
    const bins = newId();
    const [first, second] = [newId(), newId()];
    await make(
      alex,
      itemCreate(bins, home, { title: "Bins", task: true }),
      lineCreate(first, bins, "Paper"),
      lineCreate(second, bins, "Glass"),
    );
    await settle();
    const models = watchModels();
    await alex.sync();
    await make(
      alex,
      change("itemTick", { tickId: newId(), itemId: bins, occurrence: "", today: "2054-12-22" }),
      change("itemSetWhen", { itemId: bins, when: { starts: "2054-12-28" } }),
      change("move", { id: second, parentId: bins, position: "1" }),
    );
    await settle();

    expect(models.calls).toBe(0);
  });

  it("starts a new piece at each heading, and cuts long ones", async () => {
    const long = "word ".repeat(400).trim();
    const plan = await write(alex, home, "Plan", "One", "Two", long);
    await make(alex, lineCreate(newId(), plan, "Later", { kind: LineKind.HEADING }));
    const models = watchModels();
    await settle();

    const sent = models.texts.map((text) => text.replace("title: Plan | text: ", ""));
    expect(sent[0]).toBe("title: Home | text: Plan");
    expect(sent.at(-1)).toBe("Later");
    expect(sent.slice(1, -1).join(" ").replaceAll("\n", " ")).toBe(`One Two ${long}`);
    expect(Math.max(...sent.map((text) => text.length))).toBeLessThan(2_000);
  });

  it("does a picture once, an hour after it's added, even in a document that keeps changing", async () => {
    const summer = await write(alex, home, "August");
    await settle();
    const models = watchModels();
    const line = await addPicture(alex, summer, "a kitten in a basket");
    passTime(40 * minute);
    await work();
    await make(alex, lineCreate(newId(), summer, "Hot again"));
    expect(models.pictures).toBe(0);

    passTime(20 * minute);
    await work();
    expect(models.pictures).toBe(2);
    expect(await search(sam, "gato")).toMatchObject([{ itemId: summer, lineId: line }]);

    const album = await write(alex, home, "Album");
    await make(alex, change("move", { id: line, parentId: album }));
    expect(await search(sam, "gato")).toMatchObject([{ itemId: album, lineId: line }]);
    await settle();
    expect(models.pictures).toBe(2);
  });

  it("leaves out a picture that's taken away within the hour", async () => {
    const summer = await write(alex, home, "August");
    const line = await addPicture(alex, summer, "a kitten in a basket");
    const models = watchModels();
    await make(alex, change("delete", { id: line }));
    await settle();

    expect(models.pictures).toBe(0);
  });

  it("doesn't let a picture the model can't read hold up the rest", async () => {
    const summer = await write(alex, home, "August");
    await addPicture(alex, summer, "a kitten in a basket");
    const cat = await write(alex, home, "Kitten");
    const unreadable = vi.spyOn(fakeModels, "run").mockImplementation((_, input) => {
      const { input: texts } = input as Asked;
      if (!texts) return Promise.reject(new Error("5004: Invalid data type for base64 input"));
      return new FakeModels().run("", { input: texts });
    });
    await settle();
    unreadable.mockRestore();
    const models = watchModels();
    await settle();

    expect(models.pictures).toBe(0);
    expect(await idsFound(sam, "gato")).toEqual([cat]);
  });

  it("does everything again after the household is restored from a copy", async () => {
    const cat = await write(alex, home, "Kitten");
    const picture = await addPicture(alex, cat, "a boiler");
    await settle();
    const started = await theStore().startCopy();
    await work();
    const { copying: copy = "" } = started as { copying?: string };
    await write(alex, home, "Trip");
    await settle();

    await loadCopy(copy);
    const before = await idsFound(sam, "gato");
    await settle();

    const { tables = {} } = (await manifestOf(copy)) ?? {};
    expect(Object.keys(tables).filter((table) => table.startsWith("search"))).toEqual([]);
    expect(before).toEqual([]);
    expect(await idsFound(sam, "gato")).toEqual([cat]);
    expect(await search(sam, "caldera")).toMatchObject([{ itemId: cat, lineId: picture }]);
    expect(await idsFound(sam, "vacaciones")).toEqual([]);
  });

  it("does everything again with a new model, and finds nothing by the old one's numbers", async () => {
    const cat = await write(alex, home, "Kitten");
    await addPicture(alex, cat, "a boiler");
    await settle();
    await runInDurableObject(theStore(), (_, { storage: { kv, sql } }) => {
      sql.exec("UPDATE search_pieces SET model = 'older', described_by = 'older'");
      kv.put("search-made-with", "older older");
    });

    const before = await idsFound(sam, "gato");
    const models = watchModels();
    await make(alex, itemCreate(newId(), home, { title: "Trip" }));
    await work();

    expect(before).toEqual([]);
    expect(models.pictures).toBe(2);
    expect(await idsFound(sam, "gato")).toEqual([cat]);
    expect(await countRows("FROM search_pieces WHERE model = 'older'")).toBe(0);
  });
});

describe("the words in a picture", () => {
  const receipt = "FERRETERÍA LÓPEZ\nCafetera italiana 14,95 €\nTOTAL 14,95 €";

  async function wordsOn(device: Device, lineId: string): Promise<string | undefined> {
    await device.sync();
    return device.lines.get(lineId)?.words;
  }

  it("reach whoever sees the picture an hour after it's added, beside its caption", async () => {
    const things = await write(alex, home, "Guarantees");
    const own = await makeSpace(alex, "Personal", false);
    const shared = await addPicture(alex, things, "a receipt", { says: receipt, caption: "Pot" });
    const personal = await addPicture(alex, own, "a receipt", { says: "Secret" });
    passTime(59 * minute);
    await work();
    expect(await wordsOn(sam, shared)).toBe("");

    passTime(minute);
    await work();
    expect(await wordsOn(sam, shared)).toBe(receipt);
    expect(sam.lines.get(shared)?.text).toBe("Pot");
    expect(await wordsOn(sam, personal)).toBeUndefined();
    expect(await wordsOn(alex, personal)).toBe("Secret");
  });

  it("reach a device that's connected at once", async () => {
    const phone = await OpenApp.open(await signIn("member@example.com"));
    const line = await addPicture(alex, home, "a receipt", { says: receipt });
    await phone.shows(({ rows }) => expect(rows.line.has(line)).toBe(true));
    await settle();

    await phone.shows(({ rows }) => expect(rows.line.get(line)?.words).toBe(receipt));
  });

  it("are found by what they say, also from one line of it to the next, and what they mean", async () => {
    const things = await write(alex, home, "Guarantees");
    const line = await addPicture(alex, things, "a receipt", { says: `${receipt}\nGato` });
    await settle();

    const found = { itemId: things, lineId: line, source: SearchSource.WORDS };
    expect(await search(sam, "cafetera", { withWords: true })).toMatchObject([found]);
    expect(await search(sam, "lopez cafetera", { withWords: true })).toMatchObject([found]);
    expect(await search(sam, "kitten")).toMatchObject([found]);
  });

  it("go to the model that picks beside what the picture shows, those like the search first", async () => {
    const things = await write(alex, home, "Guarantees");
    const says = `${receipt}\nPagado con tarjeta\nGracias por su visita\n${"Términos ".repeat(40)}`;
    await addPicture(alex, things, "a gato in a shop", { says });
    await settle();
    const models = watchModels();
    await search(sam, "gato tarjeta");

    expect(models.picking.join()).toContain(
      "Guarantees [picture: It shows a gato in a shop. It says: Pagado con tarjeta / FERRETERÍA LÓPEZ / Cafetera italiana 14,95 € / TOTAL 14,95 €]",
    );
  });

  it("aren't found by someone who can't see the picture, or once it's deleted", async () => {
    const own = await makeSpace(alex, "Personal", false);
    const line = await addPicture(alex, own, "a receipt", { says: "Gato" });
    await settle();
    expect(await search(sam, "gato", { withWords: true })).toEqual([]);
    expect(await search(alex, "gato", { withWords: true })).toMatchObject([{ lineId: line }]);

    await make(alex, change("delete", { id: line }));
    expect(await search(alex, "gato", { withWords: true })).toEqual([]);
  });

  it("are read once, however the picture is moved, captioned or shown again", async () => {
    const [things, album] = [await write(alex, home, "Things"), await write(alex, home, "Album")];
    const pictureId = newId();
    const line = await addPicture(alex, things, "a receipt", { says: receipt, pictureId });
    const models = watchModels();
    await settle();
    await make(
      alex,
      change("move", { id: line, parentId: album }),
      change("lineSetText", { lineId: line, text: "The pot" }),
    );
    const again = await addPicture(alex, things, "a receipt", { says: receipt, pictureId });
    await settle();

    expect(models.read).toBe(1);
    expect(await wordsOn(sam, line)).toBe(receipt);
    expect(await wordsOn(sam, again)).toBe(receipt);
  });

  it("aren't asked for when it's deleted within the hour, until it's brought back", async () => {
    const things = await write(alex, home, "Guarantees");
    const line = await addPicture(alex, things, "a receipt", { says: receipt });
    const models = watchModels();
    await make(alex, change("delete", { id: line }));
    await settle();
    expect(models.read).toBe(0);

    await make(alex, change("restore", { id: line }));
    await work();
    expect(models.read).toBe(1);
    expect(await wordsOn(sam, line)).toBe(receipt);
  });

  it("change nothing on devices when there are none, or the picture can't be read", async () => {
    const summer = await write(alex, home, "August");
    await addPicture(alex, summer, "a beach");
    const unreadable = await addPicture(alex, summer, "a kitten", { says: "Unreadable" });
    const readable = await addPicture(alex, summer, "a receipt", { says: receipt });
    await sam.sync();
    const usual = fakeModels.run.bind(fakeModels);
    const models = vi.spyOn(fakeModels, "run").mockImplementation(async (model, input) => {
      const said = await usual(model, input);
      if (!JSON.stringify(said).includes("Unreadable")) return said;
      throw new Error("5004: Invalid data type for base64 input");
    });
    const { cursor } = await sam.pull(0n);
    await settle();

    const { rows } = await sam.pull(cursor);
    expect(rows).toHaveLength(1);
    expect(await wordsOn(sam, readable)).toBe(receipt);
    expect(await wordsOn(sam, unreadable)).toBe("");
    models.mockClear();
    await settle();
    expect(models).not.toHaveBeenCalled();
  });

  it("are read up to a daily cap, and the rest the next day", {
    timeout: aDayOfPicturesOnABusyMachine,
  }, async () => {
    const album = await write(alex, home, "Album");
    const added: string[] = [];
    for (let made = 0; made < mostReadInADay + 3; made += 1) {
      added.push(await addPicture(alex, album, "a sign", { says: `Sign ${made}` }));
    }
    const models = watchModels();
    await settle();
    expect(models.read).toBe(mostReadInADay);
    expect((await theStore().ownUse()).picturesRead).toBe(mostReadInADay);

    vi.setSystemTime(aheadOfRealAlarms + day - 9 * hour - 1);
    await work();
    expect(models.read).toBe(mostReadInADay);
    passTime(1);
    await work();
    expect(models.read).toBe(added.length);
    expect((await theStore().ownUse()).picturesRead).toBe(3);
    expect(await wordsOn(sam, added.at(-1) ?? "")).toBe(`Sign ${added.length - 1}`);
  });

  it.each([
    [
      "blank lines and spare spaces",
      "LEE VALLEY\n\n  Total      €479.00 \n",
      "LEE VALLEY\nTotal €479.00",
    ],
    ["that there are none", "None.", ""],
  ])("are kept without %s", async (_, says, kept) => {
    const things = await write(alex, home, "Guarantees");
    const line = await addPicture(alex, things, "a receipt", { says });
    await settle();

    expect(await wordsOn(sam, line)).toBe(kept);
  });

  it("are read in the pictures a household had before it read any", async () => {
    const things = await write(alex, home, "Guarantees");
    const line = await addPicture(alex, things, "a receipt", { says: receipt });
    await startAgainFrom(lastStorageChangeWithInk);
    await settle();

    expect(await wordsOn(sam, line)).toBe(receipt);
  });

  it("wait while few free units are left, to leave some for searches", async () => {
    await write(alex, home, "Kitten");
    await settle();
    const expensive = answering(pickingModel, async () => ({
      choices: [{ message: { content: "1" } }],
      usage: { neurons: indexing.stopsAt },
    }));
    await search(sam, "gato");
    expensive.mockRestore();
    const line = await addPicture(alex, home, "a receipt", { says: receipt });
    const models = watchModels();
    await settle();
    expect(models.read).toBe(0);

    for (let hours = 0; hours < 25; hours += 1) await settle();
    expect(await wordsOn(sam, line)).toBe(receipt);
  });

  it.each([
    ["refuses", refusal, indexing.retriesRefusedIn],
    ["fails", new Error("3040: Busy"), indexing.retriesFailedIn],
  ])("wait for a while when the model %s", async (_, error, retriesIn) => {
    const things = await write(alex, home, "Guarantees");
    const line = await addPicture(alex, things, "a receipt", { says: receipt });
    const failing = answering(pickingModel, () => Promise.reject(error));
    await settle();
    failing.mockRestore();
    const models = watchModels();
    passTime(retriesIn - 1);
    await work();
    expect(models.read).toBe(0);

    passTime(1);
    await work();
    expect(models.read).toBe(1);
    expect(await wordsOn(sam, line)).toBe(receipt);
  });

  it("aren't read again after the household is restored from a copy", async () => {
    const things = await write(alex, home, "Guarantees");
    const line = await addPicture(alex, things, "a kitten", { says: "Caldera" });
    await settle();
    const started = await theStore().startCopy();
    await work();
    const { copying: copy = "" } = started as { copying?: string };
    await write(alex, home, "Trip");
    const models = watchModels();
    await loadCopy(copy);
    await settle();

    expect(models.read).toBe(0);
    expect(await search(sam, "boiler")).toMatchObject([{ itemId: things, lineId: line }]);
  });
});

describe("when the models don't answer", () => {
  it("finds nothing by meaning, and catches up an hour after a refusal", async () => {
    const cat = await write(alex, home, "Kitten");
    const refusing = vi.spyOn(fakeModels, "run").mockRejectedValue(refusal);
    await settle();
    expect(await search(sam, "gato")).toEqual([]);
    const asked = refusing.mock.calls.length;
    passTime(indexing.retriesRefusedIn - minute);
    await work();
    expect(refusing.mock.calls.length).toBe(asked);

    refusing.mockRestore();
    passTime(minute);
    await work();
    expect(await idsFound(sam, "gato")).toEqual([cat]);
  });

  it("tries again after a while when one fails for another reason", async () => {
    const cat = await write(alex, home, "Kitten");
    const failing = vi.spyOn(fakeModels, "run").mockRejectedValue(new Error("3040: Busy"));
    await settle();
    failing.mockRestore();
    passTime(indexing.retriesFailedIn);
    await work();

    expect(await idsFound(sam, "gato")).toEqual([cat]);
  });

  it("still finds a picture by its meaning while it can't be described", async () => {
    const summer = await write(alex, home, "August");
    await addPicture(alex, summer, "a kitten in a basket");
    const refusing = answering(pickingModel, () => Promise.reject(refusal));
    await settle();
    expect(await search(sam, "gato")).toMatchObject([{ itemId: summer, picked: false }]);

    refusing.mockRestore();
    const models = watchModels();
    passTime(indexing.retriesRefusedIn);
    await work();
    await search(sam, "gato");
    expect(models.picking.join()).toContain("[picture: It shows a kitten in a basket.]");
  });

  it.each([
    ["refuses", () => Promise.reject(refusal)],
    ["takes too long", () => new Promise(() => {})],
  ])("returns what's close enough when the picking model %s", async (_, answer) => {
    const cat = await write(alex, home, "Kitten");
    await write(alex, home, "Pay the plumber");
    await settle();
    answering(pickingModel, answer);

    expect(await search(sam, "gato")).toEqual([
      { itemId: cat, lineId: "", source: SearchSource.WORDS, picked: false },
    ]);
  });

  it("stops indexing before the free units run out, to leave some for searches", async () => {
    const cat = await write(alex, home, "Kitten");
    await settle();
    const expensive = answering(pickingModel, async () => ({
      choices: [{ message: { content: "1" } }],
      usage: { neurons: indexing.stopsAt },
    }));
    expect(await idsFound(sam, "gato")).toEqual([cat]);
    expensive.mockRestore();
    const later = await write(alex, home, "Kitten toys");
    const models = watchModels();
    await settle();
    expect(models.texts).toEqual([]);

    for (let hours = 0; hours < 25; hours += 1) await settle();
    expect(models.texts).toEqual(["title: Home | text: Kitten toys"]);
    expect((await idsFound(sam, "gato")).toSorted()).toEqual([cat, later].toSorted());
  });
});

describe("the search call", () => {
  const client = createClient(
    SearchService,
    createConnectTransport({
      baseUrl: backendUrl,
      fetch: (input, init) => requestBackend(input.toString(), { ...init, redirect: "manual" }),
    }),
  );

  it("answers a signed-in member with what they can see, and nobody else", async () => {
    await write(alex, alex.space(SpaceKind.INBOX), "Kitten");
    const cat = await write(alex, home, "Kitten");
    await settle();
    const { token } = await signIn("member@example.com");
    const headers = { Authorization: `Bearer ${token}` };

    const { results } = await client.search({ typed: "gato" }, { headers });
    expect(results).toMatchObject([
      { itemId: cat, lineId: "", source: SearchSource.WORDS, picked: true },
    ]);
    await expect(client.search({ typed: "gato" })).rejects.toThrow("Nobody is signed in");
  });
});
