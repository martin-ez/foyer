import { reset, runInDurableObject } from "cloudflare:test";
import { env, withEnv } from "cloudflare:workers";
import { newId } from "@foyer/shared/documents";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeGoogle } from "../../src/fake-google";
import { localBackendUrl, requestBackend } from "../backend";
import { change, type Device, itemCreate, join, makeSpace, theStore } from "./device";
import { Account, passTime, readGoogle, work } from "./google";
import { signIn } from "./open-app";

const flosEmail = "flatmate@example.com";

let flo: Device;
let flos: Account;
let dinner: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2054, 11, 22, 9) });
  fakeGoogle.reset();
  const { memberId } = await signIn(flosEmail);
  flo = await join("Flo", memberId);
  flos = new Account(flo, `dev:${flosEmail}`);
  await flos.connect();
  dinner = newId();
  const when = { starts: "2054-12-28T20:30", ends: "", timeZone: "" };
  await flo.make(itemCreate(dinner, await makeSpace(flo, "Home"), { title: "Dinner", when }));
  await work();
});

afterEach(async () => {
  await work();
  vi.restoreAllMocks();
  vi.useRealTimers();
  await reset();
});

const titlesInGoogle = () => flos.sees.map(({ title }) => title);

async function runADayLaterWith(allowlist: string): Promise<void> {
  passTime(24 * 60 * 60_000);
  await runInDurableObject(theStore(), (store) =>
    withEnv({ ...env, HOUSEHOLD_MEMBERS: allowlist }, () => store.alarm()),
  );
}

const takeOffTheAllowlist = (origin: string, method: string) =>
  requestBackend(`${origin}/auth/dev/remove-from-allowlist?email=${flosEmail}`, { method });

describe("someone taken off the allowlist", () => {
  it("keeps their calendar as it was, and Foyer no longer has access to it", async () => {
    expect(titlesInGoogle()).toEqual(["Dinner"]);

    await runADayLaterWith('["member@example.com"]');
    await flo.make(change("itemSetTitle", { itemId: dinner, title: "Supper" }));
    await work();

    expect(titlesInGoogle()).toEqual(["Dinner"]);
    expect(fakeGoogle.hasAccess(flos.subject)).toBe(false);
  });

  it("isn't taken off at the local address by a deployed backend, or unless it's a POST", async () => {
    const deployed = await takeOffTheAllowlist("https://foyer.test", "POST");
    const asked = await takeOffTheAllowlist(localBackendUrl, "GET");
    await readGoogle();

    expect([deployed.status, asked.status]).toEqual([404, 405]);
    expect(fakeGoogle.hasAccess(flos.subject)).toBe(true);
  });

  it.each([
    ["is missing", ""],
    ["is malformed", "member@example.com"],
    ["is empty", "[]"],
  ])("isn't anyone when the allowlist %s", async (_, allowlist) => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    await runADayLaterWith(allowlist);

    expect(fakeGoogle.hasAccess(flos.subject)).toBe(true);
  });
});
