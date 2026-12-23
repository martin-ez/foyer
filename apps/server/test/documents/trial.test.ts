import { reset } from "cloudflare:test";
import { newId } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import { request, type SignedIn, signIn } from "./open-app";
import { drawAs } from "./stored-ink";

type Shown = {
  id: string;
  kind: string;
  words: string | null;
  verdict: string | null;
  page: string;
};
type Found = {
  id: number;
  typed: string;
  isAbsent: boolean;
  place: number | null;
  count: number;
  top: { key: string; title: string; said: string; image: string; isRight: boolean }[];
};
type State = {
  pages: number;
  pieces: number;
  wordsLeft: number;
  picturesLeft: number;
  drawingsLeft: string[];
  hasTimes: boolean;
  shown: Shown[];
  things: { key: string; title: string; where: string }[];
  searches: Found[];
};

const alike = [
  ["cat", "pets"],
  ["sofa", "couch"],
  ["dentist", "teeth"],
  ["water", "stopcock"],
];

let modelIsDown = false;
let alex: { signedIn: SignedIn; device: Device };
let sam: { signedIn: SignedIn; device: Device };
let home: string;
let own: string;

beforeEach(async () => {
  modelIsDown = false;
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const asked = new Request(input, init);
    if (new URL(asked.url).port !== "9911") return realFetch(input, init);
    if (modelIsDown) return new Response("Out of units.", { status: 429 });
    return Response.json({ result: answerAsTheModels(await asked.json()) });
  });
  alex = await member("member@example.com", "Alex");
  sam = await member("housemate@example.com", "Sam");
  home = await makeSpace(alex.device, "Home");
  own = await makeSpace(alex.device, "Personal", false);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await reset();
});

async function made(...changes: ChangeInit[]): Promise<void> {
  expect(await alex.device.make(...changes)).toEqual(changes.map(() => null));
}

async function member(email: string, name: string) {
  const signedIn = await signIn(email);
  return { signedIn, device: await join(name, signedIn.memberId) };
}

function answerAsTheModels({ model, input }: { model: string; input: Record<string, unknown> }) {
  const usage = { neurons: 1 };
  const [message] = (input.messages ?? []) as {
    content: { image_url?: { url: string } }[];
  }[];
  const address = message?.content.find((part) => part.image_url)?.image_url?.url ?? "";
  const pictured = address === "" ? "" : atob(address.split(",")[1] ?? "");
  if (!model.includes("embedding")) {
    return { choices: [{ message: { content: pictured || "NONE" } }], usage };
  }
  const texts = (input.input as string[] | undefined) ?? [pictured];
  const data = texts.map((text, index) => ({ index, embedding: meaningOf(text) }));
  return { data: data.reverse(), usage };
}

function meaningOf(text: string): number[] {
  const said = text.replace(/^task: .*? query: |^title: | text:/g, "").toLowerCase();
  const vector = Array.from({ length: 768 }, () => 0.001);
  for (const word of said.match(/[a-z]{3,}/g) ?? []) {
    const known = alike.findIndex((words) => words.includes(word));
    const place =
      known < 0 ? 10 + ([...word].reduce((n, c) => n * 31 + c.charCodeAt(0), 7) % 240) : known;
    vector[place] = 1;
  }
  const length = Math.hypot(...vector);
  return vector.map((each) => each / length);
}

async function ask<Answer>(who: SignedIn, act: string, more: object = {}): Promise<Answer> {
  const answer = await request("/search-trial/ask", who.token, {
    method: "POST",
    headers: { Origin: "https://foyer.test" },
    body: JSON.stringify({ act, ...more }),
  });
  const said = await answer.json<Answer & { problem?: string }>();
  if (!answer.ok) throw new Error(said.problem);
  return said;
}

const stateOf = (who: SignedIn) => ask<State>(who, "state");

async function indexed(who: SignedIn): Promise<void> {
  while ((await ask<{ left: number }>(who, "words")).left > 0);
}

const file = (words: string) => `data:image/jpeg;base64,${btoa(words)}`;

async function addPhoto(who: SignedIn, words: string, kind = "photo", id: string = newId()) {
  await ask(who, "add", { id, kind, thumbnail: file(words), picture: file(words) });
  return id;
}

const titles = ({ top }: Found) => top.map(({ title }) => title);

describe("the trial's page", () => {
  it("opens for someone signed in, and nobody else", async () => {
    const page = await request("/search-trial.html", alex.signedIn.token);
    expect(await page.text()).toContain("Try search by meaning");
    expect((await request("/search-trial.html", null)).status).toBe(401);
    expect((await request("/search-trial/ask", null, { method: "POST" })).status).toBe(401);
  });

  it("isn't answered when another site asks", async () => {
    const headers = { Origin: "https://elsewhere.test" };
    const body = JSON.stringify({ act: "state" });
    const answer = await request("/search-trial/ask", alex.signedIn.token, {
      ...{ method: "POST", headers, body },
    });
    expect(answer.status).toBe(403);
  });

  it("says what went wrong", async () => {
    await expect(ask(alex.signedIn, "dance")).rejects.toThrow("The trial can't dance.");
    modelIsDown = true;
    await expect(ask(alex.signedIn, "words")).rejects.toThrow("The model answered 429");
    modelIsDown = false;
    await indexed(alex.signedIn);
    expect((await stateOf(alex.signedIn)).wordsLeft).toBe(0);
  });
});

describe("searching", () => {
  it("finds a page by what it means, at the line that says it", async () => {
    const [manual, sitter] = [newId(), newId()];
    await made(
      itemCreate(sitter, home, { title: "Book the cat sitter" }),
      itemCreate(manual, home, { title: "Manual" }),
      lineCreate(newId(), manual, "", { kind: LineKind.HEADING, text: "Boiler" }),
      lineCreate(newId(), manual, "", { text: "Upstairs" }),
      lineCreate(newId(), manual, "", { kind: LineKind.HEADING, text: "Stopcock" }),
      lineCreate(newId(), manual, "", { text: "Downstairs" }),
    );
    await indexed(alex.signedIn);
    const pets = await ask<Found>(alex.signedIn, "search", { typed: "pets", right: [sitter] });
    expect(pets).toMatchObject({ place: 1, isAbsent: false });
    expect(titles(pets)[0]).toBe("Book the cat sitter");
    const water = await ask<Found>(alex.signedIn, "search", { typed: "water", right: [manual] });
    expect(water.top[0]).toMatchObject({
      key: manual,
      said: "Stopcock\nDownstairs",
      isRight: true,
    });
  });

  it("shows nothing for what isn't there", async () => {
    await indexed(alex.signedIn);
    const found = await ask<Found>(alex.signedIn, "search", { typed: "passport", right: [] });
    expect(found).toMatchObject({ isAbsent: true, place: null, count: 0, top: [] });
  });

  it("puts a title with the words first, what's done later, and what's archived last", async () => {
    const [done, old] = [newId(), await makeSpace(alex.device, "Old")];
    await made(
      itemCreate(newId(), old, { title: "Couch for the attic" }),
      change("spaceSetArchived", { spaceId: old, archived: true }),
      itemCreate(done, home, { title: "Couch cover", task: true }),
      change("itemTick", { itemId: done, tickId: newId() }),
      itemCreate(newId(), home, { title: "Sofa" }),
      itemCreate(newId(), home, { title: "Clean the couch" }),
    );
    await indexed(alex.signedIn);
    const found = await ask<Found>(alex.signedIn, "search", { typed: "couch", right: [done] });
    expect(titles(found)).toEqual([
      "Clean the couch",
      "Sofa",
      "Couch cover",
      "Couch for the attic",
    ]);
    expect(found.place).toBe(3);
  });

  it("takes several right answers, and forgets a search", async () => {
    const [one, other] = [newId(), newId()];
    await made(
      itemCreate(one, home, { title: "Sofa" }),
      itemCreate(other, home, { title: "Clean the couch" }),
    );
    await indexed(alex.signedIn);
    const { id, place } = await ask<Found>(alex.signedIn, "search", {
      typed: "couch",
      right: [one],
    });
    expect(place).toBe(2);
    expect(await ask(alex.signedIn, "right", { id, key: other })).toMatchObject({ place: 1 });
    await ask(alex.signedIn, "forget", { id });
    expect((await stateOf(alex.signedIn)).searches).toEqual([]);
  });

  it("counts the dates of one event as one page", async () => {
    const before = (await stateOf(alex.signedIn)).pages;
    const dated = () => itemCreate(newId(), home, { title: "Swimming" });
    await made(dated(), dated(), dated());
    expect((await stateOf(alex.signedIn)).pages).toBe(before + 1);
  });
});

describe("pictures", () => {
  it("finds a photo by what it shows, and reads its words", async () => {
    const photo = await addPhoto(alex.signedIn, "a blue sofa");
    const found = await ask<Found>(alex.signedIn, "search", { typed: "couch", right: [photo] });
    expect(found).toMatchObject({ place: 1 });
    expect(await ask(alex.signedIn, "read", { id: photo })).toEqual({ words: "a blue sofa" });
    await ask(alex.signedIn, "judge", { id: photo, verdict: "all" });
    const { shown } = await stateOf(alex.signedIn);
    expect(shown).toMatchObject([{ id: photo, words: "a blue sofa", verdict: "all" }]);
    const image = await request(`/search-trial/images/${photo}.jpg`, alex.signedIn.token);
    expect(await image.text()).toBe("a blue sofa");
    await ask(alex.signedIn, "remove", { id: photo });
    expect((await stateOf(alex.signedIn)).shown).toEqual([]);
  });

  it("indexes the household's own pictures with the page they're on", async () => {
    const pictureId = newId();
    const files = { picture: jpeg(1600, 1200, 400), thumbnail: jpeg(512, 384) };
    await theStore().keepPicture(alex.signedIn.memberId, { pictureId, ...files });
    const picture = { pictureId, width: 1600, height: 1200 };
    await made(lineCreate(newId(), home, "", { kind: LineKind.PICTURE, picture }));
    expect((await stateOf(alex.signedIn)).picturesLeft).toBe(1);
    expect(await ask(alex.signedIn, "pictures")).toEqual({ left: 0 });
    const { shown, picturesLeft } = await stateOf(alex.signedIn);
    expect(picturesLeft).toBe(0);
    expect(shown).toMatchObject([{ id: pictureId, kind: "own", page: "Home" }]);
  });

  it("lists the drawings that aren't indexed yet", async () => {
    const { drawing } = await drawAs(alex.signedIn.memberId, home);
    expect((await stateOf(alex.signedIn)).drawingsLeft).toEqual([drawing.id]);
    await addPhoto(alex.signedIn, "a house", "drawing", drawing.id);
    expect((await stateOf(alex.signedIn)).drawingsLeft).toEqual([]);
  });

  it("refuses files that aren't JPEGs", async () => {
    const files = { thumbnail: "data:text/html;base64,", picture: file("a") };
    const adding = ask(alex.signedIn, "add", { id: newId(), kind: "photo", ...files });
    await expect(adding).rejects.toThrow("Not a JPEG.");
  });
});

describe("what someone else sees", () => {
  it("never holds a member's private things, photos or searches", async () => {
    await made(itemCreate(newId(), own, { title: "Dentist" }));
    await drawAs(alex.signedIn.memberId, own);
    const photo = await addPhoto(alex.signedIn, "my teeth");
    await indexed(alex.signedIn);
    const typed = { typed: "teeth", right: [photo] };
    expect((await ask<Found>(alex.signedIn, "search", typed)).count).toBe(2);

    await indexed(sam.signedIn);
    const { things, shown, searches, drawingsLeft } = await stateOf(sam.signedIn);
    expect(things.map(({ title }) => title).sort()).toEqual(["Budget", "Home", "Inbox"]);
    expect([shown, searches, drawingsLeft]).toEqual([[], [], []]);
    expect((await ask<Found>(sam.signedIn, "search", typed)).count).toBe(0);
    const image = await request(`/search-trial/images/${photo}.jpg`, sam.signedIn.token);
    expect(image.status).toBe(404);
  });
});

describe("what's measured", () => {
  it("is logged as numbers, without anyone's words", async () => {
    const sitter = newId();
    await made(
      itemCreate(sitter, home, { title: "Zebra cat sitter" }),
      lineCreate(newId(), sitter, "", { text: "Quokka" }),
    );
    await indexed(alex.signedIn);
    const photo = await addPhoto(alex.signedIn, "walrus");
    await ask(alex.signedIn, "read", { id: photo });
    await ask(alex.signedIn, "search", { typed: "pets okapi", right: [sitter] });
    const logged = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const { sent, figures } = await ask<{ sent: number; figures: unknown[] }>(
      alex.signedIn,
      "figures",
    );
    const log = logged.mock.calls.map(([line]) => String(line));
    expect(sent).toBe(1);
    expect(log.map((line) => JSON.parse(line).line)).toEqual(figures);
    expect(figures[1]).toMatchObject({ typedWords: 2, isAbsent: false });
    for (const words of [
      "zebra",
      "cat",
      "sitter",
      "quokka",
      "walrus",
      "pets",
      "okapi",
      "home",
      sitter,
      photo,
    ]) {
      expect(log.join("\n").toLowerCase()).not.toContain(words);
    }
  });

  it("times comparing with as many pieces as asked", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const times = await ask(alex.signedIn, "time", { pieces: 2500, size: 256 });
    expect(times).toMatchObject({ compared: 2500 });
    expect((await stateOf(alex.signedIn)).hasTimes).toBe(true);
  });
});
