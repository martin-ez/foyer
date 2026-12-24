import { evictDurableObject, reset, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeGoogle } from "../../src/fake-google";
import { captureClient, sessionClient } from "../backend";
import { restore } from "../copies";
import { Device, theStore } from "./device";
import { Account, work } from "./google";
import { closeApps, OpenApp, type SignedIn, signIn } from "./open-app";

const minute = 60_000;
const switchedAt = Date.UTC(2054, 11, 18, 17, 30);

let alex: SignedIn;
let key: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: switchedAt });
  fakeGoogle.reset();
  alex = await signIn("member@example.com");
  ({ key } = await captureClient().makeKey({}, bearer(alex.token)));
  await setBackToTheSwitch();
  vi.setSystemTime(switchedAt + 6 * 24 * 60 * minute);
});

afterEach(async () => {
  await closeApps();
  await work();
  vi.useRealTimers();
  await reset();
});

const bearer = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

const lastStorageChangeBeforeGoogleForAll = 6;

async function setBackToTheSwitch(): Promise<void> {
  await runInDurableObject(theStore(), (_, { storage: { kv, sql } }) => {
    sql.exec("DELETE FROM migrations WHERE number > ?", lastStorageChangeBeforeGoogleForAll);
    sql.exec("UPDATE household SET google_calendar = 0");
    const madeSince = sql
      .exec<{ type: string; name: string }>(
        `SELECT type, name FROM sqlite_master WHERE sql IS NOT NULL AND type != 'index'
           AND name LIKE 'search_%' OR name = 'lines_with_pictures' ORDER BY type DESC`,
      )
      .toArray();
    for (const { type, name } of madeSince) sql.exec(`DROP ${type} ${name}`);
    kv.put("switched", { at: switchedAt });
  });
  await evictDurableObject(theStore());
}

describe("a household that began in the paper app", () => {
  it("goes on with its sessions and capture keys", async () => {
    const app = await OpenApp.open(alex);

    const { member } = await sessionClient().getSession({}, bearer(alex.token));
    await captureClient().capture({ title: "Buy milk" }, bearer(key));

    expect(member?.id).toBe(alex.memberId);
    await app.shows(({ rows }) =>
      expect([...rows.item.values()].map(({ title }) => title)).toContain("Buy milk"),
    );
  });

  it("can turn on Google Calendar, which its devices then hear", async () => {
    const device = new Device(alex.memberId);

    await device.sync();

    expect(device.household?.googleCalendar).toBe(true);
    expect(await new Account(device).connect()).toBe("connected");
  });

  it("can only be rolled back to a moment since the switch", async () => {
    const at = (time: number) => ({ at: new Date(time).toISOString() });

    const before = await restore(at(switchedAt - minute));

    expect(before.status).toBe(400);
    expect(await before.text()).toContain("has used this store since 2054-12-18T17:30:00.000Z");
  });
});

describe("a household that starts in the new app", () => {
  it("signs in, captures with a key and can turn on Google Calendar from the first day", async () => {
    await reset();
    const ana = await signIn("member@example.com");
    const { key: anasKey } = await captureClient().makeKey({}, bearer(ana.token));

    await captureClient().capture({ title: "Buy milk" }, bearer(anasKey));
    const device = new Device(ana.memberId);
    await device.sync();

    expect([...device.items.values()].map(({ title }) => title)).toContain("Buy milk");
    expect(device.household?.googleCalendar).toBe(true);
    expect(await new Account(device).connect()).toBe("connected");
  });
});
