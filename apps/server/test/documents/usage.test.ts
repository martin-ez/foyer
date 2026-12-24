import { reset } from "cloudflare:test";
import { env, withEnv } from "cloudflare:workers";
import { timestampMs } from "@bufbuild/protobuf/wkt";
import { Code, createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { newId } from "@foyer/shared/documents";
import { PictureService } from "@foyer/shared/gen/foyer/documents/v1/picture_pb";
import { type LimitUse, UsageService } from "@foyer/shared/gen/foyer/documents/v1/usage_pb";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "../../src/index";
import { analyticsUrl } from "../../src/usage";
import { refusalOf } from "../cloudflare-analytics";
import { jpeg, lineCreate } from "./device";
import { closeApps, OpenApp, signIn } from "./open-app";

afterEach(async () => {
  await closeApps();
  vi.useRealTimers();
  vi.restoreAllMocks();
  await reset();
});

const secrets = { CLOUDFLARE_ANALYTICS_TOKEN: "analytics-token", CLOUDFLARE_ACCOUNT_ID: "account" };

function calls(token: string | null, settings: Record<string, string> = secrets) {
  return createConnectTransport({
    baseUrl: "https://foyer.test",
    fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (token) headers.set("Authorization", `Bearer ${token}`);
      const request = new Request(input.toString(), { ...init, headers, redirect: "manual" });
      return withEnv({ ...env, ...settings }, () =>
        worker.fetch(request as Parameters<typeof worker.fetch>[0]),
      ) as Promise<Response>;
    },
  });
}

function getUsage(token: string | null, settings?: Record<string, string>) {
  return createClient(UsageService, calls(token, settings)).getUsage({});
}

function analyticsAnswer(answer: () => Response) {
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (request.url !== analyticsUrl) return realFetch(input, init);
    return refusalOf(await request.text()) ?? answer();
  });
}

const stored = (namespaceId: string, storedBytes: number, datetime: string) => ({
  max: { storedBytes },
  dimensions: { namespaceId, datetime },
});

const account = {
  workers: [{ sum: { requests: 31_200 } }],
  objects: [{ sum: { requests: 1000 } }],
  rows: [{ sum: { rowsRead: 640_000, rowsWritten: 9400 } }],
  storage: [
    stored("household", 620_000_000, "2026-12-22T08:30:12Z"),
    stored("preview", 30_000_000, "2026-12-22T08:30:12Z"),
    stored("household", 600_000_000, "2026-12-22T08:00:00Z"),
  ],
};

const numbers = (use: LimitUse | undefined) => use && [use.used, use.limit];

describe("the free plan's usage in the new app", () => {
  it("is refused without a session", async () => {
    await expect(getUsage(null)).rejects.toMatchObject({ code: Code.Unauthenticated });
  });

  it("gives any member the whole account's numbers, and when the daily ones start again", async () => {
    const now = Date.UTC(2026, 11, 22, 8, 38);
    vi.useFakeTimers({ toFake: ["Date"], now });
    analyticsAnswer(() => Response.json({ data: { viewer: { accounts: [account] } } }));

    const usage = await getUsage((await signIn("housemate@example.com")).token);

    expect(numbers(usage.requests)).toEqual([31_200n, 100_000n]);
    expect(numbers(usage.saves)).toEqual([9400n, 100_000n]);
    expect(numbers(usage.reads)).toEqual([640_000n, 5_000_000n]);
    expect(numbers(usage.storage)).toEqual([650_000_000n, 5_000_000_000n]);
    expect(usage.readAt && timestampMs(usage.readAt)).toBe(now);
    expect(usage.limitsLiftAt && timestampMs(usage.limitsLiftAt)).toBe(Date.UTC(2026, 11, 23));
  });

  it("counts the requests to stores when they're closer to their limit", async () => {
    const objects = [{ sum: { requests: 40_000 } }];
    analyticsAnswer(() =>
      Response.json({ data: { viewer: { accounts: [{ ...account, objects }] } } }),
    );

    const usage = await getUsage((await signIn("member@example.com")).token);

    expect(numbers(usage.requests)).toEqual([40_000n, 100_000n]);
  });

  it("leaves out only the numbers Cloudflare couldn't read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const data = { viewer: { accounts: [{ ...account, rows: null }] } };
    analyticsAnswer(() => Response.json({ data, errors: [{ message: "rows aren't available" }] }));

    const usage = await getUsage((await signIn("member@example.com")).token);

    expect([usage.saves, usage.reads]).toEqual([undefined, undefined]);
    expect(numbers(usage.requests)).toEqual([31_200n, 100_000n]);
    expect(numbers(usage.storage)).toEqual([650_000_000n, 5_000_000_000n]);
  });

  it.each([
    ["refuses", () => new Response(null, { status: 403 })],
    [
      "can't be reached",
      () => {
        throw new TypeError("Network connection lost");
      },
    ],
  ])("gives only the household's own counts when Cloudflare %s", async (_, answer) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    analyticsAnswer(answer);

    const usage = await getUsage((await signIn("member@example.com")).token);

    expect(numbers(usage.liveUpdates)).toEqual([0n, 33_333n]);
    expect(numbers(usage.pictures)).toEqual([0n, 1_500_000_000n]);
    for (const left of [usage.requests, usage.saves, usage.reads, usage.storage]) {
      expect(left).toBeUndefined();
    }
  });

  it("gives what all the household's pictures take, against their own limit", async () => {
    const [alex, sam] = [await signIn("member@example.com"), await signIn("housemate@example.com")];
    const files = { picture: jpeg(1600, 1200, 400), thumbnail: jpeg(512, 384, 100) };
    for (const { token } of [alex, sam]) {
      await createClient(PictureService, calls(token)).upload({ pictureId: newId(), ...files });
    }

    const usage = await getUsage(sam.token, {});

    expect(numbers(usage.pictures)).toEqual([1000n, 1_500_000_000n]);
    expect(usage.storage).toBeUndefined();
  });

  it("gives the household's own count of live updates without the analytics' secrets", async () => {
    const [alex, sam] = [await signIn("member@example.com"), await signIn("housemate@example.com")];
    const [phone, laptop] = await Promise.all([OpenApp.open(alex), OpenApp.open(sam)]);
    const home = phone.makeSpace("Home");
    const milk = newId();
    phone.make(lineCreate(milk, home, "Milk"));
    await phone.sent();
    await laptop.shows(() => expect(laptop.words(home)).toEqual(["Milk"]));

    phone.write(milk).type("Milk, two", 9);
    await laptop.shows(() => expect(laptop.words(home)).toEqual(["Milk, two"]));

    const usage = await getUsage(alex.token, {});
    expect(usage.liveUpdates?.used).toBeGreaterThan(0n);
    expect(usage.requests).toBeUndefined();
  });
});
