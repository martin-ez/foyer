import { reset, runInDurableObject } from "cloudflare:test";
import { create, fromBinary, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { Code, createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import {
  deviceParameter,
  newId,
  picturePath,
  syncCloseCodes,
  syncPath,
  textLimit,
} from "@foyer/shared";
import { PictureService } from "@foyer/shared/gen/foyer/documents/v1/picture_pb";
import type { Row } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import {
  DeviceMessageSchema,
  type HouseholdMessage,
  HouseholdMessageSchema,
} from "@foyer/shared/gen/foyer/documents/v1/sync_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connectionLifetime } from "../src/documents";
import { dailyLiveLimit, uncountedLimit } from "../src/live";
import { whileMembersAre } from "./backend";
import { type ChangeInit, change, jpeg, lineCreate, theStore } from "./device";
import { request, type SignedIn, signIn } from "./open-app";

const minute = 60 * 1000;

const everyUpdateOnABusyMachine = { timeout: 4_000 };

let alex: SignedIn;
let sam: SignedIn;

beforeEach(async () => {
  alex = await signIn("member@example.com");
  sam = await signIn("housemate@example.com");
});

afterEach(async () => {
  for (const connection of open.splice(0)) connection.close();
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

type Message = HouseholdMessage["message"];
type Value<Case extends Message["case"]> = Extract<Message, { case: Case }>["value"];

const open: Connection[] = [];

class Connection {
  readonly received: Message[] = [];
  closedWith: number | null = null;
  readonly #socket: WebSocket;

  constructor(socket: WebSocket) {
    this.#socket = socket;
    socket.binaryType = "arraybuffer";
    socket.addEventListener("message", ({ data }) => {
      const message = fromBinary(HouseholdMessageSchema, new Uint8Array(data as ArrayBuffer));
      this.received.push(message.message);
    });
    socket.addEventListener("close", ({ code }) => {
      this.closedWith = code;
    });
    socket.accept();
    open.push(this);
  }

  send(message: NonNullable<MessageInitShape<typeof DeviceMessageSchema>["message"]>): void {
    this.#socket.send(toBinary(DeviceMessageSchema, create(DeviceMessageSchema, { message })));
  }

  sendRaw(data: string | Uint8Array): void {
    this.#socket.send(data);
  }

  push(...changes: ChangeInit[]): void {
    this.send({ case: "push", value: { changes: changes.map(madeNow) } });
  }

  close(): void {
    this.#socket.close();
  }

  all<Case extends Message["case"]>(kind: Case): Value<Case>[] {
    return this.received.flatMap((each) => (each.case === kind ? [each.value as Value<Case>] : []));
  }

  async next<Case extends Message["case"]>(kind: Case, before = 0): Promise<Value<Case>> {
    await vi.waitFor(() => expect(this.all(kind).length).toBeGreaterThan(before), { interval: 5 });
    return this.all(kind)[before] as Value<Case>;
  }

  async closes(): Promise<number | null> {
    await vi.waitFor(() => expect(this.closedWith).not.toBeNull(), { interval: 5 });
    return this.closedWith;
  }
}

function madeNow(value: ChangeInit) {
  return { changeId: newId(), at: timestampFromMs(Date.now()), change: value };
}

function ask(token: string | null, deviceId = newId(), headers: Record<string, string> = {}) {
  const path = `${syncPath}?${deviceParameter}=${deviceId}`;
  return request(path, token, { headers: { Upgrade: "websocket", ...headers } });
}

async function connect(
  { token }: SignedIn,
  deviceId?: string,
  headers?: Record<string, string>,
): Promise<Connection> {
  const { webSocket } = await ask(token, deviceId, headers);
  if (!webSocket) throw new Error("The connection didn't open.");
  return new Connection(webSocket);
}

async function connectWelcomed(member: SignedIn, deviceId?: string): Promise<Connection> {
  const connection = await connect(member, deviceId);
  await connection.next("welcome");
  return connection;
}

async function lineInSharedSpace(connection: Connection): Promise<string> {
  const [spaceId, lineId] = [newId(), newId()];
  connection.push(
    change("spaceCreate", { spaceId, name: "Home", colour: "moss" }),
    change("spaceSetShared", { spaceId, shared: true }),
    lineCreate(lineId, spaceId, "Milk"),
  );
  const { results } = await connection.next("pushReply");
  expect(results.map(({ result }) => result.case)).toEqual(["seq", "seq", "seq"]);
  return lineId;
}

async function failStorage(problem: string): Promise<void> {
  vi.spyOn(console, "error").mockReturnValue();
  await runInDurableObject(theStore(), (_, { storage }) => {
    vi.spyOn(storage.sql, "exec").mockImplementation(() => {
      throw new Error(problem);
    });
  });
}

describe("opening a connection", () => {
  it("welcomes a member, who is in the household from then on", async () => {
    const connection = await connect(alex);

    expect(await connection.next("welcome")).toMatchObject({ memberId: alex.memberId });
    connection.send({ case: "pull", value: { cursor: 0n } });
    const { rows } = await connection.next("pullReply");
    const spaces = rows.flatMap(({ row }) =>
      row.case === "item" && row.value.space ? [row.value.space.kind] : [],
    );
    expect(spaces.sort()).toEqual([SpaceKind.INBOX, SpaceKind.HABITS, SpaceKind.BUDGET].sort());
  });

  it("closes at once without a session", async () => {
    const connection = await connect({ memberId: "", token: "not-a-session" });

    expect(await connection.closes()).toBe(syncCloseCodes.signedOut);
  });

  it("refuses what isn't a device's WebSocket from Foyer's own site", async () => {
    const path = `${syncPath}?${deviceParameter}=${newId()}`;
    expect((await request(path, alex.token)).status).toBe(426);
    expect((await ask(alex.token, "my-phone")).status).toBe(400);

    const fromAnotherSite = await ask(null, newId(), {
      Cookie: `foyer_session=${alex.token}`,
      Origin: "https://elsewhere.test",
    });
    expect(fromAnotherSite.status).toBe(403);
  });

  it("takes the web app's cookie from Foyer's own site", async () => {
    const answer = await ask(null, newId(), {
      Cookie: `foyer_session=${alex.token}`,
      Origin: "https://foyer.test",
    });

    if (!answer.webSocket) throw new Error("The connection didn't open.");
    const connection = new Connection(answer.webSocket);
    expect(await connection.next("welcome")).toMatchObject({ memberId: alex.memberId });
  });

  it("closes at once while a daily limit is reached, saying so", async () => {
    await connectWelcomed(alex);
    await failStorage("Exceeded allowed rows read in Durable Objects free tier.");

    const connection = await connect(alex);

    expect(await connection.closes()).toBe(syncCloseCodes.limitReached);
  });

  it("takes the place of the same device's older one, and its hold of a line", async () => {
    const phone = newId();
    const older = await connectWelcomed(alex, phone);
    const lineId = await lineInSharedSpace(older);
    const other = await connectWelcomed(sam);
    older.send({ case: "hold", value: { lineId } });
    await vi.waitFor(() => expect(other.all("holds").at(-1)?.lines).toHaveLength(1));

    await connectWelcomed(alex, phone);

    expect(await older.closes()).toBe(syncCloseCodes.replaced);
    expect(other.all("holds").at(-1)?.lines).toMatchObject([{ lineId, memberId: alex.memberId }]);
  });

  it("has to open again after a day, so the session is checked", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    const connection = await connectWelcomed(alex);

    vi.setSystemTime(Date.now() + connectionLifetime);
    connection.send({ case: "pull", value: { cursor: 0n } });

    expect(await connection.closes()).toBe(1000);
  });

  it("closes when it's sent something that isn't sync's", async () => {
    const connection = await connectWelcomed(alex);

    connection.sendRaw(new Uint8Array([0xff, 0xff, 0xff]));

    expect(await connection.closes()).toBe(1007);
  });

  it("closes when the household can't answer, so the device tries again", async () => {
    const connection = await connectWelcomed(alex);
    await failStorage("The disk is on fire.");

    connection.send({ case: "pull", value: { cursor: 0n } });

    expect(await connection.closes()).toBe(1011);
  });
});

describe("the household's currency", () => {
  const connectSpeaking = async (member: SignedIn, languages: string) => {
    const connection = await connect(member, newId(), { "Accept-Language": languages });
    await connection.next("welcome");
    return connection;
  };

  const currencyOn = async (connection: Connection) => {
    connection.send({ case: "pull", value: { cursor: 0n } });
    return currencyIn((await connection.next("pullReply")).rows);
  };

  const currencyIn = (rows: Row[]) =>
    rows.flatMap(({ row }) => (row.case === "household" ? [row.value.currency] : []))[0];

  it("comes from the first device whose languages name a region, and reaches others", async () => {
    const watching = await connectSpeaking(alex, "*");
    expect(await currencyOn(watching)).toBe("");

    const device = await connectSpeaking(sam, "xx-QQ, it-IT;q=0.8");

    expect(await currencyOn(device)).toBe("EUR");
    await vi.waitFor(() => {
      const changed = watching.all("updates").flatMap((update) => update.changed?.rows ?? []);
      expect(currencyIn(changed)).toBe("EUR");
    });
  });

  it("isn't taken from someone signing in while the allowlist is empty", async () => {
    const account = { subject: "alex", email: "member@example.com", name: "Alex" };

    await whileMembersAre("[]", async () => {
      await theStore().joinWith(account, "ja-JP");
    });

    expect(await currencyOn(await connectSpeaking(alex, "*"))).toBe("");
  });

  it("never changes once it's taken", async () => {
    await connectSpeaking(alex, "ja-JP");

    const later = await connectSpeaking(sam, "en-GB");

    expect(await currencyOn(later)).toBe("JPY");
  });
});

async function writtenInByAlex() {
  const phone = await connectWelcomed(alex);
  const lineId = await lineInSharedSpace(phone);
  const laptop = await connectWelcomed(sam);
  phone.send({ case: "hold", value: { lineId } });
  await vi.waitFor(() => expect(laptop.all("holds").at(-1)?.lines).toHaveLength(1));
  return { lineId, phone, laptop };
}

describe("a change to a line someone writes in", () => {
  it("waits, with what builds on it, and is made once it's sent again after they left", async () => {
    const { lineId, phone, laptop } = await writtenInByAlex();
    const held = [
      madeNow(change("delete", { id: lineId })),
      madeNow(change("restore", { id: lineId })),
    ];

    laptop.send({ case: "push", value: { changes: held } });
    const waited = await laptop.next("pushReply");
    phone.send({ case: "letGo", value: {} });
    await vi.waitFor(() => expect(laptop.all("holds").at(-1)?.lines).toEqual([]));
    laptop.send({ case: "push", value: { changes: held } });
    const made = await laptop.next("pushReply", 1);

    expect(waited.results.map(({ result }) => result.case)).toEqual(["held", "held"]);
    expect(made.results.map(({ result }) => result.case)).toEqual(["seq", "seq"]);
  });

  it.each<[string, (lineId: string) => ChangeInit]>([
    ["turns it into an item", (lineId) => change("lineTurnIntoItem", { lineId, title: "Milk" })],
    ["puts something in it", (lineId) => lineCreate(newId(), lineId, "Two bottles")],
    [
      "dates it",
      (lineId) => change("itemSetWhen", { itemId: lineId, when: { starts: "2026-12-22" } }),
    ],
  ])("waits when it %s", async (_, changeOf) => {
    const { lineId, laptop } = await writtenInByAlex();

    laptop.push(changeOf(lineId));

    const { results } = await laptop.next("pushReply");
    expect(results.map(({ result }) => result.case)).toEqual(["held"]);
  });

  it("waits when it deletes what the line is in", async () => {
    const phone = await connectWelcomed(alex);
    const lineId = await lineInSharedSpace(phone);
    const inside = newId();
    phone.push(lineCreate(inside, lineId, "Two bottles"));
    await phone.next("pushReply", 1);
    const laptop = await connectWelcomed(sam);
    phone.send({ case: "hold", value: { lineId: inside } });
    await vi.waitFor(() => expect(laptop.all("holds").at(-1)?.lines).toHaveLength(1));

    laptop.push(change("delete", { id: lineId }));

    const { results } = await laptop.next("pushReply");
    expect(results.map(({ result }) => result.case)).toEqual(["held"]);
  });

  it("waits when it replaces the words without saying which", async () => {
    const { lineId, phone, laptop } = await writtenInByAlex();

    laptop.push(change("lineSetText", { lineId, text: "Oat milk" }));
    phone.push(change("lineSetText", { lineId, text: "Whole milk", was: "Milk" }));

    const [theirs, own] = [await laptop.next("pushReply"), await phone.next("pushReply", 1)];
    expect(theirs.results[0]?.result.case).toBe("held");
    expect(own.results[0]?.result.case).toBe("seq");
  });
});

describe("live updates", () => {
  it("are counted for the day, and start from none on the next", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 11, 22, 23) });
    const phone = await connectWelcomed(alex);
    const lineId = await lineInSharedSpace(phone);
    for (let sent = 0; sent < uncountedLimit + 5; sent += 1) {
      phone.send({ case: "typing", value: { lineId, text: "Milk", caret: 4 } });
    }
    phone.send({ case: "hold", value: { lineId } });

    const today = uncountedLimit + 6;
    await vi.waitFor(
      async () => expect((await theStore().ownUse()).liveUpdates).toBe(today),
      everyUpdateOnABusyMachine,
    );
    phone.close();
    await vi.waitFor(async () => expect((await theStore().ownUse()).liveUpdates).toBe(today));

    vi.setSystemTime(Date.now() + 60 * minute);
    expect((await theStore().ownUse()).liveUpdates).toBe(0);
  });

  it("stop showing words at the day's limit, which every device is told, while holding goes on", async () => {
    const phone = await connectWelcomed(alex);
    const lineId = await lineInSharedSpace(phone);
    const laptop = await connectWelcomed(sam);
    await runInDurableObject(theStore(), (_, { storage }) => {
      const day = new Date().toISOString().slice(0, 10);
      storage.sql.exec("INSERT INTO live_updates VALUES (?, ?)", day, dailyLiveLimit - 2);
    });

    phone.send({ case: "typing", value: { lineId, text: "Oat", caret: 3 } });
    expect(await laptop.next("typed")).toMatchObject({ lineId, text: "Oat", caret: 3 });
    phone.send({ case: "typing", value: { lineId, text: "Oat milk", caret: 8 } });

    await Promise.all([phone.next("liveLimit"), laptop.next("liveLimit")]);
    expect(laptop.all("typed")).toHaveLength(1);
    expect(laptop.all("holds").at(-1)?.lines).toMatchObject([{ lineId }]);
    const late = await connectWelcomed(sam);
    await late.next("liveLimit");
  });

  it("leave out words too long to be a line's", async () => {
    const phone = await connectWelcomed(alex);
    const lineId = await lineInSharedSpace(phone);
    const laptop = await connectWelcomed(sam);

    phone.send({ case: "typing", value: { lineId, text: "a".repeat(textLimit + 1), caret: 0 } });
    phone.send({ case: "typing", value: { lineId, text: "Oat", caret: 3 } });

    expect(await laptop.next("typed")).toMatchObject({ text: "Oat" });
  });

  it("go to nobody for a line their writer can't see", async () => {
    const phone = await connectWelcomed(alex);
    const laptop = await connectWelcomed(sam);
    laptop.send({ case: "pull", value: { cursor: 0n } });
    const { rows } = await laptop.next("pullReply");
    const inbox = rows.flatMap(({ row }) =>
      row.case === "item" && row.value.space?.kind === SpaceKind.INBOX ? [row.value.id] : [],
    );
    const lineId = newId();
    laptop.push(lineCreate(lineId, inbox[0] ?? "", "Gift ideas"));
    await laptop.next("pushReply");

    phone.send({ case: "typing", value: { lineId, text: "Socks", caret: 5 } });
    await phone.next("holds", 1);

    expect(laptop.all("typed")).toEqual([]);
    expect(laptop.all("holds").at(-1)?.lines ?? []).toEqual([]);
  });
});

describe("uploading a picture", () => {
  const upload = ({ token }: SignedIn, picture: Uint8Array) => {
    const transport = createConnectTransport({
      baseUrl: "https://foyer.test",
      useBinaryFormat: true,
      fetch: (input, init) => request(new URL(input.toString()).pathname, token, init),
    });
    const files = { pictureId: newId(), picture, thumbnail: jpeg(512, 384) };
    return createClient(PictureService, transport).upload(files);
  };

  it("needs a session", async () => {
    const uploading = upload({ memberId: "", token: "not-a-session" }, jpeg(1600, 1200));

    await expect(uploading).rejects.toMatchObject({ code: Code.Unauthenticated });
  });

  it("is refused, saying why, when it's too large", async () => {
    await expect(upload(alex, jpeg(4000, 3000))).rejects.toMatchObject({
      code: Code.InvalidArgument,
      rawMessage: "A picture can't be more than 1920 pixels on its longest side.",
    });
  });
});

describe("a picture's address", () => {
  it("answers only members, and only for pictures in lines they see", async () => {
    const path = picturePath(newId(), "picture");

    expect((await request(path, "not-a-session")).status).toBe(401);
    expect((await request(path, alex.token)).status).toBe(404);
    expect((await request(path, alex.token, { method: "POST" })).status).toBe(405);
  });

  it("answers nobody while the allowlist can't be read, without keeping that answer", async () => {
    vi.spyOn(console, "error").mockReturnValue();
    const path = picturePath(newId(), "picture");

    const answer = await whileMembersAre("member@example.com", () => request(path, alex.token));

    expect([answer.status, answer.headers.get("Cache-Control")]).toEqual([503, "no-store"]);
  });
});
