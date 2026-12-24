import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { change, newId } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import {
  DeviceMessageSchema,
  HouseholdMessageSchema,
} from "@foyer/shared/gen/foyer/documents/v1/sync_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { OpenSocket } from "../../../src/documents/sync/connection";
import { type SqlFile, sqliteStorage } from "../../../src/documents/sync/sqlite-storage";
import { Sync } from "../../../src/documents/sync/sync";
import type { RowOf } from "../pretend-device";
import { sqliteFile } from "./sqlite-file";

const me = newId();
const home = newId();

const space: RowOf = {
  case: "item",
  value: { id: home, spaceId: home, title: "Home", space: { ownerId: me } },
};

const line = (text: string): RowOf => ({
  case: "line",
  value: { id: newId(), parentId: home, spaceId: home, position: text, kind: LineKind.TEXT, text },
});

let folder = "";
let file: SqlFile;
let generation: string;
let rows: RowOf[];
let received: string[];

const toTheHousehold: OpenSocket = (_, { opened, received: hear }) => {
  type Message = Parameters<typeof create<typeof HouseholdMessageSchema>>[1];
  const say = (message: Message) =>
    hear(toBinary(HouseholdMessageSchema, create(HouseholdMessageSchema, message)));
  queueMicrotask(() => {
    opened();
    say({ message: { case: "welcome", value: { memberId: me, generation } } });
  });
  return {
    send(data) {
      if (typeof data === "string") return;
      const { message } = fromBinary(DeviceMessageSchema, data as Uint8Array<ArrayBuffer>);
      if (message.case === "pull") {
        const isFresh = message.value.cursor < BigInt(rows.length);
        const given = isFresh ? rows.map((row, at) => ({ seq: BigInt(at + 1), row })) : [];
        const value = { rows: given, cursor: BigInt(rows.length), done: true };
        say({ message: { case: "pullReply", value } });
      }
      if (message.case !== "push") return;
      const results = message.value.changes.map(({ changeId, change }) => {
        if (change.case === "lineCreate") received.push(change.value.text);
        return { changeId, result: { case: "seq" as const, value: BigInt(rows.length) } };
      });
      say({ message: { case: "pushReply", value: { results } } });
    },
    close() {},
  };
};

const noNetwork: OpenSocket = (_, { closed }) => {
  queueMicrotask(() => closed(0));
  return { send: () => {}, close: () => {} };
};

async function launch(connect: OpenSocket = toTheHousehold) {
  const sync = new Sync({
    memberId: me,
    storage: sqliteStorage(file),
    openSocket: connect,
    uploadPicture: async () => null,
  });
  await sync.start();
  return { sync, words: () => [...sync.state.rows.line.values()].map(({ text }) => text) };
}

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), "foyer-"));
  file = sqliteFile(path.join(folder, "member.db"));
  generation = "one";
  rows = [space, line("Milk"), line("Eggs")];
  received = [];
});

afterEach(() => rmSync(folder, { recursive: true }));

describe("an iPad whose household is restored", () => {
  it("downloads it again, and sends what it hadn't sent", async () => {
    const before = await launch();
    await expect.poll(before.words).toEqual(["Milk", "Eggs"]);
    await before.sync.stop();
    const offline = await launch(noNetwork);
    const value = { lineId: newId(), parentId: home, kind: LineKind.TEXT, text: "Bread" };
    offline.sync.make(change({ case: "lineCreate", value }));
    expect(offline.words()).toEqual(["Milk", "Eggs", "Bread"]);
    await offline.sync.stop();

    generation = "two";
    rows = [space, line("Milk")];
    const after = await launch();

    await expect.poll(() => received).toEqual(["Bread"]);
    expect(after.words()).not.toContain("Eggs");
    await after.sync.stop();
    const next = await launch(noNetwork);
    expect(next.words()).toEqual(["Milk"]);
    expect(next.sync.state.waiting.count).toBe(0);
    await next.sync.stop();
  });
});
