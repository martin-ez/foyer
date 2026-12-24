import { reset } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { deviceParameter, newId, syncPath } from "@foyer/shared/documents";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lineCreate } from "./device";
import { closeApps, OpenApp, request, type SignedIn, signIn } from "./open-app";

const anasEmail = "member@example.com";

let ana: SignedIn;
let anas: OpenApp;
let bens: OpenApp;

beforeEach(async () => {
  ana = await signIn(anasEmail);
  anas = await OpenApp.open(ana);
  bens = await OpenApp.open(await signIn("housemate@example.com"));
});

afterEach(async () => {
  await takeOffline(0);
  await closeApps();
  await reset();
});

function callLocally(path: string): Promise<Response> {
  const address = `http://localhost:8787/auth/dev/${path}`;
  return exports.default.fetch(new Request(address, { method: "POST" }));
}

const takeOffline = (seconds: number) =>
  callLocally(`take-offline?email=${anasEmail}&seconds=${seconds}`);

function connecting(): Promise<Response> {
  const path = `${syncPath}?${deviceParameter}=${newId()}`;
  return request(path, ana.token, { headers: { Upgrade: "websocket" } });
}

describe("taking a member offline locally", () => {
  it("closes their connections and refuses new ones, and leaves others connected", async () => {
    await takeOffline(60);

    await anas.shows(({ connection }) => expect(connection).toBe("lost"));
    expect((await connecting()).status).toBe(503);
    expect([anas.ended, bens.state.connection]).toEqual([false, "open"]);
  });

  it("sends what they did meanwhile once it's over", async () => {
    const home = anas.makeSpace("Home");
    await bens.shows(({ rows }) => expect(rows.item.has(home)).toBe(true));
    await takeOffline(60);
    await anas.shows(({ connection }) => expect(connection).toBe("lost"));
    anas.make(lineCreate(newId(), home, "Milk"));
    const whileOffline = bens.words(home);
    await takeOffline(0);
    anas.goOnline();

    await bens.shows(() => expect(bens.words(home)).toEqual(["Milk"]));
    expect(whileOffline).toEqual([]);
  });
});

describe("ending a member's sessions locally", () => {
  it("signs them out of the app wherever it's open, and nobody else", async () => {
    await callLocally(`end-sessions?email=${anasEmail}`);

    await expect.poll(() => anas.ended).toBe(true);
    expect([bens.state.connection, bens.ended]).toEqual(["open", false]);
  });
});
