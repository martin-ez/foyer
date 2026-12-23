import { reset, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env, withEnv } from "cloudflare:workers";
import { Code, ConnectError } from "@connectrpc/connect";
import {
  a4Portrait,
  dayPageId,
  encodeSamples,
  imageFilePath,
  itemPageId,
  newId,
} from "@foyer/shared";
import { GoogleConnectionState } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { Row } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chunkLimits, copyInterval, keptCopies } from "../src/backups";
import { fakeGoogle } from "../src/fake-google";
import { Household, theHousehold } from "../src/household";
import worker from "../src/index";
import { householdMigrations } from "../src/migrations";
import { backendUrl, captureClient, imageClient, requestBackend, sessionClient } from "./backend";
import { calendars, connectGoogle } from "./calendar-helpers";
import { jpegOf } from "./pictures";
import {
  type ChangeInit,
  Device,
  idOf,
  itemCreate,
  pageCreate,
  signIn,
  spaceCreate,
  spaceRename,
  strokeAdd,
} from "./sync-device";

const alex = "member@example.com";
const startedAt = Date.parse("2036-11-15T12:00:00Z");
const firstCopyAt = Date.parse("2036-11-16T03:00:00Z");
const firstCopy = "2036-11-16";
const restoreToken = "restore-token";
const day = dayPageId("2036-11-15");

const devices: Device[] = [];
const backups = (env as unknown as { BACKUPS: R2Bucket }).BACKUPS;

afterEach(async () => {
  for (const device of devices.splice(0)) device.close();
  vi.useRealTimers();
  fakeGoogle.reset();
  await emptyBucket();
  await reset();
});

async function emptyBucket(): Promise<void> {
  for (;;) {
    const listed = await backups.list();
    if (listed.objects.length === 0) return;
    await backups.delete(listed.objects.map(({ key }) => key));
  }
}

async function keys(prefix = ""): Promise<string[]> {
  return (await backups.list({ prefix })).objects.map(({ key }) => key).sort();
}

async function folders(): Promise<string[]> {
  return (await backups.list({ delimiter: "/" })).delimitedPrefixes.map((folder) =>
    folder.slice(0, -1),
  );
}

type Manifest = {
  seq: number;
  migration: number;
  tables: Record<string, number>;
  startedAt: string;
  finishedAt: string;
};

async function manifestOf(name: string): Promise<Manifest | null> {
  const object = await backups.get(`${name}/manifest.json`);
  return object ? object.json<Manifest>() : null;
}

async function linesOf(key: string): Promise<Record<string, unknown>[]> {
  const object = await backups.get(key);
  const text = (await object?.text()) ?? "";
  return text
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line));
}

async function rowsOf(name: string, table: string): Promise<Record<string, unknown>[]> {
  const chunks = (await manifestOf(name))?.tables[table] ?? 0;
  const rows: Record<string, unknown>[] = [];
  for (let chunk = 1; chunk <= chunks; chunk++) {
    rows.push(...(await linesOf(`${name}/${table}/${chunk}.jsonl`)));
  }
  return rows;
}

function runAlarm(): Promise<void> {
  return runInDurableObject(theHousehold(), (household) => household.alarm());
}

async function copyAt(at: number, name: string): Promise<number> {
  vi.setSystemTime(at);
  let before = "";
  for (let runs = 1; runs <= 200; runs++) {
    await runAlarm();
    const listed = (await keys()).join(" ");
    if ((await manifestOf(name)) && listed === before) return runs;
    before = listed;
  }
  throw new Error(`The copy ${name} didn't finish`);
}

async function connected(
  email: string,
): Promise<{ memberId: string; token: string; device: Device }> {
  const { memberId, token } = await signIn(email);
  const device = await Device.connect(token);
  devices.push(device);
  await device.welcome();
  return { memberId, token, device };
}

async function pushInBatches(device: Device, changes: ChangeInit[]): Promise<void> {
  for (let start = 0; start < changes.length; start += 100) {
    await device.push(...changes.slice(start, start + 100));
  }
}

function strokes(count: number, points = 2): ChangeInit[] {
  const samples = encodeSamples({
    x: Array.from({ length: points }, (_, index) => 40 + index),
    y: Array.from({ length: points }, (_, index) => 60 + (index % 50)),
    time: Array.from({ length: points }, (_, index) => index * 4),
    force: Array.from({ length: points }, (_, index) => 0.3 + (index % 7) / 10),
  });
  return Array.from({ length: count }, () => strokeAdd({ pageId: day, samples }));
}

function restore(
  body: unknown,
  init: { token?: string; method?: string; secret?: string; text?: string } = {},
) {
  const { token = restoreToken, method = "POST", secret = restoreToken } = init;
  const request = new Request(`${backendUrl}/restore`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: method === "POST" ? (init.text ?? JSON.stringify(body)) : undefined,
  });
  return withEnv({ ...env, RESTORE_TOKEN: secret }, () =>
    worker.fetch(request as Parameters<typeof worker.fetch>[0]),
  ) as Promise<Response>;
}

async function loadCopy(name: string): Promise<number> {
  for (let steps = 1; steps <= 200; steps++) {
    const response = await restore({ copy: name });
    if (!response.ok) throw new Error(await response.text());
    const step = await response.json<{ done: boolean }>();
    if (step.done) return steps;
  }
  throw new Error(`Loading ${name} didn't finish`);
}

async function uploadPictures(
  { token, device }: { token: string; device: Device },
  count: number,
): Promise<{ imageId: string; picture: Uint8Array; thumbnail: Uint8Array }[]> {
  const space = spaceCreate({ name: "Garden", kind: SpaceKind.SHARED });
  const note = itemCreate({ spaceId: idOf(space), kind: ItemKind.NOTE, title: "Planting" });
  const pageId = itemPageId(idOf(note));
  await device.push(
    space,
    note,
    pageCreate({ pageId, kind: PageKind.ITEM, itemId: idOf(note), ...a4Portrait }),
  );
  const pictures = Array.from({ length: count }, () => ({
    imageId: newId(),
    picture: jpegOf(1920, 1440, 1_500_000),
    thumbnail: jpegOf(512, 384, 40_000),
  }));
  for (const each of pictures) await imageClient().upload({ pageId, ...each }, bearer(token));
  return pictures;
}

async function fetchedFile(token: string, imageId: string, kind: "picture" | "thumbnail") {
  const response = await requestBackend(`${backendUrl}${imageFilePath(imageId, kind)}`, {
    headers: bearer(token).headers,
  });
  return new Uint8Array(await response.arrayBuffer());
}

function onABackendWith<T>(
  buckets: { COPIES?: R2Bucket },
  work: (household: Household) => Promise<T>,
): Promise<T> {
  return runInDurableObject(theHousehold(), (_, state) => {
    const bindings = { ...env, BACKUPS: undefined, ...buckets } as unknown as Env;
    return work(new Household(state, bindings));
  });
}

function onAPreview<T>(work: (household: Household) => Promise<T>): Promise<T> {
  return onABackendWith({ COPIES: backups }, work);
}

async function received(device: Device): Promise<Row[]> {
  return (await device.catchUp()).flatMap(({ rows }) => rows);
}

function namesOfSpaces(rows: Row[]): string[] {
  return rows.flatMap(({ row }) => (row.case === "space" ? [row.value.name] : [])).sort();
}

function titlesOfItems(rows: Row[]): string[] {
  return rows.flatMap(({ row }) => (row.case === "item" ? [row.value.title] : [])).sort();
}

describe("the household's weekly copy", () => {
  it("starts at the quiet hour, and again 7 days after", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    await connected(alex);

    vi.setSystemTime(firstCopyAt - 60_000);
    await runAlarm();
    expect(await keys()).toEqual([]);

    await copyAt(firstCopyAt, firstCopy);
    vi.setSystemTime(firstCopyAt + copyInterval - 60_000);
    await runAlarm();
    expect(await folders()).toEqual([firstCopy]);

    await copyAt(firstCopyAt + copyInterval, "2036-11-23");
    expect(await folders()).toEqual([firstCopy, "2036-11-23"]);
  });

  it("asks for the household's alarm at the quiet hour", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    await connected(alex);

    const alarm = await runInDurableObject(theHousehold(), (_, { storage }) => storage.getAlarm());

    expect(alarm).toBe(firstCopyAt);
  });

  it("writes each table in chunks across the alarm's runs, and its manifest last", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const { device } = await connected(alex);
    const added = [
      pageCreate({ pageId: day, kind: PageKind.DAY, ...a4Portrait }),
      ...strokes(chunkLimits.rows + 20),
    ];
    await pushInBatches(device, added);
    device.close();

    vi.setSystemTime(firstCopyAt);
    await runAlarm();
    const afterOneRun = await keys(`${firstCopy}/`);
    const runs = await copyAt(firstCopyAt, firstCopy);
    const manifest = await manifestOf(firstCopy);
    const copied = await rowsOf(firstCopy, "strokes");

    expect(afterOneRun).toHaveLength(1);
    expect(afterOneRun[0]).toMatch(/\.jsonl$/);
    expect(runs).toBeGreaterThan(2);
    expect(manifest).toMatchObject({
      migration: householdMigrations.length,
      startedAt: new Date(firstCopyAt).toISOString(),
    });
    const fresh = await Device.connect((await signIn(alex)).token);
    devices.push(fresh);
    expect(manifest?.seq).toBe(await fresh.welcome());
    expect(manifest?.tables.strokes).toBe(2);
    expect(manifest?.tables.members).toBe(1);
    expect(await linesOf(`${firstCopy}/strokes/1.jsonl`)).toHaveLength(chunkLimits.rows);
    expect(copied.map(({ id }) => id).sort()).toEqual(
      added
        .slice(1)
        .map((change) => idOf(change))
        .sort(),
    );
    expect(await keys(`${firstCopy}/`)).toEqual(
      expect.arrayContaining([`${firstCopy}/manifest.json`, `${firstCopy}/strokes/2.jsonl`]),
    );
  });

  it("keeps a chunk under the most bytes a pull reply holds", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const { device } = await connected(alex);
    await pushInBatches(device, [
      pageCreate({ pageId: day, kind: PageKind.DAY, ...a4Portrait }),
      ...strokes(60, 4000),
    ]);
    device.close();

    await copyAt(firstCopyAt, firstCopy);
    const chunks = (await manifestOf(firstCopy))?.tables.strokes ?? 0;
    const sizes = await Promise.all(
      Array.from({ length: chunks }, async (_, index) => {
        const object = await backups.head(`${firstCopy}/strokes/${index + 1}.jsonl`);
        return object?.size ?? 0;
      }),
    );

    expect(chunks).toBeGreaterThan(1);
    for (const size of sizes) expect(size).toBeLessThanOrEqual(chunkLimits.bytes);
    expect(await rowsOf(firstCopy, "strokes")).toHaveLength(60);
  });

  it("keeps each picture as a file of its own, and its chunks small", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const alexs = await connected(alex);
    const pictures = await uploadPictures(alexs, 2);
    alexs.device.close();

    await copyAt(firstCopyAt, firstCopy);
    const rows = await rowsOf(firstCopy, "image_files");
    const copied = await Promise.all(
      rows.map(async ({ id, picture }) => {
        const object = await backups.get(
          `${firstCopy}/files/${(picture as { file: string }).file}`,
        );
        return { id, bytes: new Uint8Array((await object?.arrayBuffer()) ?? new ArrayBuffer(0)) };
      }),
    );
    const listed = await backups.list({ prefix: `${firstCopy}/` });
    const chunkSizes = listed.objects.filter(({ key }) => key.endsWith(".jsonl"));

    expect(copied).toHaveLength(2);
    for (const { imageId, picture } of pictures) {
      const copy = copied.find(({ id }) => id === imageId);
      expect(sameBytes(copy?.bytes, picture)).toBe(true);
    }
    for (const { size } of chunkSizes) expect(size).toBeLessThanOrEqual(chunkLimits.bytes);
  });

  it("deletes a copy's pictures with it", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const alexs = await connected(alex);
    await uploadPictures(alexs, 1);
    alexs.device.close();

    for (let week = 0; week <= keptCopies; week++) {
      const at = firstCopyAt + week * copyInterval;
      await copyAt(at, new Date(at).toISOString().slice(0, 10));
    }

    expect(await folders()).toHaveLength(keptCopies);
    expect(await keys(`${firstCopy}/`)).toEqual([]);
  });

  it("is never made by a preview, which can only load the household's", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    await connected(alex);

    vi.setSystemTime(firstCopyAt);
    await onAPreview(async (preview) => {
      for (let run = 0; run < 5; run++) await preview.alarm();
    });

    expect(await keys()).toEqual([]);
  });

  it("leaves Google's tokens out, and keeps Google's ids", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const { token, device } = await connected(alex);
    await connectGoogle(token);
    await device.push(spaceCreate({ name: "Garden", kind: SpaceKind.SHARED }));
    await runAlarm();
    device.close();

    await copyAt(firstCopyAt, firstCopy);
    const [connection] = await rowsOf(firstCopy, "google_connections");
    const calendars = await rowsOf(firstCopy, "space_calendars");

    expect(connection).toMatchObject({
      refresh_token: "",
      access_token: null,
      access_token_expires_at: null,
      state: "connected",
    });
    expect(calendars.length).toBeGreaterThan(0);
    for (const calendar of calendars) expect(calendar.google_calendar_id).toMatch(/\S/);
  });

  it("leaves out the events of members' other calendars, which Google still has", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const { token, device } = await connected(alex);
    await connectGoogle(token, { otherCalendars: true });
    const google = fakeGoogle.addOtherCalendar(`dev:${alex}`, "Work");
    fakeGoogle.addEvent(google, {
      summary: "Standup",
      start: { dateTime: "2036-11-20T09:00:00Z" },
      end: { dateTime: "2036-11-20T10:00:00Z" },
    });
    await calendars(token).showGoogleCalendar(google);
    await runAlarm();
    device.close();
    const read = await runInDurableObject(
      theHousehold(),
      (_, state) => state.storage.sql.exec("SELECT id FROM other_events").toArray().length,
    );

    await copyAt(firstCopyAt, firstCopy);

    expect(read).toBe(1);
    expect(await rowsOf(firstCopy, "other_calendars")).toHaveLength(1);
    expect((await keys(`${firstCopy}/`)).filter((key) => key.includes("/other_events/"))).toEqual(
      [],
    );
  });

  it("leaves out the Google tokens waiting to be revoked", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const { token } = await signIn(alex);
    await connectGoogle(token);
    fakeGoogle.down = true;
    await calendars(token).disconnect();

    await copyAt(firstCopyAt, firstCopy);
    const copied = await Promise.all(
      (await keys(`${firstCopy}/`)).map(async (key) => (await backups.get(key))?.text()),
    );

    expect(fakeGoogle.hasAccess(`dev:${alex}`)).toBe(true);
    expect(copied.length).toBeGreaterThan(1);
    for (const text of copied) expect(text).not.toContain("fake-refresh");
  });

  it(`keeps only the last ${keptCopies} finished copies, and deletes unfinished ones`, async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    await connected(alex);
    const earlier = ["2036-10-12", "2036-10-19", "2036-10-26", "2036-11-02", "2036-11-09"];
    for (const name of earlier) {
      await backups.put(`${name}/members/1.jsonl`, "{}\n");
      await backups.put(`${name}/manifest.json`, "{}");
    }
    await backups.put("2036-11-12/members/1.jsonl", "{}\n");

    await copyAt(firstCopyAt, firstCopy);

    expect(await folders()).toEqual(["2036-10-26", "2036-11-02", "2036-11-09", firstCopy]);
    expect(await keys("2036-10-26/")).toEqual([
      "2036-10-26/manifest.json",
      "2036-10-26/members/1.jsonl",
    ]);
  });
});

describe("restoring", () => {
  it("is refused unless the Worker has a restore token", async () => {
    const response = await restore({ copy: firstCopy }, { secret: "" });

    expect(response.status).toBe(403);
  });

  it.each([
    ["without", ""],
    ["with another", "not-the-token"],
  ])("refuses a request %s token", async (_, token) => {
    const response = await restore({ copy: firstCopy }, { token });

    expect(response.status).toBe(401);
  });

  it("only takes a POST", async () => {
    expect((await restore(undefined, { method: "GET" })).status).toBe(405);
  });

  it.each([
    ["isn't JSON", { text: "roll back" }],
    ["names neither a moment nor a copy", { text: JSON.stringify({ when: "yesterday" }) }],
  ])("refuses a request that %s", async (_, init) => {
    const response = await restore(undefined, init);

    expect(response.status).toBe(400);
  });

  it.each([
    ["hasn't passed", () => new Date(Date.now() + 60_000).toISOString()],
    ["is more than 30 days ago", () => new Date(Date.now() - 31 * 24 * 3_600_000).toISOString()],
    ["isn't a time", () => "last tuesday"],
  ])("refuses to roll back to a moment that %s", async (_, at) => {
    const response = await restore({ at: at() });

    expect(response.status).toBe(400);
  });

  it("says which copies are finished when asked for one that isn't", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    await connected(alex);
    await copyAt(firstCopyAt, firstCopy);

    const response = await restore({ copy: "2036-11-17" });

    expect(response.status).toBe(400);
    expect(await response.text()).toContain(firstCopy);
  });

  it("loads a copy in place of everything, which devices then download from the start", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const alexs = await connected(alex);
    const garden = spaceCreate({ name: "Garden", kind: SpaceKind.SHARED });
    const watering = itemCreate({ spaceId: idOf(garden), title: "Water the plants" });
    await alexs.device.push(garden, watering);
    await copyAt(firstCopyAt, firstCopy);
    const copiedSeq = (await manifestOf(firstCopy))?.seq ?? 0;
    await alexs.device.push(
      spaceRename(idOf(garden), "Allotment"),
      itemCreate({ spaceId: idOf(garden), title: "Weed" }),
    );

    await loadCopy(firstCopy);
    const closed = await alexs.device.closed;
    const after = await connected(alex);
    const rows = await received(after.device);
    const renamed = await after.device.push(spaceRename(idOf(garden), "Orchard"));

    expect(closed.code).toBe(1001);
    expect(namesOfSpaces(rows)).toContain("Garden");
    expect(namesOfSpaces(rows)).not.toContain("Allotment");
    expect(titlesOfItems(rows)).toEqual(["Water the plants"]);
    const [result] = renamed.results;
    expect(result?.result.case).toBe("seq");
    expect(Number(result?.result.value)).toBeGreaterThan(copiedSeq);
  });

  it("brings back pictures larger than a chunk, byte for byte", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const alexs = await connected(alex);
    const pictures = await uploadPictures(alexs, 3);
    await copyAt(firstCopyAt, firstCopy);

    await loadCopy(firstCopy);

    for (const { imageId, picture, thumbnail } of pictures) {
      const loaded = await fetchedFile(alexs.token, imageId, "picture");
      const small = await fetchedFile(alexs.token, imageId, "thumbnail");
      expect(sameBytes(loaded, picture)).toBe(true);
      expect(sameBytes(small, thumbnail)).toBe(true);
    }
  });

  it("still revokes the Google tokens that were waiting to be revoked", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const { token } = await connected(alex);
    await copyAt(firstCopyAt, firstCopy);
    await copyAt(firstCopyAt + copyInterval, "2036-11-23");
    await connectGoogle(token);
    fakeGoogle.down = true;
    await calendars(token).disconnect();

    await restore({ copy: firstCopy });
    await runDurableObjectAlarm(theHousehold());
    await loadCopy("2036-11-23");
    const accessWhileDown = fakeGoogle.hasAccess(`dev:${alex}`);
    fakeGoogle.down = false;
    for (let run = 0; run < 2; run++) {
      const alarm = await runInDurableObject(theHousehold(), (_, state) =>
        state.storage.getAlarm(),
      );
      vi.setSystemTime(Math.max(alarm ?? 0, Date.now()));
      await runAlarm();
    }

    expect(accessWhileDown).toBe(true);
    expect(fakeGoogle.hasAccess(`dev:${alex}`)).toBe(false);
    expect(Date.now()).toBeLessThan(firstCopyAt + copyInterval + 60 * 60 * 1000);
  });

  it("lists the finished copies, newest first", async () => {
    await backups.put("2036-11-09/manifest.json", "{}");
    await backups.put("2036-11-16/manifest.json", "{}");
    await backups.put("2036-11-23/members/1.jsonl", "{}\n");

    const response = await restore({ list: true });

    expect(await response.json()).toEqual({ copies: ["2036-11-16", "2036-11-09"] });
  });

  it("are made when the owner asks for one, even while nothing can be changed", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const alexs = await connected(alex);
    const garden = spaceCreate({ name: "Garden", kind: SpaceKind.SHARED });
    await alexs.device.push(garden);
    await theHousehold().freeze();
    const today = new Date(startedAt).toISOString().slice(0, 10);
    const make = async () => {
      const started = await theHousehold().startCopy();
      for (let runs = 0; runs < 200; runs++) {
        const asked = await theHousehold().askedCopy();
        if ("done" in asked) return { started, asked };
        await runAlarm();
      }
      throw new Error("The copy didn't finish");
    };

    const first = await make();
    const second = await make();
    await theHousehold().unfreeze();
    const again = await connected(alex);
    await again.device.push(spaceRename(idOf(garden), "Allotment"));
    await loadCopy(`${today}-2`);

    expect(first).toEqual({ started: { copying: today }, asked: { done: today } });
    expect(second.asked).toEqual({ done: `${today}-2` });
    const { copies } = await (await restore({ list: true })).json<{ copies: string[] }>();
    expect(copies).toEqual([`${today}-2`, today]);
    const after = await connected(alex);
    expect(namesOfSpaces(await received(after.device))).toContain("Garden");
  });

  it("aren't made without a bucket", async () => {
    const answer = await onABackendWith({}, (household) => household.startCopy());

    expect(answer).toEqual({ problem: "This backend makes no copies." });
  });

  it("has no copies to list or load without a bucket", async () => {
    await backups.put(`${firstCopy}/manifest.json`, "{}");

    const answers = await onABackendWith({}, async (household) => ({
      copies: await household.copies(),
      step: await household.loadCopy(firstCopy),
    }));

    expect(answers).toEqual({
      copies: [],
      step: { problem: "This backend has no copies to load." },
    });
  });

  it("says which picture's file a copy is missing", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    await uploadPictures(await connected(alex), 1);
    await copyAt(firstCopyAt, firstCopy);
    const [file] = await keys(`${firstCopy}/files/`);
    await backups.delete(file ?? "");

    await expect(loadCopy(firstCopy)).rejects.toThrow(`The copy is missing ${file}.`);
  });

  it("loads the household's copy into a preview", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const alexs = await connected(alex);
    const garden = spaceCreate({ name: "Garden", kind: SpaceKind.SHARED });
    await alexs.device.push(garden);
    await copyAt(firstCopyAt, firstCopy);
    const copied = await keys();
    await alexs.device.push(spaceRename(idOf(garden), "Allotment"));

    await onAPreview(async (preview) => {
      expect(await preview.copies()).toEqual([firstCopy]);
      for (;;) {
        const step = await preview.loadCopy(firstCopy);
        if ("problem" in step) throw new Error(step.problem);
        if (step.done) break;
      }
    });
    const after = await connected(alex);

    expect(namesOfSpaces(await received(after.device))).toContain("Garden");
    expect(await keys()).toEqual(copied);
  });

  it("gives the household a new generation, which devices are welcomed with", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const { token } = await connected(alex);
    await copyAt(firstCopyAt, firstCopy);
    const before = await Device.connect(token);
    devices.push(before);
    const generationBefore = (await before.next("welcome")).generation;

    await loadCopy(firstCopy);
    const after = await Device.connect(token);
    devices.push(after);
    const generationAfter = (await after.next("welcome")).generation;

    expect(generationBefore).toBe("");
    expect(generationAfter).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("keeps members signed in, and asks them to connect Google again", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const { token, device } = await connected(alex);
    await connectGoogle(token);
    await runAlarm();
    device.close();
    await copyAt(firstCopyAt, firstCopy);

    await loadCopy(firstCopy);
    const session = await sessionClient().getSession({}, bearer(token));
    const after = await Device.connect(token);
    devices.push(after);
    await after.welcome();
    const connections = (await received(after)).flatMap(({ row }) =>
      row.case === "googleConnection" ? [row.value] : [],
    );

    expect(session.member?.name).toBe("member");
    expect(connections.map(({ state }) => state)).toEqual([
      GoogleConnectionState.NEEDS_RECONNECTING,
    ]);
  });

  it("makes no copy of its own while a copy loads", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    await connected(alex);
    await copyAt(firstCopyAt, firstCopy);

    await restore({ copy: firstCopy });
    vi.setSystemTime(firstCopyAt + copyInterval);
    for (let run = 0; run < 5; run++) await runAlarm();

    expect(await folders()).toEqual([firstCopy]);
  });

  it("runs the storage changes newer than the copy's", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const { token } = await connected(alex);
    await copyAt(firstCopyAt, firstCopy);
    const manifest = (await manifestOf(firstCopy)) as Manifest;
    const budget = householdMigrations.findIndex((migration) =>
      String(migration).includes("ADD COLUMN currency"),
    );
    await backups.put(
      `${firstCopy}/manifest.json`,
      JSON.stringify({ ...manifest, migration: budget }),
    );
    const rewrite = async (
      table: string,
      change: (rows: Record<string, unknown>[]) => Record<string, unknown>[],
    ) => {
      const key = `${firstCopy}/${table}/1.jsonl`;
      const rows = change(await linesOf(key));
      await backups.put(key, `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`);
    };
    await rewrite("household", (rows) => rows.map(({ currency: _, ...household }) => household));
    await rewrite("spaces", (rows) => rows.filter(({ kind }) => kind !== "budget"));

    await loadCopy(firstCopy);
    const after = await Device.connect(token);
    devices.push(after);

    expect((await after.next("welcome")).generation).toMatch(/\S/);
    expect(namesOfSpaces(await received(after))).toContain("Budget");
  });

  it("refuses connections and calls while a copy loads, without ending anyone's session", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: startedAt });
    const { token } = await connected(alex);
    const { key } = await captureClient().makeKey({}, bearer(token));
    await copyAt(firstCopyAt, firstCopy);

    const started = await restore({ copy: firstCopy });
    const connecting = await Device.connect(token).then(
      () => "opened",
      () => "refused",
    );
    const calls = await Promise.all(
      [
        sessionClient().getSession({}, bearer(token)),
        captureClient().makeKey({}, bearer(token)),
        captureClient().capture({ title: "Call the plumber" }, bearer(key)),
      ].map((call) =>
        call.then(
          () => null,
          (error: unknown) => ConnectError.from(error).code,
        ),
      ),
    );

    expect(started.status).toBe(200);
    expect(connecting).toBe("refused");
    for (const code of calls) {
      expect(code).not.toBeNull();
      expect(code).not.toBe(Code.Unauthenticated);
    }

    await loadCopy(firstCopy);
    expect((await sessionClient().getSession({}, bearer(token))).member?.name).toBe("member");
  });
});

function bearer(token: string) {
  return { headers: { Authorization: `Bearer ${token}` } };
}

function sameBytes(a: Uint8Array | undefined, b: Uint8Array): boolean {
  return a !== undefined && a.length === b.length && a.every((byte, index) => byte === b[index]);
}
