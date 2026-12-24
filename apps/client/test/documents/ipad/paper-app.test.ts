import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { running as runningHousehold } from "../../../src/documents/household/running";
import type { forgetPaperApp as forget } from "../../../src/documents/paper-app";
import { PretendDevice } from "../pretend-device";

const iPad = vi.hoisted(() => ({ databases: new Set<string>() }));

vi.mock("expo-sqlite", () => ({
  deleteDatabaseAsync: async (name: string) => {
    if (!iPad.databases.delete(name)) throw new Error(`There's no ${name}`);
  },
}));

const untilStill = 1000;
let device: PretendDevice;
let running: typeof runningHousehold;
let forgetPaperApp: typeof forget;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  ({ running } = await import("../../../src/documents/household/running"));
  ({ forgetPaperApp } = await import("../../../src/documents/paper-app"));
  device = new PretendDevice("/");
  iPad.databases = new Set([`household-${device.alex}.db`, "foyer-documents.db"]);
});

afterEach(async () => {
  await device.close();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function openHousehold() {
  await device.open();
  running.set(device.household);
  await vi.advanceTimersByTimeAsync(untilStill);
}

it("deletes the paper app's database of each member once the household is open", async () => {
  iPad.databases.add(`household-${device.marta}.db`);

  forgetPaperApp();
  await vi.advanceTimersByTimeAsync(untilStill);
  expect(iPad.databases.size).toBe(3);
  await openHousehold();

  expect([...iPad.databases]).toEqual(["foyer-documents.db"]);
});

it("goes on when only some members had one", async () => {
  forgetPaperApp();
  await openHousehold();

  expect([...iPad.databases]).toEqual(["foyer-documents.db"]);
});

it("leaves them alone while it tries a preview", async () => {
  vi.stubEnv("EXPO_PUBLIC_IPAD_TRIAL", "1");

  forgetPaperApp();
  await openHousehold();

  expect(iPad.databases.size).toBe(2);
});
