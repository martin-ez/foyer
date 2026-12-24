import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { create, toBinary, toJson } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { newId } from "@foyer/shared";
import { GetStatusResponseSchema, UsualApp } from "@foyer/shared/gen/foyer/status/v1/status_pb";
import { ChangeSchema } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Household } from "../../src/documents/household/household";
import type { App } from "../../src/switch/kept-usual-app";
import type { KeptChange } from "../../src/sync/household-sync";
import { openNodeSqlite } from "../node-sqlite";

const iPad = vi.hoisted(() => ({
  folder: "",
  open: [] as { close(): void }[],
  toFront: (_state: string) => {},
}));

vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  AppState: {
    currentState: "active",
    addEventListener: (_: string, changed: (state: string) => void) => {
      iPad.toFront = changed;
    },
  },
}));
vi.mock("expo-secure-store", () => ({ getItemAsync: async () => null }));
vi.mock("expo/fetch", () => ({ fetch: async () => new Response(null, { status: 404 }) }));
vi.mock("expo-sqlite", () => ({
  openDatabaseAsync: async (name: string) => {
    const database = openNodeSqlite(join(iPad.folder, name));
    iPad.open.push(database.raw);
    return database;
  },
  deleteDatabaseAsync: async () => {},
}));

const at = Date.UTC(2026, 11, 22, 18, 4);
const me = newId();
const housemate = newId();

let household: App | null;
let kept: Map<string, string>;

function named(name: string): KeptChange {
  const changeId = newId();
  const change = { case: "spaceRename", value: { spaceId: newId(), name } } as const;
  const encoded = toBinary(
    ChangeSchema,
    create(ChangeSchema, { changeId, at: timestampFromMs(at), change }),
  );
  return { changeId, encoded, describe: `rename a space to ${name}` };
}

async function changeInTodaysApp(memberId: string, ...changes: KeptChange[]) {
  vi.resetModules();
  const { deviceStorageOf } = await import("../../src/sync/device-storage");
  const { unsent } = deviceStorageOf(memberId);
  unsent?.keep(changes);
  await unsent?.load();
}

async function openNewApp(memberId: string | null = me) {
  vi.resetModules();
  const { running } = await import("../../src/documents/household/running");
  const { Store } = await import("../../src/documents/frame/store");
  const { notSent } = await import("../../src/documents/not-sent/not-sent");
  const { followInNewIPadApp } = await import("../../src/switch/in-new-ipad-app");
  const online = new Store(true);
  const signIn = (id: string | null) =>
    running.set(id ? ({ memberId: id, connection: { online } } as unknown as Household) : null);
  signIn(memberId);
  followInNewIPadApp();
  const words = () => notSent.all.get().map((each) => each.words);
  return { online, signIn, notSent, words };
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

beforeEach(() => {
  iPad.folder = mkdtempSync(join(tmpdir(), "foyer-switch-"));
  household = "new";
  kept = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
  vi.stubGlobal("fetch", async () => {
    if (household === null) throw new TypeError("Network request failed");
    const usualApp = household === "new" ? UsualApp.NEW : UsualApp.TODAYS;
    return Response.json(
      toJson(GetStatusResponseSchema, create(GetStatusResponseSchema, { usualApp })),
    );
  });
});

afterEach(() => {
  for (const database of iPad.open.splice(0)) database.close();
  rmSync(iPad.folder, { recursive: true });
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("what the iPad never sent from today's app", () => {
  it("is listed in the new app once the household has switched", async () => {
    await changeInTodaysApp(me, named("Our home"), named("Garden"));

    const { notSent, words } = await openNewApp();

    await expect.poll(words).toEqual(["Rename a space to Our home", "Rename a space to Garden"]);
    expect(notSent.all.get().map((each) => each.at)).toEqual([at, at]);
  });

  it("is gone the next time the app opens once it's ticked off", async () => {
    await changeInTodaysApp(me, named("Our home"), named("Garden"));
    const first = await openNewApp();
    await expect.poll(first.words).toHaveLength(2);

    const [ourHome, garden] = first.notSent.all.get().map(({ id }) => id);
    for (const id of [ourHome, garden, garden]) first.notSent.tick(id ?? "");
    await settled();
    const next = await openNewApp();

    await expect.poll(next.words).toEqual(["Rename a space to Garden"]);
  });

  it("is listed without a connection too, once the iPad knows of the switch", async () => {
    await changeInTodaysApp(me, named("Our home"));
    const first = await openNewApp();
    await expect.poll(first.words).toHaveLength(1);

    household = null;
    const next = await openNewApp();

    await expect.poll(next.words).toHaveLength(1);
  });

  it("is only what the member who's signed in did", async () => {
    await changeInTodaysApp(me, named("Our home"));
    await changeInTodaysApp(housemate, named("Garden"));
    const { signIn, words } = await openNewApp(null);
    await settled();
    expect(words()).toEqual([]);

    signIn(housemate);
    await expect.poll(words).toEqual(["Rename a space to Garden"]);

    signIn(null);
    expect(words()).toEqual([]);
  });

  it("isn't listed while the household uses today's app, which still sends it", async () => {
    household = "todays";
    await changeInTodaysApp(me, named("Our home"));

    const { words } = await openNewApp();
    await settled();

    expect(words()).toEqual([]);
  });

  it("isn't listed in a trial, which leaves what the household is still waiting for", async () => {
    vi.stubEnv("EXPO_PUBLIC_IPAD_TRIAL", "1");
    await changeInTodaysApp(me, named("Our home"));

    const { words } = await openNewApp();
    await settled();

    expect(words()).toEqual([]);
  });

  it.each([
    ["Foyer comes back into sight", () => ["background", "active"].forEach(iPad.toFront)],
    ["its connection goes", (online: { set(value: boolean): void }) => online.set(false)],
  ])("follows the household when it goes back, asking as %s", async (_, happens) => {
    await changeInTodaysApp(me, named("Our home"));
    const { online, words } = await openNewApp();
    await expect.poll(words).toHaveLength(1);
    household = "todays";

    happens(online);

    await expect.poll(words).toEqual([]);
  });
});
